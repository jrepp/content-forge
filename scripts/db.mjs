// db: SQLite index of the full asset set + workflow status + conversion lineage.
// Dependency-free (node:sqlite). The DB is a derived, regenerable index; durable
// human state lives in committed db/reviews.json and db/conversions.json, which
// `index` applies. So the queryable index is fast and rebuildable, while review/
// approval decisions and Blockbench source lineage stay in diffable text.
//
//   node scripts/db.mjs index                              rebuild from pipeline outputs
//   node scripts/db.mjs report                             status/kind/producer rollups
//   node scripts/db.mjs list [--status S] [--kind K] [--limit N]
//   node scripts/db.mjs approve <target> --evidence PATH [--by NAME] [--note ...]
//   node scripts/db.mjs review  <target> [--by NAME] [--note ...]
//   node scripts/db.mjs reject  <target> [--by NAME] [--note ...]
//   node scripts/db.mjs set-status <target> <status> [--by NAME] [--note ...]
//   node scripts/db.mjs record-conversion <target> <source.bbmodel> [--codec java_block]
//
// Workflow status: missing -> synthesized -> published -> reviewed -> approved
//                  (| rejected).  'converted' marks a Blockbench-sourced target.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, repoRoot } from './config.mjs';
import { evaluateQuality } from './quality-gate.mjs';
import { containedPath, sha256 } from './asset-files.mjs';

const DB_PATH = join(repoRoot, 'db', 'asset-index.db');
const REVIEWS = join(repoRoot, 'db', 'reviews.json');
const VISUAL_FEEDBACK = join(repoRoot, 'db', 'visual-feedback.json');
const POLICIES = join(repoRoot, 'db', 'policies.json');
const CONVERSIONS = join(repoRoot, 'db', 'conversions.json');
const now = () => new Date().toISOString();
const readJson = (p, d) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return d; } };
const sha256File = (p) => (existsSync(p) ? createHash('sha256').update(readFileSync(p)).digest('hex') : null);
mkdirSync(join(repoRoot, 'db'), { recursive: true });

const SCHEMA = `
CREATE TABLE IF NOT EXISTS assets (
  target TEXT PRIMARY KEY, namespace TEXT, kind TEXT, category TEXT, name TEXT,
  family TEXT, strategy TEXT, disposition TEXT,
  status TEXT NOT NULL DEFAULT 'missing',
  producer TEXT, recipe TEXT, format TEXT,
  source TEXT, source_sha256 TEXT, target_sha256 TEXT,
  reviewer TEXT, reviewed_at TEXT, note TEXT,
  queue_fingerprint TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS conversions (
  target TEXT PRIMARY KEY, source TEXT NOT NULL, codec TEXT, source_format TEXT,
  source_sha256 TEXT, target_sha256 TEXT, converted_at TEXT
);
CREATE TABLE IF NOT EXISTS status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT, status TEXT, actor TEXT, note TEXT, at TEXT
);
CREATE TABLE IF NOT EXISTS visual_feedback (
  id TEXT NOT NULL, target TEXT NOT NULL, state TEXT NOT NULL, severity TEXT NOT NULL,
  recipe TEXT, issues TEXT, note TEXT, image_sha256 TEXT, content_fingerprint TEXT,
  updated_at TEXT, PRIMARY KEY (id, target)
);
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
CREATE INDEX IF NOT EXISTS idx_assets_kind ON assets(kind);
CREATE INDEX IF NOT EXISTS idx_visual_feedback_state ON visual_feedback(state);
`;

function open() { const db = new DatabaseSync(DB_PATH); db.exec('PRAGMA journal_mode=WAL;'); db.exec(SCHEMA); return db; }

function parseTarget(target) {
	const p = target.split('/');
	const namespace = p[1] || 'minecraft';
	const kind = p[2] || '';
	const rest = p.slice(3);
	const category = rest.length > 1 ? rest[0] : '';
	const name = rest.join('/').replace(/\.(json|png)$/, '');
	const ext = target.endsWith('.png') ? 'png' : 'json';
	const format = ext === 'png' ? 'png' : kind === 'models' ? 'mc_model_json' : kind === 'blockstates' ? 'mc_blockstate' : 'json';
	return { namespace, kind, category, name, format };
}

