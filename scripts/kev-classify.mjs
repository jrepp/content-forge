// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// kev-classify: advisory material/theme classification of catalog assets with a
// kev decision model, driven entirely through service endpoints — the workspace
// HTTP API for catalog selection and a kev /v1/systemone endpoint for decisions.
//
//   node scripts/kev-classify.mjs                    # full catalog run
//   node scripts/kev-classify.mjs --delta            # re-classify new/changed only
//   node scripts/kev-classify.mjs --delta --report-only   # show the delta, no kev calls
//
// Read-only against the catalog: never writes grades, batch records, or design
// properties. The decision model sees metadata only, never images, so its output
// is a proposal (NDJSON + provenance meta), never a grade. Classifications enter
// the catalog only when a human completes and imports a visual grading batch;
// --grades-template pre-fills an exported batch's classification field for that.
//
// Delta detection: a target needs re-classification when it is new, its content
// hash changed (including unknown→known after an index rebuild), or its
// classification-relevant metadata fingerprint changed. queue_fingerprint is
// queue-snapshot state, identical across assets, and is deliberately ignored —
// a queue re-pull must not invalidate classifications.
import {spawn, spawnSync} from 'node:child_process';
import {appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:net';
import {dirname, join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {repoRoot} from './config.mjs';

export const PROMPT_VERSION = 'cf-classify-v1';
export const CLASSIFY_INSTRUCTIONS = 'Assign the single best primary material or theme class for this Minecraft content-forge asset, using its catalog metadata only. The asset has not been visually reviewed; classify from metadata.';

// Primary material/theme classes, grounded in catalog content (species sets,
// ref-closure families, waxed/stripped variants, potted plants, item sprites).
export const TAXONOMY = {
    wood: 'Wood and wood-derived building blocks: planks, logs, wood, stripped or waxed variants, wooden stairs, slabs, fences, doors, signs, boats, and species sets (oak, spruce, birch, jungle, acacia, dark_oak, mangrove, cherry, crimson, warped, bamboo).',
    stone: 'Stone and mineral blocks: stone, cobblestone, deepslate, ores and mineral blocks, bricks, calcite, obsidian, tuff and variants, polished or smooth stone forms.',
    color: 'Dyed or colored blocks and ceramics: wool, carpet, concrete, concrete powder, terracotta, glazed terracotta, and dye items.',
    plant: 'Plants and organic growth: leaves, saplings, flowers, grass, ferns, crops, seeds, fungi, moss, vines, nether growths, and potted plant variants.',
    metal: 'Metals and industrial or technical blocks: iron, gold, copper and related blocks, redstone components, rails, pistons, hoppers, dispensers, beacons, and technical machinery.',
    item: 'Hand-carried items and gear: tools, weapons, armor, food, potions, maps, books, and generic item sprites.',
    'fluid-fx': 'Liquids, gases, and visual-effect sprites: water or lava surfaces, particle textures, rain, snow, flame, smoke, and portal effects.',
    decorative: 'Purely decorative or display assets: glass and stained glass, banners, paintings, item frames, heads and skulls, candles, and display-only variants.',
    unclear: 'Pick this when the metadata does not identify a single primary material or theme class with confidence.',
};

export const SUFFICIENT = {
    instructions: 'Based only on the metadata above, is the asset\'s material or theme class identifiable with high confidence, without inspecting any rendered image?',
    criteria: {
        true: 'The name, tags, or design properties clearly identify the material or theme.',
        false: 'The metadata is empty, ambiguous, or contradictory for classification.',
    },
};

/** Compact kev state for one catalog asset: identity, taxonomy-relevant metadata, truncated design properties. */
export function buildState(asset, {maxPropertyChars = 260} = {}) {
    const p = asset.properties || {};
    const trunc = (key) => {
        const v = String(p[key] ?? '').trim();
        return v.length > maxPropertyChars ? v.slice(0, maxPropertyChars) + '…' : v;
    };
    const state = {
        target: asset.target,
        name: asset.name ?? null,
        kind: asset.kind ?? null,
        category: asset.category || null,
        family: asset.family ?? null,
        status: asset.status ?? null,
        producer: asset.producer ?? null,
        tags: asset.tags || [],
    };
    const material = trunc('material');
    if (material) state.material_property = material;
    const silhouette = trunc('silhouette');
    if (silhouette) state.silhouette_property = silhouette;
    return state;
}

/** Order-insensitive hash of exactly the fields buildState feeds the model.
 * Records carry it so --delta can tell metadata drift from index bookkeeping. */
export function metadataFingerprint(asset) {
    const p = asset.properties || {};
    const canonical = JSON.stringify({
        name: asset.name ?? null,
        kind: asset.kind ?? null,
        category: asset.category || null,
        family: asset.family ?? null,
        status: asset.status ?? null,
        producer: asset.producer ?? null,
        tags: [...(asset.tags || [])].sort(),
        properties: Object.fromEntries(Object.keys(p).sort().map(k => [k, p[k] ?? ''])),
    });
    return createHash('sha256').update(canonical).digest('hex');
}

/** Routing policy: a proposal is accepted (advisory) only when the class is
 * identified, the model is confident, and the metadata is judged sufficient. */
export function routeAnswer(answers, {minConfidence = 0.75, minSufficient = 0.5} = {}) {
    const c = answers.classification;
    const sufficient = answers.metadata_sufficient.noul;
    if (c.choice === 'unclear' || sufficient < minSufficient || c.confidence < minConfidence) return 'review';
    return 'auto';
}

/** Split the current catalog against existing run records (latest per target wins).
 * changed entries carry the reasons: 'sha' (content hash differs, null counts) and
 * 'metadata' (fingerprint differs; legacy records without one cannot be compared).
 * queue_fingerprint is intentionally not a signal. */
export function computeDelta(records, assets) {
    const byTarget = new Map();
    for (const r of records) if (r?.target) byTarget.set(r.target, r);
    const fresh = [], changed = [], unchanged = [];
    const seen = new Set();
    for (const asset of assets) {
        seen.add(asset.target);
        const rec = byTarget.get(asset.target);
        if (!rec) { fresh.push(asset); continue; }
        const reasons = [];
        if ((rec.target_sha256 ?? null) !== (asset.target_sha256 ?? null)) reasons.push('sha');
        if (rec.metadata_fingerprint != null && rec.metadata_fingerprint !== metadataFingerprint(asset)) reasons.push('metadata');
        if (reasons.length) changed.push({asset, reasons});
        else unchanged.push({asset, record: rec});
    }
    const removed = [...byTarget.keys()].filter(t => !seen.has(t));
    return {fresh, changed, unchanged, removed};
}

/** Pre-fill an exported grading batch's classification field from run records.
 * Never touches grades.json itself; writes grades.kev-draft.json beside it. */
export function fillGradesTemplate(templatePath, records, {allRoutes = false} = {}) {
    const result = JSON.parse(readFileSync(templatePath, 'utf8'));
    if (!Array.isArray(result?.entries)) throw new Error('grades.json has no entries array');
    const byTarget = new Map(records.filter(r => r.class).map(r => [r.target, r]));
    let filled = 0, missing = 0, existing = 0, notAccepted = 0;
    for (const entry of result.entries) {
        const rec = byTarget.get(entry.target);
        if (!rec) { missing++; continue; }
        if (!allRoutes && rec.route !== 'auto') { notAccepted++; continue; }
        if (entry.classification) { existing++; continue; }
        entry.classification = rec.class;
        filled++;
    }
    const outPath = join(dirname(templatePath), 'grades.kev-draft.json');
    writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n');
    return {outPath, filled, missing, existing, notAccepted, total: result.entries.length};
}

/** Classify one asset against the kev endpoint; returns the run record
 * (with `error` instead of `class` when the endpoint failed after retries). */
export async function classifyAsset(asset, {kevBase, model, minConfidence, minSufficient}) {
    const base = {
        target: asset.target, name: asset.name ?? null, kind: asset.kind ?? null,
        category: asset.category || null, family: asset.family ?? null,
        producer: asset.producer ?? null, status: asset.status ?? null,
        target_sha256: asset.target_sha256 ?? null, queue_fingerprint: asset.queue_fingerprint ?? null,
        metadata_fingerprint: metadataFingerprint(asset),
        prompt_version: PROMPT_VERSION, ts: new Date().toISOString(),
    };
    const r = await askKev(kevBase, model, buildState(asset), {});
    if (r.error) return {...base, error: r.error};
    const c = r.answers.classification;
    const route = routeAnswer(r.answers, {minConfidence, minSufficient});
    const ranked = Object.entries(c.probabilities || {}).sort((a, b) => b[1] - a[1]);
    return {...base, class: c.choice, confidence: c.confidence, probabilities: c.probabilities,
        metadata_sufficient: r.answers.metadata_sufficient.noul, route,
        top2: ranked.slice(0, 2).map(([k, v]) => [k, v]),
        latency_ms: r.latencyMs, model: r.model};
}

/** Chunked concurrent classification with incremental NDJSON appends.
 * Returns {counters, latencies, errorSamples}; records are already on disk. */
async function runClassifications(assets, {kevBase, model, workers, minConfidence, minSufficient, outPath, label}) {
    const counters = {auto: 0, review: 0, errors: 0};
    const latencies = [];
    const errorSamples = [];
    let aborted = false;
    const stop = () => { aborted = true; };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    const started = Date.now();
    const chunkSize = workers * 4;
    let processed = 0;
    for (let i = 0; i < assets.length; i += chunkSize) {
        if (aborted) { console.error('aborted; rerun with --resume or --delta'); break; }
        const batch = assets.slice(i, i + chunkSize);
        const records = await Promise.all(batch.map(a => classifyAsset(a, {kevBase, model, minConfidence, minSufficient})));
        for (const rec of records) {
            appendFileSync(outPath, JSON.stringify(rec) + '\n');
            if (rec.error) { counters.errors++; if (errorSamples.length < 10) errorSamples.push({target: rec.target, error: rec.error}); }
            else {
                counters[rec.route]++;
                latencies.push(rec.latency_ms);
            }
        }
        processed += records.length;
        if (processed % 250 < chunkSize || processed === assets.length) {
            const rate = processed / ((Date.now() - started) / 1000);
            console.error(`progress ${label} ${processed}/${assets.length} (${rate.toFixed(1)}/s, auto=${counters.auto} review=${counters.review} errors=${counters.errors})`);
        }
    }
    latencies.sort((a, b) => a - b);
    const pct = q => latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * q))] : null;
    return {counters, latencies, errorSamples, latencyStats: {p50: pct(0.5), p95: pct(0.95), max: latencies.at(-1) ?? null},
        elapsedSeconds: Math.round((Date.now() - started) / 1000), aborted};
}

