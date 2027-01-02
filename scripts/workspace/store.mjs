// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, mkdirSync, readdirSync, existsSync, realpathSync} from 'node:fs';
import {join, dirname, relative} from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {sha256, containedPath} from '../asset-files.mjs';
import {validateWorkspaceFamily, capabilities} from './families.mjs';

export const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
export const DIRECTIVE_SCOPES = ['asset', 'package', 'worldgen', 'stack-target'];
export const DIRECTIVE_ROLES = ['generation', 'testing', 'worldgen', 'integration', 'audit'];
export const DIRECTIVE_PRIORITIES = ['high', 'normal', 'low'];
export const DIRECTIVE_STATUSES = ['open', 'claimed', 'candidate-ready', 'verified', 'dismissed'];
export const DIRECTIVE_FINDINGS = [
    'missing-replacement', 'visual-defect', 'dependency-conflict',
    'worldgen-balance', 'budget-exceeded', 'minosoft-test-needed', 'style-guidance',
    'behavior-defect', 'text-defect', 'player-idea'
];
// One queue for people, agents and the game. An item is a task and a thread; it is never evidence.
export const WORK_SOURCES = ['workspace', 'game'];
export const CLAIM_LEASE_MINUTES = 120;
export const MESSAGE_LIMIT = 2000;
const MESSAGES_PER_ITEM = 500;
// What a player can see: a block, an item, an entity or a whole mod.
const playerSubject = /^(?:[a-z0-9_.-]{1,64}:[a-z0-9_.\/-]{1,128}|[a-z0-9_.-]{1,64}:\*)$/;
function focusOf(input) {
    if (input === null || input === '') return null;
    requireValue(input && typeof input === 'object', 'Invalid focus');
    const text = String(input.text ?? '').trim(), until = new Date(input.until);
    const subjects = [].concat(input.subjects ?? []).map(value => String(value).trim()).filter(Boolean);
    requireValue(text.length <= 200, 'Focus text exceeds 200 characters');
    requireValue(!Number.isNaN(until.getTime()), 'Focus needs an end date');
    requireValue(subjects.length >= 1 && subjects.length <= 16 && subjects.every(value => playerSubject.test(value)), 'Focus needs 1–16 subjects such as forge_machinery:alloy_smelter or forge_reactors:*');
    return {text, until: until.toISOString(), subjects};
}
const directiveIdPattern = /^[a-z][a-z0-9_.-]{0,79}$/;
const jsonBytes = value => Buffer.from(JSON.stringify(value));
function requireValue(condition, message) { if (!condition) throw new Error(message); }

// This first revision lane accepts self-contained projects only. It never reads
// texture paths from an uploaded project or silently loses external dependencies.
export function inspectSource(bytes, codec) {
    requireValue(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= MAX_SOURCE_BYTES, 'Source must be 1 byte–8 MiB');
    const model = JSON.parse(bytes.toString('utf8'));
    requireValue(model?.meta?.model_format === codec && Array.isArray(model.elements) && Array.isArray(model.textures), 'Invalid Blockbench source or family codec');
    const dependencies = model.textures.map(texture => {
        const encoded = texture.source?.match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/)?.[1];
        requireValue(encoded, 'Textures must be embedded PNGs; external dependencies are not supported yet');
        const data = Buffer.from(encoded, 'base64');
        requireValue(data.toString('base64') === encoded && data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')), 'Invalid embedded PNG');
        return {uuid: texture.uuid ?? null, name: texture.name ?? null, sha256: sha256(data), bytes: data.length, storage: 'embedded'};
    });
    return {sha256: sha256(bytes), bytes: bytes.length, dependencies};
}

function localFile(root, target) {
    const path = containedPath(root, target);
    const rel = relative(realpathSync(root), realpathSync(path));
    requireValue(rel && !rel.startsWith('../') && rel !== '..', 'File escapes its root');
    return path;
}