function cmdIndex() {
	const db = open();
	db.exec('BEGIN'); // batch the full rebuild into one transaction (perf + atomicity)
	db.exec('DELETE FROM assets; DELETE FROM conversions; DELETE FROM visual_feedback;');
	const fp = readJson(join(repoRoot, 'work', 'queue.json'), {}).fingerprint || null;
	const upsert = db.prepare(`INSERT INTO assets (target,namespace,kind,category,name,family,strategy,disposition,status,producer,recipe,format,source,source_sha256,target_sha256,queue_fingerprint,updated_at)
		VALUES (@target,@namespace,@kind,@category,@name,@family,@strategy,@disposition,@status,@producer,@recipe,@format,@source,@source_sha256,@target_sha256,@queue_fingerprint,@updated_at)
		ON CONFLICT(target) DO UPDATE SET family=COALESCE(excluded.family,family), strategy=COALESCE(excluded.strategy,strategy),
		  disposition=COALESCE(excluded.disposition,disposition), status=excluded.status, producer=COALESCE(excluded.producer,producer),
		  recipe=COALESCE(excluded.recipe,recipe), format=COALESCE(excluded.format,format), source=COALESCE(excluded.source,source),
		  source_sha256=COALESCE(excluded.source_sha256,source_sha256), target_sha256=COALESCE(excluded.target_sha256,target_sha256), updated_at=excluded.updated_at`);
	const row = (o) => ({ target: o.target, namespace: null, kind: null, category: null, name: null, family: null, strategy: null, disposition: null, status: 'missing', producer: null, recipe: null, format: null, source: null, source_sha256: null, target_sha256: null, queue_fingerprint: fp, updated_at: now(), ...o });

	// 1. queue demand
	const queue = readJson(join(repoRoot, 'work', 'queue.json'), { entries: [] });
	for (const e of queue.entries || []) upsert.run(row({ target: e.target, ...parseTarget(e.target), family: e.detail || null, disposition: e.disposition, status: e.disposition === 'resolved' ? 'resolved' : 'missing' }));
	// 2. selection plan strategy
	const plan = readJson(join(repoRoot, 'work', 'selection-plan.json'), { entries: [] });
	for (const e of plan.entries || []) upsert.run(row({ target: e.target, ...parseTarget(e.target), family: e.detail || null, strategy: e.strategy }));
	// 3. what we produced (published pack)
	const prov = readJson(join(loadConfig().outDir, 'provenance.json'), { targets: [] });
	for (const t of prov.targets || []) upsert.run(row({ target: t.target, ...parseTarget(t.target), producer: t.producer, recipe: t.recipe, target_sha256: t.sha256, status: 'published' }));
	// 4. conversion lineage (Blockbench source -> target)
	const convRows = readJson(CONVERSIONS, []);
	const insConv = db.prepare(`INSERT INTO conversions (target,source,codec,source_format,source_sha256,target_sha256,converted_at)
		VALUES (?,?,?,?,?,?,?) ON CONFLICT(target) DO UPDATE SET source=excluded.source, codec=excluded.codec, source_sha256=excluded.source_sha256, target_sha256=excluded.target_sha256, converted_at=excluded.converted_at`);
	for (const c of convRows) {
		insConv.run(c.target, c.source, c.codec || 'java_block', c.source_format || 'java_block', c.source_sha256 || null, c.target_sha256 || null, c.converted_at || null);
		db.prepare('UPDATE assets SET source=?, source_sha256=?, producer=?, recipe=?, format=?, status=?, updated_at=? WHERE target=?')
			.run(c.source, c.source_sha256 || null, 'blockbench', c.codec || 'java_block', 'mc_model_json', 'published', now(), c.target);
	}
	// 5. human review decisions (durable) override status
	const reviews = readJson(REVIEWS, {});
	const histIns = db.prepare('INSERT INTO status_history (target,status,actor,note,at) VALUES (?,?,?,?,?)');
	for (const [target, r] of Object.entries(reviews)) {
		const res = db.prepare('UPDATE assets SET status=?, reviewer=?, reviewed_at=?, note=?, updated_at=? WHERE target=?').run(r.status, r.by || null, r.at || null, r.note || null, now(), target);
		if (res.changes) histIns.run(target, r.status, r.by || null, r.note || null, r.at || now());
	}
	// 6. in-world Minosoft visual feedback remains independent of approval state.
	// Open and candidate records hold the release gate until a consumer recapture
	// verifies the adjusted bytes (or the feedback is explicitly dismissed).
	const visualFeedback = readJson(VISUAL_FEEDBACK, { entries: [] });
	const insFeedback = db.prepare(`INSERT INTO visual_feedback
		(id,target,state,severity,recipe,issues,note,image_sha256,content_fingerprint,updated_at)
		VALUES (?,?,?,?,?,?,?,?,?,?)`);
	for (const feedback of visualFeedback.entries || []) for (const target of feedback.targets || []) {
		insFeedback.run(
			feedback.id, target.target, feedback.state, feedback.severity, target.recipe || null,
			JSON.stringify(feedback.feedback?.issues || []), feedback.feedback?.note || null,
			feedback.source?.imageSha256 || null, feedback.source?.contentFingerprint || null,
			feedback.history?.at(-1)?.at || feedback.feedback?.at || now()
		);
	}
	// Legacy policy support affects index display only. The current policy disables
	// automatic approvals; the release gate never accepts a policy review.
	const policies = readJson(POLICIES, {});
	const auto = policies.autoApprove || {};
	if (auto.generated) {
		const reviewed = new Set(Object.keys(reviews));
		const upd = db.prepare("UPDATE assets SET status='approved', reviewer='policy', reviewed_at=?, note='auto-approved: deterministic generated asset', updated_at=? WHERE target=?");
		let approved = 0;
		for (const row of db.prepare("SELECT target FROM assets WHERE status='published' AND source IS NULL").all()) {
			if (reviewed.has(row.target)) continue;
			upd.run(now(), now(), row.target);
			histIns.run(row.target, 'approved', 'policy', 'auto-approved: generated', now());
			approved++;
		}
		if (approved) console.log(`policy auto-approved ${approved} generated asset(s); authored assets await human review`);
	}
	db.exec('COMMIT');
	const total = db.prepare('SELECT COUNT(*) c FROM assets').get().c;
	console.log(`indexed ${total} assets (fingerprint ${String(fp).slice(0, 12)}…), ${convRows.length} conversion(s), ${Object.keys(reviews).length} review(s), ${(visualFeedback.entries || []).length} visual feedback record(s)`);
	db.close();
}