// ---------------------------------------------------------------------------
// Catalog service support: find a running workspace, sign in, or start one.

async function fetchJSON(url, {cookie, method = 'GET', body, timeoutMs = 10000} = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const headers = {accept: 'application/json'};
        if (cookie) headers.cookie = cookie;
        if (body !== undefined) headers['content-type'] = 'application/json';
        const res = await fetch(url, {method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal});
        return {status: res.status, data: await res.json().catch(() => null)};
    } finally {
        clearTimeout(timer);
    }
}

/** True when `base` serves the content-forge workspace (identity route answers). */
async function probeWorkspace(base) {
    try {
        const {status, data} = await fetchJSON(base + '/api/identity');
        return status === 200 && data && typeof data.authenticated === 'boolean' ? data : null;
    } catch {
        return null;
    }
}

async function loginForCookie(base, token) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
        const res = await fetch(base + '/api/login', {
            method: 'POST',
            headers: {'content-type': 'application/json', origin: base},
            body: JSON.stringify({token}),
            signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`login failed: HTTP ${res.status}`);
        const setCookie = res.headers.getSetCookie?.() ?? [res.headers.get('set-cookie')].filter(Boolean);
        const cookie = setCookie.map(c => c.split(';')[0]).find(c => c.startsWith('forge_login='));
        if (!cookie) throw new Error('login response carried no forge_login cookie');
        return cookie;
    } finally {
        clearTimeout(timer);
    }
}