export class WorkspaceStore {
    constructor({repoRoot, path = join(repoRoot, '.forge-workspace/workspace.sqlite')}) {
        this.repoRoot = repoRoot;
        mkdirSync(dirname(path), {recursive: true});
        this.db = new DatabaseSync(path);
        this.db.exec(`
            PRAGMA foreign_keys = ON;
            PRAGMA busy_timeout = 5000;
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = FULL;
            CREATE TABLE IF NOT EXISTS revisions (
                id TEXT PRIMARY KEY, family_id TEXT NOT NULL,
                parent_id TEXT REFERENCES revisions(id), record TEXT NOT NULL,
                source BLOB NOT NULL, family BLOB NOT NULL, provenance BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS families (id TEXT PRIMARY KEY, head TEXT NOT NULL REFERENCES revisions(id));
            CREATE TABLE IF NOT EXISTS saves (
                family_id TEXT NOT NULL REFERENCES families(id), request_id TEXT NOT NULL,
                input_hash TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY (family_id, request_id)
            );
            CREATE TABLE IF NOT EXISTS animation_reviews (
                id TEXT PRIMARY KEY, family_id TEXT NOT NULL REFERENCES families(id),
                revision TEXT NOT NULL REFERENCES revisions(id), record TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS animation_review_files (
                review TEXT NOT NULL REFERENCES animation_reviews(id), path TEXT NOT NULL,
                bytes BLOB NOT NULL, PRIMARY KEY (review, path)
            );
            CREATE TABLE IF NOT EXISTS agent_directives (
                id TEXT PRIMARY KEY, pack TEXT NOT NULL, scope TEXT NOT NULL, target TEXT NOT NULL,
                agent_role TEXT NOT NULL, priority TEXT NOT NULL, status TEXT NOT NULL, finding TEXT NOT NULL,
                version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, record TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS agent_directive_events (
                event_id INTEGER PRIMARY KEY AUTOINCREMENT, directive_id TEXT NOT NULL REFERENCES agent_directives(id),
                version INTEGER NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL, record TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_directives_status ON agent_directives(status, priority, updated_at DESC);
            CREATE INDEX IF NOT EXISTS idx_directives_pack ON agent_directives(pack, status);
            CREATE TABLE IF NOT EXISTS workspace_jobs (id TEXT PRIMARY KEY, record TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS cohort_decisions (
                cohort_id TEXT NOT NULL,
                entry_id TEXT NOT NULL,
                snapshot TEXT NOT NULL,
                status TEXT NOT NULL,
                rating INTEGER,
                note TEXT NOT NULL,
                author TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                version INTEGER NOT NULL,
                PRIMARY KEY (cohort_id, entry_id)
            );
            CREATE INDEX IF NOT EXISTS idx_cohort_decisions_cohort ON cohort_decisions(cohort_id, status);
            CREATE TRIGGER IF NOT EXISTS directive_events_no_update BEFORE UPDATE ON agent_directive_events
                BEGIN SELECT RAISE(ABORT, 'Directive history is immutable'); END;
            CREATE TRIGGER IF NOT EXISTS directive_events_no_delete BEFORE DELETE ON agent_directive_events
                BEGIN SELECT RAISE(ABORT, 'Directive history is immutable'); END;
            CREATE TRIGGER IF NOT EXISTS revisions_no_update BEFORE UPDATE ON revisions
                BEGIN SELECT RAISE(ABORT, 'Source revisions are immutable'); END;
            CREATE TRIGGER IF NOT EXISTS revisions_no_delete BEFORE DELETE ON revisions
                BEGIN SELECT RAISE(ABORT, 'Source revisions are immutable'); END;
        `);
        for (const table of ['animation_reviews', 'animation_review_files']) {
            for (const operation of ['UPDATE', 'DELETE']) this.db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation.toLowerCase()} BEFORE ${operation} ON ${table} BEGIN SELECT RAISE(ABORT, 'Animation reviews are immutable'); END;`);
        }
    }
    close() { this.db.close(); }
    transaction(run) {
        this.db.exec('BEGIN IMMEDIATE');
        try { const result = run(); this.db.exec('COMMIT'); return result; }
        catch (error) { this.db.exec('ROLLBACK'); throw error; }
    }
    head(id) {
        const row = this.db.prepare('SELECT head FROM families WHERE id = ?').get(id);
        requireValue(row, 'Unknown family');
        return row.head;
    }
    revision(familyId, id) {
        const row = this.db.prepare('SELECT * FROM revisions WHERE family_id = ? AND id = ?').get(familyId, id);
        requireValue(row, 'Unknown source revision for family');
        const record = JSON.parse(row.record);
        for (const [key, expected] of [['source', record.source.sha256], ['family', record.familySha256], ['provenance', record.provenanceSha256]]) {
            requireValue(sha256(row[key]) === expected, `Stored ${key} hash mismatch`);
        }
        const {id: recordId, ...identity} = record;
        requireValue(recordId === id && sha256(jsonBytes(identity)) === id, 'Revision identity mismatch');
        return {record, source: Buffer.from(row.source), family: JSON.parse(Buffer.from(row.family).toString()),
            familyBytes: Buffer.from(row.family), provenance: Buffer.from(row.provenance)};
    }
    insert({familyId, parent, source, familyBytes, provenance, author, baseCommit, checkoutSourceSha256, requestId}) {
        const family = JSON.parse(familyBytes);
        const identity = {schema: 1, familyId, parent, source: inspectSource(source, family.codec),
            familySha256: sha256(familyBytes), provenanceSha256: sha256(provenance), author,
            baseCommit, checkoutSourceSha256, createdAt: new Date().toISOString(), requestId};
        const id = sha256(jsonBytes(identity)), record = {id, ...identity};
        this.db.prepare('INSERT INTO revisions VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(id, familyId, parent, JSON.stringify(record), source, familyBytes, provenance);
        return record;
    }
    initialize({author,baseCommit=execFileSync('git', ['rev-parse', 'HEAD'], {cwd: this.repoRoot, encoding: 'utf8'}).trim()}) {
        requireValue(typeof author === 'string' && author.trim() && author.length <= 200, 'A local author name is required');
        const paths = ['items', 'entities'].flatMap(kind => {
            const root = join(this.repoRoot, 'producers/blockbench', kind);
            return existsSync(root) ? readdirSync(root, {withFileTypes: true}).filter(d => d.isDirectory())
                .map(d => join('producers/blockbench', kind, d.name, 'family.json')).filter(p => existsSync(join(this.repoRoot, p))) : [];
        }).sort();
        requireValue(/^[0-9a-f]{40,64}$/.test(baseCommit),'Invalid source revision');
        return this.transaction(() => paths.map(path => {
            const familyBytes = readFileSync(localFile(this.repoRoot, path)), family = JSON.parse(familyBytes);
            validateWorkspaceFamily(family);
            if (this.db.prepare('SELECT id FROM families WHERE id = ?').get(family.id)) return {family: family.id, status: 'existing', head: this.head(family.id)};
            const source = readFileSync(localFile(this.repoRoot, family.source));
            const provenance = readFileSync(localFile(this.repoRoot, join(dirname(family.source), 'source-provenance.json')));
            JSON.parse(provenance);
            const record = this.insert({familyId: family.id, parent: null, source, familyBytes, provenance,
                author: author.trim(), baseCommit, checkoutSourceSha256: sha256(source), requestId: randomUUID()});
            this.db.prepare('INSERT INTO families VALUES (?, ?)').run(family.id, record.id);
            return {family: family.id, status: 'imported', head: record.id};
        }));
    }
    save({familyId, expectedRevision, source, author, requestId}) {
        requireValue(typeof author === 'string' && author.trim() && author.length <= 200, 'A local author name is required');
        requireValue(typeof requestId === 'string' && /^[A-Za-z0-9-]{16,100}$/.test(requestId), 'A stable request ID is required');
        requireValue(Buffer.isBuffer(source) && source.length <= MAX_SOURCE_BYTES, 'Source exceeds 8 MiB');
        const inputHash = sha256(jsonBytes([expectedRevision, sha256(source), author.trim()]));
        return this.transaction(() => {
            const head = this.head(familyId);
            const previous = this.db.prepare('SELECT * FROM saves WHERE family_id = ? AND request_id = ?').get(familyId, requestId);
            if (previous) {
                requireValue(previous.input_hash === inputHash, 'Request ID was already used for different content');
                return JSON.parse(previous.result);
            }
            const base = this.revision(familyId, expectedRevision);
            const record = this.insert({familyId, parent: expectedRevision, source, familyBytes: base.familyBytes,
                provenance: base.provenance, author: author.trim(), baseCommit: base.record.baseCommit,
                checkoutSourceSha256: base.record.checkoutSourceSha256, requestId});
            const status = head === expectedRevision ? 'saved' : 'conflict';
            if (status === 'saved') this.db.prepare('UPDATE families SET head = ? WHERE id = ?').run(record.id, familyId);
            const result = {status, revision: record.id, head: status === 'saved' ? record.id : head};
            this.db.prepare('INSERT INTO saves VALUES (?, ?, ?, ?)').run(familyId, requestId, inputHash, JSON.stringify(result));
            return result;
        });
    }
    candidate(family, record) {
        if (!capabilities(family).candidateExport) return {status: 'unsupported'};
        const root = join(this.repoRoot, 'work/item-families', family.id);
        if (!existsSync(join(root, 'latest.json'))) return {status: 'none'};
        try {
            const latest = JSON.parse(readFileSync(localFile(root, 'latest.json')));
            requireValue(latest.family === family.id, 'Candidate family mismatch');
            const pack = localFile(join(root, 'exports'), relative(join(root, 'exports'), latest.pack));
            const provenance = JSON.parse(readFileSync(localFile(pack, 'provenance.json')));
            requireValue(provenance.family === family.id && provenance.sourceSha256 === latest.sourceSha256, 'Candidate provenance mismatch');
            const expected = family.members.flatMap(m => [m.target, m.texture]);
            requireValue(Array.isArray(provenance.targets) && provenance.targets.length === expected.length &&
                new Set(provenance.targets.map(t => t.target)).size === expected.length, 'Incomplete candidate manifest');
            for (const target of provenance.targets) {
                requireValue(expected.includes(target.target), 'Unexpected candidate target');
                requireValue(sha256(readFileSync(localFile(pack, target.target))) === target.sha256, 'Candidate file hash mismatch');
            }
            return {status: provenance.sourceSha256 === record.source.sha256 && provenance.familySha256 === record.familySha256 ? 'current' : 'stale',
                sourceSha256: provenance.sourceSha256, fingerprint: sha256(readFileSync(localFile(pack, 'provenance.json'))),
                path: relative(this.repoRoot, pack), models: family.members.length};
        } catch (error) { return {status: 'unavailable', issue: error.message}; }
    }
    recordAnimationReview(record, files) {
        const {id, ...manifest} = record, saved = this.revision(record.familyId, record.revision);
        requireValue(capabilities(saved.family).animationReview && record.kind === 'blockbench-animation-review' &&
            sha256(jsonBytes(manifest)) === id, 'Invalid animation review identity');
        requireValue(record.sourceSha256 === saved.record.source.sha256 && record.familySha256 === saved.record.familySha256 &&
            record.provenanceSha256 === saved.record.provenanceSha256, 'Animation review source mismatch');
        for (const [path, bytes] of [['source.bbmodel', saved.source], ['family.json', saved.familyBytes], ['provenance.json', saved.provenance]]) {
            requireValue(files.get(path)?.equals(bytes), 'Animation review must retain exact source inputs');
        }
        requireValue(Array.isArray(record.files) && new Set(record.files.map(f => f.path)).size === files.size && record.files.length === files.size, 'Invalid animation review files');
        for (const file of record.files) requireValue(/^[a-zA-Z0-9_.-]+$/.test(file.path) && Buffer.isBuffer(files.get(file.path)) &&
            files.get(file.path).length === file.bytes && sha256(files.get(file.path)) === file.sha256, 'Animation review file hash mismatch');
        return this.transaction(() => {
            if (this.db.prepare('SELECT id FROM animation_reviews WHERE id = ?').get(id)) {
                this.animationReview(id);
                for (const file of record.files) this.animationReviewFile(id, file.path);
                return id;
            }
            this.db.prepare('INSERT INTO animation_reviews VALUES (?, ?, ?, ?)').run(id, record.familyId, record.revision, JSON.stringify(record));
            const insert = this.db.prepare('INSERT INTO animation_review_files VALUES (?, ?, ?)');
            for (const [path, bytes] of files) insert.run(id, path, bytes);
            return id;
        });
    }
    animationReview(id) {
        const row = this.db.prepare('SELECT record FROM animation_reviews WHERE id = ?').get(id);
        requireValue(row, 'Unknown animation review');
        const record = JSON.parse(row.record), {id: recordId, ...manifest} = record;
        requireValue(recordId === id && sha256(jsonBytes(manifest)) === id, 'Animation review identity mismatch');
        this.revision(record.familyId, record.revision);
        return record;
    }
    animationReviewFile(id, path) {
        const record = this.animationReview(id), file = record.files.find(f => f.path === path);
        requireValue(file, 'Unknown animation review file');
        const bytes = this.db.prepare('SELECT bytes FROM animation_review_files WHERE review = ? AND path = ?').get(id, path)?.bytes;
        requireValue(bytes && bytes.length === file.bytes && sha256(bytes) === file.sha256, 'Animation review file hash mismatch');
        return Buffer.from(bytes);
    }
    catalog() {
        return this.db.prepare('SELECT * FROM families ORDER BY id').all().map(row => {
            const {record, family} = this.revision(row.id, row.head);
            let checkoutMatchesHead = false;
            try { checkoutMatchesHead = sha256(readFileSync(localFile(this.repoRoot, family.source))) === record.source.sha256; } catch {}
            const history = this.db.prepare('SELECT record FROM revisions WHERE family_id = ? ORDER BY rowid DESC').all(row.id).map(r => JSON.parse(r.record));
            const conflicts = this.db.prepare('SELECT result FROM saves WHERE family_id = ?').all(row.id)
                .map(r => JSON.parse(r.result)).filter(r => r.status === 'conflict').map(r => r.revision);
            const latest = this.db.prepare('SELECT id FROM animation_reviews WHERE family_id = ? ORDER BY rowid DESC LIMIT 1').get(row.id);
            const preview = latest && this.animationReview(latest.id);
            return {id: row.id, kind: family.kind || 'items', capabilities: capabilities(family), title: family.title, description: family.approach, members: family.members.map(m => m.id),
                animationReview: preview ? {id: preview.id, revision: preview.revision, status: preview.revision === row.head ? 'current' : 'stale'} : null,
                sourcePath: family.source, head: record, history, conflicts, checkoutMatchesHead, candidate: this.candidate(family, record)};
        });
    }
    createDirective(input, actorName) {
        requireValue(typeof actorName === 'string' && actorName.trim() && actorName.length <= 200, 'An author or reviewer identity is required');
        const pack = String(input?.pack ?? '').trim();
        const scope = String(input?.scope ?? 'asset').trim();
        const target = String(input?.target ?? '').trim();
        const agentRole = String(input?.agentRole ?? 'generation').trim();
        const priority = String(input?.priority ?? 'normal').trim();
        const finding = String(input?.finding ?? 'visual-defect').trim();
        const note = String(input?.note ?? '').trim();
        const fingerprint = input?.fingerprint ? String(input.fingerprint).trim() : null;
        const returnUrl = input?.returnUrl ? String(input.returnUrl).trim() : null;
        const stack = input?.stack ? String(input.stack).trim() : null;
        const source = String(input?.source ?? 'workspace'), title = String(input?.title ?? '').trim();
        const subject = input?.subject ? String(input.subject).trim() : null;
        requireValue(WORK_SOURCES.includes(source), 'Invalid work source');
        requireValue(title.length <= 60, 'Title exceeds 60 characters');
        requireValue(!subject || playerSubject.test(subject), 'Invalid subject');
        requireValue(directiveIdPattern.test(pack), 'Invalid directive pack id');
        requireValue(DIRECTIVE_SCOPES.includes(scope), 'Invalid directive scope');
        requireValue(target.length >= 1 && target.length <= 512 && !target.includes('..') && !target.includes('\\'), 'Invalid directive target');
        requireValue(DIRECTIVE_ROLES.includes(agentRole), 'Invalid directive agent role');
        requireValue(DIRECTIVE_PRIORITIES.includes(priority), 'Invalid directive priority');
        requireValue(DIRECTIVE_FINDINGS.includes(finding), 'Invalid directive finding');
        requireValue(note.length >= 1 && note.length <= 4000, 'Directive note must be 1–4000 characters');
        requireValue(!fingerprint || /^[a-f0-9]{12,64}$/.test(fingerprint), 'Invalid directive fingerprint');
        requireValue(!returnUrl || (returnUrl.length <= 512 && /^\/(assets|journey|paint|reviews\/[a-z0-9-]+\.html)?(#.*|\?.*)?$/.test(returnUrl)), 'Invalid workspace returnUrl');
        requireValue(!stack || directiveIdPattern.test(stack), 'Invalid directive stack id');
        const now = new Date().toISOString();
        const id = 'dir-' + randomUUID().slice(0, 12);
        const record = {
            schema: 1, id, pack, scope, target, agentRole, priority, status: 'open', finding, note,
            fingerprint, returnUrl, stack, author: actorName.trim(), assignee: null,
            resolutionNote: '', version: 1, createdAt: now, updatedAt: now,
            authority: 'task-orchestration-only',
            source, title, subject, focus: input?.focus ? focusOf(input.focus) : null, answer: '', messages: 0
        };
        return this.transaction(() => {
            this.db.prepare('INSERT INTO agent_directives VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
                .run(id, pack, scope, target, agentRole, priority, record.status, finding, 1, now, now, JSON.stringify(record));
            this.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
                .run(id, 1, record.author, now, JSON.stringify({action: 'created', ...record}));
            return record;
        });
    }
    updateDirective(input, actorName) {
        requireValue(typeof actorName === 'string' && actorName.trim() && actorName.length <= 200, 'An actor identity is required');
        const id = String(input?.id ?? '').trim();
        const expectedVersion = Number(input?.version);
        requireValue(/^dir-[a-f0-9-]{8,36}$/.test(id), 'Invalid directive id');
        requireValue(Number.isInteger(expectedVersion) && expectedVersion >= 1, 'Expected current integer version');
        return this.transaction(() => this.updateDirectiveRow(input, actorName));
    }
    updateDirectiveRow(input, actorName) {
        const id = String(input.id).trim(), expectedVersion = Number(input.version);
        {
            const row = this.db.prepare('SELECT version, record FROM agent_directives WHERE id = ?').get(id);
            requireValue(row, 'Unknown agent directive');
            requireValue(row.version === expectedVersion, `Directive version mismatch (expected ${row.version})`);
            const current = JSON.parse(row.record);
            const status = input.status !== undefined ? String(input.status).trim() : current.status;
            const priority = input.priority !== undefined ? String(input.priority).trim() : current.priority;
            const agentRole = input.agentRole !== undefined ? String(input.agentRole).trim() : current.agentRole;
            const note = input.note !== undefined ? String(input.note).trim() : current.note;
            const resolutionNote = input.resolutionNote !== undefined ? String(input.resolutionNote).trim() : current.resolutionNote;
            const title = input.title !== undefined ? String(input.title).trim() : (current.title ?? '');
            const focus = input.focus !== undefined ? focusOf(input.focus) : (current.focus ?? null);
            let assignee = input.assignee !== undefined ? (input.assignee ? String(input.assignee).trim() : null) :
                (status === 'claimed' && !current.assignee ? actorName.trim() : current.assignee);
            if (status === 'open') assignee = null;
            requireValue(title.length <= 60, 'Title exceeds 60 characters');
            requireValue(DIRECTIVE_STATUSES.includes(status), 'Invalid directive status');
            requireValue(DIRECTIVE_PRIORITIES.includes(priority), 'Invalid directive priority');
            requireValue(DIRECTIVE_ROLES.includes(agentRole), 'Invalid directive agent role');
            requireValue(note.length >= 1 && note.length <= 4000, 'Directive note must be 1–4000 characters');
            requireValue(resolutionNote.length <= 4000, 'Resolution note exceeds 4000 characters');
            requireValue(!assignee || assignee.length <= 200, 'Invalid assignee');
            if (status === 'candidate-ready' || status === 'verified') {
                requireValue(resolutionNote.length >= 1, `Provide a resolutionNote before marking directive ${status}`);
            }
            // A player is told why, so a report is not declined without a reason.
            // The answer is the only text of an item that players are told. It is written for them, on purpose.
            const answer = input.answer !== undefined ? String(input.answer).trim() : (current.answer ?? '');
            requireValue(answer.length <= 200, 'The answer for players exceeds 200 characters');
            if (status === 'dismissed' && current.source === 'game') requireValue(answer.length >= 1, 'Say why in the answer for players before declining their report');
            const now = new Date().toISOString();
            const version = current.version + 1;
            // A claim is a lease. Whoever holds it renews it by working on the item; see releaseExpiredClaims.
            const held = status === 'claimed';
            const minutes = Number(input.leaseMinutes ?? CLAIM_LEASE_MINUTES);
            requireValue(Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440, 'A claim lasts 1–1440 minutes');
            const next = {
                ...current, status, priority, agentRole, note, resolutionNote, assignee, title, focus, answer,
                // The board says only whether an agent or a person holds an item, never who.
                assigneeKind: !assignee ? null : assignee === current.assignee ? (current.assigneeKind ?? 'person')
                    : input.actorKind === 'agent' ? 'agent' : 'person',
                claimedAt: held ? (current.status === 'claimed' && current.claimedAt ? current.claimedAt : now) : null,
                leaseUntil: held ? new Date(Date.parse(now) + minutes * 60000).toISOString() : null,
                updatedBy: actorName.trim(), updatedAt: now, version
            };
            this.db.prepare(`UPDATE agent_directives SET agent_role = ?, priority = ?, status = ?, version = ?, updated_at = ?, record = ? WHERE id = ?`)
                .run(agentRole, priority, status, version, now, JSON.stringify(next), id);
            this.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
                .run(id, version, actorName.trim(), now, JSON.stringify({action: 'updated', ...next}));
            return next;
        }
    }
    // A claimed item whose holder went quiet returns to the queue, and the thread says so.
    releaseExpiredClaims(at = new Date()) {
        const now = at.toISOString();
        const rows = this.db.prepare("SELECT id, record FROM agent_directives WHERE status = 'claimed' AND json_extract(record, '$.leaseUntil') < ?").all(now);
        if (!rows.length) return [];
        return this.transaction(() => rows.map(row => {
            const current = JSON.parse(row.record), version = current.version + 1;
            const next = {...current, status: 'open', assignee: null, assigneeKind: null, claimedAt: null, leaseUntil: null,
                updatedBy: 'Content Forge', updatedAt: now, version};
            this.db.prepare('UPDATE agent_directives SET status = ?, version = ?, updated_at = ?, record = ? WHERE id = ?')
                .run('open', version, now, JSON.stringify(next), row.id);
            this.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
                .run(row.id, version, 'Content Forge', now, JSON.stringify({action: 'released', reason: 'claim-expired', previousAssignee: current.assignee, ...next}));
            return next;
        }));
    }
    // Take the first open item that fits, in one transaction, so two callers never get the same one.
    claimNextDirective({agentRole = '', pack = '', ids = null, leaseMinutes = CLAIM_LEASE_MINUTES, actorKind = 'person'} = {}, actorName) {
        this.releaseExpiredClaims();
        return this.transaction(() => {
            const rank = {high: 0, normal: 1, low: 2};
            const open = this.db.prepare("SELECT record FROM agent_directives WHERE status = 'open'").all().map(row => JSON.parse(row.record))
                .filter(d => (!agentRole || d.agentRole === agentRole) && (!pack || d.pack === pack) && (!ids || ids.has(d.id)))
                .sort((a, b) => (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
            if (!open.length) return null;
            return this.updateDirectiveRow({id: open[0].id, version: open[0].version, status: 'claimed', leaseMinutes, actorKind}, actorName);
        });
    }
    // A message in the thread of an item. It changes no status and no version, and it renews the writer's claim.
    addDirectiveMessage({id, text, actorKind = 'person', leaseMinutes = CLAIM_LEASE_MINUTES}, actorName) {
        requireValue(typeof actorName === 'string' && actorName.trim() && actorName.length <= 200, 'An actor identity is required');
        requireValue(/^dir-[a-f0-9-]{8,36}$/.test(String(id ?? '')), 'Invalid directive id');
        const body = String(text ?? '').trim();
        requireValue(body.length >= 1 && body.length <= MESSAGE_LIMIT, `A message has 1–${MESSAGE_LIMIT} characters`);
        return this.transaction(() => {
            const row = this.db.prepare('SELECT version, record FROM agent_directives WHERE id = ?').get(id);
            requireValue(row, 'Unknown agent directive');
            const current = JSON.parse(row.record), now = new Date().toISOString();
            requireValue((current.messages ?? 0) < MESSAGES_PER_ITEM, 'This thread is full. Open a new item.');
            const mine = current.status === 'claimed' && current.assignee === actorName.trim();
            const next = {...current, messages: (current.messages ?? 0) + 1, lastMessageAt: now,
                ...(mine ? {leaseUntil: new Date(Date.parse(now) + leaseMinutes * 60000).toISOString()} : {})};
            this.db.prepare('UPDATE agent_directives SET record = ? WHERE id = ?').run(JSON.stringify(next), id);
            this.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
                .run(id, current.version, actorName.trim(), now, JSON.stringify({action: 'message', by: actorKind === 'agent' ? 'agent' : 'person', text: body}));
            return {id, at: now, actor: actorName.trim(), by: actorKind === 'agent' ? 'agent' : 'person', text: body, directive: next};
        });
    }
    queryDirectives(filters = {}, all = false) {
        this.releaseExpiredClaims();
        const where = [], params = [];
        for (const [col, val] of [
            ['pack', filters.pack], ['status', filters.status], ['agent_role', filters.role || filters.agentRole],
            ['priority', filters.priority], ['scope', filters.scope], ['finding', filters.finding]
        ]) {
            if (val) { where.push(`${col} = ?`); params.push(String(val).trim()); }
        }
        if (filters.q) {
            const q = String(filters.q).trim().toLowerCase();
            if (q) {
                where.push('(instr(lower(target), ?) OR instr(lower(record), ?))');
                params.push(q, q);
            }
        }
        const limit = all ? 1000 : Math.min(200, Math.max(1, Number(filters.limit || 60)));
        const offset = all ? 0 : Math.max(0, Number(filters.offset || 0));
        requireValue(Number.isInteger(limit) && Number.isInteger(offset), 'Invalid directive paging');
        const clause = where.length ? ' WHERE ' + where.join(' AND ') : '';
        const total = this.db.prepare('SELECT count(*) AS n FROM agent_directives' + clause).get(...params).n;
        const order = ` ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'claimed' THEN 1 WHEN 'candidate-ready' THEN 2 ELSE 3 END,
            CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, updated_at DESC`;
        const rows = this.db.prepare('SELECT record FROM agent_directives' + clause + order + ' LIMIT ? OFFSET ?')
            .all(...params, limit, offset).map(r => JSON.parse(r.record));
        const byStatus = Object.fromEntries(DIRECTIVE_STATUSES.map(s => [s, 0]));
        const byRole = Object.fromEntries(DIRECTIVE_ROLES.map(r => [r, 0]));
        const byPack = {};
        for (const row of this.db.prepare('SELECT pack, status, agent_role, count(*) AS n FROM agent_directives GROUP BY pack, status, agent_role').all()) {
            byStatus[row.status] = (byStatus[row.status] ?? 0) + row.n;
            byRole[row.agent_role] = (byRole[row.agent_role] ?? 0) + row.n;
            if (!['verified', 'dismissed'].includes(row.status)) byPack[row.pack] = (byPack[row.pack] ?? 0) + row.n;
        }
        return {schema: 1, total, limit, offset, counts: {byStatus, byRole, activeByPack: byPack}, directives: rows};
    }
    directiveHistory(id) {
        requireValue(/^dir-[a-f0-9-]{8,36}$/.test(String(id ?? '')), 'Invalid directive id');
        return this.db.prepare('SELECT version, actor, created_at, record FROM agent_directive_events WHERE directive_id = ? ORDER BY event_id DESC').all(id)
            .map(r => ({version: r.version, actor: r.actor, createdAt: r.created_at, ...JSON.parse(r.record)}));
    }
    upsertJob(job) {
        requireValue(job && typeof job.id === 'string' && job.id.length >= 4, 'Invalid job id');
        this.db.prepare('INSERT INTO workspace_jobs (id, record) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET record = excluded.record')
            .run(job.id, JSON.stringify(job));
        return job;
    }
    getJob(id) {
        const row = this.db.prepare('SELECT record FROM workspace_jobs WHERE id = ?').get(String(id ?? ''));
        return row ? JSON.parse(row.record) : null;
    }
    listJobs(limit = 40) {
        const lim = Math.min(200, Math.max(1, Number(limit) || 40));
        return this.db.prepare('SELECT record FROM workspace_jobs ORDER BY rowid DESC LIMIT ?').all(lim).map(r => JSON.parse(r.record));
    }
    recoverInterruptedJobs() {
        const rows = this.db.prepare('SELECT id, record FROM workspace_jobs').all();
        let recovered = 0;
        const finishedAt = new Date().toISOString();
        this.transaction(() => {
            for (const row of rows) {
                try {
                    const job = JSON.parse(row.record);
                    if (job.status === 'running' || job.status === 'queued') {
                        job.status = 'interrupted';
                        job.error = 'Server restarted before job completed';
                        job.finishedAt = finishedAt;
                        this.db.prepare('UPDATE workspace_jobs SET record = ? WHERE id = ?').run(JSON.stringify(job), row.id);
                        recovered++;
                    }
                } catch {}
            }
        });
        return recovered;
    }
    saveCohortDecisions(cohortId, snapshot, entries, actorName = 'Local Author') {
        const cid = String(cohortId || '').trim();
        const snap = String(snapshot || '').trim();
        const actor = String(actorName || 'Local Author').trim();
        requireValue(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cid), 'Invalid cohort id');
        requireValue(/^[a-f0-9]{64}$/.test(snap), 'Invalid cohort snapshot hash');
        requireValue(actor.length >= 1 && actor.length <= 200, 'Invalid reviewer identity');
        requireValue(Array.isArray(entries) && entries.length >= 1 && entries.length <= 64, 'Provide 1–64 cohort decision entries');
        const allowedStatuses = ['unreviewed', 'looks-good', 'needs-work', 'in-game-check'];
        const now = new Date().toISOString();
        return this.transaction(() => {
            const getOld = this.db.prepare('SELECT version FROM cohort_decisions WHERE cohort_id = ? AND entry_id = ?');
            const upsert = this.db.prepare(`
                INSERT INTO cohort_decisions (cohort_id, entry_id, snapshot, status, rating, note, author, updated_at, version)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(cohort_id, entry_id) DO UPDATE SET
                    snapshot = excluded.snapshot,
                    status = excluded.status,
                    rating = excluded.rating,
                    note = excluded.note,
                    author = excluded.author,
                    updated_at = excluded.updated_at,
                    version = excluded.version
            `);
            for (const item of entries) {
                const entryId = String(item?.entryId || item?.id || '').trim();
                const status = String(item?.status || 'unreviewed').trim();
                const note = String(item?.note ?? '').trim();
                const rating = item?.rating === null || item?.rating === undefined || item?.rating === ''
                    ? null : Number(item.rating);
                requireValue(entryId.length >= 1 && entryId.length <= 200, 'Invalid cohort entry id');
                requireValue(allowedStatuses.includes(status), 'Invalid cohort decision status');
                requireValue(rating === null || (Number.isInteger(rating) && rating >= 1 && rating <= 5), 'Rating must be 1–5 or null');
                requireValue(note.length <= 4000, 'Cohort review note exceeds 4000 characters');
                const old = getOld.get(cid, entryId);
                const version = (old?.version || 0) + 1;
                upsert.run(cid, entryId, snap, status, rating, note, actor, now, version);
            }
            return this.getCohortDecisions(cid);
        });
    }
    getCohortDecisions(cohortId) {
        const cid = String(cohortId || '').trim();
        const rows = this.db.prepare(`
            SELECT cohort_id, entry_id, snapshot, status, rating, note, author, updated_at, version
            FROM cohort_decisions WHERE cohort_id = ? ORDER BY entry_id ASC
        `).all(cid);
        return Object.fromEntries(rows.map(r => [r.entry_id, {
            cohortId: r.cohort_id,
            entryId: r.entry_id,
            snapshot: r.snapshot,
            status: r.status,
            rating: r.rating,
            note: r.note,
            author: r.author,
            updatedAt: r.updated_at,
            version: r.version
        }]));
    }
    cohortDecisionSummary() {
        const rows = this.db.prepare(`
            SELECT cohort_id,
                COUNT(*) FILTER (WHERE status <> 'unreviewed') AS reviewed,
                COUNT(*) FILTER (WHERE status = 'looks-good') AS looksGood,
                COUNT(*) FILTER (WHERE status = 'needs-work') AS needsWork,
                COUNT(*) FILTER (WHERE status = 'in-game-check') AS inGameCheck,
                MAX(updated_at) AS updatedAt
            FROM cohort_decisions
            GROUP BY cohort_id
        `).all();
        return Object.fromEntries(rows.map(r => [r.cohort_id, {
            reviewed: r.reviewed,
            looksGood: r.looksGood,
            needsWork: r.needsWork,
            inGameCheck: r.inGameCheck,
            updatedAt: r.updatedAt
        }]));
    }
}
