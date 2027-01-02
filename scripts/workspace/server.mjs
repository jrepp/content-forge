// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {catalogOptions,discoverContentPacks,selectContentPack,contentRequests} from '../content-packs.mjs';
import {activationFile} from '../e2-materials.mjs';
import {vistaFile,vistaIndex,streamVista} from './vistas.mjs';
import {sample} from '../placement.mjs';
import {studio} from './studio.mjs';
import {multiModOverview,buildDirectiveBrief} from './multi-mod.mjs';
import {analyzeModpackWorldEcology,syncModpackPbrShaders,authorModpackTransitionVariants} from './world-ecology.mjs';
import {queryEnigmaticaMods,getEnigmaticaModDetail,readEnigmaticaJarAsset,syncEnigmaticaIndex} from './enigmatica.mjs';
import {RuntimeController} from './runtimes.mjs';
import {ModLab,texture,labRoot} from './mod-lab.mjs';
import {forgeMark} from './journey-navigation.js';
import {writingScript, writingStyles} from './writing-page.mjs';
import {palette} from './design-tokens.mjs';
import {compileWorkspaceDesignSystem} from './design-system.mjs';
import {Registry} from './registry.mjs';
import {ModAudit,csv} from './mod-audit.mjs';
import {worldgenPanel,saveWorldgen,exportWorldgen,placements,exportPlacements} from './worldgen.mjs';
import {CharacterReview} from './character-review.mjs';
import {ClipReviews} from './clip-reviews.mjs';
import {CharacterDrafts,DRAFT_PACK} from './character-drafts.mjs';
import {AssetCatalog} from './asset-catalog.mjs';
import {loadConfig} from '../config.mjs';
import {createServer} from 'node:http';
import {readFileSync,existsSync,mkdirSync,writeFileSync,statSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {MAX_SOURCE_BYTES} from './store.mjs';
import {WorkspaceSessions, requirePerson} from './sessions.mjs';
import {sha256, containedPath} from '../asset-files.mjs';
import {captureCandidate} from './minosoft.mjs';
import {constructionDashboard,constructionReport} from './construction.mjs';
import {
    readCohortReview,
    enhanceCohortHtml,
    listCohortReviews,
    getCohortDesign,
    updateCohortDesign,
    getCohortCaptures,
    getCohortWorkflow,
    syncCohortCatalogGrades,
    rebuildCohortSheet,
    buildDynamicCohortSheet,
    inspectAssetCohortContext,
    updateAssetDesign
} from './cohort-reviews.mjs';
import {
    domainSchema,
    inspectDomainEntity,
    queryDomainEntities,
    executeDomainCommand,
    executeDomainBatch,
    inspectPaintTarget,
    executePaintApply
} from './domain-service.mjs';
import {
    inspectActorAnimations,
    extractClipPosePng,
    editActorAnimationDraft
} from './animation-agent.mjs';
import {
    inspectAssetCornersSync,
    listCornerDefinitions,
    composeAndBuildAssetCorner
} from './asset-corners.mjs';
import {getPipelineStatus,planPipelineWork} from '../pipeline.mjs';
import {discoverLaneContext,routeTargetToLane} from '../../producers/index.mjs';
import {
    sourceImageStatus,
    inspectSourceImage,
    readSourceImageBlob,
    updateSourceImage,
    batchUpdateSourceImages,
    resyncSourceImages,
    rollbackSourceImage
} from '../../producers/raster/source-images.mjs';
import {syncIndexedTargets} from '../db.mjs';
import {renderScene} from '../review/block-sheet.mjs';
import {decodePNG, encodePNG} from '../../producers/raster/png.mjs';
import {resourceTarget} from '../review/resolve.mjs';
import {WorkspaceEventHub, WorkspaceJobRunner, runModAuditWorker} from './jobs.mjs';
import {randomUUID} from 'node:crypto';
import {GameBridge, handleGameRequest} from './game-bridge.mjs';
import {fileURLToPath} from 'node:url';
import {build} from 'rolldown';

// Serve the same-origin browser entry with its locked npm dependencies.
let platformBundle,designSystemBundle;
async function platformScript(){
    platformBundle??=build({
        input:fileURLToPath(new URL('./platform.js',import.meta.url)),
        // The CLI-only process import in Effection is eliminated by tree shaking.
        platform:'browser',external:['node:process'],write:false,output:{format:'iife'}
    }).then(result=>result.output[0].code);
    return platformBundle;
}
async function designSystemStyles(){
    designSystemBundle??=compileWorkspaceDesignSystem();
    return designSystemBundle;
}

// Old Bliss proofs can outlive a renderer upgrade in an existing workspace.
// Resolve the renderer timestamp once, without re-auditing cached scenes.
const blissRendererTime = statSync(new URL('../review/bliss-raster.mjs', import.meta.url)).mtimeMs;
function needsCornerRender(path, bliss, repoRoot) {
    const file = statSync(path, {throwIfNoEntry: false});
    const activation = statSync(activationFile(repoRoot), {throwIfNoEntry: false});
    return !file || file.mtimeMs < (activation?.mtimeMs ?? 0) || (bliss && file.mtimeMs < blissRendererTime);
}

const staticFiles = new Map();
const scripts=[
    'shell','app','registry','audit','enigmatica-tool','cohort-tool','cohort-live','interaction-bar','worldgen','library','family-tool','construction',
    'paint','jelli-paint','paint-project','studio','overview','world-studio','review-studio',
    'motion-studies','art-studio','build-studio','mod-lab','stack-studio','scene-blocks','work-queue','vista-gallery','palette-dock','review-board'
];
const styles=['style','shell','paint','review-board','art-studio','motion-studies','workbenches','stack-studio','vista-gallery','cohort-live'];
for(const [path,file,type] of [
    ['/assets','index.html','text/html'],['/paint','paint.html','text/html'],
    ...scripts.map(id=>['/'+id+'.js',id+'.js','text/javascript']),
    ...styles.map(id=>['/'+id+'.css',id+'.css','text/css']),
    ['/writing','writing/index.html','text/html'],
    ['/','journey.html','text/html'],['/workspace.js','workspace.js','text/javascript'],
    ['/docs','../../docs/animation-journey/guides.html','text/html'],
    ['/docs/','../../docs/animation-journey/guides.html','text/html'],
    ['/journey','journey.html','text/html'],['/journey.js','journey.js','text/javascript'],
    ['/practice.js','practice.js','text/javascript'],['/journey-author.js','journey-author.js','text/javascript'],['/journey-map.js','journey-map.js','text/javascript'],
    ['/journey.css','../../docs/animation-journey/journey.css','text/css'],
    ['/sample.json','../../docs/animation-journey/sample.json','text/plain']
])staticFiles.set(path,[file,type]);
export function createWorkspaceServer(store, {editor = null, authenticated = false, workflow = null, assetOutDir = loadConfig().outDir, assetIndex = {}, access = null, localDev = null} = {}) {
    if(access&&(!authenticated||new URL(access.origin).protocol!=='https:'))throw Error('Hosted access requires authenticated HTTPS');
    if(access&&localDev)throw Error('Local dev passwordless override is restricted to loopback without hosted access');
    const devState = localDev ? {
        enabled: Boolean(localDev.enabled),
        author: String(localDev.author || 'Local Author').trim(),
        role: ['author', 'reviewer'].includes(localDev.role) ? localDev.role : 'author',
        persistPath: localDev.persistPath || null
    } : null;
    const persistDevState = () => {
        if (!devState?.persistPath) return;
        mkdirSync(dirname(devState.persistPath), {recursive: true});
        writeFileSync(devState.persistPath, JSON.stringify({
            schema: 1,
            enabled: devState.enabled,
            author: devState.author,
            role: devState.role,
            updatedAt: new Date().toISOString()
        }, null, 2) + '\n');
    };
    const sessions = new WorkspaceSessions(store, editor);
    const assets = new AssetCatalog({repoRoot: store.repoRoot, outDir: assetOutDir, ...assetIndex});
    const packCatalogs=new Map([['core',assets]]), packConfig={repoRoot:store.repoRoot,outDir:assetOutDir};
    const scopedAssets=(id='core')=>{
        if(packCatalogs.has(id))return packCatalogs.get(id);
        const catalog=new AssetCatalog(catalogOptions(packConfig,id));packCatalogs.set(id,catalog);return catalog;
    };
    const drafts=new CharacterDrafts(store);
    const characters=new CharacterReview(packConfig,drafts);
    const runtimeConfig={...loadConfig(),repoRoot:store.repoRoot,outDir:assetOutDir};
    const events = new WorkspaceEventHub();
    const game = new GameBridge(store, {workflow, events});
    const jobRunner = new WorkspaceJobRunner(store, events);
    const lab=new ModLab(runtimeConfig);
    let audit, registry, clips, runtimes;
    let activeCapture = null, captureController = null;
    const enqueueStandardJob = (kind, body = {}, actor) => {
        if (kind === 'registry-scan') {
            return jobRunner.enqueue({
                kind,
                label: body.label || 'Modpack registry scan',
                author: actor.id,
                actorName: actor.name
            }, async ({reportProgress}) => {
                reportProgress('Scanning configured modpacks');
                registry ??= new Registry(packConfig);
                const scan = Number(await registry.scan(actor.name));
                events.emit('registry:updated', {scan, by: actor.name});
                return {scan};
            });
        }
        if (kind === 'mod-audit-scan') {
            const label = String(body.label || '').slice(0, 120);
            return jobRunner.enqueue({
                kind,
                label: label || 'Mod audit snapshot',
                author: actor.id,
                actorName: actor.name,
                params: {label}
            }, async ({signal, reportProgress}) => {
                reportProgress('Auditing pack inventories in worker process');
                const scan = await runModAuditWorker(packConfig, {author: actor.name, label, signal});
                events.emit('audit:updated', {scan, by: actor.name});
                return {scan};
            });
        }
        if (kind === 'enigmatica-index') {
            const action = body.action || 'index';
            return jobRunner.enqueue({
                kind,
                label: body.label || `Enigmatica 2 (${action})`,
                author: actor.id,
                actorName: actor.name,
                params: {action}
            }, async ({reportProgress}) => {
                reportProgress(`Running Enigmatica 2 ${action}`);
                const synced = await syncEnigmaticaIndex(packConfig, {action, source: body.source || null});
                events.emit('enigmatica:updated', {action, by: actor.name});
                return {summary: synced.summary || null};
            });
        }
        throw new Error('Unsupported job kind; expected registry-scan, mod-audit-scan, or enigmatica-index');
    };
    const server = createServer(async (req, res) => {
        const send = (status, body, type = 'application/json', headers = {}) => {
            res.writeHead(status, {'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
                'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'", ...headers});
            res.end(type === 'application/json' ? JSON.stringify(body) : body);
        };
        const sendBinary = (bytes, type = 'image/png', {immutable = false, etag = null, headers = {}} = {}) => {
            const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
            const tag = `"${etag || sha256(buf).slice(0, 32)}"`;
            const baseHeaders = {
                'Content-Type': type,
                'ETag': tag,
                'Cache-Control': immutable ? 'private, max-age=3600' : 'private, no-cache',
                'X-Content-Type-Options': 'nosniff',
                'Referrer-Policy': 'no-referrer',
                ...headers
            };
            const inm = req.headers['if-none-match'];
            if (inm && inm.split(',').map(s => s.trim().replace(/^W\//, '')).includes(tag)) {
                res.writeHead(304, baseHeaders);
                res.end();
                return;
            }
            res.writeHead(200, baseHeaders);
            res.end(buf);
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
            const authHeader = String(req.headers.authorization || '').trim();
            const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
            const hasValidBearer = () => {
                if (!bearer) return false;
                sessions.authenticate(bearer);
                return true;
            };
            const identity = () => {
                if (bearer) return sessions.authenticate(bearer);
                try { return sessions.authenticate(cookie); }
                catch (error) {
                    if (devState?.enabled) return sessions.localDevPerson({name: devState.author, role: devState.role});
                    throw error;
                }
            };
            const readJSON = async () => {
                const ct = String(req.headers['content-type'] || '').split(';')[0].trim();
                if (ct !== 'application/json' || (req.headers.origin !== origin && !hasValidBearer())) {
                    throw new Error('Operation requires same-origin JSON');
                }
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
                const localDevInfo = devState ? {available: true, enabled: devState.enabled, author: devState.author, role: devState.role} : null;
                try { return send(200, {person: identity(), authenticated, localDev: localDevInfo, editor: editor?.id}); }
                catch { return send(200, {person: null, authenticated, localDev: localDevInfo, editor: editor?.id}); }
            }
            if (req.method === 'POST' && path === '/api/dev-access' && devState) {
                const body = await readJSON();
                if (typeof body.enabled === 'boolean') devState.enabled = body.enabled;
                if (['author', 'reviewer'].includes(body.role)) devState.role = body.role;
                if (typeof body.author === 'string' && body.author.trim() && body.author.length <= 200) devState.author = body.author.trim();
                persistDevState();
                // Clear any overriding one-time cookie when switching to passwordless dev persona
                if (cookie) sessions.logout(cookie);
                const person = devState.enabled ? sessions.localDevPerson({name: devState.author, role: devState.role}) : null;
                return send(200, {
                    ok: true,
                    person,
                    localDev: {available: true, enabled: devState.enabled, author: devState.author, role: devState.role}
                }, 'application/json', {'Set-Cookie': 'forge_login=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
            }
            if (req.method === 'POST' && path === '/api/logout') {
                await readJSON();
                sessions.logout(cookie);
                return send(200, {}, 'application/json', {'Set-Cookie': 'forge_login=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});
            }
            if(req.method==='GET'&&path==='/favicon.ico')return send(200,forgeMark(palette),'image/svg+xml');
            if(req.method==='GET'&&path==='/platform.js')return send(200,await platformScript(),'text/javascript');
            if(req.method==='GET'&&path==='/design-system.css')return send(200,await designSystemStyles(),'text/css');
            if(req.method==='GET'&&path==='/writing.js')return send(200,writingScript('subject','app'),'text/javascript');
            if(req.method==='GET'&&path==='/writing.css')return send(200,writingStyles('app'),'text/css');
            if (req.method === 'GET' && staticFiles.has(path)) {
                const [file, type] = staticFiles.get(path);
                return send(200, readFileSync(new URL(file, import.meta.url)), type,type==='text/html'&&path!=='/assets'?{
                    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
                }:{});
            }
            // A game server has its own kind of token. It opens these requests and no others, and no other token opens them.
            if (await handleGameRequest(game, {req, url, bearer, send})) return;
            if (authenticated) { try { identity(); } catch (error) { return send(401, {error: error.message}); } }
            if (req.method === 'GET' && path === '/api/events') {
                let actor = null;
                try { actor = identity(); } catch {}
                events.subscribe(req, res, actor);
                return;
            }
            if (['/api/domain', '/api/domain/inspect', '/api/domain/query', '/api/domain/act', '/api/domain/batch', '/api/trajectory'].includes(path)) {
                let actor = {name: 'Local Author', role: 'author'};
                if (authenticated || bearer) actor = identity();
                const domainCtx = {
                    repoRoot: store.repoRoot,
                    outDir: assetOutDir,
                    packConfig,
                    runtimeConfig,
                    store,
                    scopedAssets,
                    workflow,
                    events,
                    characters,
                    drafts,
                    getClips: () => (clips ??= new ClipReviews(store, characters)),
                    getGame: () => game,
                    enqueueJob: enqueueStandardJob,
                    getRuntimes: () => {
                        runtimes ??= new RuntimeController(runtimeConfig);
                        runtimes.setWorkspacePort(server.address()?.port || null);
                        return runtimes;
                    },
                    actor
                };
                if (req.method === 'GET' && path === '/api/domain') {
                    return send(200, domainSchema());
                }
                if (req.method === 'GET' && path === '/api/domain/inspect') {
                    const refParam = url.searchParams.get('ref') || '';
                    return send(200, await inspectDomainEntity(refParam, domainCtx));
                }
                if (req.method === 'GET' && path === '/api/domain/query') {
                    const params = Object.fromEntries(url.searchParams);
                    const qKind = params.domain || params.type || 'assets';
                    delete params.domain;
                    delete params.type;
                    return send(200, queryDomainEntities(qKind, params, domainCtx));
                }
                if (req.method === 'POST' && path === '/api/domain/act') {
                    const body = await readJSON();
                    try {
                        const result = await executeDomainCommand(body, domainCtx);
                        return send(200, result);
                    } catch (err) {
                        return send(err.code === 'FORBIDDEN' ? 403 : err.code === 'JOB_CONFLICT' ? 409 : 400, {error: err.message});
                    }
                }
                if (req.method === 'POST' && path === '/api/domain/batch') {
                    const body = await readJSON();
                    try {
                        const result = await executeDomainBatch(body, domainCtx);
                        return send(200, result);
                    } catch (err) {
                        return send(err.code === 'FORBIDDEN' ? 403 : 400, {error: err.message});
                    }
                }
                if (req.method === 'GET' && path === '/api/trajectory') {
                    const params = Object.fromEntries(url.searchParams);
                    return send(200, queryDomainEntities('trajectory', params, domainCtx));
                }
            }
            if(['/api/invitations','/api/invitations/renew','/api/invitations/revoke','/api/invitations/agent-token'].includes(path)){
                const actor=identity();
                if(req.method==='GET'&&path==='/api/invitations'){
                    return send(200,{schema:1,people:sessions.listPeople()});
                }
                if(req.method==='POST'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    // Otherwise an agent could invite a person and sign in as one.
                    if(actor.kind!=='local'||path!=='/api/invitations/agent-token')requirePerson(actor,'Managing access');
                    const body=await readJSON();
                    if(path==='/api/invitations'){
                        return send(201,sessions.invite({name:body.name,role:body.role||'reviewer',expiresInMinutes:body.expiresInMinutes??120}));
                    }
                    if(path==='/api/invitations/agent-token'){
                        return send(201,sessions.mintAgentToken({name:body.name,role:body.role||'author',expiresInHours:body.expiresInHours??168}));
                    }
                    if(path==='/api/invitations/renew'){
                        return send(200,sessions.renew(String(body.person||''),{expiresInMinutes:body.expiresInMinutes??120}));
                    }
                    if(path==='/api/invitations/revoke'){
                        const targetId=String(body.person||'');
                        if(targetId===actor.id)throw new Error('Sign out instead of revoking your active session');
                        sessions.revokePerson(targetId);
                        return send(200,{ok:true,revoked:targetId});
                    }
                }
            }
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
                if (operation[2] === 'save') events.emit('family:updated', {status: result.status, revision: result.revision, by: person.name});
                return send(result.status === 'conflict' ? 409 : 200, result);
            }
            if (req.method === 'GET' && path === '/api/construction') return send(200, constructionDashboard(store.repoRoot));
            if (req.method === 'GET' && path === '/api/pipeline') {
                return send(200, getPipelineStatus({
                    root: store.repoRoot,
                    packId: url.searchParams.get('pack') || 'core',
                    config: {...runtimeConfig, outDir: assetOutDir},
                    store
                }));
            }
            if (req.method === 'GET' && path === '/api/pipeline/route') {
                const target = url.searchParams.get('target') || '';
                if (!target.trim()) return send(400, {error: 'Provide ?target=<asset-path-or-forge-ref>'});
                const ctx = discoverLaneContext(store.repoRoot, {...runtimeConfig, outDir: assetOutDir});
                return send(200, routeTargetToLane(target, {context: ctx, root: store.repoRoot}));
            }
            if (req.method === 'GET' && path === '/api/pipeline/plan') {
                return send(200, planPipelineWork({
                    root: store.repoRoot,
                    packId: url.searchParams.get('pack') || 'core',
                    laneFilter: url.searchParams.get('lane') || null,
                    includePlaceholders: url.searchParams.get('placeholders') === '1',
                    includeDirectives: url.searchParams.get('directives') !== '0',
                    limit: Number(url.searchParams.get('limit') || 120),
                    config: {...runtimeConfig, outDir: assetOutDir},
                    store
                }));
            }
            const constructionReview = path.match(/^\/api\/construction\/reviews\/([a-z0-9-]+)$/);
            if (req.method === 'GET' && constructionReview) return send(200, constructionReport(store.repoRoot, constructionReview[1]).bytes, 'text/html', {'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'"});
            const cohortSheet = path.match(/^\/reviews\/([a-z0-9-]+)\.(html|json)$/);
            if (req.method === 'GET' && cohortSheet) {
                const review = readCohortReview(store.repoRoot, cohortSheet[1]);
                if (cohortSheet[2] === 'json') return send(200, review.evidence);
                if (url.searchParams.get('raw') === '1') {
                    return send(200, review.html, 'text/html', {
                        'Content-Disposition': `attachment; filename="${cohortSheet[1]}.html"`,
                        'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'"
                    });
                }
                return send(200, enhanceCohortHtml(review.html), 'text/html', {
                    'Content-Security-Policy': "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; object-src 'none'"
                });
            }
            if (req.method === 'GET' && path === '/api/reviews') {
                return send(200, listCohortReviews(store.repoRoot, {
                    q: url.searchParams.get('q') || '',
                    group: url.searchParams.get('group') || '',
                    onlyIssues: url.searchParams.get('issues') === '1',
                    limit: url.searchParams.get('limit') || 120,
                    offset: url.searchParams.get('offset') || 0,
                    store
                }));
            }
            if (req.method === 'POST' && path === '/api/reviews/build') {
                const actor = identity();
                if (actor.role !== 'author') return send(403, {error: 'Author access is required'});
                const built = await buildDynamicCohortSheet(store.repoRoot, await readJSON(), {
                    outDir: assetOutDir,
                    config: runtimeConfig
                });
                events.emit('cohort:rebuilt', {cohort: built.id, snapshot: built.snapshot, by: actor.name});
                return send(201, built);
            }
            const cohortWorkflow = path.match(/^\/api\/reviews\/([a-z0-9-]+)\/(workflow|decisions|grade|rebuild)$/);
            if (cohortWorkflow) {
                const cohortId = cohortWorkflow[1], action = cohortWorkflow[2];
                if (req.method === 'GET' && action === 'workflow') {
                    return send(200, getCohortWorkflow(store.repoRoot, cohortId, {
                        store,
                        scopedAssets,
                        outDir: assetOutDir
                    }));
                }
                if (req.method === 'POST' && action === 'decisions') {
                    const actor = authenticated ? identity() : {name: 'Local Author', role: 'author'};
                    const body = await readJSON();
                    const {id: resolvedId, evidence} = readCohortReview(store.repoRoot, cohortId);
                    const snap = body.snapshot || evidence.snapshot;
                    if (snap !== evidence.snapshot) {
                        return send(409, {error: 'Cohort snapshot changed; reload sheet before saving decisions'});
                    }
                    const validIds = new Set(evidence.entries.map(e => e.id));
                    const items = Array.isArray(body.entries) ? body.entries.filter(e => validIds.has(e?.entryId || e?.id)) : [];
                    if (!items.length) return send(400, {error: 'No matching cohort entries in decision payload'});
                    const decisions = store.saveCohortDecisions(resolvedId, snap, items, actor.name);
                    events.emit('cohort:updated', {cohort: resolvedId, by: actor.name, decisions});
                    return send(200, {schema: 1, id: resolvedId, snapshot: snap, decisions});
                }
                if (req.method === 'POST' && action === 'grade') {
                    const actor = identity();
                    const body = await readJSON();
                    const result = syncCohortCatalogGrades(store.repoRoot, cohortId, {
                        entryIds: body.entries || null,
                        store,
                        scopedAssets,
                        person: actor,
                        outDir: assetOutDir
                    });
                    if (result.graded.length) {
                        events.emit('catalog:updated', {cohort: cohortId, count: result.graded.length, by: actor.name});
                    }
                    return send(200, result);
                }
                if (req.method === 'POST' && action === 'rebuild') {
                    const actor = identity();
                    if (actor.role !== 'author') return send(403, {error: 'Author access is required'});
                    await readJSON();
                    const built = await rebuildCohortSheet(store.repoRoot, cohortId, {
                        outDir: assetOutDir,
                        config: runtimeConfig
                    });
                    events.emit('cohort:rebuilt', {cohort: cohortId, snapshot: built.snapshot, by: actor.name});
                    return send(200, built);
                }
            }
            const cohortDesign = path.match(/^\/api\/reviews\/([a-z0-9-]+)\/design$/);
            if (cohortDesign) {
                if (req.method === 'GET') return send(200, getCohortDesign(store.repoRoot, cohortDesign[1]));
                if (req.method === 'PUT') {
                    if (authenticated && identity().role !== 'author') return send(403, {error: 'Author access is required'});
                    try {
                        const saved = updateCohortDesign(store.repoRoot, cohortDesign[1], await readJSON());
                        events.emit('design:updated', {cohort: cohortDesign[1], key: saved.key});
                        return send(200, saved);
                    } catch (err) {
                        return send(err.code === 'CONFLICT' ? 409 : 400, {error: err.message});
                    }
                }
            }
            const cohortCaptures = path.match(/^\/api\/reviews\/([a-z0-9-]+)\/captures$/);
            if (req.method === 'GET' && cohortCaptures) {
                return send(200, getCohortCaptures(store.repoRoot, cohortCaptures[1]));
            }
            if (path === '/api/asset-design') {
                if (req.method === 'GET') {
                    const target = url.searchParams.get('target') || '';
                    const packId = url.searchParams.get('pack') || 'core';
                    let deps = [];
                    if (packId === 'core' && target) {
                        try { deps = scopedAssets('core').evidence(target).dependencies; } catch {}
                    }
                    return send(200, inspectAssetCohortContext(store.repoRoot, target, deps));
                }
                if (req.method === 'POST') {
                    if (authenticated && identity().role !== 'author') return send(403, {error: 'Author access is required'});
                    const body = await readJSON();
                    try {
                        const saved = updateAssetDesign(store.repoRoot, body.target, body);
                        events.emit('design:updated', {target: body.target, key: saved.key});
                        return send(200, saved);
                    } catch (err) {
                        return send(err.code === 'CONFLICT' ? 409 : 400, {error: err.message});
                    }
                }
            }
            if(req.method==='GET'&&path==='/api/design-areas'){identity();return send(200,studio(packConfig,url.searchParams.get('area')));}
            if(['/api/enigmatica','/api/enigmatica/mod','/api/enigmatica/asset','/api/enigmatica/sync'].includes(path)){
                if(req.method==='GET'&&path==='/api/enigmatica'){
                    return send(200,queryEnigmaticaMods(packConfig,Object.fromEntries(url.searchParams)));
                }
                if(req.method==='GET'&&path==='/api/enigmatica/mod'){
                    return send(200,getEnigmaticaModDetail(packConfig,url.searchParams.get('id')));
                }
                if(req.method==='GET'&&path==='/api/enigmatica/asset'){
                    const {bytes,contentType}=readEnigmaticaJarAsset(packConfig,{
                        jar:url.searchParams.get('jar'),
                        entry:url.searchParams.get('entry')
                    });
                    sendBinary(bytes, contentType, {immutable: true});
                    return;
                }
                if(req.method==='POST'&&path==='/api/enigmatica/sync'){
                    const actor=identity();
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    const body=await readJSON();
                    const synced=await syncEnigmaticaIndex(packConfig,{action:body.action||'index',source:body.source||null});
                    events.emit('enigmatica:updated',{action:body.action||'index',by:actor.name});
                    return send(200,synced);
                }
            }
            if(req.method==='GET'&&path==='/api/multi-mod'){
                identity();
                let registrySnapshot=null,auditReport=null;
                if(registry||existsSync(join(store.repoRoot,'.forge-workspace/registry.sqlite'))){
                    try{registry??=new Registry(packConfig);registrySnapshot=registry.query({limit:1});}catch{}
                }
                if(audit||existsSync(join(store.repoRoot,'.forge-workspace/mod-audit.sqlite'))){
                    try{audit??=new ModAudit(packConfig);auditReport=audit.query({},true);}catch{}
                }
                return send(200,multiModOverview(packConfig,{store,registrySnapshot,auditReport}));
            }
            if(req.method==='GET'&&(path==='/api/vistas'||path.startsWith('/api/vistas/'))){
                if(authenticated||bearer)identity();
                if(path==='/api/vistas')return send(200,vistaIndex(store.repoRoot));
                const file=vistaFile(store.repoRoot,path);
                return file?streamVista(req,res,file):send(404,{error:'Capture unavailable'});
            }
            if(['/api/corners','/api/corners/compose','/api/corner-image.png'].includes(path)){
                let actor={name:'Local Author',role:'author'};
                if(authenticated||bearer)actor=identity();
                const cornerCtx={repoRoot:store.repoRoot,outDir:assetOutDir,packConfig,runtimeConfig,store,scopedAssets,actor};
                if(req.method==='GET'&&path==='/api/corners'){
                    const packFilter=url.searchParams.get('pack')||null;
                    const suiteFilter=url.searchParams.get('suite')||null;
                    const sizeOverride=url.searchParams.get('size')||'';
                    const sizeFilter=url.searchParams.get('sizeFilter')||'';
                    const onlyWithIssues=url.searchParams.get('issues')==='true';
                    const out=inspectAssetCornersSync(cornerCtx,{packFilter,suiteFilter,sizeOverride,sizeFilter,onlyWithIssues});
                    const {suiteManifests:_omit,...clean}=out;
                    return send(200,clean);
                }
                if(req.method==='POST'&&path==='/api/corners/compose'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    const body=await readJSON();
                    const built=await composeAndBuildAssetCorner(cornerCtx,{
                        selection:body.selection||[],
                        id:body.id||'',
                        title:body.title||'',
                        suite:body.suite||'',
                        size:body.size||'',
                        renderPngs:body.renderPngs!==false,
                        buildWebglSheet:body.buildWebglSheet!==false
                    });
                    events.emit('domain:acted',{command:'corner.compose',by:actor.name});
                    return send(200,built);
                }
                if(req.method==='GET'&&path==='/api/corner-image.png'){
                    const cId=String(url.searchParams.get('id')||'').replace(/[^a-z0-9-]/g,'');
                    const rawView=url.searchParams.get('view')||'assembled';
                    const view=['assembled','cutaway','exploded','contact'].includes(rawView)?rawView:'assembled';
                    const isBliss=url.searchParams.get('renderer')==='bliss';
                    const rawSize=String(url.searchParams.get('size')||'').trim().toLowerCase();
                    const reqSize=['1x','2x','3x','4x'].includes(rawSize)?rawSize:'';
                    const suffix=isBliss?'-bliss':'';
                    let pngFile;
                    if(view==='contact'){
                        const sTag=reqSize?`-${reqSize}`:'';
                        pngFile=join(store.repoRoot,'work/corners',`${cId||'asset-corners-001'}${sTag}${suffix}-contact.png`);
                        if(cId&&needsCornerRender(pngFile,isBliss,store.repoRoot)){
                            inspectAssetCornersSync(cornerCtx,{suiteFilter:cId,sizeOverride:reqSize,renderPngs:true});
                        }
                    }else{
                        // Cached images need no model resolution or repeated geometry audit.
                        const definition=reqSize&&cId?listCornerDefinitions(store.repoRoot).find(d=>d.id===cId):null;
                        const nativeSz=definition?.nativeSize||definition?.size||'1x';
                        const fTag=(reqSize&&reqSize!==nativeSz)?`-${reqSize}`:'';
                        pngFile=join(store.repoRoot,'work/corners',cId,`${view}${fTag}${suffix}.png`);
                        if(cId&&needsCornerRender(pngFile,isBliss,store.repoRoot)){
                            inspectAssetCornersSync(cornerCtx,{cornerIds:[cId],sizeOverride:reqSize,renderPngs:true,suiteId:cId});
                        }
                    }
                    if(!existsSync(pngFile))return send(404,{error:'Corner preview PNG not rendered yet'});
                    sendBinary(readFileSync(pngFile),'image/png');
                    return;
                }
            }
            if(['/api/world-ecology','/api/world-ecology/sync-pbr','/api/world-ecology/author-variants'].includes(path)){
                const actor=identity();
                if(req.method==='GET'&&path==='/api/world-ecology'){
                    const stack=url.searchParams.get('stack')||'enigmatica_2_179';
                    const packFilter=url.searchParams.get('pack')||null;
                    return send(200,analyzeModpackWorldEcology(packConfig,{stack,packFilter}));
                }
                if(req.method==='POST'&&path==='/api/world-ecology/sync-pbr'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    const body=await readJSON();
                    const resSync=syncModpackPbrShaders(packConfig,{
                        packs:Array.isArray(body.packs)?body.packs:(body.pack?[body.pack]:null),
                        overwrite:Boolean(body.overwrite),
                        dryRun:Boolean(body.dryRun)
                    });
                    for(const p of new Set(resSync.generated.map(g=>g.pack))){
                        scopedAssets(p).refresh({force:true});
                        events.emit('catalog:updated',{pack:p,by:actor.name});
                    }
                    return send(200,resSync);
                }
                if(req.method==='POST'&&path==='/api/world-ecology/author-variants'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    const body=await readJSON();
                    const resVar=authorModpackTransitionVariants(packConfig,{
                        baseBlocks:Array.isArray(body.baseBlocks)?body.baseBlocks:(body.baseBlock?[body.baseBlock]:[]),
                        dryRun:Boolean(body.dryRun)
                    });
                    for(const p of new Set(resVar.created.map(c=>c.pack))){
                        scopedAssets(p).refresh({force:true});
                        events.emit('catalog:updated',{pack:p,by:actor.name});
                    }
                    return send(200,resVar);
                }
            }
            // What players sent with a report: for signed-in people and agents only.
            if(path==='/api/game-reports'||path==='/api/game-reports/picture'||path==='/api/work-board'){
                const actor=identity(),q=url.searchParams;
                if(req.method==='GET'&&path==='/api/work-board')return send(200,{board:game.board(),reports:game.reportCounts(),servers:actor.role==='author'?game.listServers():[]});
                if(req.method==='GET'&&path==='/api/game-reports')return send(200,{reports:game.reportsFor(q.get('directive'))});
                if(req.method==='GET'&&path==='/api/game-reports/picture'){
                    let picture;
                    try{picture=game.storedPicture(q.get('server'),q.get('id'));}catch(error){return send(error.status??400,{error:error.message});}
                    return sendBinary(picture.bytes,picture.type,{headers:{'Content-Disposition':'inline','Content-Security-Policy':"default-src 'none'; sandbox"}});
                }
                if(req.method==='DELETE'&&path==='/api/game-reports'){
                    if(actor.role!=='author'||actor.kind==='agent')return send(403,{error:'Only an author can delete a report'});
                    if(req.headers.origin!==origin&&!hasValidBearer())return send(403,{error:'Use the workspace origin'});
                    return send(200,game.deleteReport(q.get('server'),q.get('id')));
                }
                return send(405,{error:'Unsupported method'});
            }
            if(['/api/directives','/api/directives.json','/api/directives/update'].includes(path)){
                const actor=identity();
                if(req.method==='GET'&&path==='/api/directives'){
                    const filters=Object.fromEntries(url.searchParams);
                    if(filters.id)return send(200,{history:store.directiveHistory(filters.id)});
                    return send(200,store.queryDirectives(filters));
                }
                if(req.method==='GET'&&path==='/api/directives.json'){
                    const brief=buildDirectiveBrief(store,packConfig,Object.fromEntries(url.searchParams));
                    return send(200,brief,'application/json',{'Content-Disposition':'attachment; filename="agent-directives-brief.json"'});
                }
                if(req.method==='POST'&&path==='/api/directives'){
                    const actorName=actor?.name||'Local author';
                    const directive=store.createDirective(await readJSON(),actorName);
                    events.emit('directive:updated',{action:'created',directive});
                    return send(201,directive);
                }
                if(req.method==='POST'&&path==='/api/directives/update'){
                    const actorName=actor?.name||'Local author';
                    const directive=store.updateDirective({...await readJSON(),actorKind:actor?.kind},actorName);
                    events.emit('directive:updated',{action:'updated',directive});
                    return send(200,directive);
                }
            }
            if(path==='/api/mod-lab'){
                if(identity().role!=='author')return send(403,{error:'Author access is required'});
                if(req.method==='POST')return send(200,await lab.control(await readJSON()));
                if(req.method!=='GET')return send(405,{error:'Unsupported method'});
                const q=url.searchParams;
                if(q.has('status'))return send(200,lab.status);
                if(q.has('export')){
                    lab.catalog();
                    return send(200,lab.coverage.csv(),'text/csv',{'Content-Disposition':'attachment; filename="mod-lab-coverage.csv"'});
                }
                if(q.has('texture')){
                    const id=q.get('texture');
                    if(!lab.groups||![...lab.groups.values()].some(rows=>rows.some(r=>r.id===id)))
                        return send(404,{error:'Unknown fixture'});
                    const file=texture(labRoot(runtimeConfig),id);
                    if(!file)return send(404,{error:'No preview texture'});
                    return sendBinary(readFileSync(file),'image/png');
                }
                if(q.has('mods'))return send(200,lab.preview(q.get('mods').split(','),Number(q.get('page'))));
                return send(200,{mods:lab.catalog(),coverage:lab.coverage.summary(),status:lab.status});
            }
            if(['/api/runtimes','/api/runtimes/logs','/api/runtimes/control','/api/runtimes/rcon'].includes(path)){
                const actor=identity();
                runtimes??=new RuntimeController(runtimeConfig);
                runtimes.setWorkspacePort(server.address()?.port||null);
                if(req.method==='GET'&&path==='/api/runtimes'){
                    return send(200,await runtimes.status({trajectory:url.searchParams.get('trajectory')||'default'}));
                }
                if(req.method==='GET'&&path==='/api/runtimes/logs'){
                    return send(200,runtimes.readLogs(url.searchParams.get('id'),url.searchParams.get('lines')));
                }
                if(req.method==='POST'&&path==='/api/runtimes/control'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    return send(200,await runtimes.control(await readJSON()));
                }
                if(req.method==='POST'&&path==='/api/runtimes/rcon'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    return send(200,await runtimes.rcon(await readJSON()));
                }
            }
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
                    const scan=await registry.scan(actor.name);
                    events.emit('registry:updated',{scan:Number(scan),by:actor.name});
                    return send(201,{scan});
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
                        const scan=await runModAuditWorker(packConfig,{author:person.name,label:input.label||''});
                        events.emit('audit:updated',{scan:Number(scan),by:person.name});
                        return send(201,{scan});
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
                if(path==='/api/clip-assignment'&&req.method==='POST'){
                    const out=clips.assign(input,person);
                    events.emit('clip:updated',{pack:input.pack,actor:input.id,clip:input.name,by:person.name});
                    return send(200,out);
                }
                if(path==='/api/clip-proof.png'&&req.method==='GET'){sendBinary(clips.proof(input.hash),'image/png',{immutable:Boolean(input.hash)});return;}
                if(path==='/api/clips'&&req.method==='GET')return send(200,input.id?clips.actor(input.pack,input.id):clips.list());
                if(path==='/api/clip-review'&&req.method==='POST'){
                    const out=clips.record(input,person);
                    events.emit('clip:updated',{pack:input.pack,actor:input.id,clip:input.name,decision:input.decision,by:person.name});
                    return send(201,out);
                }
            }
            if(path==='/api/clip-pose.png'&&req.method==='GET'){
                identity();
                clips??=new ClipReviews(store,characters);
                const params=Object.fromEntries(new URL(req.url,'http://'+host).searchParams);
                const extracted=extractClipPosePng({
                    pack:params.pack||'core',
                    id:params.id||'',
                    clipName:params.clip||'',
                    backend:params.backend||'pair',
                    track:params.track||'samples',
                    pose:Number(params.pose??0),
                    characters,
                    clips
                });
                sendBinary(extracted.png,'image/png');
                return;
            }
            if(['/api/animation/inspect','/api/animation/edit'].includes(path)){
                const person=identity();
                clips??=new ClipReviews(store,characters);
                if(req.method==='GET'&&path==='/api/animation/inspect'){
                    const params=Object.fromEntries(new URL(req.url,'http://'+host).searchParams);
                    return send(200,inspectActorAnimations({
                        pack:params.pack||'core',
                        id:params.id||'',
                        clipName:params.clip||null,
                        characters,
                        clips,
                        drafts
                    }));
                }
                if(req.method==='POST'&&path==='/api/animation/edit'){
                    if(person.role!=='author')return send(403,{error:'Author access is required'});
                    const body=await readJSON();
                    const edited=editActorAnimationDraft({
                        pack:body.pack||'core',
                        id:body.id||'',
                        draftId:body.draftId||null,
                        ops:body.ops||[],
                        commit:Boolean(body.commit),
                        person,
                        characters,
                        drafts
                    });
                    if(edited.committed)events.emit('character:draft-updated',{id:edited.draftId,revision:edited.revision,by:person.name});
                    return send(edited.committed?201:200,edited);
                }
            }
            if(['/api/paint/inspect','/api/paint/apply'].includes(path)){
                let actor={name:'Local Author',role:'author'};
                if(authenticated||bearer)actor=identity();
                const paintCtx={repoRoot:store.repoRoot,outDir:assetOutDir,packConfig,scopedAssets,events,actor};
                if(req.method==='GET'&&path==='/api/paint/inspect'){
                    const packId=url.searchParams.get('pack')||'core';
                    const target=url.searchParams.get('target')||'';
                    if(!target)return send(400,{error:'Provide ?target=assets/.../*.png'});
                    return send(200,inspectPaintTarget(paintCtx,{
                        pack:packId,
                        target,
                        frameHeight:url.searchParams.get('frameHeight')||null,
                        includeAscii:url.searchParams.get('ascii')!=='0'
                    }));
                }
                if(req.method==='POST'&&path==='/api/paint/apply'){
                    const body=await readJSON();
                    const isCommit=Boolean(body.commit&&!body.dryRun);
                    if(isCommit&&actor.role!=='author')return send(403,{error:'Author access is required'});
                    const out=executePaintApply(paintCtx,{
                        pack:body.pack||'core',
                        target:body.target||null,
                        create:body.create||null,
                        projectJson:body.projectJson||null,
                        frameHeight:body.frameHeight||null,
                        ops:body.ops||[],
                        dryRun:!isCommit,
                        commit:isCommit,
                        pbr:body.pbr||'auto',
                        mode:body.mode||'exact',
                        note:body.note||'',
                        allowPinned:Boolean(body.allowPinned)
                    });
                    return send(200,out);
                }
            }
            if(path==='/api/character-sheets' && req.method==='POST') {
                return send(202,characters.start(await readJSON(),identity()));
            }
            if(req.method==='GET' && (path==='/api/character-sheets'||path==='/api/character-sheet.png')) {
                const params=Object.fromEntries(new URL(req.url,'http://'+host).searchParams);
                if(path.endsWith('.png')){sendBinary(characters.image(params),'image/png',{immutable:Boolean(params.sha256)});return;}
                return send(200,characters.list(params));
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
                if(params.get('archive')==='1'){sendBinary(catalog.previous(target,params.get('fingerprint'),params.get('view')),'image/png',{immutable:Boolean(params.get('fingerprint'))});return;}
                const ev=catalog.evidence(target);
                if(params.get('fingerprint')!==ev.fingerprint)throw Error('Preview inputs have changed. Reopen the asset.');
                sendBinary(catalog.studio(ev,params.get('view')).bytes,'image/png',{immutable:true});
                return;
            }
            if(req.method==='POST' && ['/api/asset-grade','/api/worldgen'].includes(path)) {
                const input=await readJSON(),person=identity(),catalog=scopedAssets(input.pack);
                if(path==='/api/asset-grade'){
                    const out=catalog.grade(input,person);
                    events.emit('catalog:updated',{pack:input.pack||'core',target:input.target,by:person.name});
                    return send(200,out);
                }
                const out=saveWorldgen(catalog,input,person);
                events.emit('worldgen:updated',{pack:input.pack||'core',target:input.target,by:person.name});
                return send(200,out);
            }
            if(['/api/source-images','/api/source-images/blob','/api/source-images/update','/api/source-images/batch','/api/source-images/resync','/api/source-images/rollback'].includes(path)){
                let actor;
                try{actor=identity();}catch(err){if(access)throw err;actor={name:'Local author',role:'author'};}
                if(req.method==='GET'&&path==='/api/source-images'){
                    const packId=url.searchParams.get('pack')||'core';
                    const target=url.searchParams.get('target');
                    if(!target)return send(200,sourceImageStatus({pack:packId,config:packConfig}));
                    const info=inspectSourceImage({pack:packId,target,config:packConfig});
                    let cohorts=[];
                    try{
                        const ctx=inspectAssetCohortContext(store.repoRoot,info.target,[{target:info.target}]);
                        cohorts=ctx?.cohorts||[];
                    }catch{}
                    return send(200,{...info,cohorts});
                }
                if(req.method==='GET'&&path==='/api/source-images/blob'){
                    const packId=url.searchParams.get('pack')||'core';
                    const sha=url.searchParams.get('sha');
                    const target=url.searchParams.get('target');
                    const kind=url.searchParams.get('kind')||'original';
                    const bytes=readSourceImageBlob({pack:packId,target,sha,kind,config:packConfig});
                    sendBinary(bytes,'image/png',{immutable:Boolean(sha)});
                    return;
                }
                if(req.method==='POST'&&path==='/api/source-images/update'){
                    const body=await readJSON();
                    const dryRun=Boolean(body.dryRun);
                    if(!dryRun&&actor.role!=='author')return send(403,{error:'Author access is required'});
                    const rawB64=String(body.pngBase64||'').replace(/^data:image\/png;base64,/,'');
                    if(!rawB64&&!body.inputPath)return send(400,{error:'Provide pngBase64 or inputPath'});
                    const packId=body.pack||'core';
                    const out=updateSourceImage({
                        pack:packId,
                        target:body.target,
                        inputBytes:rawB64?Buffer.from(rawB64,'base64'):null,
                        inputPath:body.inputPath||null,
                        mode:body.mode||'auto',
                        pbr:body.pbr||'auto',
                        size:Number(body.size)||16,
                        margin:body.margin!==undefined?Number(body.margin):1,
                        prompt:body.prompt||'',
                        note:body.note||'',
                        by:actor.name||'Local author',
                        allowPinned:Boolean(body.allowPinned),
                        dryRun,
                        config:packConfig
                    });
                    if(!dryRun){
                        if(packId==='core')syncIndexedTargets(out.lineageUpdates,{outDir:assetOutDir,root:store.repoRoot});
                        scopedAssets(packId).refresh({force:true});
                        events.emit('catalog:updated',{pack:packId,target:out.target,by:actor.name});
                    }
                    const {lineageUpdates:_omit,...response}=out;
                    return send(200,response);
                }
                if(req.method==='POST'&&path==='/api/source-images/batch'){
                    const body=await readJSON();
                    const dryRun=Boolean(body.dryRun);
                    if(!dryRun&&actor.role!=='author')return send(403,{error:'Author access is required'});
                    const packId=body.pack||'core';
                    const rawItems=Array.isArray(body.entries)?body.entries:[];
                    if(!rawItems.length||rawItems.length>100)return send(400,{error:'Provide 1–100 PNG entries'});
                    const ns=packId==='core'?'minecraft':(selectContentPack(packConfig,packId).namespaces?.[0]||packId);
                    const resRoot=packId==='core'?assetOutDir:selectContentPack(packConfig,packId).resources;
                    const entries=rawItems.map(item=>{
                        const rawB64=String(item.pngBase64||'').replace(/^data:image\/png;base64,/,'');
                        let tgt=String(item.target||'').trim();
                        if(!tgt&&item.fileName){
                            const base=String(item.fileName).split(/[\\/]/).pop().replace(/\.png$/i,'')+'.png';
                            const blk=`assets/${ns}/textures/block/${base}`;
                            const itm=`assets/${ns}/textures/item/${base}`;
                            const folder=body.folder||'auto';
                            if(folder==='block')tgt=blk;
                            else if(folder==='item')tgt=itm;
                            else if(existsSync(containedPath(resRoot,blk)))tgt=blk;
                            else tgt=itm;
                        }
                        return {
                            target:tgt,
                            inputBytes:rawB64?Buffer.from(rawB64,'base64'):null,
                            mode:item.mode||body.mode||'auto',
                            pbr:item.pbr||body.pbr||'auto',
                            note:item.note||body.note||''
                        };
                    });
                    const out=batchUpdateSourceImages({
                        pack:packId,
                        entries,
                        mode:body.mode||'auto',
                        pbr:body.pbr||'auto',
                        by:actor.name||'Local author',
                        note:body.note||'',
                        allowPinned:Boolean(body.allowPinned),
                        dryRun,
                        config:packConfig
                    });
                    if(!dryRun){
                        if(packId==='core')syncIndexedTargets(out.lineageUpdates,{outDir:assetOutDir,root:store.repoRoot});
                        scopedAssets(packId).refresh({force:true});
                        events.emit('catalog:updated',{pack:packId,by:actor.name});
                    }
                    const {lineageUpdates:_omit,results,...summary}=out;
                    return send(200,{...summary,results:results.map(({lineageUpdates:_l,previewDataUrl:_p,...r})=>r)});
                }
                if(req.method==='POST'&&path==='/api/source-images/resync'){
                    const body=await readJSON();
                    const dryRun=Boolean(body.dryRun);
                    if(!dryRun&&actor.role!=='author')return send(403,{error:'Author access is required'});
                    const packId=body.pack||'core';
                    const out=resyncSourceImages({
                        pack:packId,
                        onlyDrifted:Boolean(body.onlyDrifted),
                        includeLegacyArtwork:Boolean(body.includeLegacyArtwork),
                        pbr:body.pbr||null,
                        by:actor.name||'Local author',
                        dryRun,
                        config:packConfig
                    });
                    if(!dryRun&&Object.keys(out.lineageUpdates||{}).length){
                        if(packId==='core')syncIndexedTargets(out.lineageUpdates,{outDir:assetOutDir,root:store.repoRoot});
                        scopedAssets(packId).refresh({force:true});
                        events.emit('catalog:updated',{pack:packId,by:actor.name});
                    }
                    const {lineageUpdates:_omit,...response}=out;
                    return send(200,response);
                }
                if(req.method==='POST'&&path==='/api/source-images/rollback'){
                    if(actor.role!=='author')return send(403,{error:'Author access is required'});
                    const body=await readJSON();
                    const packId=body.pack||'core';
                    const out=rollbackSourceImage({
                        pack:packId,
                        target:body.target,
                        revision:body.revision!==undefined&&body.revision!==''?Number(body.revision):null,
                        sha:body.sha||null,
                        note:body.note||'',
                        by:actor.name||'Local author',
                        allowPinned:Boolean(body.allowPinned),
                        config:packConfig
                    });
                    if(packId==='core')syncIndexedTargets(out.lineageUpdates,{outDir:assetOutDir,root:store.repoRoot});
                    scopedAssets(packId).refresh({force:true});
                    events.emit('catalog:updated',{pack:packId,target:out.target,by:actor.name});
                    const {lineageUpdates:_omit,...response}=out;
                    return send(200,response);
                }
            }
            if (req.method === 'GET' && path === '/api/asset-thumbnail') {
                const params=new URL(req.url,`http://${host}`).searchParams, target=params.get('target'), assets=scopedAssets(params.get('pack') || 'core');
                const tileMode=params.get('tile')==='1';
                let providers;
                const evidence = assets.thumbnail(target,namespace=>{
                    if(namespace==='minecraft')return scopedAssets('core');
                    providers??=discoverContentPacks(packConfig);
                    const owners=providers.filter(p=>p.namespaces.includes(namespace));
                    if(owners.length===1)return scopedAssets(owners[0].id);
                });
                const immutable=params.get('fingerprint')===evidence.fingerprint;
                // The tile renderer samples one frame. The studio renderer maps the
                // entire animation strip onto a single face.
                const animatedTile=tileMode&&['models','blockstates'].includes(evidence.asset.kind)
                    && evidence.dependencies.some(d=>d.target.endsWith('.png.mcmeta'));
                if(evidence.asset.views?.length&&!animatedTile) {
                    const view=params.get('view')||evidence.asset.views[0];
                    if(!evidence.asset.views.includes(view))return send(400,{error:'Invalid preview view'});
                    try {sendBinary(assets.studio(evidence,view).bytes,'image/png',{immutable});return;}
                    catch(error) {if(!tileMode&&evidence.asset.kind==='structures')return send(422,{error:error.message});}
                }
                if (!tileMode) {
                    const image = [...evidence.files].find(([name]) => name.endsWith('.png'));
                    if (image && image[1].subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
                        sendBinary(image[1], 'image/png', {immutable});
                        return;
                    }
                }
                // 3D isometric tile renderer for blockstates & cuboid models (including multipart, mature crops, 2-block doors, biome tints, and unbound blueprints)
                if (target?.endsWith('.json') && ['models', 'blockstates'].includes(evidence.asset.kind)) {
                    const cacheView = 'thumb3d_v3';
                    if (tileMode) {
                        const cached = assets.db.prepare('SELECT sha, png FROM studio_images WHERE fingerprint=? AND view=?').get(evidence.fingerprint, cacheView);
                        if (cached && cached.png?.length) {
                            sendBinary(Buffer.from(cached.png), 'image/png', {immutable, etag: cached.sha.slice(0, 32)});
                            return;
                        }
                    }
                    try {
                        const parseFile = p => evidence.files.has(p) ? JSON.parse(evidence.files.get(p).toString('utf8')) : null;
                        const makeBlueprintTex = () => {
                            const bpData = new Uint8Array(16 * 16 * 4);
                            for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
                                const border = x === 0 || y === 0 || x === 15 || y === 15;
                                const grid = x === 8 || y === 8;
                                const c = border ? [132, 174, 214, 255] : grid ? [92, 130, 168, 255] : [108, 148, 188, 255];
                                bpData.set(c, (y * 16 + x) * 4);
                            }
                            return {width: 16, height: 16, data: bpData};
                        };
                        const textures = new Map();
                        const tintRgbFor = (modelPath, texPath) => {
                            const s = `${modelPath} ${texPath}`;
                            if (s.includes('redstone')) return [215, 28, 16];
                            if (s.includes('water')) return [63, 118, 228];
                            if (s.includes('stem')) return [196, 178, 66];
                            if (s.includes('birch')) return [128, 167, 85];
                            if (s.includes('spruce')) return [97, 153, 97];
                            return [121, 192, 90];
                        };
                        const resolveModelElements = (startPath, apply = {}) => {
                            let cur = startPath, elements = null, aliases = {};
                            const seen = new Set();
                            while (cur && !seen.has(cur) && seen.size < 20) {
                                seen.add(cur);
                                const node = parseFile(cur);
                                if (!node) break;
                                if (!elements && Array.isArray(node.elements) && node.elements.length) elements = node.elements;
                                aliases = {...(node.textures || {}), ...aliases};
                                cur = node.parent ? resourceTarget(node.parent, 'models') : null;
                            }
                            if (!elements?.length || elements.length > 512) return null;
                            return elements.map(el => {
                                const faces = {};
                                for (const [dir, f] of Object.entries(el.faces || {})) {
                                    let ref = f.texture;
                                    for (let i = 0; i < 16 && ref?.startsWith('#'); i++) ref = aliases[ref.slice(1)];
                                    let texKey = 'studio:blueprint';
                                    if (ref && !ref.startsWith('#')) {
                                        const texTarget = resourceTarget(ref, 'textures');
                                        const rawPng = evidence.files.get(texTarget);
                                        if (rawPng && rawPng.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
                                            const baseKey = texTarget;
                                            if (!textures.has(baseKey)) {
                                                let decoded = decodePNG(rawPng);
                                                if (decoded.height > decoded.width && decoded.height % decoded.width === 0) {
                                                    decoded = {width: decoded.width, height: decoded.width, data: decoded.data.subarray(0, decoded.width * decoded.width * 4)};
                                                }
                                                textures.set(baseKey, decoded);
                                            }
                                            if (f.tintindex !== undefined && f.tintindex !== null) {
                                                const [tr, tg, tb] = tintRgbFor(startPath, texTarget);
                                                texKey = `${baseKey}#tint_${tr}_${tg}_${tb}`;
                                                if (!textures.has(texKey)) {
                                                    const src = textures.get(baseKey);
                                                    const tinted = new Uint8Array(src.data.length);
                                                    for (let p = 0; p < src.data.length; p += 4) {
                                                        tinted[p] = Math.round((src.data[p] * tr) / 255);
                                                        tinted[p + 1] = Math.round((src.data[p + 1] * tg) / 255);
                                                        tinted[p + 2] = Math.round((src.data[p + 2] * tb) / 255);
                                                        tinted[p + 3] = src.data[p + 3];
                                                    }
                                                    textures.set(texKey, {width: src.width, height: src.height, data: tinted});
                                                }
                                            } else {
                                                texKey = baseKey;
                                            }
                                        }
                                    }
                                    if (texKey === 'studio:blueprint' && !textures.has('studio:blueprint')) {
                                        textures.set('studio:blueprint', makeBlueprintTex());
                                    }
                                    faces[dir] = {...f, texture: texKey, uv: f.uv || [0, 0, 16, 16]};
                                }
                                return {...el, apply, faces};
                            });
                        };

                        const instances = [];
                        if (evidence.asset.kind === 'models') {
                            const hasBoundPng = [...evidence.files.keys()].some(k => k.endsWith('.png'));
                            if (tileMode || !hasBoundPng) {
                                const els = resolveModelElements(target, {});
                                if (els) instances.push({pos: [0, 0, 0], elements: els});
                            }
                        } else if (tileMode && evidence.asset.kind === 'blockstates') {
                            const bs = parseFile(target);
                            if (bs?.variants) {
                                const entries = Object.entries(bs.variants).map(([k, v]) => {
                                    const props = Object.fromEntries(k.split(',').filter(Boolean).map(p => p.split('=')));
                                    return {key: k, props, apply: Array.isArray(v) ? v[0] : v};
                                }).filter(e => e.apply?.model);
                                // Two-block tall door assembly (half=lower + half=upper)
                                const lowerDoor = entries.find(e => e.props.half === 'lower' && (e.props.open === 'false' || !e.props.open) && (e.props.facing === 'north' || e.props.facing === 'east' || !e.props.facing));
                                const upperDoor = lowerDoor ? entries.find(e => e.props.half === 'upper' && e.props.facing === lowerDoor.props.facing && e.props.hinge === lowerDoor.props.hinge && e.props.open === lowerDoor.props.open) : null;
                                if (lowerDoor && upperDoor) {
                                    const lo = resolveModelElements(resourceTarget(lowerDoor.apply.model, 'models'), lowerDoor.apply);
                                    const hi = resolveModelElements(resourceTarget(upperDoor.apply.model, 'models'), upperDoor.apply);
                                    if (lo) instances.push({pos: [0, 0, 0], elements: lo});
                                    if (hi) instances.push({pos: [0, 1, 0], elements: hi});
                                } else if (entries.length) {
                                    const scoreVariant = ({props}) => {
                                        let s = 0;
                                        if (props.age !== undefined) s += Number(props.age) * 20;
                                        if (props.level !== undefined) s += Number(props.level) * 6;
                                        if (props.candles !== undefined) s += Number(props.candles) * 5;
                                        if (props.honey_level !== undefined) s += Number(props.honey_level) * 3;
                                        if (props.bites === '0') s += 10;
                                        if (props.facing === 'north' || props.facing === 'up') s += 8;
                                        if (props.axis === 'y') s += 8;
                                        if (props.type === 'bottom' || props.half === 'bottom' || props.half === 'lower') s += 8;
                                        if (props.shape === 'straight') s += 6;
                                        if (props.face === 'floor' || props.attachment === 'floor') s += 6;
                                        if (props.open === 'false' || props.extended === 'false') s += 5;
                                        if (props.lit === 'true' && target.includes('candle')) s += 4;
                                        if (props.lit === 'false' && !target.includes('candle')) s += 4;
                                        if (props.snowy === 'false' || props.waterlogged === 'false') s += 3;
                                        return s;
                                    };
                                    entries.sort((a, b) => scoreVariant(b) - scoreVariant(a));
                                    const best = entries[0];
                                    const els = resolveModelElements(resourceTarget(best.apply.model, 'models'), best.apply);
                                    if (els) instances.push({pos: [0, 0, 0], elements: els});
                                }
                            } else if (Array.isArray(bs?.multipart)) {
                                // Check for 2-block tall multipart doors (half=lower + half=upper)
                                const hasDoorHalves = bs.multipart.some(p => p.when?.half === 'lower') && bs.multipart.some(p => p.when?.half === 'upper');
                                if (hasDoorHalves) {
                                    const pickHalf = halfVal => bs.multipart.find(p =>
                                        p.when?.half === halfVal &&
                                        (!p.when.open || String(p.when.open).split('|').includes('false')) &&
                                        (!p.when.hinge || String(p.when.hinge).split('|').includes('left')) &&
                                        (!p.when.facing || ['north', 'south', 'east'].some(f => String(p.when.facing).split('|').includes(f)))
                                    );
                                    const loPart = pickHalf('lower');
                                    const doorFacing = loPart?.when?.facing ? String(loPart.when.facing).split('|')[0] : 'north';
                                    const hiPart = bs.multipart.find(p =>
                                        p.when?.half === 'upper' &&
                                        (!p.when.open || String(p.when.open).split('|').includes('false')) &&
                                        (!p.when.hinge || String(p.when.hinge).split('|').includes('left')) &&
                                        (!p.when.facing || String(p.when.facing).split('|').includes(doorFacing))
                                    ) || pickHalf('upper');
                                    const loAp = Array.isArray(loPart?.apply) ? loPart.apply[0] : loPart?.apply;
                                    const hiAp = Array.isArray(hiPart?.apply) ? hiPart.apply[0] : hiPart?.apply;
                                    const loEls = loAp?.model ? resolveModelElements(resourceTarget(loAp.model, 'models'), loAp) : null;
                                    const hiEls = hiAp?.model ? resolveModelElements(resourceTarget(hiAp.model, 'models'), hiAp) : null;
                                    if (loEls) instances.push({pos: [0, 0, 0], elements: loEls});
                                    if (hiEls) instances.push({pos: [0, 1, 0], elements: hiEls});
                                } else {
                                    const defaultState = {
                                        facing: 'north', axis: 'y', half: 'bottom', shape: 'straight', type: 'bottom',
                                        face: 'floor', attachment: 'floor', hinge: 'left', part: 'foot',
                                        open: 'false', extended: 'false', in_wall: 'false', up: 'true', down: 'false',
                                        north: 'false', south: 'false', east: 'true', west: 'true',
                                        powered: 'false', lit: 'false', waterlogged: 'false', snowy: 'false',
                                        age: '3', bites: '0', level: '3', honey_level: '5', candles: '3',
                                        has_bottle_0: 'true', has_bottle_1: 'true', has_bottle_2: 'true',
                                        slot_0_occupied: 'true', slot_1_occupied: 'false', slot_2_occupied: 'true',
                                        slot_3_occupied: 'false', slot_4_occupied: 'true', slot_5_occupied: 'false'
                                    };
                                    const matchesWhen = (w) => {
                                        if (!w) return true;
                                        if (Array.isArray(w.OR)) return w.OR.some(matchesWhen);
                                        if (Array.isArray(w.AND)) return w.AND.every(matchesWhen);
                                        return Object.entries(w).every(([k, v]) => {
                                            const opts = String(v).split('|');
                                            const cur = defaultState[k];
                                            if (cur !== undefined && opts.includes(cur)) return true;
                                            if (cur === undefined && (opts.includes('false') || opts.includes('none') || opts.includes('0'))) return true;
                                            return false;
                                        });
                                    };
                                    const combined = [];
                                    for (const part of bs.multipart) {
                                        if (!matchesWhen(part.when)) continue;
                                        const applies = Array.isArray(part.apply) ? [part.apply[0]] : [part.apply];
                                        for (const ap of applies) {
                                            if (!ap?.model) continue;
                                            const els = resolveModelElements(resourceTarget(ap.model, 'models'), ap);
                                            if (els) combined.push(...els);
                                        }
                                    }
                                    if (!combined.length && bs.multipart.length) {
                                        const firstAp = Array.isArray(bs.multipart[0].apply) ? bs.multipart[0].apply[0] : bs.multipart[0].apply;
                                        if (firstAp?.model) {
                                            const els = resolveModelElements(resourceTarget(firstAp.model, 'models'), firstAp);
                                            if (els) combined.push(...els);
                                        }
                                    }
                                    if (combined.length) instances.push({pos: [0, 0, 0], elements: combined});
                                }
                            }
                        }

                        if (instances.length) {
                            const tile = renderScene(instances, textures, instances.length > 1 ? 0.27 : 0.42, 128);
                            const pngBytes = encodePNG(tile.width, tile.height, tile.data);
                            if (tileMode) {
                                const sha = sha256(pngBytes);
                                try { assets.db.prepare('INSERT OR REPLACE INTO studio_images VALUES (?,?,?,?)').run(evidence.fingerprint, cacheView, sha, pngBytes); } catch {}
                            }
                            sendBinary(pngBytes, 'image/png', {immutable});
                            return;
                        }
                    } catch {}
                }
                const fallbackImage = [...evidence.files].find(([name]) => name.endsWith('.png'));
                if (fallbackImage && fallbackImage[1].subarray(0, 8).toString('hex') === '89504e470d0a1a0a') {
                    sendBinary(fallbackImage[1], 'image/png', {immutable});
                    return;
                }
                if (tileMode) {
                    // Symbolic wireframe badge PNG for virtual / data-only assets (e.g. air.json, lang/en_us.json, tags, recipes) so /assets tiles never 404
                    const W = 64, H = 64, buf = new Uint8Array(W * H * 4);
                    const set = (x, y, r, g, b, a = 255) => {
                        if (x < 0 || y < 0 || x >= W || y >= H) return;
                        const o = (y * W + x) * 4;
                        buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = a;
                    };
                    const line = (x0, y0, x1, y1, dashed = false) => {
                        const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
                        for (let s = 0; s <= steps; s++) {
                            if (dashed && ((s >> 2) & 1)) continue;
                            set(Math.round(x0 + (x1 - x0) * s / steps), Math.round(y0 + (y1 - y0) * s / steps), 124, 158, 194, 220);
                        }
                    };
                    // Isometric wireframe cube
                    const top = [[32, 10], [50, 19], [32, 28], [14, 19]];
                    const bot = [[32, 32], [50, 41], [32, 50], [14, 41]];
                    for (let i = 0; i < 4; i++) {
                        line(top[i][0], top[i][1], top[(i + 1) % 4][0], top[(i + 1) % 4][1], true);
                        line(bot[i][0], bot[i][1], bot[(i + 1) % 4][0], bot[(i + 1) % 4][1], true);
                        line(top[i][0], top[i][1], bot[i][0], bot[i][1], true);
                    }
                    sendBinary(encodePNG(W, H, buf), 'image/png', {immutable});
                    return;
                }
                return send(404, {error: 'No valid source texture available'});
            }
            if (req.method === 'GET' && path === '/api/asset-images') {
                const params=new URL(req.url,`http://${host}`).searchParams, target=params.get('target'), assets=scopedAssets(params.get('pack') || 'core');
                const bytes = assets.imageBytes(target);
                if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Invalid PNG');
                sendBinary(bytes, 'image/png', {immutable: Boolean(params.get('fingerprint'))});
                return;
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
            if (req.method === 'GET' && path === '/api/jobs') {
                return send(200, {schema: 1, jobs: store.listJobs(url.searchParams.get('limit') || 40)});
            }
            if (req.method === 'POST' && path === '/api/jobs') {
                const actor = identity();
                if (actor.role !== 'author') return send(403, {error: 'Author access is required'});
                const body = await readJSON();
                const kind = String(body.kind || '').trim();
                try {
                    const job = enqueueStandardJob(kind, body, actor);
                    return send(202, {job});
                } catch (err) {
                    return send(err.code === 'JOB_CONFLICT' ? 409 : 400, {error: err.message});
                }
            }
            if (req.method === 'POST' && path === '/api/jobs/cancel') {
                const actor = identity();
                if (actor.role !== 'author') return send(403, {error: 'Author access is required'});
                const body = await readJSON();
                return send(200, jobRunner.cancel(body.id, actor.name));
            }
            const capture = path.match(/^\/api\/candidates\/([a-f0-9]{64})\/captures$/);
            if (req.method === 'POST' && capture && workflow) {
                const person = identity(); await readJSON();
                if (activeCapture) throw new Error('A Minosoft capture is already running');
                workflow.candidate(capture[1]);
                const job = {id: randomUUID(), kind: 'minosoft-capture', candidate: capture[1], author: person.id, status: 'running', progress: 'Preparing isolated consumer', startedAt: new Date().toISOString()};
                const update = () => { store.upsertJob(job); events.emit('job:updated', {job}); };
                update();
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
                const saveCt = String(req.headers['content-type'] || '').split(';')[0].trim();
                let bearerOk = false;
                try { bearerOk = hasValidBearer(); } catch {}
                if (saveCt !== 'application/json' || (req.headers.origin !== origin && !bearerOk)) return send(403, {error: 'Save requires same-origin JSON'});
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
                const person = (authenticated || bearer) ? identity() : null;
                if (person && person.role !== 'author') throw new Error('Author access is required');
                const result = store.save({familyId: save[1], expectedRevision: input.expectedRevision, source, author: person?.name || input.author, requestId: input.requestId});
                events.emit('family:updated', {familyId: save[1], status: result.status, revision: result.revision, by: person?.name || input.author});
                return send(result.status === 'conflict' ? 409 : 201, result);
            }
            send(404, {error: 'Not found'});
        } catch (error) { send(error.code === 'FORBIDDEN' ? 403 : 400, {error: error.message}); }
    });
    server.on('close', () => {events.closeAll();characters.close();registry?.close();audit?.close();for(const catalog of packCatalogs.values())catalog.close();});
    server.shutdown = async () => { events.closeAll(); captureController?.abort(); await activeCapture; await jobRunner.shutdown(); await lab.close(); await runtimes?.close(); };
    return server;
}
