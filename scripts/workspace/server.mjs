// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {catalogOptions,discoverContentPacks,selectContentPack,contentRequests} from '../content-packs.mjs';
import {sample} from '../placement.mjs';
import {studio} from './studio.mjs';
import {Registry} from './registry.mjs';
import {ModAudit,csv} from './mod-audit.mjs';
import {worldgenPanel,saveWorldgen,exportWorldgen,placements,exportPlacements} from './worldgen.mjs';
import {CharacterReview} from './character-review.mjs';
import {ClipReviews} from './clip-reviews.mjs';
import {CharacterDrafts,DRAFT_PACK} from './character-drafts.mjs';
import {AssetCatalog} from './asset-catalog.mjs';
import {loadConfig} from '../config.mjs';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {MAX_SOURCE_BYTES} from './store.mjs';
import {WorkspaceSessions} from './sessions.mjs';
import {sha256, containedPath} from '../asset-files.mjs';
import {captureCandidate} from './minosoft.mjs';
import {constructionDashboard,constructionReport} from './construction.mjs';
import {randomUUID} from 'node:crypto';

const staticFiles = new Map([['/registry.js',['registry.js','text/javascript']],['/audit.js',['audit.js','text/javascript']],['/worldgen.js',['worldgen.js','text/javascript']],['/assets', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']], ['/style.css', ['style.css', 'text/css']]]);
for(const [path,file,type] of [
    ['/review-board.js','review-board.js','text/javascript'],['/review-board.css','review-board.css','text/css'],
    ['/studio.js','studio.js','text/javascript'],
    ['/motion-studies.js','motion-studies.js','text/javascript'],
    ['/art-studio.js','art-studio.js','text/javascript'],
    ['/build-studio.js','build-studio.js','text/javascript'],
    ['/workbenches.js','workbenches.js','text/javascript'],
    ['/art-studio.css','art-studio.css','text/css'],
    ['/motion-studies.css','motion-studies.css','text/css'],
    ['/workbenches.css','workbenches.css','text/css'],
    ['/','journey.html','text/html'],['/workspace.js','workspace.js','text/javascript'],
    ['/docs','../../docs/animation-journey/guides.html','text/html'],
    ['/docs/','../../docs/animation-journey/guides.html','text/html'],
    ['/journey','journey.html','text/html'],['/journey.js','journey.js','text/javascript'],
    ['/practice.js','practice.js','text/javascript'],['/journey-author.js','journey-author.js','text/javascript'],['/journey-map.js','journey-map.js','text/javascript'],
    ['/journey.css','../../docs/animation-journey/journey.css','text/css'],
    ['/sample.json','../../docs/animation-journey/sample.json','text/plain']
])staticFiles.set(path,[file,type]);
export function createWorkspaceServer(store, {editor = null, authenticated = false, workflow = null, assetOutDir = loadConfig().outDir, access = null} = {}) {
    if(access&&(!authenticated||new URL(access.origin).protocol!=='https:'))throw Error('Hosted access requires authenticated HTTPS');
    const sessions = new WorkspaceSessions(store, editor);
    const assets = new AssetCatalog({repoRoot: store.repoRoot, outDir: assetOutDir});
    const packCatalogs=new Map([['core',assets]]), packConfig={repoRoot:store.repoRoot,outDir:assetOutDir};
    const scopedAssets=(id='core')=>{
        if(packCatalogs.has(id))return packCatalogs.get(id);
        const catalog=new AssetCatalog(catalogOptions(packConfig,id));packCatalogs.set(id,catalog);return catalog;
    };
    const drafts=new CharacterDrafts(store);
    const characters=new CharacterReview(packConfig,drafts);
    let audit, registry, clips;
    let activeCapture = null, captureController = null;
    const server = createServer(async (req, res) => {
        const send = (status, body, type = 'application/json', headers = {}) => {
            res.writeHead(status, {'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
                'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'", ...headers});
            res.end(type === 'application/json' ? JSON.stringify(body) : body);
        };
        try {
            const origin=access?.origin??`http://127.0.0.1:${server.address().port}`;
            const host=new URL(origin).host;
            if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin)) return send(403, {error: 'Use the workspace origin'});
            const url=new URL(req.url,origin);
            if(url.origin!==origin)return send(403,{error:'Invalid origin'});
            const path=url.pathname;
            const key=access?'__Host-forge=':'forge_login=';
            const cookie = req.headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(key))?.slice(key.length);
            const identity = () => sessions.authenticate(cookie);
            const readJSON = async () => {
                if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') throw new Error('Operation requires same-origin JSON');
                const chunks = []; let size = 0;
                for await (const chunk of req) { size += chunk.length; if (size > 24 * 1024 * 1024) throw new Error('Request exceeds 24 MiB'); chunks.push(chunk); }
                return JSON.parse(Buffer.concat(chunks).toString('utf8'));
            };
            if(access){
                if(path==='/api/login')return send(403,{error:'Use single sign-on'});
                if(path==='/api/logout'&&req.method==='POST'){
                    await readJSON();
                    sessions.logout(cookie);
                    return send(200,{},'application/json',{'Set-Cookie':'__Host-forge=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'});
                }
                if(await access.handle({req,url,send,identity,sessions}))return;
            }
            if (req.method === 'POST' && path === '/api/login') {
                const {person, secret} = sessions.login((await readJSON()).token);
                return send(200, {person}, 'application/json', {'Set-Cookie': `forge_login=${secret}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`});
            }
            if (req.method === 'GET' && path === '/api/identity') {
                try { return send(200, {person: identity(), authenticated, editor: editor?.id}); }
                catch { return send(200, {person: null, authenticated, editor: editor?.id}); }
            }
            if (req.method === 'POST' && path === '/api/logout') { await readJSON(); return send(200, {}, 'application/json', {'Set-Cookie': 'forge_login=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'}); }
            if (req.method === 'GET' && staticFiles.has(path)) {
                const [file, type] = staticFiles.get(path);
                return send(200, readFileSync(new URL(file, import.meta.url)), type,type==='text/html'&&path!=='/assets'?{
                    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
                }:{});
            }
            if (authenticated) { try { identity(); } catch (error) { return send(401, {error: error.message}); } }
            if (req.method === 'GET' && path.startsWith('/editor/')) {
                identity();
                if (!editor || !path.startsWith(`/editor/${editor.id}/`)) return send(404, {error: 'Unknown pinned editor build'});
                const target = decodeURIComponent(path.slice(`/editor/${editor.id}/`.length));
                const entry = editor.manifest.files.find(f => f.path === target);
                if (!entry) return send(404, {error: 'Unknown editor file'});
                const bytes = readFileSync(containedPath(editor.path, target));
                if (sha256(bytes) !== entry.sha256) throw new Error('Pinned editor file hash mismatch');
                const extension = target.split('.').at(-1);
                const type = {html:'text/html', js:'text/javascript', css:'text/css', png:'image/png', svg:'image/svg+xml', woff2:'font/woff2', woff:'font/woff', ttf:'font/ttf', json:'application/json'}[extension] || 'application/octet-stream';
                return send(200, bytes, type === 'application/json' ? 'text/plain' : type, {'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'"});
            }
            const launch = path.match(/^\/api\/families\/([a-z0-9-]+)\/editor-sessions$/);
            if (req.method === 'POST' && launch) { const input = await readJSON(); return send(201, sessions.launch(identity(), launch[1], input.revision)); }
            const operation = path.match(/^\/api\/editor-sessions\/([a-f0-9-]{36})\/(attach|ready|save|revoke|export)$/);
            if (req.method === 'POST' && operation) {
                const input = await readJSON(), person = identity();
                if (operation[2] === 'export') {
                    if (!workflow) throw new Error('Candidate export is not configured');
                    const session = sessions.bound(person, operation[1], input);
                    if (session.revision !== input.revision) throw new Error('Export must use the session saved revision');
                    return send(201, await workflow.exportCandidate(person, session, input));
                }
                const result = sessions[operation[2]](person, operation[1], input);
                return send(result.status === 'conflict' ? 409 : 200, result);
            }
            if (req.method === 'GET' && path === '/api/construction') return send(200, constructionDashboard(store.repoRoot));
            const constructionReview = path.match(/^\/api\/construction\/reviews\/([a-z0-9-]+)$/);
            if (req.method === 'GET' && constructionReview) return send(200, constructionReport(store.repoRoot, constructionReview[1]).bytes, 'text/html', {'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; frame-ancestors 'none'; object-src 'none'"});
            if(req.method==='GET'&&path==='/api/design-areas'){identity();return send(200,studio(packConfig,url.searchParams.get('area')));}
            if(req.method==='GET' && path==='/api/content-packs')return send(200,{schema:1,packs:discoverContentPacks(packConfig).map(({id,kind,name})=>({id,kind,name}))});
            if(req.method==='GET' && path==='/api/content-requests') {
                const id=new URL(req.url,`http://${host}`).searchParams.get('pack') || 'core';
                return send(200,{schema:1,pack:id,requests:contentRequests(selectContentPack(packConfig,id))});
            }
            if (req.method === 'GET' && path === '/api/assets') {
                const params = new URL(req.url, `http://${host}`).searchParams, filters = {};
                for (const key of new Set(params.keys())) if(key!=='pack')filters[key] = ['tag', 'property'].includes(key) ? params.getAll(key) : params.get(key);
                return send(200, scopedAssets(params.get('pack') || 'core').query(filters));
            }
            if(['/api/registry','/api/registry.json','/api/registry/scan'].includes(path)) {
                const actor=identity();
                registry??=new Registry(packConfig);
                if(req.method==='GET' && !path.endsWith('/scan')){
                    const download=path.endsWith('.json');
                    const report=registry.query(Object.fromEntries(new URL(req.url,'http://'+host).searchParams),download);
                    return send(200,report,'application/json',download?{'Content-Disposition':'attachment; filename="registry.json"'}:{});
                }
                if(req.method==='POST' && path.endsWith('/scan')){
                    if(actor.role!=='author')throw Error('Author access is required');
                    await readJSON();
                    return send(201,{scan:await registry.scan(actor.name)});
                }
            }
            if(['/api/mod-audit','/api/mod-audit.csv','/api/mod-audit.json','/api/mod-audit/scan','/api/mod-audit/edit','/api/mod-audit/history'].includes(path)) {
                audit??=new ModAudit(packConfig);
                if(req.method==='GET') {
                    const params=Object.fromEntries(new URL(req.url,'http://'+host).searchParams);
                    if(path.endsWith('/history'))return send(200,{edits:audit.history(params.key),usedBy:audit.dependents(Number(params.scan),params.key)});
                    const format=path.endsWith('.csv')?'csv':path.endsWith('.json')?'json':null;
                    const report=audit.query(params,!!format);
                    if(format)return send(200,format==='csv'?csv(report.rows):report,format==='csv'?'text/csv':'application/json',
                        {'Content-Disposition':'attachment; filename="mod-audit-'+(report.scan||0)+'.'+format+'"'});
                    return send(200,report);
                }
                if(req.method==='POST') {
                    const person=identity(),input=await readJSON();
                    if(path.endsWith('/scan')) {
                        if(person.role!=='author')throw Error('Author access is required');
                        return send(201,{scan:audit.scan(person.name,input.label)});
                    }
                    if(path.endsWith('/edit'))return send(200,audit.organize(input,person));
                }
            }
            if(path==='/api/character-drafts'&&req.method==='POST'){
                return send(200,drafts.importSource(await readJSON(),identity(),characters));
            }
            if(path==='/api/character-source'&&req.method==='GET'){
                if(identity().role!=='author')return send(403,{error:'Author access required'});
                const query=new URL(req.url,'http://'+host).searchParams;
                const actor=query.get('pack')===DRAFT_PACK?drafts.read(query.get('id'),Number(query.get('revision'))):
                    characters.lookup(query.get('pack'),query.get('id')).actor;
                if(actor.sourceSha256!==query.get('source'))return send(409,{error:'Source changed. Refresh the review.'});
                return send(200,actor.source,'application/octet-stream',{
                    'Content-Disposition':'attachment; filename="'+actor.pack+'-'+actor.id+'.bbmodel"'
                });
            }
            if(['/api/clips','/api/clip-proof.png','/api/clip-review','/api/clip-assignment'].includes(path)){
                const input=req.method==='POST'?await readJSON():Object.fromEntries(new URL(req.url,'http://'+host).searchParams);
                const person=identity();
                clips??=new ClipReviews(store,characters);
                if(path==='/api/clip-assignment'&&req.method==='GET')return send(200,clips.people(person));
                if(path==='/api/clip-assignment'&&req.method==='POST')return send(200,clips.assign(input,person));
                if(path==='/api/clip-proof.png'&&req.method==='GET')return send(200,clips.proof(input.hash),'image/png');
                if(path==='/api/clips'&&req.method==='GET')return send(200,input.id?clips.actor(input.pack,input.id):clips.list());
                if(path==='/api/clip-review'&&req.method==='POST')return send(201,clips.record(input,person));
            }
            if(path==='/api/character-sheets' && req.method==='POST') {
                return send(202,characters.start(await readJSON(),identity()));
            }
            if(req.method==='GET' && (path==='/api/character-sheets'||path==='/api/character-sheet.png')) {
                const params=Object.fromEntries(new URL(req.url,'http://'+host).searchParams);
                return path.endsWith('.png')?send(200,characters.image(params),'image/png'):send(200,characters.list(params));
            }
            if(path==='/api/placements' && req.method==='GET') {
                const mods=discoverContentPacks(packConfig).filter(p=>p.kind==='mod');
                return send(200,placements(mods.map(p=>scopedAssets(p.id))));
            }
            if(path==='/api/placements/map' && req.method==='POST') {
                const query=await readJSON();
                const ids=new Set(query.ids);
                if(!ids.size||ids.size>64)throw Error('Choose 1–64 sites');
                const mods=discoverContentPacks(packConfig).filter(p=>p.kind==='mod');
                const rows=placements(mods.map(p=>scopedAssets(p.id))).rows.filter(r=>ids.has(r.id));
                if(rows.length!==ids.size || rows.some(r=>r.stale||!r.eligible||!r.linear))
                    throw Error('Choose current linear random spread rules with eligible templates');
                return send(200,sample(rows,query));
            }
            if(path==='/api/placements.zip' && req.method==='POST') {
                const selection=await readJSON();
                if(selection.some(row=>row.avoid) && identity().role!=='author')throw Error('Author access is required');
                return send(200,exportPlacements(scopedAssets,selection),'application/zip',
                    {'Content-Disposition':'attachment; filename="forge-placement.zip"'});
            }
            if(req.method==='GET' && ['/api/asset-review','/api/worldgen','/api/worldgen.zip','/api/studio'].includes(path)) {
                const params=new URL(req.url,'http://'+host).searchParams;
                const catalog=scopedAssets(params.get('pack')||'core'),target=params.get('target');
                if(path==='/api/asset-review')return send(200,catalog.review(target));
                if(path==='/api/worldgen')return send(200,worldgenPanel(catalog,target));
                if(path==='/api/worldgen.zip') {
                    const data=exportWorldgen(catalog,target,Number(params.get('revision')),params.get('fingerprint'));
                    return send(200,data,'application/zip',{'Content-Disposition':'attachment; filename="'+catalog.contentPack.id+'-worldgen.zip"'});
                }
                if(params.get('archive')==='1')return send(200,catalog.previous(target,params.get('fingerprint'),params.get('view')),'image/png');
                const ev=catalog.evidence(target);
                if(params.get('fingerprint')!==ev.fingerprint)throw Error('Preview inputs have changed. Reopen the asset.');
                return send(200,catalog.studio(ev,params.get('view')).bytes,'image/png');
            }
            if(req.method==='POST' && ['/api/asset-grade','/api/worldgen'].includes(path)) {
                const input=await readJSON(),person=identity(),catalog=scopedAssets(input.pack);
                return send(200,path==='/api/asset-grade'?catalog.grade(input,person):saveWorldgen(catalog,input,person));
            }
            if (req.method === 'GET' && path === '/api/asset-thumbnail') {
                const params=new URL(req.url,`http://${host}`).searchParams, target=params.get('target'), assets=scopedAssets(params.get('pack') || 'core');
                const evidence = assets.evidence(target);
                if(evidence.asset.views?.length) {
                    const view=params.get('view')||evidence.asset.views[0];
                    if(!evidence.asset.views.includes(view))return send(400,{error:'Invalid preview view'});
                    try {return send(200,assets.studio(evidence,view).bytes,'image/png');}
                    catch(error) {if(evidence.asset.kind==='structures')return send(422,{error:error.message});}
                }
                const image = [...evidence.files].find(([name]) => name.endsWith('.png'));
                if (!image || image[1].subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') return send(404, {error: 'No valid source texture available'});
                return send(200, image[1], 'image/png');
            }
            if (req.method === 'GET' && path === '/api/asset-images') {
                const params=new URL(req.url,`http://${host}`).searchParams, target=params.get('target'), assets=scopedAssets(params.get('pack') || 'core');
                const bytes = assets.imageBytes(target);
                if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG');
                return send(200, bytes, 'image/png');
            }
            if (req.method === 'GET' && path === '/api/catalog') return send(200, {schema: 1, families: store.catalog()});
            const animationReview = path.match(/^\/api\/animation-reviews\/([a-f0-9]{64})\/([a-zA-Z0-9_.-]+)$/);
            if (req.method === 'GET' && animationReview) {
                const [, id, file] = animationReview;
                if (file === 'manifest.json') return send(200, store.animationReview(id));
                const type = file.endsWith('.png') ? 'image/png' : file === 'index.html' ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'application/octet-stream';
                return send(200, store.animationReviewFile(id, file), type);
            }
            if (req.method === 'GET' && path === '/api/candidates') return send(200, {candidates: workflow ? workflow.list() : []});
            if (req.method === 'GET' && path === '/api/jobs') return send(200, {jobs: workflow ? store.db.prepare('SELECT record FROM workspace_jobs ORDER BY rowid DESC LIMIT 30').all().map(r => JSON.parse(r.record)) : []});
            const capture = path.match(/^\/api\/candidates\/([a-f0-9]{64})\/captures$/);
            if (req.method === 'POST' && capture && workflow) {
                const person = identity(); await readJSON();
                if (activeCapture) throw new Error('A Minosoft capture is already running');
                workflow.candidate(capture[1]);
                const job = {id: randomUUID(), kind: 'minosoft-capture', candidate: capture[1], author: person.id, status: 'running', progress: 'Preparing isolated consumer', startedAt: new Date().toISOString()};
                const update = () => store.db.prepare('UPDATE workspace_jobs SET record = ? WHERE id = ?').run(JSON.stringify(job), job.id);
                store.db.prepare('INSERT INTO workspace_jobs VALUES (?, ?)').run(job.id, JSON.stringify(job));
                captureController = new AbortController();
                activeCapture = captureCandidate(workflow, capture[1], {signal: captureController.signal, onProgress: progress => { job.progress = progress; update(); }})
                    .then(result => { sessions.person(person.id); const evidence = workflow.attachEvidence(person, capture[1], result.bundle); job.evidence = evidence.id; job.status = 'complete'; })
                    .catch(error => { job.status = 'failed'; job.error = error.message; })
                    .finally(() => { job.finishedAt = new Date().toISOString(); update(); activeCapture = null; captureController = null; });
                return send(202, job);
            }
            const attachEvidence = path.match(/^\/api\/candidates\/([a-f0-9]{64})\/evidence$/);
            if (req.method === 'POST' && attachEvidence && workflow) return send(201, workflow.attachEvidence(identity(), attachEvidence[1], await readJSON()));
            const evidenceFile = path.match(/^\/api\/candidates\/([a-f0-9]{64})\/evidence\/([a-f0-9]{64})\/(.+)$/);
            if (req.method === 'GET' && evidenceFile && workflow) {
                identity(); const evidence = workflow.evidence(evidenceFile[1], evidenceFile[2]), target = decodeURIComponent(evidenceFile[3]);
                if (!evidence.files.some(f => f.path === target)) throw new Error('Unknown evidence file');
                const content = store.db.prepare('SELECT bytes FROM workspace_evidence_files WHERE evidence = ? AND path = ?').get(evidence.id, target).bytes;
                return send(200, Buffer.from(content), target.endsWith('.png') ? 'image/png' : 'application/octet-stream');
            }
            if (req.method === 'POST' && path === '/api/pack-builds' && workflow) return send(201, workflow.buildPack(identity(), (await readJSON()).selection));
            if (req.method === 'GET' && path === '/api/pack-builds' && workflow) return send(200, {builds: store.db.prepare('SELECT record FROM workspace_pack_builds ORDER BY rowid DESC').all().map(r => JSON.parse(r.record))});
            const packDownload = path.match(/^\/api\/pack-builds\/([a-f0-9]{64})\.zip$/);
            if (req.method === 'GET' && packDownload && workflow) { identity(); const pack = workflow.pack(packDownload[1]); return send(200, pack.archive, 'application/zip', {'Content-Disposition': `attachment; filename="content-forge-${pack.record.id.slice(0,12)}.zip"`}); }
            const candidateArtifact = path.match(/^\/api\/candidates\/([a-f0-9]{64})\/artifacts\/(.+)$/);
            if (req.method === 'GET' && candidateArtifact && workflow) {
                identity(); workflow.candidate(candidateArtifact[1]);
                const target = decodeURIComponent(candidateArtifact[2]), content = workflow.artifact(candidateArtifact[1], target);
                if (target === 'review.html') return send(200, content, 'text/html', {'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; frame-ancestors 'none'; object-src 'none'"});
                return send(200, content, 'application/octet-stream', {'Content-Disposition': `attachment; filename="${target.split('/').at(-1).replaceAll('"', '')}"`});
            }
            const reviewCandidate = path.match(/^\/api\/candidates\/([a-f0-9]{64})\/reviews$/);
            if (req.method === 'POST' && reviewCandidate && workflow) return send(201, workflow.review(identity(), reviewCandidate[1], await readJSON()));
            const download = path.match(/^\/api\/families\/([a-z0-9-]+)\/revisions\/([a-f0-9]{64})\/(source|family|provenance)$/);
            if (req.method === 'GET' && download) {
                const [, id, revision, kind] = download, saved = store.revision(id, revision);
                const bytes = kind === 'family' ? saved.familyBytes : saved[kind];
                return send(200, bytes, 'application/octet-stream', {'Content-Disposition': `attachment; filename="${id}-${revision.slice(0, 12)}-${kind}.${kind === 'source' ? 'bbmodel' : 'json'}"`});
            }
            const save = path.match(/^\/api\/families\/([a-z0-9-]+)\/revisions$/);
            if (req.method === 'POST' && save) {
                if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return send(403, {error: 'Save requires same-origin JSON'});
                const chunks = []; let size = 0;
                for await (const chunk of req) {
                    size += chunk.length;
                    if (size > MAX_SOURCE_BYTES * 4 / 3 + 4096) { send(413, {error: 'Source exceeds 8 MiB'}); req.resume(); return; }
                    chunks.push(chunk);
                }
                const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
                if (typeof input.sourceBase64 !== 'string') throw new Error('Source bytes are required');
                const source = Buffer.from(input.sourceBase64, 'base64');
                if (source.toString('base64') !== input.sourceBase64) throw new Error('Invalid source encoding');
                const person = authenticated ? identity() : null;
                if (person && person.role !== 'author') throw new Error('Author access is required');
                const result = store.save({familyId: save[1], expectedRevision: input.expectedRevision, source, author: person?.name || input.author, requestId: input.requestId});
                return send(result.status === 'conflict' ? 409 : 201, result);
            }
            send(404, {error: 'Not found'});
        } catch (error) { send(400, {error: error.message}); }
    });
    server.on('close', () => {characters.close();registry?.close();audit?.close();for(const catalog of packCatalogs.values())catalog.close();});
    server.shutdown = async () => { captureController?.abort(); await activeCapture; };
    return server;
}
