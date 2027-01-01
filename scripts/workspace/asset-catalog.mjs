// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {decodeStructure,dataRefs} from '../worldgen.mjs';
import {previewViews,renderCatalogPreview,rendererId} from '../review/catalog-preview.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, writeFileSync, mkdirSync, statSync, realpathSync, existsSync} from 'node:fs';
import {join, dirname, relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {sha256, containedPath} from '../asset-files.mjs';
import {resourceTarget} from '../review/resolve.mjs';
import {measureAsset,assessModelBudget} from '../asset-metrics.mjs';
import {scanModAssets,selectContentPack,measureAuthoringSource,modLocalLoader} from '../content-packs.mjs';

const builtInItemParents = new Set(['minecraft:item/generated', 'minecraft:item/template_spawn_egg']);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const json = value => JSON.stringify(value);
const hash = value => sha256(Buffer.from(json(value)));
function readJSON(path, fallback) { try { return JSON.parse(readFileSync(path, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; } }
const stamp = path => { try { const s = statSync(path); return `${s.mtimeMs}:${s.size}`; } catch { return ''; } };
export class AssetCatalog {
    constructor({repoRoot, outDir = join(repoRoot, 'out'), indexPath = join(repoRoot, 'db/asset-index.db'), path = join(repoRoot, '.forge-workspace/catalog.sqlite'), contentPack = null}) {
        Object.assign(this, {repoRoot, outDir, indexPath,contentPack});
        mkdirSync(dirname(path), {recursive: true});
        this.db = new DatabaseSync(path);
        this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS catalog_assets (target TEXT PRIMARY KEY, kind TEXT, status TEXT, category TEXT, family TEXT, producer TEXT, record TEXT NOT NULL, tags TEXT NOT NULL, properties TEXT NOT NULL, search TEXT NOT NULL);
            CREATE INDEX IF NOT EXISTS catalog_kind ON catalog_assets(kind);
            CREATE INDEX IF NOT EXISTS catalog_status ON catalog_assets(status);
            CREATE INDEX IF NOT EXISTS catalog_family ON catalog_assets(family);
            CREATE TABLE IF NOT EXISTS catalog_grades (target TEXT PRIMARY KEY, version INTEGER NOT NULL, record TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS catalog_grade_history (id INTEGER PRIMARY KEY, target TEXT NOT NULL, record TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS studio_history (target TEXT, fingerprint TEXT, created TEXT, inputs TEXT, PRIMARY KEY(target,fingerprint));
            CREATE TABLE IF NOT EXISTS studio_images (fingerprint TEXT, view TEXT, sha TEXT, png BLOB, PRIMARY KEY(fingerprint,view));
            CREATE TABLE IF NOT EXISTS worldgen_drafts (target TEXT, revision INTEGER, record TEXT NOT NULL, PRIMARY KEY(target,revision));
            CREATE TABLE IF NOT EXISTS catalog_batches (id TEXT PRIMARY KEY, manifest TEXT NOT NULL, result_hash TEXT);
        `);
    }
    close() { this.db.close(); }
    transaction(run) { this.db.exec('BEGIN IMMEDIATE'); try { const value = run(); this.db.exec('COMMIT'); return value; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
    refresh({pinned=false,force=false}={}) {
        if(!pinned&&this.contentPack?.kind==='mod'){this.contentPack=selectContentPack({repoRoot:this.repoRoot},this.contentPack.id);this.outDir=this.contentPack.resources;}
        const designPath = this.contentPack?.kind==='mod'?join(this.contentPack.sources,'design-properties.json'):join(this.repoRoot, 'db/design-properties.json');
        const modAssets=this.contentPack?.kind==='mod'?scanModAssets(this.contentPack,{measure:false}):null;
        const headSignature = [this.indexPath, this.indexPath + '-wal', designPath].map(stamp).join('|');
        const now = Date.now();
        let coreStamps = '';
        if (!modAssets && existsSync(this.indexPath)) {
            const reuseCoreStamps = !force && this._lastHeadSig === headSignature && this._coreRowCount > 256 && (now - (this._lastStatSweepAt || 0)) < 5000;
            if (reuseCoreStamps) {
                coreStamps = this._cachedCoreStamps || '';
            } else {
                const db = new DatabaseSync(this.indexPath, {readOnly: true});
                try {
                    const targets = db.prepare('SELECT target FROM assets ORDER BY target').all();
                    this._coreRowCount = targets.length;
                    coreStamps = targets.map(r => stamp(containedPath(this.outDir, r.target))).join('|');
                    this._cachedCoreStamps = coreStamps;
                    this._lastHeadSig = headSignature;
                    this._lastStatSweepAt = now;
                } finally {
                    db.close();
                }
            }
        }
        const signature = headSignature+(modAssets?.signature || '')+coreStamps+(this.contentPack?.kind==='mod'?JSON.stringify(this.contentPack):'');
        if (signature === this.signature) return;
        const design = readJSON(designPath, {assets: {}});
        let rows = modAssets?.rows || [];
        if (!modAssets && existsSync(this.indexPath)) {
            const source = new DatabaseSync(this.indexPath, {readOnly: true});
            try { rows = source.prepare('SELECT * FROM assets ORDER BY target').all(); } finally { source.close(); }
        }
        this.transaction(() => {
            this.db.exec('DELETE FROM catalog_assets');
            const insert = this.db.prepare('INSERT INTO catalog_assets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            for (const original of rows) {
                const row={...original};
                if(!row.metrics)try {row.metrics=row.kind==='structures'?decodeStructure(this.bytes(row.target)).metrics:measureAsset(row.target,this.bytes(row.target),{load:modLocalLoader(this.contentPack)});row.budget=assessModelBudget(row.metrics,this.contentPack?.modelBudget);}catch(error){row.metrics={kind:'unknown',issue:error.message};row.budget={status:'unmeasured',checks:[]};}
                if(row.authoring?.path)row.authoring={...row.authoring,...measureAuthoringSource(this.contentPack,row.authoring)};
                const parts = row.target.split('/'), ns = parts[1];
                const type = row.kind === 'blockstates' ? 'block' : parts[3] === 'item' ? 'item' : parts[3] === 'block' ? 'block' : null;
                const name = parts.slice(row.kind === 'blockstates' ? 3 : 4).join('/').replace(/\.(png\.mcmeta|png|json)$/, '');
                const properties = design.assets?.[`${type}:${ns}:${name}`]?.properties || {};
                if(row.kind==='structures' && row.metrics.size) {
                    const [width,height,depth]=row.metrics.size;
                    Object.assign(properties,{width,height,depth,blocks:row.metrics.blocks,entities:row.metrics.entities});
                }
                if(modAssets)row.views=previewViews(row);
                const tags = [...new Set([row.kind, row.category, row.family, row.producer, row.recipe, row.status].filter(Boolean))];
                insert.run(row.target, row.kind, row.status, row.category, row.family, row.producer, json(row), json(tags), json(properties), json([row, properties, tags]).toLowerCase());
            }
        });
        this.signature = signature;
    }
    query(input = {}) {
        this.refresh();
        const allowed = new Set(['q', 'kind', 'status', 'category', 'family', 'producer', 'tag', 'property', 'classification', 'grade', 'limit', 'offset']);
        for (const key of Object.keys(input)) check(allowed.has(key), `Unknown catalog filter: ${key}`);
        const limit = Number(input.limit ?? 120), offset = Number(input.offset ?? 0);
        check(Number.isSafeInteger(limit) && limit >= 1 && limit <= 1000 && Number.isSafeInteger(offset) && offset >= 0, 'limit must be 1–1000 and offset nonnegative');
        const where = [], params = [];
        for (const field of ['kind', 'status', 'category', 'family', 'producer']) if (input[field]) { where.push(`a.${field} = ?`); params.push(input[field]); }
        for (const word of (input.q || '').toLowerCase().split(/\s+/).filter(Boolean)) { where.push("instr(a.search || lower(COALESCE(g.record, '')), ?) > 0"); params.push(word); }
        for (const tag of [].concat(input.tag || [])) { where.push(`(EXISTS (SELECT 1 FROM json_each(a.tags) WHERE value = ?) OR EXISTS (SELECT 1 FROM json_each(g.record, '$.tags') WHERE value = ?))`); params.push(tag, tag); }
        for (const property of [].concat(input.property || [])) {
            const i = property.indexOf('='); check(i > 0, 'Property filter must be key=value');
            where.push('EXISTS (SELECT 1 FROM json_each(a.properties) WHERE key = ? AND instr(lower(CAST(value AS TEXT)), lower(?)) > 0)');
            params.push(property.slice(0, i), property.slice(i + 1));
        }
        if (input.classification) { where.push("json_extract(g.record, '$.classification') = ?"); params.push(input.classification); }
        if (input.grade === 'ungraded') where.push('g.target IS NULL');
        else if (input.grade) { check(['pass', 'needs-work', 'reject'].includes(input.grade), 'Invalid grade filter'); where.push("json_extract(g.record, '$.grade') = ?"); params.push(input.grade); }
        const from = `FROM catalog_assets a LEFT JOIN catalog_grades g ON a.target = g.target ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
        const total = this.db.prepare(`SELECT count(*) n ${from}`).get(...params).n;
        const assets = this.db.prepare(`SELECT a.record, a.tags, a.properties, g.record grading ${from} ORDER BY a.target LIMIT ? OFFSET ?`).all(...params, limit, offset).map(row => {
            const grading = row.grading ? JSON.parse(row.grading) : null;
            const asset = JSON.parse(row.record);
            if (grading) grading.stale = this.evidence(asset.target,false).fingerprint !== grading.fingerprint;
            return {...asset, tags: [...new Set([...JSON.parse(row.tags), ...(grading?.tags || [])])], properties: JSON.parse(row.properties), grading};
        });
        const facets = {};
        for (const field of ['kind', 'status', 'category', 'family', 'producer']) facets[field] = this.db.prepare(`SELECT a.${field} value, count(*) count ${from} ${where.length ? 'AND' : 'WHERE'} a.${field} IS NOT NULL GROUP BY a.${field} ORDER BY count DESC, value`).all(...params);
        facets.tag = this.db.prepare(`SELECT value, count(DISTINCT target) count FROM (SELECT a.target, j.value ${from.replace('ON a.target = g.target', 'ON a.target = g.target JOIN json_each(a.tags) j')} UNION SELECT a.target, j.value ${from.replace('ON a.target = g.target', "ON a.target = g.target JOIN json_each(g.record, '$.tags') j")}) GROUP BY value ORDER BY count DESC, value LIMIT 100`).all(...params, ...params);
        facets.property = this.db.prepare(`SELECT DISTINCT j.key value ${from.replace('ON a.target = g.target', 'ON a.target = g.target JOIN json_each(a.properties) j')} ORDER BY value`).all(...params);
        return {schema: 1, pack:this.contentPack?.id || 'core',total, limit, offset, assets, facets};
    }
    asset(target,refresh=true) {
        if(refresh)this.refresh(); const row = this.db.prepare('SELECT * FROM catalog_assets WHERE target = ?').get(target);
        check(row, `Unknown indexed asset: ${target}`);
        return {...JSON.parse(row.record), properties: JSON.parse(row.properties), tags: JSON.parse(row.tags)};
    }
    imageBytes(target){
        check(typeof target==='string'&&target.endsWith('.png'),'Image target must be a catalog PNG');
        if(this.contentPack?.kind==='mod')this.asset(target);
        else{
            // Each gallery page requests dozens of images. Check membership
            // directly without restatting the entire core library per image.
            const db=new DatabaseSync(this.indexPath,{readOnly:true});
            try{check(db.prepare('SELECT 1 FROM assets WHERE target=?').get(target),'Unknown indexed asset: '+target);}
            finally{db.close();}
        }
        return this.bytes(target);
    }
    bytes(target) {
        const path = containedPath(this.outDir, target), rel = relative(realpathSync(this.outDir), realpathSync(path));
        check(rel && !rel.startsWith('../') && rel !== '..', 'Asset escapes output root');
        check(statSync(path).size <= 8 * 1024 * 1024, 'Asset exceeds 8 MiB');
        return readFileSync(path);
    }
    evidence(target,refresh=true) {
        return this.#resolve(target,refresh);
    }
    // Thumbnails may inherit resources from a namespace owner. Keep catalog
    // fingerprints, grades and evidence exports strictly pack-local.
    thumbnail(target,owner) {
        return this.#resolve(target,true,owner);
    }
    #resolve(target,refresh,owner) {
        const asset = this.asset(target,refresh), files = new Map(), issues = [];
        // Namespaces a mod pack does not own are runtime-host dependencies (vanilla assets,
        // sibling packs in the composed stack). A failed local read for one is not a defect.
        const foreign = ref => this.contentPack?.kind==='mod'
            && !this.contentPack.namespaces.includes(/^assets\/([^/]+)\//.exec(ref)?.[1] ?? this.contentPack.namespaces[0]);
        const visit = target => {
            if (files.has(target)) return;
            check(files.size < 256, 'Asset exceeds 256 dependencies');
            let source=this;
            if(owner && files.size && this.contentPack?.kind==='mod' && !existsSync(containedPath(this.outDir,target))) {
                const match=/^assets\/([a-z0-9_.-]+)\/(?:models\/[a-z0-9_./-]+\.json|textures\/[a-z0-9_./-]+\.png(?:\.mcmeta)?)$/.exec(target);
                if(match)source=owner(match[1])??this;
            }
            const bytes = source.bytes(target); files.set(target, bytes);
            if (target.endsWith('.png')) {
                check(bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', `Invalid PNG: ${target}`);
                if (existsSync(containedPath(source.outDir, target + '.mcmeta'))) visit(target + '.mcmeta');
            }
            if (this.contentPack?.kind==='mod' && target.startsWith('data/')) {
                for(const ref of dataRefs(target,bytes,this.contentPack.namespaces)) {
                    try {visit(ref);} catch(error) {if(!foreign(ref))issues.push(ref+': '+error.message);}
                }
                return;
            }
            if (!target.endsWith('.json')) return;
            const value = JSON.parse(bytes), refs = new Set();
            const add = (ref, kind) => { if (typeof ref === 'string' && !ref.startsWith('#') && !ref.includes('builtin/')) refs.add(resourceTarget(ref, kind)); };
            if (!(this.contentPack?.kind==='mod' && builtInItemParents.has(value.parent))) add(value.parent, 'models');
            if (target.includes('/particles/')) {
                for (const ref of (Array.isArray(value.textures) ? value.textures : [])) {
                    if (typeof ref === 'string') {
                        const [ns, p] = ref.includes(':') ? ref.split(':') : ['minecraft', ref];
                        refs.add(`assets/${ns}/textures/particle/${p}.png`);
                    }
                }
            } else if (!Array.isArray(value.textures)) {
                for (const ref of Object.values(value.textures || {})) add(ref, 'textures');
            }
            const walk = obj => { if (!obj || typeof obj !== 'object') return; if (typeof obj.model === 'string') add(obj.model, 'models'); for (const child of Object.values(obj)) if (typeof child === 'object') walk(child); };
            walk(value.variants); walk(value.multipart); walk(value.overrides);
            for(const dependency of this.contentPack?.dependencies?.[target] || [])refs.add(dependency);
            for (const ref of refs) try { visit(ref); } catch (e) {
                if (foreign(ref)) continue; // runtime-host namespace: provided by the composed stack, never locally
                issues.push(`${ref}: ${e.message}`);
            }
        };
        try { visit(target); } catch (e) { issues.push(e.message); }
        const dependencies = [...files].map(([target, bytes]) => ({target, sha256: sha256(bytes)})).sort((a,b) => a.target.localeCompare(b.target));
        const identity = {...(this.contentPack?.kind==='mod'?{pack:this.contentPack.id}:{}),target, properties: asset.properties, tags: asset.tags, dependencies, issues};
        if(asset.generator)identity.generator=asset.generator;
        if(asset.views?.length)identity.renderer=rendererId;
        if(asset.authoring?.sourceSha256)identity.source=asset.authoring.sourceSha256;
        let portrait;
        const studio=asset.authoring?.studio;
        if(studio) {
            identity.studio=studio.sha256;
            try {
                check(asset.authoring.status==='matches-export' && dependencies.every(d=>studio.exports?.[d.target]===d.sha256),'Outdated studio export');
                const root=this.contentPack.sources,path=containedPath(root,studio.path);
                const rel=relative(realpathSync(root),realpathSync(path));
                check(rel && !rel.startsWith('../') && rel!=='..' && statSync(path).size<=8388608,'Invalid studio path');
                const bytes=readFileSync(path);
                check(bytes.readUInt32BE()===0x89504e47 && sha256(bytes)===studio.sha256,'Studio image hash mismatch');
                portrait=bytes;
            }catch(e){issues.push(e.message);}
        }
        return {asset, files, dependencies, issues, portrait, fingerprint: hash(identity)};
    }
    studio(evidence,view) {
        const {fingerprint}=evidence;
        check(evidence.asset.views?.includes(view),'Invalid preview view');
        if(view==='studio')check(evidence.portrait,'Re-export the Blockbench studio view');
        const row=this.db.prepare('SELECT sha,png FROM studio_images WHERE fingerprint=? AND view=?').get(fingerprint,view);
        if(row && sha256(row.png)===row.sha) {
            this.db.prepare('INSERT OR IGNORE INTO studio_history VALUES (?,?,?,?)').run(evidence.asset.target,fingerprint,
                new Date().toISOString(),json({rendererId,generator:evidence.asset.generator,dependencies:evidence.dependencies}));
            return {bytes:Buffer.from(row.png),sha256:row.sha};
        }
        const bytes=evidence.portrait||renderCatalogPreview(evidence,view),sha=sha256(bytes);
        this.transaction(()=>{
            this.db.prepare('INSERT OR IGNORE INTO studio_history VALUES (?,?,?,?)').run(evidence.asset.target,fingerprint,
                new Date().toISOString(),json({rendererId,generator:evidence.asset.generator,dependencies:evidence.dependencies}));
            this.db.prepare('INSERT OR REPLACE INTO studio_images VALUES (?,?,?,?)').run(fingerprint,view,sha,bytes);
        });
        return {bytes,sha256:sha};
    }
    previous(target,fingerprint,view) {
        const row=this.db.prepare('SELECT sha,png FROM studio_images JOIN studio_history USING(fingerprint) WHERE target=? AND fingerprint=? AND view=?').get(target,fingerprint,view);
        check(row && sha256(row.png)===row.sha,'Unknown or incomplete preview revision');
        return Buffer.from(row.png);
    }
    review(target) {
        const evidence=this.evidence(target);
        const record=this.db.prepare('SELECT record FROM catalog_grades WHERE target=?').get(target);
        const grading=record?JSON.parse(record.record):null;
        const history=this.db.prepare('SELECT record FROM catalog_grade_history WHERE target=? ORDER BY id DESC LIMIT 12')
            .all(target).map(r=>JSON.parse(r.record));
        const {asset,fingerprint,dependencies,issues}=evidence;
        const previews=(asset.views||[]).map(view=>{
            try {return {view,sha256:this.studio(evidence,view).sha256};}
            catch(error) {return {view,error:error.message};}
        });
        if(grading)grading.stale=grading.fingerprint!==fingerprint;
        const previous=this.db.prepare(`SELECT fingerprint,created,view,sha FROM studio_history JOIN studio_images USING(fingerprint)
            WHERE target=? AND fingerprint!=? ORDER BY created DESC,view LIMIT 12`).all(target,fingerprint);
        return {asset,fingerprint,dependencies,issues,previews,previous,grading,history};
    }
    grade(input,person) {
        const {target,grade,classification='',tags=[],note='',version,fingerprint}=input;
        const review=this.review(target);
        check(review.fingerprint===fingerprint,'Stale review inputs. Reopen this asset.');
        check((review.grading?.version||0)===version,'Grade changed. Reopen this asset.');
        const id=randomUUID();
        const manifest={schema:1,id,pack:this.contentPack?.id||'core',entries:[{target,version,fingerprint,
            dependencies:review.dependencies,issues:review.issues,previews:review.previews}]};
        this.db.prepare('INSERT INTO catalog_batches (id,manifest) VALUES (?,?)').run(id,json(manifest));
        this.importGrades({schema:1,batch:id,by:person.name,entries:[{target,grade,classification,tags,note}]});
        return this.review(target);
    }
    exportBatch(input, output) {
        check(!existsSync(output), 'Batch output already exists; choose a new directory');
        const selection = this.query(input);
        check(selection.assets.length > 0, 'No assets match the batch filters');
        const id = randomUUID(), entries = [];
        mkdirSync(output, {recursive: true});
        for (const asset of selection.assets) {
            const evidence = this.evidence(asset.target,false);
            for (const [target, bytes] of evidence.files) { const path = containedPath(output, 'files/' + target); mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, bytes); }
            const previews=[];
            for(const view of asset.views||[]) {
                try {
                    const image=this.studio(evidence,view);
                    const path='previews/'+evidence.fingerprint+'-'+view+'.png';
                    mkdirSync(join(output,'previews'),{recursive:true});
                    writeFileSync(join(output,path),image.bytes);
                    previews.push({target:asset.target,sha256:image.sha256,path,kind:'studio',view});
                } catch(error) {previews.push({view,error:error.message});}
            }
            const {properties, tags, grading, ...metadata} = asset;
            entries.push({target: asset.target, metadata, properties: asset.properties, tags: asset.tags, fingerprint: evidence.fingerprint, version: asset.grading?.version || 0,
                dependencies: evidence.dependencies, previews, images: evidence.dependencies.filter(d => d.target.endsWith('.png')).map(d => ({...d, path: 'files/' + d.target, kind: 'texture-source'})), issues: evidence.issues});
        }
        const manifest = {schema: 1, pack:this.contentPack?.id || 'core',kind: 'content-forge-grading-batch', id, createdAt: new Date().toISOString(), filters: input, total: selection.total, nextOffset: selection.offset + entries.length, entries};
        writeFileSync(join(output, 'manifest.json'), json(manifest) + '\n');
        writeFileSync(join(output, 'grades.json'), JSON.stringify({schema: 1, batch: id, by: '', entries: entries.map(e => ({target: e.target, grade: null, classification: '', tags: [], note: ''}))}, null, 2) + '\n');
        const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
        writeFileSync(join(output, 'sheet.html'), `<!doctype html><meta charset="utf-8"><title>Grading batch</title><style>body{font:14px system-ui;background:#111;color:#ddd}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}article{border:1px solid #777;padding:12px;overflow-wrap:anywhere}img{width:100%;height:auto;object-fit:contain;image-rendering:pixelated;background:#555}pre{white-space:pre-wrap}</style><h1>Grading batch</h1><p>These studio views and source textures are not consumer captures. Verify lighting, entities and placement in game before approval.</p><div class="grid">${entries.map(e => `<article><b>${escape(e.target)}</b><div>${(e.previews.some(i=>i.path)?e.previews.filter(i=>i.path):e.images).map(i => `<img alt="${escape(i.target)}" src="${escape(i.path)}">`).join('')}</div><pre>${escape(JSON.stringify(e.properties, null, 2))}</pre><p>${escape(e.issues.join('; '))}</p></article>`).join('')}</div>`);
        this.db.prepare('INSERT INTO catalog_batches (id, manifest) VALUES (?, ?)').run(id, json(manifest));
        return manifest;
    }
    importGrades(result, {dryRun = false} = {}) {
        check(result?.schema === 1 && typeof result.by === 'string' && result.by.trim() && result.by.length <= 200 && Array.isArray(result.entries) && result.entries.length > 0, 'Grades require schema 1, by, and entries');
        const batch = this.db.prepare('SELECT * FROM catalog_batches WHERE id = ?').get(result.batch);
        check(batch, 'Unknown grading batch');
        const resultHash = hash(result);
        if (batch.result_hash === resultHash) return {imported: 0, repeated: true};
        check(!batch.result_hash, 'Batch was already imported with different grades');
        const manifest = JSON.parse(batch.manifest), targets = new Set();
        this.refresh();
        return this.transaction(() => {
            for (const entry of result.entries) {
                const original = manifest.entries.find(e => e.target === entry.target);
                check(original && !targets.has(entry.target), 'Unknown or duplicate batch target'); targets.add(entry.target);
                check(['pass', 'needs-work', 'reject'].includes(entry.grade), 'Grade must be pass, needs-work, or reject');
                check(typeof entry.classification === 'string' && entry.classification.length <= 200 && typeof entry.note === 'string' && entry.note.length <= 4000, 'Invalid classification or note');
                check(Array.isArray(entry.tags) && entry.tags.length <= 50 && entry.tags.every(t => typeof t === 'string' && /^[a-zA-Z0-9_.:/-]{1,80}$/.test(t)), 'Invalid classification tags');
                check(original.dependencies.some(d => d.target === entry.target) && original.issues.length === 0, `Asset has missing or incomplete evidence: ${entry.target}`);
                check(this.evidence(entry.target,false).fingerprint === original.fingerprint, `Stale batch inputs: ${entry.target}`);
                const previous = this.db.prepare('SELECT version FROM catalog_grades WHERE target = ?').get(entry.target);
                check((previous?.version || 0) === original.version, `Grade changed since export: ${entry.target}`);
                if (!dryRun) {
                    const version = original.version + 1, record = {...entry, tags: [...new Set(entry.tags)], version, by: result.by.trim(), at: new Date().toISOString(), batch: result.batch, fingerprint: original.fingerprint};
                    this.db.prepare('INSERT INTO catalog_grades VALUES (?, ?, ?) ON CONFLICT(target) DO UPDATE SET version=excluded.version, record=excluded.record').run(entry.target, version, json(record));
                    this.db.prepare('INSERT INTO catalog_grade_history (target, record) VALUES (?, ?)').run(entry.target, json(record));
                }
            }
            if (!dryRun) this.db.prepare('UPDATE catalog_batches SET result_hash = ? WHERE id = ?').run(resultHash, result.batch);
            return {imported: dryRun ? 0 : result.entries.length, validated: result.entries.length, dryRun};
        });
    }
}

export function coreKindCounts(config,textures){
    const kinds={};
    const path=join(config.repoRoot,'db/asset-index.db');
    if(!existsSync(path))throw Error('Core index unavailable');
    const db=new DatabaseSync(path,{readOnly:true});
    try{
        if(textures){
            for(const {target,family} of db.prepare("SELECT target,family FROM assets WHERE kind='textures' ORDER BY target").iterate()){
                textures.push({target,family:family||target.split('/').at(-1).replace(/\.png$/,'')});
            }
        }
        for(const {kind,count} of db.prepare('SELECT kind,count(*) count FROM assets GROUP BY kind').all())kinds[kind]=count;
    }finally{db.close();}
    return kinds;
}
