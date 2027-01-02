// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {
    DOMAIN_SCHEMA_VERSION,
    DOCUMENT_KINDS,
    ENTITY_TYPES,
    EVIDENCE_TIERS,
    FORGE_COMMANDS,
    evidenceTierById,
    parseForgeRef,
    normalizeSelection,
    applicableCommands,
    formatCliCommand,
    JOURNEY_STAGES,
    projectToJourney
} from '../domain.js';
import {
    createPaintProject,
    splitStripFrames,
    joinStripFrames,
    applyPaintOps,
    inspectPaintProject,
    encodePaintProjectJson,
    decodePaintProjectJson
} from '../paint-agent.js';
import {discoverContentPacks} from '../content-packs.mjs';
import {containedPath} from '../asset-files.mjs';
import {decodePNG, encodePNG} from '../../producers/raster/png.mjs';
import {readDesign, saveDesign, designFields} from '../review/design-properties.mjs';
import {
    readCohortReview,
    listCohortReviews,
    getCohortDesign,
    getCohortCaptures,
    getCohortWorkflow,
    syncCohortCatalogGrades,
    rebuildCohortSheet,
    buildDynamicCohortSheet,
    inspectAssetCohortContext
} from './cohort-reviews.mjs';
import {DocumentStore, OpenDocuments} from './documents.mjs';
import {requirePerson} from './sessions.mjs';
import {GameBridge} from './game-bridge.mjs';
import {multiModOverview} from './multi-mod.mjs';
import {RuntimeController} from './runtimes.mjs';
import {queryEnigmaticaMods, getEnigmaticaModDetail} from './enigmatica.mjs';
import {inspectSourceImage, updateSourceImage, rollbackSourceImage} from '../../producers/raster/source-images.mjs';
import {syncIndexedTargets} from '../db.mjs';
import {CharacterReview} from './character-review.mjs';
import {ClipReviews} from './clip-reviews.mjs';
import {CharacterDrafts} from './character-drafts.mjs';
import {inspectActorAnimations, editActorAnimationDraft} from './animation-agent.mjs';
import {analyzeModpackWorldEcology, syncModpackPbrShaders, authorModpackTransitionVariants} from './world-ecology.mjs';
import {
    reconcilePackDrift,
    solveAndGradeWorldHarmony,
    planAgentTrajectory,
    claimNextAgentDirective
} from './trajectory-agent.mjs';
import {
    inspectAssetCornersSync,
    composeAndBuildAssetCorner
} from './asset-corners.mjs';

// Documents may hold secrets, so every way to them starts here. Only a person who signed in gets all of them.
function documentsFor(ctx) {
    return ctx.actor?.kind === 'person' ? new DocumentStore(ctx.store) : new OpenDocuments(ctx.store);
}
function requirePack(ctx, id) {
    if (!discoverContentPacks(ctx.packConfig).some(p => p.id === id)) throw new Error(`Unknown content pack: ${id}`);
}

function withAnimationServices(ctx, run) {
    const drafts = ctx.drafts || new CharacterDrafts(ctx.store);
    const ownsCharacters = !ctx.characters;
    const characters = ctx.characters || new CharacterReview(ctx.runtimeConfig || ctx.packConfig, drafts);
    const clips = ctx.getClips ? ctx.getClips() : (ctx.clips || new ClipReviews(ctx.store, characters));
    try {
        return run({drafts, characters, clips});
    } finally {
        if (ownsCharacters) characters.close();
    }
}

export function inspectPaintTarget(ctx, {pack = 'core', target, frameHeight = null, includeAscii = true} = {}) {
    const {repoRoot, scopedAssets, packConfig} = ctx;
    const catalog = scopedAssets(pack);
    const pngBytes = catalog.bytes(target);
    const decoded = decodePNG(pngBytes);
    const project = splitStripFrames(decoded, frameHeight ? Number(frameHeight) : null);
    const telemetry = inspectPaintProject(project, {pack, includeAscii});
    let lineage = null;
    try { lineage = inspectSourceImage({pack, target, config: packConfig}); } catch {}
    let cohorts = [];
    if (pack === 'core') {
        try { cohorts = inspectAssetCohortContext(repoRoot, target, [{target}])?.cohorts || []; } catch {}
    }
    return {
        schema: 1,
        pack,
        target,
        paintUrl: `/paint?${new URLSearchParams({pack, target})}`,
        telemetry,
        projectJson: encodePaintProjectJson(project),
        lineage: lineage ? {
            tracked: lineage.tracked,
            revisionCount: lineage.revisions?.length || 0,
            pinnedConstruction: lineage.pinnedConstruction,
            companions: lineage.companions
        } : null,
        cohorts
    };
}

export function executePaintApply(ctx, {
    pack = 'core',
    target = null,
    create = null,
    projectJson = null,
    frameHeight = null,
    ops = [],
    dryRun = true,
    commit = false,
    pbr = 'auto',
    mode = 'exact',
    note = '',
    allowPinned = false
} = {}) {
    const {repoRoot, outDir, packConfig, scopedAssets, events = null, actor = {name: 'Local Author', role: 'author'}} = ctx;
    let baseProject;
    if (projectJson) {
        baseProject = decodePaintProjectJson(projectJson);
    } else if (create && (create.width || create.height)) {
        baseProject = createPaintProject({
            width: Number(create.width) || 16,
            height: Number(create.height) || 16,
            frames: Number(create.frames) || 1,
            fps: Number(create.fps) || 6,
            palette: create.palette || null
        });
    } else if (target) {
        let pngBytes = null;
        try { pngBytes = scopedAssets(pack).bytes(target); }
        catch {
            const fallbackPath = containedPath(pack === 'core' ? outDir : repoRoot, target);
            if (existsSync(fallbackPath)) pngBytes = readFileSync(fallbackPath);
        }
        if (pngBytes) {
            baseProject = splitStripFrames(decodePNG(pngBytes), frameHeight ? Number(frameHeight) : null);
        } else {
            baseProject = createPaintProject({width: 16, height: 16, frames: 1, fps: 6});
        }
    } else {
        baseProject = createPaintProject({width: 16, height: 16, frames: 1, fps: 6});
    }

    const {project, receipts} = applyPaintOps(baseProject, ops);
    const telemetry = inspectPaintProject(project, {pack, includeAscii: true});
    const strip = joinStripFrames(project, {horizontal: false});
    const sheet = joinStripFrames(project, {horizontal: true});
    const stripBytes = encodePNG(strip.width, strip.height, strip.data);
    const sheetBytes = encodePNG(sheet.width, sheet.height, sheet.data);

    let committed = null;
    const shouldCommit = Boolean(commit && !dryRun && target);
    if (shouldCommit) {
        if (actor?.role !== 'author') {
            const err = new Error('Author access is required to commit Pixel Painter updates');
            err.code = 'FORBIDDEN';
            throw err;
        }
        const upd = updateSourceImage({
            pack,
            target,
            inputBytes: stripBytes,
            preserveEmission: !projectJson && !create && receipts.length > 0 && receipts.every(r => r.op === 'grade'),
            mode: mode || 'exact',
            pbr: pbr || 'auto',
            note: note || (project.frames.length > 1 ? `Agent Pixel Painter (${project.frames.length}-frame strip)` : 'Agent Pixel Painter ops'),
            by: actor.name || 'Paint Agent',
            allowPinned: Boolean(allowPinned),
            config: packConfig
        });
        if (pack === 'core') syncIndexedTargets(upd.lineageUpdates, {outDir, root: repoRoot});
        if (scopedAssets) scopedAssets(pack).refresh({force: true});
        const {lineageUpdates: _omit, ...cleanCommit} = upd;
        committed = cleanCommit;
        events?.emit('catalog:updated', {pack, target: upd.target, by: actor.name});
        events?.emit('paint:updated', {pack, target: upd.target, revision: upd.revision, by: actor.name});
    }

    return {
        schema: 1,
        pack,
        target,
        dryRun: !shouldCommit,
        receipts,
        telemetry,
        projectJson: encodePaintProjectJson(project),
        pngBase64: `data:image/png;base64,${stripBytes.toString('base64')}`,
        sheetPngBase64: `data:image/png;base64,${sheetBytes.toString('base64')}`,
        committed
    };
}

export function domainSchema() {
    return {
        schema: DOMAIN_SCHEMA_VERSION,
        entities: ENTITY_TYPES,
        journeyStages: JOURNEY_STAGES,
        evidenceTiers: EVIDENCE_TIERS,
        commands: FORGE_COMMANDS
    };
}

function buildLadder(states = {}) {
    return EVIDENCE_TIERS.map(tier => {
        const info = states[tier.id] || {status: 'absent', detail: 'No record at this tier'};
        return {...tier, status: info.status, detail: info.detail};
    });
}