/** Issue a reviewer invitation against a running workspace (documented CLI flow). */
function inviteToken(author) {
    const r = spawnSync(process.execPath, [join(repoRoot, 'scripts', 'workspace.mjs'), 'invite', '--author', author, '--role', 'reviewer'],
        {cwd: repoRoot, encoding: 'utf8', timeout: 30000});
    if (r.status !== 0) throw new Error(`workspace invite failed: ${(r.stderr || r.stdout || '').slice(-300)}`);
    const parsed = JSON.parse(r.stdout);
    if (!parsed?.token) throw new Error('workspace invite returned no token');
    return parsed.token;
}

function portFree(port) {
    return new Promise(resolve => {
        const srv = createServer();
        srv.once('error', () => resolve(false));
        srv.listen(port, '127.0.0.1', () => srv.close(() => resolve(true)));
    });
}

/** Start a managed workspace server and capture its one-time author token. */
async function startManagedWorkspace(preferredPort, author) {
    let port = preferredPort;
    for (let i = 0; i < 20; i++) {
        if (await portFree(port)) break;
        port++;
    }
    const child = spawn(process.execPath, [join(repoRoot, 'scripts', 'workspace.mjs'), 'serve', '--author', author, '--port', String(port)],
        {cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe']});
    const base = `http://127.0.0.1:${port}`;
    const token = await new Promise((resolve, reject) => {
        let buf = '';
        const done = (err, value) => { clearTimeout(timer); err ? reject(err) : resolve(value); };
        const timer = setTimeout(() => done(new Error('workspace server did not print an invitation within 60s')), 60000);
        const onData = chunk => {
            buf += chunk;
            const m = buf.match(/one-time author token \(15 minutes\):\s*(\S+)/);
            if (m) { cleanup(); done(null, m[1]); }
        };
        const cleanup = () => { child.stdout.off('data', onData); child.stderr.off('data', onErr); };
        const onErr = chunk => { buf += chunk; };
        child.stdout.on('data', onData);
        child.stderr.on('data', onErr);
        child.once('exit', code => done(new Error(`workspace server exited early (code ${code}): ${buf.slice(-300)}`)));
    });
    child.stderr.resume(); // keep the pipe drained; stdout is parsed above
    const cookie = await loginForCookie(base, token);
    return {base, cookie, managed: true, child, port};
}

/** Resolve the catalog endpoint: explicit --catalog, a running workspace, or a managed one. */
async function resolveCatalog({catalog, port, author}) {
    const check = async (base, managed, child) => {
        const identity = await probeWorkspace(base);
        if (!identity) throw new Error(`${base} is not a content-forge workspace (/api/identity did not answer)`);
        const open = await fetchJSON(base + '/api/assets?limit=1');
        if (open.status === 200) return {base, cookie: null, managed, child, note: managed ? `started managed workspace on :${port} as "${author}"` : 'reused running workspace (unauthenticated)'};
        if (open.status === 401) {
            const cookie = await loginForCookie(base, inviteToken(author));
            return {base, cookie, managed, child, note: `reused running workspace on :${port} (invited "${author}")`};
        }
        throw new Error(`${base} answered HTTP ${open.status} for /api/assets`);
    };
    if (catalog) return check(catalog.replace(/\/$/, ''), false, null);
    const preferred = `http://127.0.0.1:${port}`;
    if (await probeWorkspace(preferred)) return check(preferred, false, null);
    const started = await startManagedWorkspace(port, author);
    return {...started, note: `started managed workspace on :${started.port} as "${author}"`};
}

/** Page the full asset list through /api/assets. */
async function fetchAllAssets(base, cookie) {
    const assets = [];
    let offset = 0, total = Infinity;
    while (offset < total) {
        const {status, data} = await fetchJSON(`${base}/api/assets?limit=1000&offset=${offset}`, {cookie, timeoutMs: 60000});
        if (status !== 200 || !data) throw new Error(`/api/assets answered HTTP ${status}`);
        if (data.error) throw new Error(String(data.error));
        total = data.total;
        assets.push(...(data.assets || []));
        offset += (data.assets || []).length;
        if (!(data.assets || []).length) break;
    }
    return {assets, total};
}

// ---------------------------------------------------------------------------
// Decision model endpoint.

async function kevInfo(base) {
    const {status, data} = await fetchJSON(base + '/v1/models', {timeoutMs: 10000});
    if (status !== 200 || !data?.models?.length) throw new Error(`${base}/v1/models did not answer`);
    const kev = data.models.find(m => String(m.name || m.id || '').startsWith('kev'));
    if (!kev) throw new Error(`${base} serves no kev decision model (got: ${data.models.map(m => m.name || m.id).join(', ')})`);
    return {model: kev.name || kev.id, temperature: kev.temperature ?? null, maxStateTokens: kev.max_state_tokens ?? null};
}

async function askKev(base, model, state, {retries = 4, timeoutMs = 120000} = {}) {
    const payload = {
        model,
        state,
        questions: {
            classification: {type: 'choice', instructions: CLASSIFY_INSTRUCTIONS, criteria: TAXONOMY},
            metadata_sufficient: {type: 'noul', instructions: SUFFICIENT.instructions, criteria: SUFFICIENT.criteria},
        },
    };
    for (let attempt = 0; attempt <= retries; attempt++) {
        const started = Date.now();
        try {
            const {status, data} = await fetchJSON(base + '/v1/systemone', {method: 'POST', body: payload, timeoutMs});
            if (status === 422) return {error: `refused (HTTP 422, state over context): ${JSON.stringify(data).slice(0, 200)}`};
            if (status !== 200 || !data?.answers) throw new Error(`HTTP ${status}: ${JSON.stringify(data).slice(0, 200)}`);
            return {answers: data.answers, latencyMs: Date.now() - started, model: data.model ?? model};
        } catch (e) {
            if (attempt === retries) return {error: String(e?.message || e).slice(0, 300)};
            await new Promise(r => setTimeout(r, 1000 * 2 ** attempt));
        }
    }
}

// ---------------------------------------------------------------------------

function usage(code = 0) {
    console.log(`kev-classify — advisory catalog classification via workspace + kev endpoints

Usage: node scripts/kev-classify.mjs [options]

  --kev URL             kev base URL (default http://127.0.0.1:8001)
  --catalog URL         workspace base URL; probes/reuses/starts one when unset
  --port N              preferred workspace port (default 8767)
  --author NAME         identity for a started/invited workspace (default kev-classify-runner)
  --out FILE            proposal NDJSON (default work/grading/kev-classify/run.ndjson)
  --workers N           concurrent kev requests (default 8)
  --limit N             classify at most N assets (smoke tests)
  --resume              retry only targets missing a class in --out
  --delta               re-classify only targets new or changed since --out's records
                        (new target, content-sha change incl. unknown→known, or
                        metadata-fingerprint change; queue noise ignored)
  --report-only         with --delta: print the delta breakdown and exit (no kev calls)
  --min-confidence X    auto-route confidence floor (default 0.75)
  --min-sufficient X    auto-route sufficiency floor (default 0.5)
  --grades-template DIR pre-fill DIR/grades.json classifications into grades.kev-draft.json
  --all-routes          with --grades-template: fill review-routed records too
`);
    process.exit(code);
}

const {values: opts} = parseArgs({options: {
    kev: {type: 'string', default: 'http://127.0.0.1:8001'},
    catalog: {type: 'string'},
    port: {type: 'string', default: '8767'},
    author: {type: 'string', default: 'kev-classify-runner'},
    out: {type: 'string', default: join('work', 'grading', 'kev-classify', 'run.ndjson')},
    workers: {type: 'string', default: '8'},
    limit: {type: 'string'},
    resume: {type: 'boolean', default: false},
    delta: {type: 'boolean', default: false},
    'report-only': {type: 'boolean', default: false},
    'min-confidence': {type: 'string', default: '0.75'},
    'min-sufficient': {type: 'string', default: '0.5'},
    'grades-template': {type: 'string'},
    'all-routes': {type: 'boolean', default: false},
    help: {type: 'boolean', default: false},
}, allowPositionals: false});
if (opts.help) usage(0);

const kevBase = opts.kev.replace(/\/$/, '');
const workers = Math.max(1, Number(opts.workers) || 8);
const minConfidence = Number(opts['min-confidence']);
const minSufficient = Number(opts['min-sufficient']);
const outPath = resolve(repoRoot, opts.out);

function loadRecords(path) {
    const records = [];
    for (const line of readFileSync(path, 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { records.push(JSON.parse(line)); } catch { /* skip unparsable */ }
    }
    return records;
}

function readMeta(path) {
    try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; }
}

function summaryOf(records) {
    const classes = new Map();
    let auto = 0, review = 0, errors = 0;
    for (const r of records) {
        if (r.error) { errors++; continue; }
        if (!r.class) continue;
        classes.set(r.class, (classes.get(r.class) || 0) + 1);
        if (r.route === 'auto') auto++; else review++;
    }
    return {auto, review, errors, classCounts: Object.fromEntries([...classes].sort((a, b) => b[1] - a[1]))};
}

function stopManaged(ws) {
    if (ws.managed && ws.child) {
        ws.child.kill('SIGTERM');
        console.error(`managed workspace on :${ws.port} stopped`);
    }
}

function maybeGradesTemplate() {
    if (!opts['grades-template']) return;
    const records = loadRecords(outPath);
    const tpl = resolve(repoRoot, opts['grades-template'], 'grades.json');
    if (!existsSync(tpl)) { console.error(`no grades.json in ${opts['grades-template']}`); process.exitCode = 1; return; }
    console.log(JSON.stringify({gradesTemplate: fillGradesTemplate(tpl, records, {allRoutes: opts['all-routes']})}, null, 2));
}

async function runDelta({selected, total, ws}) {
    if (!existsSync(outPath)) {
        console.error(`--delta needs an existing baseline at ${outPath}; run the full classification first`);
        process.exit(1);
    }
    const records = loadRecords(outPath);
    const delta = computeDelta(records, selected);
    const baseMeta = readMeta(outPath + '.meta.json');
    const baseFinishedAt = baseMeta?.finishedAt ?? null;
    const reasons = {sha: 0, metadata: 0, shaAndMetadata: 0};
    for (const c of delta.changed) reasons[c.reasons.length > 1 ? 'shaAndMetadata' : c.reasons[0]]++;

    if (opts['report-only']) {
        const kindCounts = list => {
            const m = {};
            for (const a of list) { const k = a.kind || '?'; m[k] = (m[k] || 0) + 1; }
            return m;
        };
        const sample = (list, n = 10) => list.slice(0, n).map(a => ({target: a.target, updated_at: a.updated_at ?? null}));
        console.log(JSON.stringify({
            baseline: {out: outPath, records: records.length, finishedAt: baseFinishedAt},
            catalog: {base: ws.base, total},
            needsReclassification: delta.fresh.length + delta.changed.length,
            fresh: {count: delta.fresh.length, kinds: kindCounts(delta.fresh), sample: sample(delta.fresh)},
            changed: {count: delta.changed.length, reasons, sample: sample(delta.changed.map(c => c.asset))},
            unchanged: delta.unchanged.length,
            removed: {count: delta.removed.length, sample: delta.removed.slice(0, 10)},
            note: 'updated_at is stamped by index rebuilds and is not a per-asset recency signal; freshness here means "not in the baseline or changed since".',
        }, null, 2));
        stopManaged(ws);
        return;
    }

    const kev = await kevInfo(kevBase).catch(e => {
        console.error(`kev endpoint unreachable: ${e.message}`);
        console.error('start it from the lm-based checkout: ./up kev-4b-mlx-8bit');
        process.exit(2);
    });
    console.error(`kev: ${kev.model} (temperature ${kev.temperature})`);

    // Rewrite as a current-state snapshot: keep unchanged records (backfilling a
    // missing metadata fingerprint), classify fresh+changed, drop removed targets.
    copyFileSync(outPath, outPath + '.prev');
    const kept = [];
    const assetByTarget = new Map(selected.map(a => [a.target, a]));
    for (const {record} of delta.unchanged) {
        if (record.metadata_fingerprint == null) {
            const asset = assetByTarget.get(record.target);
            if (asset) record.metadata_fingerprint = metadataFingerprint(asset);
        }
        kept.push(record);
    }
    writeFileSync(outPath, kept.map(r => JSON.stringify(r) + '\n').join(''));
    writeFileSync(outPath + '.meta.json', JSON.stringify({...readMeta(outPath + '.meta.json'), status: 'delta-running',
        delta: {startedAt: new Date().toISOString(), baseFinishedAt, fresh: delta.fresh.length, changed: delta.changed.length,
            removed: delta.removed.length, unchanged: delta.unchanged.length}}, null, 2) + '\n');

    const pending = [...delta.fresh, ...delta.changed.map(c => c.asset)];
    console.error(`delta: ${delta.fresh.length} fresh, ${delta.changed.length} changed, ${delta.unchanged.length} kept, ${delta.removed.length} removed`);
    const run = pending.length ? await runClassifications(pending, {kevBase, model: kev.model, workers, minConfidence, minSufficient, outPath, label: 'delta'})
        : {counters: {auto: 0, review: 0, errors: 0}, latencyStats: {}, errorSamples: [], elapsedSeconds: 0, aborted: false};

    const finalRecords = [...kept, ...loadRecords(outPath).slice(kept.length)];
    const summary = summaryOf(finalRecords);
    const meta = {...(baseMeta || {}), status: run.aborted ? 'aborted' : 'complete',
        kev: {...kev, base: kevBase}, catalog: {base: ws.base, note: ws.note, total},
        thresholds: {minConfidence, minSufficient}, workers,
        startedAt: baseMeta?.startedAt ?? null, finishedAt: new Date().toISOString(),
        classified: finalRecords.filter(r => r.class).length,
        auto: summary.auto, review: summary.review, errors: summary.errors,
        classCounts: summary.classCounts,
        delta: {baseFinishedAt, fresh: delta.fresh.length, changed: delta.changed.length, changedReasons: reasons,
            removed: delta.removed.length, removedTargets: delta.removed.length ? delta.removed : undefined,
            unchanged: delta.unchanged.length, reclassified: run.counters.auto + run.counters.review,
            auto: run.counters.auto, review: run.counters.review, errors: run.counters.errors,
            latencyMs: run.latencyStats, elapsedSeconds: run.elapsedSeconds,
            startedAt: baseMeta?.delta?.startedAt ?? null, finishedAt: new Date().toISOString()},
        errorSamples: run.errorSamples};
    writeFileSync(outPath + '.meta.json', JSON.stringify(meta, null, 2) + '\n');

    console.log(JSON.stringify({out: outPath, baseline: outPath + '.prev', selected: selected.length,
        fresh: delta.fresh.length, changed: delta.changed.length, changedReasons: reasons,
        removed: delta.removed.length, kept: kept.length,
        reclassified: run.counters.auto + run.counters.review, auto: run.counters.auto,
        review: run.counters.review, errors: run.counters.errors,
        totals: {classified: meta.classified, classes: summary.classCounts},
        elapsedSeconds: run.elapsedSeconds}, null, 2));
    maybeGradesTemplate();
    stopManaged(ws);
}

async function runFull({selected, total, ws}) {
    const kev = await kevInfo(kevBase).catch(e => {
        console.error(`kev endpoint unreachable: ${e.message}`);
        console.error('start it from the lm-based checkout: ./up kev-4b-mlx-8bit');
        process.exit(2);
    });
    console.error(`kev: ${kev.model} (temperature ${kev.temperature}, max state ${kev.maxStateTokens} tokens)`);

    // Resume: keep accepted records, retry errors and gaps.
    mkdirSync(dirname(outPath), {recursive: true});
    const done = new Map();
    if (opts.resume && existsSync(outPath)) {
        for (const r of loadRecords(outPath)) if (r.class) done.set(r.target, r);
        writeFileSync(outPath, [...done.values()].map(r => JSON.stringify(r) + '\n').join(''));
        console.error(`resume: ${done.size} records already classified`);
    } else if (existsSync(outPath) && !opts.resume) {
        console.error(`--out exists (${outPath}); pass --resume to continue it or choose another --out`);
        process.exit(1);
    }

    const metaPath = outPath + '.meta.json';
    writeFileSync(metaPath, JSON.stringify({
        promptVersion: PROMPT_VERSION, taxonomy: Object.keys(TAXONOMY),
        kev: {...kev, base: kevBase}, catalog: {base: ws.base, note: ws.note, total},
        thresholds: {minConfidence, minSufficient}, workers,
        startedAt: new Date().toISOString(), status: 'running',
    }, null, 2) + '\n');

    const pending = selected.filter(a => !done.has(a.target));
    const run = await runClassifications(pending, {kevBase, model: kev.model, workers, minConfidence, minSufficient, outPath, label: 'run'});
    const summary = summaryOf(loadRecords(outPath));
    const meta = {...readMeta(metaPath), status: run.aborted ? 'aborted' : 'complete',
        finishedAt: new Date().toISOString(), elapsedSeconds: run.elapsedSeconds,
        classified: summary.auto + summary.review, auto: summary.auto, review: summary.review, errors: summary.errors,
        classCounts: summary.classCounts, latencyMs: run.latencyStats, errorSamples: run.errorSamples};
    writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n');

    console.log(JSON.stringify({out: outPath, meta: metaPath, selected: selected.length,
        classified: summary.auto + summary.review, auto: summary.auto, review: summary.review,
        errors: summary.errors, classes: summary.classCounts, elapsedSeconds: run.elapsedSeconds}, null, 2));
    maybeGradesTemplate();
    stopManaged(ws);
}

async function main() {
    const ws = await resolveCatalog({catalog: opts.catalog, port: Number(opts.port) || 8767, author: opts.author});
    console.error(`catalog: ${ws.base} — ${ws.note}`);
    const {assets, total} = await fetchAllAssets(ws.base, ws.cookie);
    console.error(`catalog: ${assets.length}/${total} assets selected`);
    const selected = opts.limit ? assets.slice(0, Number(opts.limit)) : assets;
    if (opts.delta) await runDelta({selected, total, ws});
    else await runFull({selected, total, ws});
}

// Run only when invoked directly, never on import (tests import the pure helpers).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(e => { console.error(e?.stack || String(e)); process.exit(1); });
}