/** Release uses current asset/review bytes; the SQLite index is only a report. */
function cmdGate() {
	const result = evaluateQuality({outDir:loadConfig().outDir, repoRoot});
	const counts = {};
	for (const issue of result.issues) counts[issue.code] = (counts[issue.code] || 0) + 1;
	console.log(`Quality gate: ${result.open ? 'OPEN' : 'HELD'} (${result.assets.length} assets)`);
	for (const [code, count] of Object.entries(counts)) console.log(`  ${code}: ${count}`);
	process.exitCode = result.open ? 0 : 1;
}

function cmdReport() {
	const db = open();
	const table = (label, sql) => { console.log(`\n${label}:`); for (const r of db.prepare(sql).all()) console.log(`  ${String(r.k ?? '(none)').padEnd(16)} ${r.c}`); };
	console.log(`total assets: ${db.prepare('SELECT COUNT(*) c FROM assets').get().c}`);
	table('by status', 'SELECT status k, COUNT(*) c FROM assets GROUP BY status ORDER BY c DESC');
	table('by kind', 'SELECT kind k, COUNT(*) c FROM assets GROUP BY kind ORDER BY c DESC');
	table('by producer', 'SELECT producer k, COUNT(*) c FROM assets WHERE producer IS NOT NULL GROUP BY producer ORDER BY c DESC');
	table('visual feedback by state', 'SELECT state k, COUNT(DISTINCT id) c FROM visual_feedback GROUP BY state ORDER BY c DESC');
	console.log(`\nconversions (blockbench source -> target): ${db.prepare('SELECT COUNT(*) c FROM conversions').get().c}`);
	db.close();
}

function cmdList(args) {
	const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
	const where = [], params = [];
	if (opt('--status')) { where.push('status=?'); params.push(opt('--status')); }
	if (opt('--kind')) { where.push('kind=?'); params.push(opt('--kind')); }
	const limit = Number(opt('--limit') || 40);
	const db = open();
	const sql = `SELECT target,status,producer,recipe,source FROM assets ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY target LIMIT ${limit}`;
	for (const r of db.prepare(sql).all(...params)) console.log(`  ${r.status.padEnd(11)} ${(r.producer || '-').padEnd(12)} ${r.target}${r.source ? '  <= ' + r.source : ''}`);
	db.close();
}

function setStatus(target, status, args) {
	const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
	const by = opt('--by') || process.env.USER || 'unknown';
	const note = opt('--note') || null;
	const at = now();
	// durable: reviews.json
	const reviews = readJson(REVIEWS, {});
	const record = { status, by, at, note };
	if (status === 'approved') {
		const evidencePath = opt('--evidence');
		if (!evidencePath) throw new Error('Approval requires --evidence PATH to the reviewed preview or capture manifest.');
		record.sha256 = sha256(readFileSync(containedPath(loadConfig().outDir, target)));
		record.evidence = [{path:evidencePath, sha256:sha256(readFileSync(resolve(repoRoot, evidencePath)))}];
	}
	reviews[target] = record;
	writeFileSync(REVIEWS, JSON.stringify(reviews, null, 2) + '\n');
	// live: DB
	const db = open();
	const res = db.prepare('UPDATE assets SET status=?, reviewer=?, reviewed_at=?, note=?, updated_at=? WHERE target=?').run(status, by, at, note, now(), target);
	db.prepare('INSERT INTO status_history (target,status,actor,note,at) VALUES (?,?,?,?,?)').run(target, status, by, note, at);
	db.close();
	console.log(`${res.changes ? 'set' : 'recorded (asset not yet indexed)'} ${target} -> ${status} by ${by}`);
}