export async function inspectDomainEntity(rawRef, ctx) {
    const {repoRoot, outDir, packConfig, runtimeConfig, store, scopedAssets, workflow = null, getRuntimes = null, actor = {role: 'author'}} = ctx;
    const ref = parseForgeRef(rawRef);
    const relatedRefs = [];
    const addRel = (relation, target) => {
        try {
            const parsed = parseForgeRef(target);
            if (parsed.uri !== ref.uri && !relatedRefs.some(r => r.relation === relation && r.ref.uri === parsed.uri)) {
                relatedRefs.push({relation, ref: parsed});
            }
        } catch {}
    };

    let summary = {};
    let routes = {};
    let ladderStates = {};

    if (ref.kind === 'pack') {
        const mm = multiModOverview(packConfig, {store});
        const pkgInfo = mm.packages.find(p => p.id === ref.pack);
        const packs = discoverContentPacks(packConfig);
        const pack = packs.find(p => p.id === ref.pack);
        if (!pack && !pkgInfo) throw new Error(`Unknown content pack: ${ref.pack}`);
        const catalogSnap = (pack && scopedAssets) ? scopedAssets(pack.id).query({limit: 1}) : {total: pkgInfo?.totalAssets || 0};
        const dirs = store ? store.queryDirectives({pack: ref.pack, limit: 12}) : {total: 0, directives: []};
        for (const d of dirs.directives) addRel('directive', `forge:directive/${d.id}`);
        for (const up of pkgInfo?.upstream || []) addRel('requires', `forge:pack/${up}`);
        for (const down of pkgInfo?.downstream || []) addRel('required-by', `forge:pack/${down}`);
        for (const slot of pkgInfo?.stackSlots || []) {
            addRel('stack-slot', `forge:stack-slot/${mm.stacks[0]?.id || 'enigmatica2-minosoft'}/${slot.entry}`);
        }
        const e2=queryEnigmaticaMods(packConfig,{pack:ref.pack});
        for(const mod of e2.mods||[])addRel('e2-reference',`forge:reference/enigmatica2/${mod.id}`);
        summary = {
            e2:e2.coverage,
            id: ref.pack,
            name: pack?.name || pkgInfo?.name || ref.pack,
            packKind: pack?.kind || pkgInfo?.kind || 'external',
            origin: pkgInfo?.origin || 'authored',
            status: pkgInfo?.status || 'ready',
            totalAssets: catalogSnap.total,
            activeDirectives: dirs.total,
            readinessIssues: pkgInfo?.readinessIssues || []
        };
        routes = {
            ...(pack ? {assets: `/assets#pack=${encodeURIComponent(ref.pack)}`} : {}),
            workspace: `/#area=stack&sub=deps&pkg=${encodeURIComponent(ref.pack)}`
        };
        ladderStates = {
            'directive-task': {status: dirs.total ? 'active' : 'absent', detail: `${dirs.total} directives`},
            'catalog-grade': {status: 'available', detail: `${catalogSnap.total} indexed pack assets`},
            'human-approval': {
                status: pkgInfo?.status === 'ready' ? 'ready' : 'pending',
                detail: pkgInfo?.readinessIssues?.length ? pkgInfo.readinessIssues[0] : 'Package readiness clean'
            }
        };
    } else if (ref.kind === 'stack-slot') {
        const mm = multiModOverview(packConfig, {store});
        const stack = mm.stacks.find(s => s.id === ref.stackId) || mm.stacks[0];
        if (!stack) throw new Error('No target stacks configured');
        const slot = stack.entries.find(e => e.id === ref.slotId);
        if (!slot) throw new Error(`Unknown stack slot: ${ref.slotId}`);
        for (const pkg of slot.packages || []) addRel('package', `forge:pack/${pkg}`);
        for (const dep of slot.dependsOn || []) addRel('depends-on', `forge:stack-slot/${stack.id}/${dep}`);
        for (const unl of slot.dependents || []) addRel('unlocks', `forge:stack-slot/${stack.id}/${unl}`);
        try {
            const e2Matches = queryEnigmaticaMods(packConfig, {slot:slot.id});
            for (const m of (e2Matches.mods || [])) {
                addRel('e2-reference', `forge:reference/enigmatica2/${m.id}`);
            }
        } catch {}
        const dirs = store ? store.queryDirectives({}, true).directives.filter(d =>
            d.target === slot.id || slot.packages.includes(d.pack)
        ) : [];
        for (const d of dirs.slice(0, 8)) addRel('directive', `forge:directive/${d.id}`);
        summary = {
            stack: stack.id,
            id: slot.id,
            legacyMod: slot.legacyMod,
            domain: slot.domain,
            status: slot.status,
            priority: slot.priority,
            packages: slot.packages,
            notes: slot.notes
        };
        routes = {workspace: `/#area=stack&sub=parity&q=${encodeURIComponent(slot.id)}`};
        ladderStates = {
            'directive-task': dirs.length
                ? {status: 'active', detail: `${dirs.length} directive(s) touching slot/packages`}
                : {status: 'absent', detail: 'No active agent directives'},
            'consumer-evidence': ['integrated', 'verified'].includes(slot.status)
                ? {status: slot.status, detail: `Target stack status: ${slot.status}`}
                : {status: 'pending', detail: `Current parity status: ${slot.status}`}
        };
    } else if (ref.kind === 'asset') {
        addRel('pack', `forge:pack/${ref.pack}`);
        if (ref.designKey) addRel('design', `forge:design/${ref.designKey}`);
        const catalog = scopedAssets(ref.pack);
        const rev = catalog.review(ref.target);
        for (const dep of rev.dependencies || []) {
            if (dep.target !== ref.target) addRel('dependency', `forge:asset/${ref.pack}/${dep.target}`);
        }
        const cohortCtx = ref.pack === 'core' ? inspectAssetCohortContext(repoRoot, ref.target, rev.dependencies || []) : null;
        if (cohortCtx?.cohorts) {
            for (const c of cohortCtx.cohorts) {
                addRel('cohort-entry', `forge:cohort/${c.id}#${cohortCtx.entry.id}`);
            }
        }
        const dirs = store ? store.queryDirectives({pack: ref.pack}, true).directives.filter(d =>
            d.target === ref.target || d.target === ref.logicalId
        ) : [];
        for (const d of dirs.slice(0, 8)) addRel('directive', `forge:directive/${d.id}`);

        summary = {
            pack: ref.pack,
            target: ref.target,
            logicalId: ref.logicalId,
            kind: rev.asset.kind,
            status: rev.asset.status,
            fingerprint: rev.fingerprint,
            grade: rev.grading?.grade || 'ungraded',
            staleGrade: Boolean(rev.grading?.stale),
            issues: rev.issues
        };
        const slug = ref.target.split('/').pop().replace(/\.[a-z0-9]+$/i, '');
        routes = {
            assets: `/assets#pack=${encodeURIComponent(ref.pack)}&q=${encodeURIComponent(slug)}`,
            ...(ref.target.endsWith('.png') ? {painter: `/paint?pack=${encodeURIComponent(ref.pack)}&target=${encodeURIComponent(ref.target)}`} : {}),
            ...(cohortCtx?.cohorts?.[0] ? {cohort: cohortCtx.cohorts[0].url} : {})
        };
        ladderStates = {
            'design-guidance': cohortCtx?.design
                ? {status: 'present', detail: `${cohortCtx.designKey} · v${cohortCtx.design.version}`}
                : {status: 'absent', detail: 'No retained design brief'},
            'directive-task': dirs.length
                ? {status: 'active', detail: `${dirs.length} directive(s) (${dirs[0].status})`}
                : {status: 'absent', detail: 'No active agent directives'},
            'studio-preview': cohortCtx?.cohorts?.length
                ? {status: 'present', detail: `In ${cohortCtx.cohorts.length} 3D cohort sheet(s)`}
                : rev.previews?.length ? {status: 'present', detail: `${rev.previews.length} studio render(s)`} : {status: 'absent', detail: 'No 3D studio preview'},
            'catalog-grade': rev.grading
                ? {status: rev.grading.stale ? 'stale' : rev.grading.grade, detail: `${rev.grading.grade} · v${rev.grading.version} by ${rev.grading.by}`}
                : {status: 'ungraded', detail: 'Ungraded in catalog.sqlite'},
            'consumer-evidence': cohortCtx?.captures?.length
                ? {status: 'present', detail: `${cohortCtx.captures.length} matching Minosoft capture(s)`}
                : {status: 'absent', detail: 'No matching Minosoft consumer capture'},
            'human-approval': rev.asset.status === 'approved'
                ? {status: 'approved', detail: 'Indexed status: approved'}
                : {status: 'pending', detail: `Workflow status: ${rev.asset.status || 'candidate'}`}
        };
    } else if (ref.kind === 'design') {
        const db = readDesign(join(repoRoot, 'db/design-properties.json'));
        const rec = db.assets?.[ref.key] || null;
        const [dKind, ns, name] = ref.key.split(':');
        if (ns && name) {
            const guessTargets = dKind === 'block'
                ? [`assets/${ns}/blockstates/${name}.json`, `assets/${ns}/models/block/${name}.json`, `assets/${ns}/textures/block/${name}.png`]
                : [`assets/${ns}/models/item/${name}.json`, `assets/${ns}/textures/item/${name}.png`];
            const pack = ns === 'minecraft' ? 'core' : ns;
            for (const t of guessTargets) {
                try {
                    scopedAssets(pack).evidence(t);
                    addRel('asset', `forge:asset/${pack}/${t}`);
                } catch {}
            }
        }
        summary = {key: ref.key, version: rec?.version || 0, properties: rec?.properties || {}};
        routes = {assets: `/assets#q=${encodeURIComponent(name || ref.key)}`};
        ladderStates = {
            'design-guidance': rec
                ? {status: 'present', detail: `Revision v${rec.version} (${Object.values(rec.properties || {}).filter(Boolean).length} populated fields)`}
                : {status: 'absent', detail: 'No saved design properties yet'}
        };
    } else if (ref.kind === 'cohort') {
        const wf = getCohortWorkflow(repoRoot, ref.cohortId, {store, scopedAssets, outDir});
        for (const eid of Object.keys(wf.entries)) {
            addRel('member', `forge:cohort/${ref.cohortId}#${eid}`);
        }
        for (const d of wf.cohortDirectives || []) addRel('directive', `forge:directive/${d.id}`);
        summary = {
            id: wf.id,
            title: wf.title,
            snapshot: wf.snapshot,
            totalEntries: wf.summary.totalEntries,
            reviewedEntries: wf.summary.reviewedEntries,
            driftedEntries: wf.summary.driftedEntries
        };
        routes = {cohort: `/reviews/${encodeURIComponent(ref.cohortId)}.html`, studio: '/#area=quality'};
        ladderStates = {
            'directive-task': wf.cohortDirectives?.length
                ? {status: 'active', detail: `${wf.cohortDirectives.length} cohort directive(s)`}
                : {status: 'absent', detail: 'No cohort-level directives'},
            'studio-preview': {
                status: wf.summary.driftedEntries ? 'stale' : 'present',
                detail: `${wf.summary.reviewedEntries}/${wf.summary.totalEntries} reviewed · ${wf.summary.driftedEntries} drifted`
            }
        };
    } else if (ref.kind === 'cohort-entry') {
        addRel('cohort', `forge:cohort/${ref.cohortId}`);
        const {evidence} = readCohortReview(repoRoot, ref.cohortId);
        const entry = evidence.entries.find(e => e.id === ref.entryId);
        if (!entry) throw new Error(`Entry ${ref.entryId} not found in cohort ${ref.cohortId}`);
        const wf = getCohortWorkflow(repoRoot, ref.cohortId, {store, scopedAssets, outDir});
        const wfEntry = wf.entries[ref.entryId];
        const dKey = `${entry.kind}:${entry.id}`;
        addRel('design', `forge:design/${dKey}`);
        for (const dep of entry.dependencies || []) {
            addRel('asset', `forge:asset/${wfEntry?.pack || 'core'}/${dep.target}`);
        }
        for (const d of wfEntry?.directives || []) addRel('directive', `forge:directive/${d.id}`);
        const designMap = getCohortDesign(repoRoot, ref.cohortId).entries;
        const captures = getCohortCaptures(repoRoot, ref.cohortId).entries[ref.entryId] || [];
        const topGrade = wfEntry?.catalogTargets?.[0];

        summary = {
            cohortId: ref.cohortId,
            entryId: ref.entryId,
            kind: entry.kind,
            liveStatus: wfEntry?.liveStatus || 'current',
            decision: wfEntry?.decision || null,
            catalogGrade: topGrade?.grade || 'ungraded',
            captures: captures.length
        };
        routes = {
            cohort: `/reviews/${encodeURIComponent(ref.cohortId)}.html`,
            assets: `/assets#q=${encodeURIComponent(ref.entryId.split(':').pop())}`
        };
        ladderStates = {
            'design-guidance': designMap[dKey]
                ? {status: 'present', detail: `${dKey} · v${designMap[dKey].version}`}
                : {status: 'absent', detail: 'No design brief saved'},
            'directive-task': wfEntry?.directives?.length
                ? {status: 'active', detail: `${wfEntry.directives.length} directive(s)`}
                : {status: 'absent', detail: 'No directives'},
            'studio-preview': wfEntry?.decision
                ? {status: wfEntry.decision.status, detail: `${wfEntry.decision.status}${wfEntry.decision.rating ? ` (${wfEntry.decision.rating}/5)` : ''} by ${wfEntry.decision.author}`}
                : {status: 'unreviewed', detail: `Live bytes: ${wfEntry?.liveStatus || 'current'}`},
            'catalog-grade': topGrade
                ? {status: topGrade.grade, detail: `${topGrade.target.split('/').pop()} → ${topGrade.grade}`}
                : {status: 'ungraded', detail: 'Not yet synced to catalog.sqlite'},
            'consumer-evidence': captures.length
                ? {status: 'present', detail: `${captures.length} matching Minosoft capture(s)`}
                : {status: 'absent', detail: 'Minosoft capture pending'}
        };
    } else if (ref.kind === 'directive') {
        const all = store.queryDirectives({}, true).directives;
        const dir = all.find(d => d.id === ref.id);
        if (!dir) throw new Error(`Unknown directive: ${ref.id}`);
        addRel('pack', `forge:pack/${dir.pack}`);
        if (dir.target.startsWith('cohort:')) addRel('target', `forge:cohort/${dir.target.slice(7)}`);
        else if (dir.target.startsWith('clip:')) addRel('target', `forge:clip/${dir.pack}/${dir.target.slice(5)}`);
        else if (dir.target.startsWith('actor:')) addRel('target', `forge:actor/${dir.pack}/${dir.target.slice(6)}`);
        else if (dir.target.startsWith('assets/') || dir.target.startsWith('data/')) addRel('target', `forge:asset/${dir.pack}/${dir.target}`);
        summary = dir;
        routes = {workspace: '/#area=stack&sub=directives', ...(dir.returnUrl ? {origin: dir.returnUrl} : {})};
        ladderStates = {
            'directive-task': {status: dir.status, detail: `${dir.agentRole} · ${dir.priority} · v${dir.version}`}
        };
    } else if (ref.kind === 'family') {
        const fam = store.catalog().find(f => f.id === ref.familyId);
        if (!fam) throw new Error(`Unknown editable family: ${ref.familyId}`);
        for (const member of fam.members || []) {
            addRel('design', `forge:design/item:${member}`);
        }
        if (fam.id === 'ingots') addRel('cohort', 'forge:cohort/items-ingots');
        const cands = workflow?.list().filter(c => c.family === fam.id) || [];
        for (const c of cands.slice(0, 6)) addRel('candidate', `forge:candidate/${c.id}`);
        const dirs = store.queryDirectives({}, true).directives.filter(d => d.target === `family:${fam.id}`);
        for (const d of dirs.slice(0, 6)) addRel('directive', `forge:directive/${d.id}`);
        summary = {
            id: fam.id,
            title: fam.title,
            kind: fam.kind,
            headRevision: fam.head.id,
            members: fam.members,
            conflicts: fam.conflicts.length,
            candidate: fam.candidate
        };
        routes = {assets: '/assets'};
        ladderStates = {
            'directive-task': dirs.length ? {status: 'active', detail: `${dirs.length} directive(s)`} : {status: 'absent', detail: 'No directives'},
            'studio-preview': fam.animationReview
                ? {status: fam.animationReview.status, detail: `Animation review ${fam.animationReview.id.slice(0, 10)}`}
                : {status: fam.candidate?.status || 'none', detail: `Candidate: ${fam.candidate?.status || 'none'}`},
            'consumer-evidence': cands.some(c => c.evidence?.length)
                ? {status: 'present', detail: 'Minosoft candidate evidence attached'}
                : {status: 'absent', detail: 'No candidate Minosoft capture yet'},
            'human-approval': cands.some(c => c.reviews?.at(-1)?.decision === 'approved')
                ? {status: 'approved', detail: 'Approved candidate available for pack build'}
                : {status: 'pending', detail: 'Independent reviewer approval required'}
        };
    } else if (ref.kind === 'reference') {
        const rawDetail = getEnigmaticaModDetail(packConfig, ref.modId);
        const mod = rawDetail.mod || rawDetail;
        if (mod.replacement?.slot) {
            addRel('stack-slot', `forge:stack-slot/enigmatica_2_179/${mod.replacement.slot}`);
        }
        for (const pkg of mod.port.assetPacks) {
            addRel('package', `forge:pack/${pkg}`);
        }
        for (const dep of (mod.dependencies || []).slice(0, 8)) {
            addRel('e2-depends-on', `forge:reference/enigmatica2/${dep.id}`);
        }
        for (const req of (mod.requiredBy || []).slice(0, 8)) {
            const reqId = typeof req === 'string' ? req : req.id;
            if (reqId) addRel('e2-required-by', `forge:reference/enigmatica2/${reqId}`);
        }
        const dirs = store ? store.queryDirectives({}, true).directives.filter(d =>
            d.target === `e2:${mod.id}` || (mod.replacement?.slot && d.target === mod.replacement.slot)
        ) : [];
        for (const d of dirs.slice(0, 6)) addRel('directive', `forge:directive/${d.id}`);
        summary = {
            stack: 'enigmatica2-1.79',
            modId: mod.id || mod.modId,
            name: mod.name,
            version: mod.version,
            jarFile: mod.jarFile || mod.jarName,
            archRole: mod.archRole,
            upstream: mod.upstream,
            port: mod.port,
            parityStatus: mod.replacement?.status || 'unmapped',
            objects: mod.objects ? {
                blocks: mod.objects.blockCount,
                items: mod.objects.itemCount,
                entities: mod.objects.entityCount,
                recipes: mod.objects.recipeCount
            } : mod.counts
        };
        routes = {
            workspace: `/#area=stack&sub=e2index&e2mod=${encodeURIComponent(mod.id || ref.modId)}`
        };
        ladderStates = {
            'directive-task': dirs.length ? {status: 'active', detail: `${dirs.length} replacement directive(s)`} : {status: 'absent', detail: 'No replacement directive queued'},
            'studio-preview': {status: 'present', detail: `${mod.assets?.textures || 0} indexed JAR textures & models`},
            'consumer-evidence': {status:'pending',detail:mod.port.next}
        };
    } else if (ref.kind === 'runtime') {
        const rt = getRuntimes ? getRuntimes() : new RuntimeController(runtimeConfig || {...packConfig});
        try {
            const st = await rt.status({trajectory: 'default'});
            if (ref.id === 'minosoft') {
                summary = {id: 'minosoft', available: st.minosoft.available, status: st.minosoft.status, modpacks: st.minosoft.modpacks};
                ladderStates = {
                    'consumer-evidence': st.minosoft.available
                        ? {status: st.minosoft.status?.clientRenderReady ? 'render-ready' : 'available', detail: 'Minosoft play.sh consumer runtime configured'}
                        : {status: 'absent', detail: st.minosoft.error || 'Minosoft unavailable'}
                };
            } else {
                const srv = st.servers.find(s => s.id === ref.id) || st.servers[0] || null;
                summary = {id: ref.id, servers: st.servers.length, primaryServer: srv, toolchains: st.toolchains};
                ladderStates = {
                    'consumer-evidence': {status: srv?.running ? 'running' : 'available', detail: `${st.servers.length} discovered dedicated server(s)`}
                };
            }
            routes = {workspace: '/#area=stack&sub=runtimes'};
        } finally {
            if (!getRuntimes) await rt.close();
        }
    } else if (ref.kind === 'job') {
        const job = store.getJob(ref.id);
        if (!job) throw new Error(`Unknown job: ${ref.id}`);
        summary = job;
    } else if (ref.kind === 'candidate') {
        const cand = workflow?.list().find(c => c.id === ref.id);
        if (!cand) throw new Error(`Unknown candidate: ${ref.id}`);
        addRel('family', `forge:family/${cand.family}@${cand.revision}`);
        summary = cand;
    } else if (ref.kind === 'actor') {
        withAnimationServices(ctx, ({drafts, characters, clips}) => {
            const info = inspectActorAnimations({pack: ref.pack, id: ref.actorId, characters, clips, drafts});
            if (ref.pack !== '@draft') addRel('pack', `forge:pack/${ref.pack}`);
            for (const c of info.clips) {
                addRel('clip', `forge:clip/${ref.pack}/${ref.actorId}#${c.name}`);
            }
            const dirs = store ? store.queryDirectives({pack: ref.pack === '@draft' ? undefined : ref.pack}, true).directives.filter(d =>
                d.target === `actor:${ref.actorId}` || d.target.startsWith(`clip:${ref.actorId}#`)
            ) : [];
            for (const d of dirs.slice(0, 8)) addRel('directive', `forge:directive/${d.id}`);
            const passedCount = info.clips.filter(c => c.status === 'Pass clip').length;
            const reworkCount = info.clips.filter(c => c.status === 'Needs work' || c.cues.length > 0).length;
            const pairedCount = info.clips.filter(c => c.paired).length;
            summary = {
                pack: ref.pack,
                id: ref.actorId,
                sourceSha256: info.sourceSha256,
                codec: info.codec,
                boneCount: info.boneCount,
                cubeCount: info.cubeCount,
                textureCount: info.textureCount,
                clipCount: info.clips.length,
                pairedClips: pairedCount,
                passedClips: passedCount,
                reworkClips: reworkCount,
                issues: info.issues
            };
            routes = {
                journey: `/journey#${new URLSearchParams({pack: ref.pack, id: ref.actorId})}`,
                inspectApi: `/api/animation/inspect?${new URLSearchParams({pack: ref.pack, id: ref.actorId})}`,
                ...(ref.pack !== '@draft' && ref.pack !== 'core' ? {assets: `/assets#pack=${encodeURIComponent(ref.pack)}&kind=geometries&character=${encodeURIComponent(ref.actorId)}`} : {})
            };
            ladderStates = {
                'directive-task': dirs.length ? {status: 'active', detail: `${dirs.length} animation directive(s)`} : {status: 'absent', detail: 'No active animation directives'},
                'studio-preview': reworkCount > 0
                    ? {status: 'needs-work', detail: `${reworkCount} clip(s) flagged with findings or motion cues`}
                    : info.clips.some(c => c.renderers.includes('blockbench'))
                        ? {status: passedCount === info.clips.filter(c => c.name !== '@turn').length && passedCount > 0 ? 'looks-good' : 'present', detail: `${passedCount}/${info.clips.length} clips passed · ${info.boneCount} bones`}
                        : {status: 'absent', detail: 'Blockbench sheets not rendered yet'},
                'consumer-evidence': pairedCount > 0
                    ? {status: 'present', detail: `${pairedCount} clip(s) paired across Blockbench & Minosoft`}
                    : {status: 'absent', detail: 'Minosoft native skeletal sheets not paired yet'}
            };
        });
    } else if (ref.kind === 'clip') {
        withAnimationServices(ctx, ({drafts, characters, clips}) => {
            const info = inspectActorAnimations({pack: ref.pack, id: ref.actorId, clipName: ref.clipName, characters, clips, drafts});
            const clip = info.clips[0];
            if (!clip) throw new Error(`Unknown animation clip ${ref.clipName} on ${ref.pack}/${ref.actorId}`);
            addRel('actor', `forge:actor/${ref.pack}/${ref.actorId}`);
            if (ref.pack !== '@draft') addRel('pack', `forge:pack/${ref.pack}`);
            const dirs = store ? store.queryDirectives({}, true).directives.filter(d =>
                d.target === `clip:${ref.actorId}#${ref.clipName}` || d.target === `actor:${ref.actorId}`
            ) : [];
            for (const d of dirs.slice(0, 6)) addRel('directive', `forge:directive/${d.id}`);
            summary = {
                pack: ref.pack,
                actorId: ref.actorId,
                clipName: ref.clipName,
                status: clip.status,
                paired: clip.paired,
                passable: clip.passable,
                canResolve: clip.canResolve,
                fingerprint: clip.fingerprint,
                renderers: clip.renderers,
                cues: clip.cues,
                authored: clip.authored,
                assignment: clip.assignment,
                poseUrls: clip.poseUrls
            };
            routes = {
                journey: clip.journeyUrl,
                posePreview: clip.poseUrls.samples[0] || clip.poseUrls.keys[0] || null,
                inspectApi: `/api/animation/inspect?${new URLSearchParams({pack: ref.pack, id: ref.actorId, clip: ref.clipName})}`
            };
            const studioStatus = clip.status === 'Needs work'
                ? 'needs-work'
                : clip.status === 'Pass clip'
                    ? 'looks-good'
                    : clip.renderers.length
                        ? 'present'
                        : 'absent';
            ladderStates = {
                'directive-task': dirs.length
                    ? {status: 'active', detail: `${dirs.length} directive(s)`}
                    : clip.assignment ? {status: 'active', detail: `Assigned to ${clip.assignment.reviewer}: ${clip.assignment.question}`} : {status: 'absent', detail: 'No directives or pose assignments'},
                'studio-preview': {
                    status: studioStatus,
                    detail: `${clip.status} · ${clip.renderers.join('+') || 'unrendered'}${clip.cues.length ? ` · ${clip.cues.length} motion cue(s)` : ''}`
                },
                'consumer-evidence': clip.renderers.includes('minosoft')
                    ? {status: clip.paired ? 'verified' : 'present', detail: clip.paired ? 'Paired 8-sample Minosoft + Blockbench parity' : 'Minosoft sheet present (unpaired timings)'}
                    : {status: 'absent', detail: 'No Minosoft native skeletal capture'}
            };
        });
    } else if (ref.kind === 'world-biome') {
        const eco = analyzeModpackWorldEcology(packConfig, {stack: 'enigmatica_2_179'});
        const biome = eco.biomes.find(b => b.id === ref.biomeId);
        if (!biome) throw new Error(`Unknown world biome: ${ref.biomeId}`);
        for (const p of biome.connectedPacks) addRel('pack', `forge:pack/${p}`);
        for (const s of biome.structures.slice(0, 8)) addRel('world-scene', `forge:world-scene/${eco.stack}/${s.id}`);
        for (const a of biome.actors.slice(0, 6)) addRel('actor', `forge:actor/${biome.ownerPack}/${a}`);
        summary = {
            ...biome,
            title: biome.label
        };
        routes = {
            studio: `/#area=stack&sub=ecology&q=${encodeURIComponent(biome.id)}`,
            ecologyApi: `/api/world-ecology?stack=${encodeURIComponent(eco.stack)}`
        };
        ladderStates = {
            'design-guidance': {
                status: 'present',
                detail: `60-30-10 ${biome.palette.metrics.mood} (${biome.palette.metrics.temperatureLabel}) · Split-tone ${biome.shaderProfile.colorGrading.splitToning.shadowTintHex} → ${biome.shaderProfile.colorGrading.splitToning.highlightTintHex}`
            },
            'studio-preview': {
                status: biome.shaderProfile.pbrReadiness.status === 'complete' ? 'looks-good' : 'present',
                detail: `${biome.structureCount} co-spawning structures · LabPBR ${Math.round(biome.shaderProfile.pbrReadiness.coverageRatio * 100)}%`
            }
        };
    } else if (ref.kind === 'world-scene') {
        const eco = analyzeModpackWorldEcology(packConfig, {stack: ref.stackId || 'enigmatica_2_179'});
        if (ref.sceneId === 'overview') {
            for (const b of eco.biomes.filter(x => x.structureCount > 0).slice(0, 8)) addRel('world-biome', b.uri);
            for (const s of eco.scenes.slice(0, 8)) addRel('world-scene', s.uri);
            summary = {
                title: `${eco.name} · World Ecology`,
                stack: eco.stack,
                ...eco.summary,
                topCrossModAdjacencies: eco.crossModAdjacencies.slice(0, 10),
                topGaps: eco.gaps.slice(0, 10)
            };
            routes = {
                studio: `/#area=stack&sub=ecology&stack=${encodeURIComponent(eco.stack)}`,
                ecologyApi: `/api/world-ecology?stack=${encodeURIComponent(eco.stack)}`
            };
            ladderStates = {
                'design-guidance': {
                    status: 'present',
                    detail: `${eco.summary.distinctBlocksPlaced} blocks · ${eco.summary.crossModAdjacencyPairs} cross-mod contacts · Harmony ${eco.summary.weightedHarmonyScore}/100`
                },
                'studio-preview': {
                    status: eco.summary.gapCount === 0 ? 'looks-good' : 'present',
                    detail: `${eco.summary.structureScenes} 3D scenes across ${eco.summary.populatedBiomes} biomes · ${eco.summary.gapCount} opportunities`
                }
            };
        } else {
            const scene = eco.scenes.find(s => s.id === ref.sceneId || s.id.endsWith(':' + ref.sceneId));
            if (!scene) throw new Error(`Unknown world scene '${ref.sceneId}' in stack '${eco.stack}'`);
            for (const p of scene.connectedPacks) addRel('pack', `forge:pack/${p}`);
            for (const b of scene.biomes) addRel('world-biome', `forge:world-biome/${b}`);
            addRel('structure-nbt', `forge:asset/${scene.pack}/${scene.target}`);
            summary = {
                ...scene,
                title: scene.id
            };
            routes = {
                studio: `/#area=stack&sub=ecology&q=${encodeURIComponent(scene.id)}`,
                assets: `/assets#pack=${encodeURIComponent(scene.pack)}&kind=structures`,
                ecologyApi: `/api/world-ecology?stack=${encodeURIComponent(eco.stack)}`
            };
            ladderStates = {
                'design-guidance': {
                    status: 'present',
                    detail: `60-30-10 (${Math.round(scene.palette.ratio60_30_10.dominant * 100)}/${Math.round(scene.palette.ratio60_30_10.secondary * 100)}/${Math.round(scene.palette.ratio60_30_10.accent * 100)}) · ${scene.shaderProfile.colorGrading.contrastCurve}`
                },
                'studio-preview': {
                    status: scene.shaderProfile.pbrReadiness.status === 'complete' ? 'looks-good' : 'present',
                    detail: `${scene.size.join('×')} (${scene.totalBlocks} voxels) · LabPBR ${Math.round(scene.shaderProfile.pbrReadiness.coverageRatio * 100)}%`
                }
            };
        }
    } else if (ref.kind === 'corner') {
        const res = inspectAssetCornersSync(ctx, {cornerIds: [ref.cornerId]});
        const corner = res.corners[0];
        if (!corner) throw new Error(`Unknown asset corner: ${ref.cornerId}`);
        for (const p of corner.packs) addRel('pack', `forge:pack/${p}`);
        for (const a of corner.distinctAssets.slice(0, 12)) {
            const [ns, slug] = a.includes(':') ? a.split(':') : ['minecraft', a];
            const ownerPack = ns === 'minecraft' ? 'core' : (corner.packs.find(pk => pk !== 'core') || ns);
            addRel('asset', `forge:asset/${ownerPack}/assets/${ns}/blockstates/${slug}.json`);
        }
        summary = {
            ...corner,
            name: corner.title
        };
        routes = {
            studio: `/#area=stack&sub=corners&q=${encodeURIComponent(corner.id)}`,
            ...(corner.proofs.webglReviewUrl ? {cohort: corner.proofs.webglReviewUrl} : {}),
            assembledPng: `/api/corner-image.png?id=${encodeURIComponent(corner.id)}&view=assembled`
        };
        const d = corner.diagnostics;
        ladderStates = {
            'design-guidance': {
                status: 'present',
                detail: `${corner.distinctAssetCount} distinct assets (${corner.placementCount} placements) across ${corner.packs.join(', ')}`
            },
            'studio-preview': {
                status: d.counts.bug > 0 || d.counts['visual-bug'] > 0 ? 'needs-work' : d.clean ? 'looks-good' : 'present',
                detail: d.clean ? '0 geometry, UV, harmony, or polish findings' : `${d.counts.bug} bug · ${d.counts['visual-bug']} visual-bug · ${d.counts.polish} polish`
            }
        };
    } else if (DOCUMENT_KINDS.includes(ref.kind)) {
        const documents = documentsFor(ctx);
        const doc = documents.inspect(ref);
        addRel('pack', `forge:pack/${ref.pack}`);
        for (const [relation, target] of doc.links) addRel(relation, target);
        const {issues} = documents.report(ref.pack, new Set([doc.document]));
        summary = {...doc, issues};
        ladderStates = {
            'studio-preview': doc.removed ? {status: 'absent', detail: 'Removed'}
                : {status: issues.length ? 'needs-work' : 'present', detail: issues[0]?.text || 'Nothing contradicts the rest of the story'}
        };
    } else {
        summary = {ref: ref.uri};
    }

    const commands = applicableCommands([ref], {role: actor?.role || 'author', person: actor?.kind === 'person'}).map(cmd => ({
        id: cmd.id,
        title: cmd.title,
        shortLabel: cmd.shortLabel || cmd.title,
        category: cmd.category,
        kind: cmd.kind,
        evidenceTier: cmd.evidenceTier,
        cli: formatCliCommand(cmd.id, [ref])
    }));

    const baseGraph = {
        schema: DOMAIN_SCHEMA_VERSION,
        ref,
        entityType: ENTITY_TYPES[ref.kind] || null,
        summary,
        routes,
        evidenceLadder: buildLadder(ladderStates),
        relatedRefs,
        applicableCommands: commands
    };
    return {
        ...baseGraph,
        journey: projectToJourney(baseGraph)
    };
}

export function queryDomainEntities(domainKind, filters = {}, ctx) {
    const {repoRoot, packConfig, store, scopedAssets} = ctx;
    const kind = String(domainKind || 'assets').trim();

    if (kind === 'assets') {
        const pack = String(filters.pack || 'core').trim();
        const qFilters = {...filters};
        delete qFilters.pack;
        const res = scopedAssets(pack).query(qFilters);
        const refs = res.assets.map(a => parseForgeRef(`forge:asset/${pack}/${a.target}`));
        return {schema: 1, kind: 'asset', total: res.total, selection: refs.map(r => r.uri), refs, items: res.assets};
    }
    if (kind === 'cohorts') {
        const res = listCohortReviews(repoRoot, {
            q: filters.q || '',
            group: filters.group || '',
            onlyIssues: filters.issues === '1' || filters.issues === true,
            limit: filters.limit || 60,
            offset: filters.offset || 0,
            store
        });
        const valid = res.reviews.filter(r => !r.error);
        const refs = valid.map(r => parseForgeRef(`forge:cohort/${r.id}`));
        return {schema: 1, kind: 'cohort', total: res.total, selection: refs.map(r => r.uri), refs, items: res.reviews};
    }
    if (kind === 'cohort-entries') {
        const cohortId = String(filters.cohort || '').trim();
        if (!cohortId) throw new Error('cohort-entries query requires cohort=<id>');
        const wf = getCohortWorkflow(repoRoot, cohortId, ctx);
        let list = Object.values(wf.entries);
        if (filters.decision) list = list.filter(e => (e.decision?.status || 'unreviewed') === filters.decision);
        if (filters.liveStatus) list = list.filter(e => e.liveStatus === filters.liveStatus);
        if (filters.q) {
            const term = String(filters.q).toLowerCase();
            list = list.filter(e => e.id.toLowerCase().includes(term) || (e.primaryTarget || '').toLowerCase().includes(term));
        }
        const refs = list.map(e => parseForgeRef(`forge:cohort/${cohortId}#${e.id}`));
        return {schema: 1, kind: 'cohort-entry', total: list.length, selection: refs.map(r => r.uri), refs, items: list};
    }
    if (kind === 'directives') {
        const res = store.queryDirectives(filters);
        const refs = res.directives.map(d => parseForgeRef(`forge:directive/${d.id}`));
        return {schema: 1, kind: 'directive', total: res.total, selection: refs.map(r => r.uri), refs, items: res.directives};
    }
    if (kind === 'families') {
        const list = store.catalog();
        const refs = list.map(f => parseForgeRef(`forge:family/${f.id}`));
        return {schema: 1, kind: 'family', total: list.length, selection: refs.map(r => r.uri), refs, items: list};
    }
    if (kind === 'packs') {
        const term = String(filters.q ?? '').trim().toLowerCase();
        const packs = discoverContentPacks(packConfig).filter(p =>
            (!filters.pack || p.id === filters.pack) &&
            (!term || [p.id, p.name, ...(p.namespaces ?? [])].some(value => String(value).toLowerCase().includes(term))));
        const offset = Number(filters.offset ?? 0), limit = Number(filters.limit ?? packs.length);
        if (![offset, limit].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('Use nonnegative integers for limit and offset.');
        const list = packs.slice(offset, offset + limit);
        const refs = list.map(p => parseForgeRef(`forge:pack/${p.id}`));
        return {schema: 1, kind: 'pack', total: packs.length, selection: refs.map(r => r.uri), refs, items: list};
    }
    if (kind === 'enigmatica' || kind === 'references') {
        const res = queryEnigmaticaMods(packConfig, filters);
        const refs = (res.mods || []).map(m => parseForgeRef(`forge:reference/enigmatica2/${m.id || m.modId}`));
        return {schema: 1, kind: 'reference', coverage:res.coverage, total: res.query?.total || res.total || refs.length, selection: refs.map(r => r.uri), refs, items: res.mods || []};
    }
    if (kind === 'stack-slots') {
        const mm = multiModOverview(packConfig, {store});
        const stack = mm.stacks.find(s => !filters.stack || s.id === filters.stack) || mm.stacks[0];
        let entries = stack ? stack.entries : [];
        if (filters.status) entries = entries.filter(e => e.status === filters.status);
        if (filters.q) {
            const term = String(filters.q).toLowerCase();
            entries = entries.filter(e => [e.id, e.legacyMod, e.domain, ...e.packages].join(' ').toLowerCase().includes(term));
        }
        const refs = entries.map(e => parseForgeRef(`forge:stack-slot/${stack.id}/${e.id}`));
        return {schema: 1, kind: 'stack-slot', total: entries.length, selection: refs.map(r => r.uri), refs, items: entries};
    }
    if (kind === 'runtimes') {
        const list = ['minosoft', 'minecraft-server', 'minecraft-java'];
        const refs = list.map(id => parseForgeRef(`forge:runtime/${id}`));
        return {schema: 1, kind: 'runtime', total: refs.length, selection: refs.map(r => r.uri), refs, items: list.map(id => ({id}))};
    }
    if (kind === 'jobs') {
        const list = store.listJobs(filters.limit || 40);
        const refs = list.map(j => parseForgeRef(`forge:job/${j.id}`));
        return {schema: 1, kind: 'job', total: list.length, selection: refs.map(r => r.uri), refs, items: list};
    }
    if (kind === 'actors') {
        return withAnimationServices(ctx, ({clips}) => {
            const inv = clips.list();
            let list = inv.items;
            if (filters.pack) list = list.filter(a => a.pack === filters.pack);
            if (filters.q) {
                const term = String(filters.q).toLowerCase();
                list = list.filter(a => `${a.pack} ${a.id}`.toLowerCase().includes(term));
            }
            const refs = list.map(a => parseForgeRef(`forge:actor/${a.pack}/${a.id}`));
            return {schema: 1, kind: 'actor', total: refs.length, selection: refs.map(r => r.uri), refs, items: list, issues: inv.issues};
        });
    }
    if (kind === 'clips') {
        return withAnimationServices(ctx, ({clips}) => {
            const inv = clips.list();
            let rows = inv.items.flatMap(a => a.clips.map(c => ({...c, pack: a.pack, actorId: a.id})));
            if (filters.pack) rows = rows.filter(r => r.pack === filters.pack);
            if (filters.status) rows = rows.filter(r => String(r.status || '').toLowerCase() === String(filters.status).toLowerCase());
            if (filters.paired === 'true' || filters.paired === '1' || filters.paired === true) rows = rows.filter(r => r.paired);
            if (filters.paired === 'false' || filters.paired === '0') rows = rows.filter(r => !r.paired);
            if (filters.q) {
                const term = String(filters.q).toLowerCase();
                rows = rows.filter(r => `${r.pack} ${r.actorId} ${r.name} ${r.status}`.toLowerCase().includes(term));
            }
            const refs = rows.map(r => parseForgeRef(`forge:clip/${r.pack}/${r.actorId}#${r.name}`));
            return {schema: 1, kind: 'clip', total: refs.length, selection: refs.map(r => r.uri), refs, items: rows};
        });
    }
    if (kind === 'world-biomes') {
        const eco = analyzeModpackWorldEcology(packConfig, {stack: filters.stack || 'enigmatica_2_179', packFilter: filters.pack || null});
        let rows = eco.biomes;
        if (filters.q) {
            const term = String(filters.q).toLowerCase();
            rows = rows.filter(b => `${b.id} ${b.label} ${b.connectedPacks.join(' ')}`.toLowerCase().includes(term));
        }
        const refs = rows.map(b => parseForgeRef(b.uri));
        return {schema: 1, kind: 'world-biome', total: refs.length, selection: refs.map(r => r.uri), refs, items: rows, summary: eco.summary};
    }
    if (kind === 'world-scenes') {
        const eco = analyzeModpackWorldEcology(packConfig, {stack: filters.stack || 'enigmatica_2_179', packFilter: filters.pack || null});
        let rows = eco.scenes;
        if (filters.pack) rows = rows.filter(s => s.pack === filters.pack || s.connectedPacks.includes(filters.pack));
        if (filters.q) {
            const term = String(filters.q).toLowerCase();
            rows = rows.filter(s => `${s.id} ${s.pack} ${s.biomes.join(' ')}`.toLowerCase().includes(term));
        }
        const refs = rows.map(s => parseForgeRef(s.uri));
        return {schema: 1, kind: 'world-scene', total: refs.length, selection: refs.map(r => r.uri), refs, items: rows, summary: eco.summary};
    }
    if (kind === 'world-gaps') {
        const eco = analyzeModpackWorldEcology(packConfig, {stack: filters.stack || 'enigmatica_2_179', packFilter: filters.pack || null});
        let rows = eco.gaps;
        if (filters.kind) rows = rows.filter(g => g.kind === filters.kind);
        if (filters.pack) rows = rows.filter(g => g.pack === filters.pack);
        if (filters.q) {
            const term = String(filters.q).toLowerCase();
            rows = rows.filter(g => `${g.id} ${g.kind} ${g.pack} ${g.target} ${g.title}`.toLowerCase().includes(term));
        }
        const refs = normalizeSelection(rows.map(g => g.refUri));
        return {schema: 1, kind: 'world-gap', total: rows.length, selection: refs.map(r => r.uri), refs, items: rows, summary: eco.summary};
    }
    if (kind === 'trajectory') {
        const plan = planAgentTrajectory(ctx, {
            stack: filters.stack || 'enigmatica_2_179',
            pack: filters.pack || '',
            stage: filters.stage || '',
            agentRole: filters.role || filters.agentRole || ''
        });
        const refs = normalizeSelection(plan.scopedPacks.map(id => `forge:pack/${id}`));
        return {
            ...plan,
            kind: 'trajectory',
            total: plan.playbook.length,
            selection: refs.map(r => r.uri),
            refs,
            items: plan.playbook
        };
    }
    if (kind === 'corners') {
        const res = inspectAssetCornersSync(ctx, {
            stage: filters.stage || '',
            packFilter: filters.pack || null,
            suiteFilter: filters.suite || null,
            sizeFilter: filters.size || '',
            sizeOverride: filters.sizeOverride || '',
            onlyWithIssues: filters.issues === 'true' || filters.issues === true
        });
        let rows = res.corners;
        if (filters.q) {
            const term = String(filters.q).toLowerCase();
            rows = rows.filter(c => `${c.id} ${c.title} ${c.packs.join(' ')} ${c.distinctAssets.join(' ')}`.toLowerCase().includes(term));
        }
        const refs = normalizeSelection(rows.map(c => c.uri));
        return {
            schema: 1,
            kind: 'corner',
            total: rows.length,
            selection: refs.map(r => r.uri),
            refs,
            items: rows,
            summary: res.summary
        };
    }
    if (kind === 'documents') {
        const documents = documentsFor(ctx), items = documents.list(filters), withheld = documents.secretCount(filters);
        const refs = items.map(d => parseForgeRef(d.document));
        return {schema: 1, kind: 'document', total: items.length, withheld, selection: refs.map(r => r.uri), refs, items};
    }
    throw new Error(`Unsupported domain query kind: ${kind}`);
}

export async function executeDomainCommand({command, selection = [], params = {}}, ctx) {
    const {repoRoot, outDir, packConfig, runtimeConfig, store, scopedAssets, events = null, enqueueJob = null, actor = {name: 'Local Author', role: 'author'}} = ctx;
    const cmd = FORGE_COMMANDS.find(c => c.id === command);
    if (!cmd) throw new Error(`Unknown domain command: ${command}`);

    if (cmd.requiredRole === 'author' && actor?.role !== 'author') {
        const err = new Error(`Command ${command} requires author role`);
        err.code = 'FORBIDDEN';
        throw err;
    }
    if (cmd.requiredRole === 'reviewer' && !['author', 'reviewer'].includes(actor?.role)) {
        const err = new Error(`Command ${command} requires reviewer or author role`);
        err.code = 'FORBIDDEN';
        throw err;
    }
    if (cmd.needsPerson) requirePerson(actor, `Command ${command}`);

    const refs = normalizeSelection(selection);
    if (refs.length < cmd.minSelection || refs.length > cmd.maxSelection) {
        throw new Error(`Command ${command} requires ${cmd.minSelection}–${cmd.maxSelection} selected entities (got ${refs.length})`);
    }
    for (const ref of refs) {
        if (!cmd.accepts.includes(ref.kind)) {
            throw new Error(`Command ${command} does not accept ${ref.kind} (${ref.uri})`);
        }
    }

    const tier = evidenceTierById(cmd.evidenceTier);
    let resultPayload = null;
    const producedRefs = [];

    if (command === 'entity.inspect') {
        return inspectDomainEntity(refs[0], ctx);
    }

    if (command === 'cohort.build') {
        const targets = [];
        let pack = params.pack || 'core';
        for (const ref of refs) {
            if (ref.kind === 'asset') {
                pack = ref.pack || pack;
                targets.push(ref.target);
            } else if (ref.kind === 'design') {
                const [, ns, name] = ref.key.split(':');
                const dKind = ref.key.split(':')[0];
                targets.push({id: `${ns}:${name}`, kind: dKind === 'block' ? 'block' : 'item'});
            } else if (ref.kind === 'cohort-entry') {
                const {evidence} = readCohortReview(repoRoot, ref.cohortId);
                const found = evidence.entries.find(e => e.id === ref.entryId);
                if (found) {
                    const firstModel = found.views?.[0]?.models?.[0]?.model;
                    targets.push({id: found.id, kind: found.kind, ...(firstModel && found.kind === 'item' ? {model: firstModel} : {})});
                }
            }
        }
        const built = await buildDynamicCohortSheet(repoRoot, {
            id: params.id || '',
            title: params.title || `Composed 3D Study (${targets.length} assets)`,
            description: params.description || undefined,
            pack,
            targets
        }, {outDir, config: runtimeConfig});
        const cohortRef = parseForgeRef(`forge:cohort/${built.id}`);
        producedRefs.push(cohortRef);
        events?.emit('cohort:rebuilt', {cohort: built.id, snapshot: built.snapshot, by: actor.name});
        resultPayload = {built, url: built.url};
    } else if (command === 'cohort.rebuild') {
        const cohortIds = [...new Set(refs.map(r => r.cohortId))];
        const rebuilt = [];
        for (const cid of cohortIds) {
            const out = await rebuildCohortSheet(repoRoot, cid, {outDir, config: runtimeConfig});
            rebuilt.push(out);
            producedRefs.push(parseForgeRef(`forge:cohort/${cid}`));
            events?.emit('cohort:rebuilt', {cohort: cid, snapshot: out.snapshot, by: actor.name});
        }
        resultPayload = {rebuilt};
    } else if (command === 'cohort.decide') {
        const byCohort = new Map();
        for (const ref of refs) {
            if (!byCohort.has(ref.cohortId)) byCohort.set(ref.cohortId, []);
            byCohort.get(ref.cohortId).push({
                entryId: ref.entryId,
                status: params.status || 'needs-work',
                rating: params.rating === '' || params.rating === undefined || params.rating === null ? null : Number(params.rating),
                note: params.note ?? ''
            });
        }
        const updated = {};
        for (const [cid, items] of byCohort) {
            const {evidence} = readCohortReview(repoRoot, cid);
            updated[cid] = store.saveCohortDecisions(cid, evidence.snapshot, items, actor.name);
            producedRefs.push(...items.map(i => parseForgeRef(`forge:cohort/${cid}#${i.entryId}`)));
            events?.emit('cohort:updated', {cohort: cid, by: actor.name, decisions: updated[cid]});
        }
        resultPayload = {updated};
    } else if (command === 'cohort.sync-grades') {
        const byCohort = new Map();
        for (const ref of refs) {
            if (ref.kind === 'cohort') byCohort.set(ref.cohortId, null);
            else if (ref.kind === 'cohort-entry') {
                if (!byCohort.has(ref.cohortId)) byCohort.set(ref.cohortId, []);
                const arr = byCohort.get(ref.cohortId);
                if (Array.isArray(arr)) arr.push(ref.entryId);
            }
        }
        const synced = [];
        for (const [cid, entryIds] of byCohort) {
            const res = syncCohortCatalogGrades(repoRoot, cid, {
                entryIds,
                store,
                scopedAssets,
                person: actor,
                outDir
            });
            synced.push(res);
            for (const g of res.graded) producedRefs.push(parseForgeRef(`forge:asset/${g.pack}/${g.target}`));
            if (res.graded.length) events?.emit('catalog:updated', {cohort: cid, count: res.graded.length, by: actor.name});
        }
        resultPayload = {synced};
    } else if (command === 'asset.grade') {
        const tags = typeof params.tags === 'string'
            ? params.tags.split(',').map(s => s.trim()).filter(Boolean)
            : Array.isArray(params.tags) ? params.tags : [];
        const graded = [];
        for (const ref of refs) {
            const catalog = scopedAssets(ref.pack);
            const cur = catalog.review(ref.target);
            const updated = catalog.grade({
                target: ref.target,
                fingerprint: cur.fingerprint,
                version: cur.grading?.version || 0,
                grade: params.grade || 'pass',
                classification: String(params.classification || ''),
                tags,
                note: String(params.note || '')
            }, actor);
            graded.push({pack: ref.pack, target: ref.target, grading: updated.grading});
            producedRefs.push(ref);
            events?.emit('catalog:updated', {pack: ref.pack, target: ref.target, by: actor.name});
        }
        resultPayload = {graded};
    } else if (command === 'design.update') {
        const designPath = join(repoRoot, 'db/design-properties.json');
        const db = readDesign(designPath);
        const updated = [];
        for (const ref of refs) {
            let dKey = null;
            if (ref.kind === 'design') dKey = ref.key;
            else if (ref.kind === 'asset') dKey = ref.designKey;
            else if (ref.kind === 'cohort-entry') {
                const {evidence} = readCohortReview(repoRoot, ref.cohortId);
                const found = evidence.entries.find(e => e.id === ref.entryId);
                if (found) dKey = `${found.kind}:${found.id}`;
            }
            if (!dKey) throw new Error(`Entity ${ref.uri} does not map to a block/item design key`);
            const [kind, ns, name] = dKey.split(':');
            const current = db.assets?.[dKey] || {version: 0, properties: {}};
            const nextProps = {};
            for (const f of designFields) {
                const incoming = params[f];
                nextProps[f] = incoming !== undefined && incoming !== '' ? String(incoming) : (current.properties?.[f] || '');
            }
            const saved = saveDesign(designPath, {kind, id: `${ns}:${name}`}, {
                key: dKey,
                version: current.version || 0,
                properties: nextProps
            });
            updated.push({key: dKey, ...saved});
            producedRefs.push(parseForgeRef(`forge:design/${dKey}`));
            events?.emit('design:updated', {key: dKey, by: actor.name});
        }
        resultPayload = {updated};
    } else if (command === 'directive.queue') {
        const directives = [];
        for (const ref of refs) {
            let pack = params.pack || 'core';
            let scope = 'asset';
            let target = ref.id;
            let returnUrl = null;
            if (ref.kind === 'asset') {
                pack = ref.pack;
                scope = 'asset';
                target = ref.target;
                returnUrl = `/assets#pack=${encodeURIComponent(pack)}&q=${encodeURIComponent(ref.target.split('/').pop())}`;
            } else if (ref.kind === 'pack') {
                pack = ref.pack;
                scope = 'package';
                target = `pack:${ref.pack}`;
                returnUrl = `/#area=stack`;
            } else if (ref.kind === 'cohort') {
                scope = 'package';
                target = `cohort:${ref.cohortId}`;
                returnUrl = `/reviews/${encodeURIComponent(ref.cohortId)}.html`;
            } else if (ref.kind === 'cohort-entry') {
                const wf = getCohortWorkflow(repoRoot, ref.cohortId, {store, scopedAssets, outDir});
                const wfEntry = wf.entries[ref.entryId];
                pack = wfEntry?.pack || 'core';
                scope = 'asset';
                target = wfEntry?.primaryTarget || ref.entryId;
                returnUrl = `/reviews/${encodeURIComponent(ref.cohortId)}.html`;
            } else if (ref.kind === 'design') {
                scope = 'asset';
                target = ref.key;
            } else if (ref.kind === 'family') {
                scope = 'asset';
                target = `family:${ref.familyId}`;
                returnUrl = '/assets';
            } else if (ref.kind === 'reference') {
                scope = 'stack-target';
                target = `e2:${ref.modId}${ref.entry ? '/' + ref.entry : ''}`;
                returnUrl = '/#area=stack&sub=e2index';
            } else if (ref.kind === 'stack-slot') {
                const mm = multiModOverview(packConfig, {store});
                const stack = mm.stacks.find(s => s.id === ref.stackId) || mm.stacks[0];
                const slot = stack?.entries.find(e => e.id === ref.slotId);
                pack = params.pack || slot?.packages?.[0] || 'core';
                scope = 'stack-target';
                target = ref.slotId;
                returnUrl = `/#area=stack&sub=parity&q=${encodeURIComponent(ref.slotId)}`;
            } else if (ref.kind === 'actor') {
                pack = ref.pack === '@draft' ? 'core' : ref.pack;
                scope = 'asset';
                target = `actor:${ref.actorId}`;
                returnUrl = `/journey#${new URLSearchParams({pack: ref.pack, id: ref.actorId})}`;
            } else if (ref.kind === 'clip') {
                pack = ref.pack === '@draft' ? 'core' : ref.pack;
                scope = 'asset';
                target = `clip:${ref.actorId}#${ref.clipName}`;
                const qp = new URLSearchParams({pack: ref.pack, id: ref.actorId, clip: ref.clipName});
                if (params.pose !== undefined && params.pose !== '') qp.set('pose', String(params.pose));
                if (params.track) qp.set('track', String(params.track));
                returnUrl = `/journey#${qp}`;
            } else if (ref.kind === 'world-biome') {
                const bNs = ref.biomeId.split(':')[0];
                pack = params.pack || (bNs === 'minecraft' ? 'core' : bNs);
                scope = 'worldgen';
                target = `biome:${ref.biomeId}`;
                returnUrl = `/#area=stack&sub=ecology&q=${encodeURIComponent(ref.biomeId)}`;
            } else if (ref.kind === 'world-scene') {
                const sNs = ref.sceneId.includes(':') ? ref.sceneId.split(':')[0] : 'core';
                pack = params.pack || (sNs === 'minecraft' ? 'core' : sNs);
                scope = 'worldgen';
                target = `scene:${ref.sceneId}`;
                returnUrl = `/#area=stack&sub=ecology&q=${encodeURIComponent(ref.sceneId)}`;
            } else if (ref.kind === 'corner') {
                const cRes = inspectAssetCornersSync(ctx, {cornerIds: [ref.cornerId]});
                const cObj = cRes.corners[0];
                pack = params.pack || cObj?.packs?.find(p => p !== 'core') || 'core';
                scope = 'package';
                target = `corner:${ref.cornerId}`;
                returnUrl = `/#area=stack&sub=corners&q=${encodeURIComponent(ref.cornerId)}`;
            } else if (DOCUMENT_KINDS.includes(ref.kind)) {
                pack = ref.pack;
                target = `${ref.kind}:${ref.id}`;
            }
            const noteText = String(params.note || '').trim() || `Action requested on ${ref.uri}`;
            const created = store.createDirective({
                pack,
                scope,
                target,
                agentRole: params.agentRole || 'generation',
                priority: params.priority || 'normal',
                finding: params.finding || 'visual-defect',
                note: noteText,
                returnUrl
            }, actor.name);
            directives.push(created);
            producedRefs.push(parseForgeRef(`forge:directive/${created.id}`));
            events?.emit('directive:updated', {action: 'created', directive: created});
        }
        resultPayload = {directives};
    } else if (command === 'directive.transition') {
        const all = store.queryDirectives({}, true).directives;
        const directives = [];
        for (const ref of refs) {
            const cur = all.find(d => d.id === ref.id);
            if (!cur) throw new Error(`Unknown directive: ${ref.id}`);
            const expectedVersion = params.version !== undefined && params.version !== ''
                ? Number(params.version) : cur.version;
            const status = params.status || 'claimed';
            const resolutionNote = params.resolutionNote !== undefined
                ? String(params.resolutionNote)
                : (['candidate-ready', 'verified'].includes(status) && !cur.resolutionNote ? `Marked ${status}` : cur.resolutionNote);
            const updated = store.updateDirective({
                id: ref.id,
                version: expectedVersion,
                status,
                resolutionNote,
                ...(params.answer ? {answer: String(params.answer)} : {}),
                actorKind: actor.kind
            }, actor.name);
            directives.push(updated);
            producedRefs.push(ref);
            events?.emit('directive:updated', {action: 'updated', directive: updated});
        }
        resultPayload = {directives};
    } else if (command === 'directive.message') {
        const message = store.addDirectiveMessage({id: refs[0].id, text: params.text, actorKind: actor.kind}, actor.name);
        producedRefs.push(refs[0]);
        events?.emit('directive:updated', {action: 'message', directive: {id: message.directive.id, pack: message.directive.pack, status: message.directive.status}});
        resultPayload = {message: {id: message.id, at: message.at, actor: message.actor, by: message.by, text: message.text}};
    } else if (command === 'directive.focus') {
        // What players are asked to do is decided by a person.
        if (actor.kind === 'agent') throw Object.assign(new Error('An agent cannot set what players are asked to test'), {code: 'FORBIDDEN'});
        const cur = store.queryDirectives({}, true).directives.find(d => d.id === refs[0].id);
        if (!cur) throw new Error(`Unknown directive: ${refs[0].id}`);
        const subjects = String(params.subjects ?? '').split(',').map(value => value.trim()).filter(Boolean);
        const updated = store.updateDirective({
            id: cur.id, version: cur.version, title: String(params.title ?? cur.title ?? ''),
            focus: subjects.length ? {text: params.text ?? '', until: params.until, subjects} : null
        }, actor.name);
        producedRefs.push(refs[0]);
        events?.emit('directive:updated', {action: 'updated', directive: updated});
        resultPayload = {directive: updated};
    } else if (command === 'board.motd') {
        if (actor.kind === 'agent') throw Object.assign(new Error('An agent cannot set the message of the day'), {code: 'FORBIDDEN'});
        resultPayload = (ctx.getGame?.() ?? new GameBridge(store)).setMotd(params.text, actor.name);
        events?.emit('directive:updated', {action: 'board'});
    } else if (command === 'job.enqueue') {
        if (!enqueueJob) throw new Error('Background job runner requires the active workspace server (pass --remote)');
        const job = await enqueueJob(params.kind || 'mod-audit-scan', params, actor);
        producedRefs.push(parseForgeRef(`forge:job/${job.id}`));
        resultPayload = {job};
    } else if (command === 'asset.update-source') {
        const ref = refs[0];
        const inputBytes = params.pngBase64 ? Buffer.from(String(params.pngBase64).replace(/^data:image\/png;base64,/, ''), 'base64') : null;
        const updated = updateSourceImage({
            pack: ref.pack,
            target: ref.target,
            inputBytes,
            inputPath: params.inputPath || null,
            mode: params.mode || 'auto',
            pbr: params.pbr || 'auto',
            note: params.note || '',
            prompt: params.prompt || '',
            by: actor.name,
            allowPinned: Boolean(params.allowPinned),
            config: packConfig
        });
        if (ref.pack === 'core') syncIndexedTargets(updated.lineageUpdates, {outDir, root: repoRoot});
        if (scopedAssets) scopedAssets(ref.pack).refresh({force: true});
        producedRefs.push(ref);
        events?.emit('catalog:updated', {pack: ref.pack, target: ref.target, by: actor.name});
        resultPayload = updated;
    } else if (command === 'asset.rollback-source') {
        const ref = refs[0];
        const restored = rollbackSourceImage({
            pack: ref.pack,
            target: ref.target,
            revision: params.revision !== undefined && params.revision !== '' ? Number(params.revision) : null,
            sha: params.sha || null,
            note: params.note || '',
            by: actor.name,
            allowPinned: Boolean(params.allowPinned),
            config: packConfig
        });
        if (ref.pack === 'core') syncIndexedTargets(restored.lineageUpdates, {outDir, root: repoRoot});
        if (scopedAssets) scopedAssets(ref.pack).refresh({force: true});
        producedRefs.push(ref);
        events?.emit('catalog:updated', {pack: ref.pack, target: ref.target, by: actor.name});
        resultPayload = restored;
    } else if (command === 'paint.inspect') {
        const inspections = refs.map(ref => {
            if (!ref.target?.endsWith('.png')) throw new Error(`paint.inspect requires a .png texture asset (got ${ref.target})`);
            producedRefs.push(ref);
            return inspectPaintTarget(ctx, {
                pack: ref.pack,
                target: ref.target,
                frameHeight: params.frameHeight || null,
                includeAscii: params.includeAscii !== 'false' && params.includeAscii !== false
            });
        });
        resultPayload = {inspections};
    } else if (command === 'paint.apply') {
        for (const r of refs) {
            if (!r.target?.endsWith('.png')) throw new Error(`paint.apply requires .png texture target(s) (got ${r.target})`);
        }
        let ops = Array.isArray(params.ops) ? params.ops : null;
        if (!ops && params.opsFile) {
            ops = JSON.parse(readFileSync(containedPath(repoRoot, String(params.opsFile)), 'utf8'));
        } else if (!ops && params.opsJson) {
            ops = JSON.parse(String(params.opsJson));
        }
        if (!Array.isArray(ops)) throw new Error('Provide ops array, opsJson, or opsFile');
        const isDryRun = params.dryRun !== false && params.dryRun !== 'false' && params.commit !== true && params.commit !== 'true';
        const results = [];
        for (const ref of refs) {
            const applied = executePaintApply(ctx, {
                pack: ref.pack,
                target: ref.target,
                frameHeight: params.frameHeight || null,
                projectJson: refs.length === 1 ? (params.projectJson || null) : null,
                create: refs.length === 1 ? (params.create || null) : null,
                ops,
                dryRun: isDryRun,
                commit: !isDryRun,
                pbr: params.pbr || 'auto',
                mode: params.mode || 'exact',
                note: params.note || '',
                allowPinned: Boolean(params.allowPinned)
            });
            producedRefs.push(ref);
            results.push(applied);
        }
        resultPayload = results.length === 1
            ? {...results[0], count: 1, results}
            : {schema: 1, count: results.length, dryRun: isDryRun, results};
    } else if (command === 'clip.decide') {
        resultPayload = withAnimationServices(ctx, ({clips}) => {
            const recorded = [];
            const actorPerson = {id: actor.id || 'domain-agent', name: actor.name, role: actor.role};
            for (const ref of refs) {
                const state = clips.actor(ref.pack, ref.actorId);
                const c = state.clips.find(x => x.name === ref.clipName);
                if (!c) throw new Error(`Unknown clip ${ref.clipName} on ${ref.pack}/${ref.actorId}`);
                const poseIdx = Number(params.pose ?? 0);
                const track = params.track === 'keys' ? 'keys' : 'samples';
                const decision = params.decision || 'Needs work';
                const rec = clips.record({
                    pack: ref.pack,
                    id: ref.actorId,
                    name: ref.clipName,
                    index: poseIdx,
                    track,
                    decision,
                    note: String(params.note ?? ''),
                    head: c.head,
                    fingerprint: c.fingerprint,
                    assignment: c.assignment?.event ?? null,
                    resolve: (params.resolveFinding === true || params.resolveFinding === 'true' || decision === 'Pass clip') ? c.open : null
                }, actorPerson);
                recorded.push(rec);
                producedRefs.push(ref);
                events?.emit('clip:updated', {pack: ref.pack, actor: ref.actorId, clip: ref.clipName, decision, by: actor.name});
            }
            return {recorded};
        });
    } else if (command === 'clip.assign') {
        resultPayload = withAnimationServices(ctx, ({clips}) => {
            const assigned = [];
            const people = clips.people(actor);
            const rawAssignee = params.assignee === '' || params.assignee === null || params.assignee === 'none' ? null : String(params.assignee || '').trim();
            let resolvedId = null;
            if (rawAssignee) {
                const match = people.find(p => p.id === rawAssignee || p.name.toLowerCase() === rawAssignee.toLowerCase());
                if (!match) throw new Error(`Unknown active workspace person '${rawAssignee}'`);
                resolvedId = match.id;
            }
            for (const ref of refs) {
                const state = clips.actor(ref.pack, ref.actorId);
                const c = state.clips.find(x => x.name === ref.clipName);
                if (!c) throw new Error(`Unknown clip ${ref.clipName} on ${ref.pack}/${ref.actorId}`);
                const out = clips.assign({
                    pack: ref.pack,
                    id: ref.actorId,
                    name: ref.clipName,
                    index: Number(params.pose ?? 0),
                    track: params.track === 'keys' ? 'keys' : 'samples',
                    question: String(params.question || ''),
                    assignee: resolvedId,
                    fingerprint: c.fingerprint,
                    previous: c.assignment?.event ?? null,
                    head: c.head
                }, actor);
                assigned.push({clip: ref.uri, ...out});
                producedRefs.push(ref);
                events?.emit('clip:updated', {pack: ref.pack, actor: ref.actorId, clip: ref.clipName, assigned: resolvedId, by: actor.name});
            }
            return {assigned};
        });
    } else if (command === 'actor.edit-animation') {
        const ref = refs[0];
        const targetPack = ref.pack;
        const targetActor = ref.actorId;
        let ops = Array.isArray(params.ops) ? params.ops : null;
        if (!ops && params.opsFile) {
            ops = JSON.parse(readFileSync(containedPath(repoRoot, String(params.opsFile)), 'utf8'));
        } else if (!ops && params.opsJson) {
            ops = JSON.parse(String(params.opsJson));
        }
        if (!Array.isArray(ops)) throw new Error('Provide animation ops array, opsJson, or opsFile');
        const shouldCommit = params.commit === true || params.commit === 'true';
        const edited = withAnimationServices(ctx, ({drafts, characters}) => editActorAnimationDraft({
            pack: targetPack,
            id: targetActor,
            draftId: params.draftId || null,
            ops,
            commit: shouldCommit,
            person: actor,
            characters,
            drafts
        }));
        const draftRef = parseForgeRef(`forge:actor/${edited.draftPack}/${edited.draftId}`);
        producedRefs.push(draftRef);
        if (edited.committed) {
            events?.emit('character:draft-updated', {id: edited.draftId, revision: edited.revision, by: actor.name});
        }
        resultPayload = edited;
    } else if (command === 'actor.render') {
        if (!ctx.characters) throw new Error('actor.render requires the active workspace server (pass --remote)');
        const ref = refs[0];
        const backend = params.backend === 'minosoft' ? 'minosoft' : 'blockbench';
        const job = ctx.characters.start({pack: ref.pack, id: ref.actorId, backend}, actor);
        producedRefs.push(parseForgeRef(`forge:actor/${ref.pack}/${ref.actorId}`));
        resultPayload = {pack: ref.pack, id: ref.actorId, backend, job};
    } else if (command === 'runtime.control') {
        const rt = ctx.getRuntimes ? ctx.getRuntimes() : new RuntimeController(runtimeConfig || {...packConfig});
        const outputs = [];
        try {
            for (const ref of refs) {
                const action = params.action || 'diagnose';
                if (action === 'diagnose' && ref.id !== 'minosoft') {
                    outputs.push(await rt.status({trajectory: params.trajectory || 'default'}));
                } else {
                    outputs.push(await rt.control({
                        kind: ref.id === 'minosoft' ? 'minosoft' : ref.id === 'minecraft-java' ? 'minecraft-java' : 'minecraft-server',
                        action,
                        trajectory: params.trajectory || 'default',
                        id: params.serverId || undefined
                    }));
                }
                producedRefs.push(ref);
            }
        } finally {
            if (!ctx.getRuntimes) await rt.close();
        }
        resultPayload = {outputs};
    } else if (command === 'world.analyze') {
        const stack = String(params.stack || 'enigmatica_2_179');
        const packFilter = refs.length === 1 && refs[0].kind === 'pack' && refs[0].pack !== 'core' ? refs[0].pack : null;
        resultPayload = analyzeModpackWorldEcology(packConfig, {stack, packFilter});
        producedRefs.push(...refs);
    } else if (command === 'world.sync-pbr') {
        const targetPacks = [];
        for (const ref of refs) {
            if (ref.kind === 'pack' && ref.pack !== 'core') targetPacks.push(ref.pack);
            else if (ref.kind === 'world-scene' && ref.sceneId.includes(':')) targetPacks.push(ref.sceneId.split(':')[0]);
            else if (ref.kind === 'world-biome' && !ref.biomeId.startsWith('minecraft:')) targetPacks.push(ref.biomeId.split(':')[0]);
        }
        const dryRun = params.dryRun === true || params.dryRun === 'true';
        const synced = syncModpackPbrShaders(packConfig, {
            packs: targetPacks.length ? [...new Set(targetPacks)] : null,
            overwrite: params.overwrite === true || params.overwrite === 'true',
            dryRun
        });
        const touchedPacks = [...new Set(synced.generated.map(g => g.pack))];
        for (const p of touchedPacks) {
            if (scopedAssets) scopedAssets(p).refresh({force: true});
            producedRefs.push(parseForgeRef(`forge:pack/${p}`));
            events?.emit('catalog:updated', {pack: p, count: synced.generated.filter(g => g.pack === p).length, by: actor.name});
        }
        resultPayload = synced;
    } else if (command === 'world.author-variants') {
        const dryRun = params.dryRun === true || params.dryRun === 'true';
        const baseBlocks = [];
        if (params.baseBlock) {
            baseBlocks.push(...String(params.baseBlock).split(',').map(s => s.trim()).filter(Boolean));
        }
        for (const ref of refs) {
            if (ref.kind === 'asset' && ref.logicalId && ref.pack !== 'core') {
                baseBlocks.push(ref.logicalId);
            }
        }
        if (!baseBlocks.length) {
            const eco = analyzeModpackWorldEcology(packConfig, {stack: params.stack || 'enigmatica_2_179'});
            const targetPackSet = new Set(refs.filter(r => r.kind === 'pack').map(r => r.pack));
            for (const g of eco.gaps) {
                if (g.kind === 'missing-transition-variant' && g.canAutoAuthor && (!targetPackSet.size || targetPackSet.has(g.pack))) {
                    baseBlocks.push(g.target);
                }
            }
        }
        const authored = authorModpackTransitionVariants(packConfig, {
            baseBlocks: [...new Set(baseBlocks)],
            dryRun
        });
        for (const c of authored.created) {
            const [ns, blk] = c.block.split(':');
            producedRefs.push(parseForgeRef(`forge:asset/${c.pack}/assets/${ns}/blockstates/${blk}.json`));
        }
        const touchedPacks = [...new Set(authored.created.map(c => c.pack))];
        for (const p of touchedPacks) {
            if (scopedAssets) scopedAssets(p).refresh({force: true});
            events?.emit('catalog:updated', {pack: p, by: actor.name});
        }
        resultPayload = authored;
    } else if (command === 'world.grade-harmony') {
        const isDryRun = params.dryRun !== false && params.dryRun !== 'false' && params.commit !== true && params.commit !== 'true';
        const solved = solveAndGradeWorldHarmony(ctx, {
            selection: refs,
            stack: String(params.stack || 'enigmatica_2_179'),
            minFaces: params.minFaces ?? 24,
            limit: params.limit ?? 8,
            dryRun: isDryRun,
            allowJarPinned: params.allowJarPinned === true || params.allowJarPinned === 'true',
            allowCore: params.allowCore === true || params.allowCore === 'true',
            paintExecutor: executePaintApply
        });
        for (const uri of solved.gradedRefs) {
            producedRefs.push(parseForgeRef(uri));
        }
        resultPayload = solved;
    } else if (command === 'pack.reconcile') {
        const reconciled = await reconcilePackDrift(ctx, {
            packs: refs.map(r => r.pack),
            previews: params.previews !== 'false' && params.previews !== false,
            cohorts: params.cohorts || 'report',
            staleGrades: params.staleGrades || 'report'
        });
        producedRefs.push(...refs);
        resultPayload = reconciled;
    } else if (command === 'trajectory.plan') {
        const planned = planAgentTrajectory(ctx, {
            selection: refs,
            stack: String(params.stack || 'enigmatica_2_179'),
            pack: String(params.pack || ''),
            stage: String(params.stage || ''),
            agentRole: String(params.agentRole || params.role || '')
        });
        for (const p of planned.scopedPacks) {
            producedRefs.push(parseForgeRef(`forge:pack/${p}`));
        }
        resultPayload = planned;
    } else if (command === 'directive.claim-next') {
        const dryRun = params.dryRun === true || params.dryRun === 'true';
        const claimed = await claimNextAgentDirective(ctx, {
            selection: refs,
            agentRole: String(params.agentRole || 'generation'),
            pack: String(params.pack || ''),
            dryRun,
            leaseMinutes: Number(params.leaseMinutes) || 0,
            inspectEntity: inspectDomainEntity
        });
        if (claimed.directiveRef) producedRefs.push(parseForgeRef(claimed.directiveRef));
        if (claimed.targetRef) producedRefs.push(claimed.targetRef);
        resultPayload = claimed;
    } else if (command === 'corner.compose') {
        const buildWebgl = params.webgl !== 'false' && params.webgl !== false;
        const renderPngs = params.pngs !== 'false' && params.pngs !== false;
        const built = await composeAndBuildAssetCorner(ctx, {
            selection: refs,
            id: String(params.id || ''),
            title: String(params.title || ''),
            suite: String(params.suite || ''),
            size: String(params.size || ''),
            stack: String(params.stack || 'enigmatica_2_179'),
            saveDefinition: params.save !== 'false' && params.save !== false,
            renderPngs,
            buildWebglSheet: buildWebgl
        });
        for (const c of built.corners) {
            producedRefs.push(parseForgeRef(c.uri));
        }
        resultPayload = built;
    } else if (command === 'corner.audit') {
        const cornerIds = refs.filter(r => r.kind === 'corner').map(r => r.cornerId);
        const packRef = refs.find(r => r.kind === 'pack');
        const audited = inspectAssetCornersSync(ctx, {
            stage: params.stage || '',
            cornerIds: cornerIds.length ? cornerIds : null,
            suiteFilter: params.suite || null,
            sizeOverride: params.size || '',
            packFilter: packRef ? packRef.pack : (params.pack || null),
            onlyWithIssues: params.onlyIssues === 'true' || params.onlyIssues === true
        });
        for (const c of audited.corners) {
            producedRefs.push(parseForgeRef(c.uri));
        }
        resultPayload = audited;
    } else if (command === 'document.check') {
        const documents = documentsFor(ctx);
        const whole = new Set(refs.filter(r => r.kind === 'pack').map(r => r.pack));
        // Asking about a document takes the same right as opening it.
        const wanted = new Set(refs.filter(r => r.kind !== 'pack').map(r => documents.inspect(r).document));
        const reports = [...new Set(refs.map(r => r.pack))].map(pack => documents.report(pack, whole.has(pack) ? null : wanted));
        const issues = reports.flatMap(r => r.issues), withheld = reports.reduce((n, r) => n + r.withheld, 0);
        resultPayload = {ok: !issues.length && !withheld, issues, withheld};
    } else if (command === 'document.save' || command === 'document.remove') {
        const documents = documentsFor(ctx), ref = refs[0];
        requirePack(ctx, ref.pack);
        const removing = command === 'document.remove';
        const content = removing ? null : typeof params.content === 'string' ? JSON.parse(params.content) : params.content;
        if (!removing && !content) throw new Error('Content is required');
        const saved = documents.save({ref, content, expectedRevision: params.expectedRevision || null,
            requestId: params.requestId || randomUUID(), author: actor});
        producedRefs.push(parseForgeRef(`forge:${ref.kind}/${ref.id}`));
        resultPayload = {...saved, issues: documents.check(ref.pack).filter(i => i.document === saved.document)};
    }

    // Everyone signed in hears events, agents too, and the name of a document can give a secret away.
    if (events && !refs.some(r => DOCUMENT_KINDS.includes(r.kind))) {
        events.emit('domain:acted', {
            command,
            by: actor.name,
            selection: refs.map(r => r.uri),
            produced: producedRefs.map(r => r.uri)
        });
    }

    return {
        schema: DOMAIN_SCHEMA_VERSION,
        command,
        actor: {name: actor.name, role: actor.role},
        evidenceTier: tier,
        selection: refs,
        producedRefs,
        result: resultPayload,
        nextCommands: applicableCommands(producedRefs.length ? producedRefs : refs, {role: actor.role, person: actor.kind === 'person'}).map(c => ({
            id: c.id,
            title: c.title,
            cli: formatCliCommand(c.id, producedRefs.length ? producedRefs : refs)
        }))
    };
}

// Execute a multi-step composable agent playbook in a single workspace/SQLite session
// with $prev / $steps[i] / $step:<id> reference piping and evidence-tier telemetry.
export async function executeDomainBatch(input = {}, ctx) {
    const spec = Array.isArray(input) ? {steps: input, stopOnError: true} : (input || {});
    const steps = Array.isArray(spec.steps) ? spec.steps : [];
    if (!steps.length || steps.length > 32) {
        throw new Error(`Domain batch requires 1–32 steps (got ${steps.length})`);
    }
    const stopOnError = spec.stopOnError !== false && spec.stopOnError !== 'false';

    const executed = [];
    const byId = new Map();
    let prevRefs = [];
    let highestRank = 0;

    const resolveStepRefs = rawSel => {
        if (!rawSel) return [];
        const items = Array.isArray(rawSel) ? rawSel : [rawSel];
        const expanded = [];
        for (const item of items) {
            if (typeof item === 'string' && (item === '$prev' || item === '$prev.producedRefs' || item === '$prev.selection')) {
                expanded.push(...prevRefs);
                continue;
            }
            if (typeof item === 'string' && item.startsWith('$steps[')) {
                const m = item.match(/^\$steps\[(\d+)\]/);
                if (m) {
                    const rec = executed[Number(m[1])];
                    if (rec) expanded.push(...(rec.producedRefs?.length ? rec.producedRefs : rec.selection || []));
                    continue;
                }
            }
            if (typeof item === 'string' && item.startsWith('$step:')) {
                const stepKey = item.slice(6).split('.')[0];
                const rec = byId.get(stepKey);
                if (rec) {
                    expanded.push(...(rec.producedRefs?.length ? rec.producedRefs : rec.selection || []));
                    continue;
                }
            }
            expanded.push(item);
        }
        return normalizeSelection(expanded);
    };

    const batchStart = Date.now();
    for (let i = 0; i < steps.length; i++) {
        const step = steps[i] || {};
        const stepId = String(step.id || `step-${String(i + 1).padStart(2, '0')}`);
        const op = step.op || (step.command ? 'act' : (step.domain || step.query) ? 'query' : 'inspect');
        const t0 = Date.now();

        try {
            const resolvedRefs = resolveStepRefs(step.selection ?? step.refs ?? step.ref);
            let out;
            let stepTier = evidenceTierById('studio-preview');
            let stepProduced = [];

            if (op === 'inspect') {
                if (!resolvedRefs.length) throw new Error(`Batch step ${stepId} (inspect) resolved 0 target refs`);
                out = await inspectDomainEntity(resolvedRefs[0], ctx);
                stepProduced = [out.ref.uri];
                const maxPresent = [...(out.evidenceLadder || [])].reverse().find(t => t.status !== 'absent' && t.status !== 'ungraded');
                if (maxPresent) stepTier = evidenceTierById(maxPresent.id);
            } else if (op === 'query') {
                const qDomain = step.domain || step.query || 'assets';
                out = queryDomainEntities(qDomain, step.params || step.filters || {}, ctx);
                stepProduced = out.selection || [];
                stepTier = evidenceTierById(qDomain === 'trajectory' || qDomain === 'directives' ? 'directive-task' : 'studio-preview');
            } else if (op === 'act') {
                const execOut = await executeDomainCommand({
                    command: step.command,
                    selection: resolvedRefs,
                    params: step.params || {}
                }, ctx);
                out = execOut.result;
                stepTier = execOut.evidenceTier;
                stepProduced = (execOut.producedRefs || []).map(r => r.uri);
            } else {
                throw new Error(`Unsupported batch op '${op}' in ${stepId}`);
            }

            if (stepTier.rank > highestRank) highestRank = stepTier.rank;
            const selUris = resolvedRefs.map(r => r.uri);
            prevRefs = stepProduced.length ? stepProduced : selUris;

            const record = {
                id: stepId,
                index: i,
                op,
                command: step.command || null,
                domain: step.domain || step.query || null,
                ok: true,
                durationMs: Date.now() - t0,
                evidenceTier: stepTier,
                selection: selUris,
                producedRefs: stepProduced,
                result: out
            };
            executed.push(record);
            byId.set(stepId, record);
        } catch (err) {
            const record = {
                id: stepId,
                index: i,
                op,
                command: step.command || null,
                domain: step.domain || step.query || null,
                ok: false,
                durationMs: Date.now() - t0,
                error: err.message
            };
            executed.push(record);
            byId.set(stepId, record);
            if (stopOnError) break;
        }
    }

    const succeeded = executed.filter(s => s.ok).length;
    const failed = executed.length - succeeded;
    const highestEvidenceTier = EVIDENCE_TIERS.find(t => t.rank === highestRank) || EVIDENCE_TIERS[0];

    return {
        schema: 1,
        ok: failed === 0,
        stepsRequested: steps.length,
        stepsExecuted: executed.length,
        succeeded,
        failed,
        durationMs: Date.now() - batchStart,
        highestEvidenceTier,
        selection: prevRefs,
        producedRefs: prevRefs,
        steps: executed
    };
}