function cmdRecordConversion(args) {
	const [target, source] = args;
	const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
	if (!target || !source) { console.error('usage: record-conversion <target> <source.bbmodel> [--codec java_block]'); process.exit(2); }
	const codec = opt('--codec') || 'java_block';
	const outTarget = join(loadConfig().outDir, target);
	const rec = { target, source, codec, source_format: opt('--source-format') || codec, source_sha256: sha256File(join(repoRoot, source)), target_sha256: sha256File(outTarget), converted_at: now() };
	const convs = readJson(CONVERSIONS, []).filter((c) => c.target !== target);
	convs.push(rec);
	writeFileSync(CONVERSIONS, JSON.stringify(convs, null, 2) + '\n');
	console.log(`recorded conversion: ${source} --${codec}--> ${target}`);
}

export function syncIndexedTargets(lineageUpdates = {}, { outDir = loadConfig().outDir, root = repoRoot } = {}) {
	const entries = Object.entries(lineageUpdates || {});
	if (!entries.length) return { synced: 0 };
	const dbDir = join(root, 'db');
	mkdirSync(dbDir, { recursive: true });
	const db = new DatabaseSync(join(dbDir, 'asset-index.db'));
	db.exec('PRAGMA journal_mode=WAL;');
	db.exec(SCHEMA);
	try {
		const fp = readJson(join(root, 'work', 'queue.json'), {}).fingerprint || null;
		const reviews = readJson(join(dbDir, 'reviews.json'), {});
		const upsert = db.prepare(`INSERT INTO assets (target,namespace,kind,category,name,status,producer,recipe,format,source,source_sha256,target_sha256,queue_fingerprint,updated_at)
			VALUES (@target,@namespace,@kind,@category,@name,@status,@producer,@recipe,@format,@source,@source_sha256,@target_sha256,@queue_fingerprint,@updated_at)
			ON CONFLICT(target) DO UPDATE SET
			  status=excluded.status, producer=excluded.producer, recipe=excluded.recipe, format=excluded.format,
			  source=COALESCE(excluded.source,source), source_sha256=COALESCE(excluded.source_sha256,source_sha256),
			  target_sha256=excluded.target_sha256, updated_at=excluded.updated_at`);
		db.exec('BEGIN');
		let synced = 0;
		for (const [target, meta] of entries) {
			const abs = containedPath(outDir, target);
			if (!existsSync(abs)) continue;
			const targetSha = sha256(readFileSync(abs));
			const rev = reviews[target];
			// Preserve human approval ONLY if the byte SHA-256 still matches the approved digest
			const status = rev && rev.status === 'approved' && rev.sha256 === targetSha
				? 'approved'
				: 'published';
			upsert.run({
				target,
				...parseTarget(target),
				status,
				producer: meta.producer || 'retained-source',
				recipe: meta.recipe || null,
				source: meta.source || null,
				source_sha256: meta.source_sha256 || null,
				target_sha256: targetSha,
				queue_fingerprint: fp,
				updated_at: now()
			});
			synced++;
		}
		db.exec('COMMIT');
		return { synced };
	} catch (err) {
		try { db.exec('ROLLBACK'); } catch {}
		throw err;
	} finally {
		db.close();
	}
}

export function rebuildAssetIndex() {
	cmdIndex();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const [cmd, ...rest] = process.argv.slice(2);
	switch (cmd) {
		case 'index': cmdIndex(); break;
		case 'report': cmdReport(); break;
		case 'list': cmdList(rest); break;
		case 'approve': setStatus(rest[0], 'approved', rest); break;
		case 'review': setStatus(rest[0], 'reviewed', rest); break;
		case 'reject': setStatus(rest[0], 'rejected', rest); break;
		case 'set-status': setStatus(rest[0], rest[1], rest.slice(2)); break;
		case 'record-conversion': cmdRecordConversion(rest); break;
		case 'gate': cmdGate(); break;
		default: console.error('commands: index | report | list | approve | review | reject | set-status | record-conversion | gate'); process.exit(2);
	}
}
