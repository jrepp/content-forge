// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {
    JOURNEY_STAGES,
    EVIDENCE_TIERS,
    evidenceTierById,
    parseForgeRef,
    normalizeSelection,
    formatCliCommand
} from '../domain.js';
import {hexToOklch, oklchToHex, evaluatePairHarmony} from '../color-theory.js';
import {discoverContentPacks, contentRequests} from '../content-packs.mjs';
import {readDesign} from '../review/design-properties.mjs';
import {inspectSourceImage, sourceImageStatus} from '../../producers/raster/source-images.mjs';
import {listCohortReviews, rebuildCohortSheet} from './cohort-reviews.mjs';
import {auditInventory} from './mod-audit.mjs';
import {analyzeModpackWorldEcology} from './world-ecology.mjs';
import {multiModOverview} from './multi-mod.mjs';

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function readJsonIfExists(filePath) {
    if (!existsSync(filePath)) return null;
    try {
        return JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
        return null;
    }
}

export function packArtifactStatus(repoRoot, packConfig) {
    const packs = discoverContentPacks(packConfig);
    const out = new Map();
    out.set('core', {id: 'core', kind: 'core', jarPinned: false, artifact: null});
    for (const p of packs) {
        if (p.kind !== 'mod') continue;
        const manifest = readJsonIfExists(join(p.root, 'content-pack.json')) || {};
        out.set(p.id, {
            id: p.id,
            kind: 'mod',
            root: p.root,
            resources: p.resources,
            namespaces: p.namespaces || [p.id],
            jarPinned: Boolean(manifest.artifact),
            artifact: manifest.artifact || null
        });
    }
    return out;
}

function pinnedGalleryCohortIds(repoRoot) {
    const doc = readJsonIfExists(join(repoRoot, 'work/construction/gallery.json'));
    const set = new Set();
    for (const r of doc?.reports || []) {
        if (!r?.id) continue;
        set.add(r.id);
        if (r.id.length > 9 && /^-[0-9a-f]{8}$/.test(r.id.slice(-9))) {
            set.add(r.id.slice(0, -9));
        }
    }
    return set;
}

// Repair empty { properties: {} } state selectors on cohort definitions when a blockstate
// has multiple stateful variants (preventing review-sheet.mjs "Multiple variants match" errors).
export function repairCohortStatefulSelectors(repoRoot, outDir, cohortId) {
    const pinned = pinnedGalleryCohortIds(repoRoot);
    if (pinned.has(cohortId)) return {cohortId, skippedPinned: true, repairedEntries: []};
    const specPath = join(repoRoot, 'review/cohorts', `${cohortId}.json`);
    const spec = readJsonIfExists(specPath);
    if (!spec || !Array.isArray(spec.entries)) return {cohortId, skippedMissingSpec: true, repairedEntries: []};

    const repairedEntries = [];
    for (const entry of spec.entries) {
        if ((entry.kind && entry.kind !== 'block') || !Array.isArray(entry.states) || !entry.states.length) continue;
        const [ns, slug] = String(entry.id || '').includes(':') ? String(entry.id).split(':') : ['minecraft', String(entry.id || '')];
        const bsRoot = (!spec.pack || spec.pack === 'core') ? outDir : repoRoot;
        const bsPath = (!spec.pack || spec.pack === 'core')
            ? join(bsRoot, `assets/${ns}/blockstates/${slug}.json`)
            : null;
        if (!bsPath || !existsSync(bsPath)) continue;
        const bs = readJsonIfExists(bsPath);
        const variantKeys = Object.keys(bs?.variants || {});
        if (variantKeys.length <= 1 || variantKeys.includes('')) continue;

        const hasEmptyProps = entry.states.some(s => s && typeof s === 'object' && s.properties && Object.keys(s.properties).length === 0);
        if (hasEmptyProps) {
            const remaining = entry.states.filter(s => !(s && typeof s === 'object' && s.properties && Object.keys(s.properties).length === 0));
            if (remaining.length) entry.states = remaining;
            else delete entry.states;
            repairedEntries.push(entry.id);
        }
    }

    if (repairedEntries.length) {
        writeFileSync(specPath, JSON.stringify(spec, null, 2) + '\n');
    }
    return {cohortId, skippedPinned: false, repairedEntries};
}

// Reconcile post-authoring drift across one or more packs:
// 1. Refresh AssetCatalog
// 2. Render missing .nbt structure exterior + cutaway studio_images previews
// 3. Detect (and optionally repair + rebuild) drifted 3D review cohorts
// 4. Enumerate (or mark needs-work) stale T5 catalog grades without forging pass grades
// 5. Run a fast, pack-scoped mod-audit inventory check
export async function reconcilePackDrift(ctx, {
    packs = ['core'],
    previews = true,
    cohorts = 'report',
    staleGrades = 'report'
} = {}) {
    const {repoRoot, outDir, packConfig, runtimeConfig, store, scopedAssets, events = null, actor = {name: 'Local Author', role: 'author'}} = ctx;
    const packMeta = packArtifactStatus(repoRoot, packConfig);
    const packList = [...new Set(packs.filter(Boolean))];
    const renderPreviews = previews !== false && previews !== 'false';
    const cohortMode = cohorts === 'rebuild' ? 'rebuild' : 'report';
    const gradeMode = staleGrades === 'flag-needs-work' ? 'flag-needs-work' : 'report';

    const allCohorts = listCohortReviews(repoRoot, {store, scopedAssets, outDir}).reviews || [];
    const pinnedCohorts = pinnedGalleryCohortIds(repoRoot);
    const results = [];

    for (const packId of packList) {
        const meta = packMeta.get(packId) || {id: packId, kind: packId === 'core' ? 'core' : 'mod', jarPinned: false, artifact: null};
        const catalog = scopedAssets(packId);
        catalog.refresh({force: true});

        // 1. Check .nbt structures for missing studio_images previews
        const structures = catalog.query({kind: 'structures', limit: 500}).assets || [];
        const previewsRendered = [];
        const previewErrors = [];
        if (renderPreviews) {
            for (const s of structures) {
                try {
                    const rev = catalog.review(s.target);
                    const errs = (rev.previews || []).filter(p => p.error);
                    if (errs.length) {
                        previewErrors.push({target: s.target, errors: errs.map(e => `${e.view}: ${e.error}`)});
                    } else if ((rev.previews || []).length > 0) {
                        previewsRendered.push({target: s.target, views: rev.previews.map(p => p.view)});
                    }
                } catch (err) {
                    previewErrors.push({target: s.target, errors: [err.message]});
                }
            }
        }

        // 2. Check drifted 3D cohorts touching this pack
        const packCohorts = allCohorts.filter(c => {
            const spec = readJsonIfExists(join(repoRoot, 'review/cohorts', `${c.id}.json`));
            const cPack = spec?.pack || 'core';
            return cPack === packId;
        });
        const driftedCohorts = packCohorts.filter(c => c.liveStatus === 'drifted' || c.driftedEntries > 0);
        const cohortsRebuilt = [];
        const selectorsRepaired = [];
        if (cohortMode === 'rebuild') {
            for (const c of driftedCohorts) {
                if (pinnedCohorts.has(c.id)) continue;
                const repaired = repairCohortStatefulSelectors(repoRoot, outDir, c.id);
                if (repaired.repairedEntries.length) selectorsRepaired.push(repaired);
                const built = await rebuildCohortSheet(repoRoot, c.id, {outDir, config: runtimeConfig});
                cohortsRebuilt.push({id: c.id, snapshot: built.snapshot, url: `/reviews/${c.id}.html`});
                events?.emit('cohort:rebuilt', {cohort: c.id, snapshot: built.snapshot, by: actor.name});
            }
        }

        // 3. Audit inventory & stale T5 grades
        let modAuditSummary = null;
        const staleTargets = [];
        const flaggedNeedsWork = [];

        if (meta.kind === 'mod') {
            const initialRows = auditInventory(runtimeConfig || packConfig, {packIds: [packId]});
            for (const row of initialRows) {
                if (row.stale) {
                    staleTargets.push({
                        target: row.target,
                        previousGrade: row.grade,
                        gradeVersion: row.gradeVersion,
                        regradeCli: formatCliCommand('asset.grade', [`forge:asset/${packId}/${row.target}`], {
                            grade: 'pass',
                            note: 'Re-verified after authoring update'
                        })
                    });
                }
            }
            if (gradeMode === 'flag-needs-work' && staleTargets.length) {
                for (const st of staleTargets) {
                    const cur = catalog.review(st.target);
                    catalog.grade({
                        target: st.target,
                        fingerprint: cur.fingerprint,
                        version: cur.grading?.version || 0,
                        grade: 'needs-work',
                        classification: cur.grading?.classification || 'reconcile-recheck',
                        tags: cur.grading?.tags || ['stale-recheck'],
                        note: 'Marked needs-work during pack.reconcile after upstream file change; requires fresh visual/T5 inspection.'
                    }, actor);
                    flaggedNeedsWork.push(st.target);
                    events?.emit('catalog:updated', {pack: packId, target: st.target, by: actor.name});
                }
            }
            const finalRows = gradeMode === 'flag-needs-work' && flaggedNeedsWork.length
                ? auditInventory(runtimeConfig || packConfig, {packIds: [packId]})
                : initialRows;
            const issuesByKind = {};
            let flaggedCount = 0;
            const sampleFlagged = [];
            for (const row of finalRows) {
                if (!row.issues?.length) continue;
                flaggedCount++;
                for (const iss of row.issues) {
                    const key = iss.split(':')[0].trim();
                    issuesByKind[key] = (issuesByKind[key] || 0) + 1;
                }
                if (sampleFlagged.length < 16) {
                    sampleFlagged.push({scope: row.scope, target: row.target, issues: row.issues});
                }
            }
            modAuditSummary = {
                totalItems: finalRows.length,
                resources: finalRows.filter(r => r.scope === 'resource').length,
                flaggedCount,
                clean: flaggedCount === 0,
                issuesByKind,
                sampleFlagged
            };
        } else {
            // Core pack stale grades scan (bounded query over graded assets)
            for (const gradeVal of ['pass', 'needs-work', 'reject']) {
                const page = catalog.query({grade: gradeVal, limit: 1000});
                for (const a of page.assets || []) {
                    if (a.grading?.stale) {
                        staleTargets.push({
                            target: a.target,
                            previousGrade: a.grading.grade,
                            gradeVersion: a.grading.version || 0,
                            regradeCli: formatCliCommand('asset.grade', [`forge:asset/core/${a.target}`], {
                                grade: 'pass',
                                note: 'Re-verified after core update'
                            })
                        });
                    }
                }
            }
        }

        let sourceDriftedCount = 0;
        try {
            sourceDriftedCount = sourceImageStatus({pack: packId, config: packConfig}).driftedCount || 0;
        } catch {}

        results.push({
            pack: packId,
            kind: meta.kind,
            jarPinned: meta.jarPinned,
            artifact: meta.artifact,
            structuresChecked: structures.length,
            previewsVerified: previewsRendered.length,
            previewErrors,
            driftedCohorts: driftedCohorts.map(c => ({id: c.id, driftedEntries: c.driftedEntries, pinned: pinnedCohorts.has(c.id)})),
            selectorsRepaired,
            cohortsRebuilt,
            staleGradeCount: staleTargets.length,
            staleGrades: staleTargets.slice(0, 25),
            flaggedNeedsWork,
            sourceDriftedCount,
            modAudit: modAuditSummary
        });
    }

    return {
        schema: 1,
        packsReconciled: results.length,
        allModPacksClean: results.every(r => !r.modAudit || r.modAudit.clean),
        totalStaleGrades: results.reduce((n, r) => n + r.staleGradeCount, 0),
        totalDriftedCohorts: results.reduce((n, r) => n + r.driftedCohorts.length, 0),
        results
    };
}

// Solve & optionally apply minimal OKLCH lightness/temperature adjustments on modded block
// textures involved in 3D voxel palette-value-collapse adjacencies.
export function solveAndGradeWorldHarmony(ctx, {
    selection = [],
    stack = 'enigmatica_2_179',
    minFaces = 24,
    limit = 8,
    dryRun = true,
    allowJarPinned = false,
    allowCore = false,
    paintExecutor
} = {}) {
    const {repoRoot, packConfig, scopedAssets} = ctx;
    const refs = normalizeSelection(selection);
    const packMeta = packArtifactStatus(repoRoot, packConfig);
    const minContact = Math.max(1, Number(minFaces) || 24);
    const maxTargets = clamp(Number(limit) || 8, 1, 32);

    const selectedPacks = new Set();
    const selectedScenes = new Set();
    const selectedAssetLogicalIds = new Set();
    const explicitAssets = new Map();

    for (const ref of refs) {
        if (ref.kind === 'pack') selectedPacks.add(ref.pack);
        else if (ref.kind === 'world-scene') {
            if (ref.sceneId && ref.sceneId !== 'overview') selectedScenes.add(ref.sceneId);
        } else if (ref.kind === 'asset') {
            selectedPacks.add(ref.pack);
            if (ref.logicalId) {
                selectedAssetLogicalIds.add(ref.logicalId);
                explicitAssets.set(ref.logicalId, {pack: ref.pack, target: ref.target});
            }
        }
    }

    const eco = analyzeModpackWorldEcology(packConfig, {stack});

    // Build complete 3D neighbor map across all scenes so solving deltaL for block B
    // evaluates impact against ALL of B's 3D neighbors (preventing secondary value collapses).
    const blockNeighbors = new Map(); // blockId -> Map<otherId, {hex, faces, pack, scenes}>
    const blockInfo = new Map(); // blockId -> {pack, hex}

    for (const scene of eco.scenes || []) {
        for (const sw of [...(scene.palette?.roles?.dominant || []), ...(scene.palette?.roles?.secondary || []), ...(scene.palette?.roles?.accent || [])]) {
            if (sw?.id && sw?.hex) blockInfo.set(sw.id, {pack: sw.pack, hex: sw.hex});
        }
        for (const adj of scene.topAdjacencies || []) {
            if (adj.hexA) blockInfo.set(adj.blockA, {pack: adj.packA, hex: adj.hexA});
            if (adj.hexB) blockInfo.set(adj.blockB, {pack: adj.packB, hex: adj.hexB});
            const addEdge = (src, dst, dstHex, dstPack) => {
                if (!blockNeighbors.has(src)) blockNeighbors.set(src, new Map());
                const m = blockNeighbors.get(src);
                const cur = m.get(dst) || {blockId: dst, hex: dstHex, pack: dstPack, faces: 0, scenes: new Set()};
                cur.faces += adj.contactFaces || 0;
                for (const sc of adj.scenes || [scene.id]) cur.scenes.add(sc);
                m.set(dst, cur);
            };
            if (adj.hexA && adj.hexB) {
                addEdge(adj.blockA, adj.blockB, adj.hexB, adj.packB);
                addEdge(adj.blockB, adj.blockA, adj.hexA, adj.packA);
            }
        }
    }

    // Also include global cross-mod adjacencies & palette-value-collapse gaps
    const collapseGaps = (eco.gaps || []).filter(g => g.kind === 'palette-value-collapse' && (g.contactFaces || 0) >= minContact);
    const skippedJarPinned = [];
    const candidateBlocks = new Map(); // blockId -> {pack, target, hex, gapIds, collapseFaces}

    const resolveBlockTextureTarget = (blockId, ownerPack) => {
        if (explicitAssets.has(blockId)) return explicitAssets.get(blockId).target;
        const [ns, slug] = blockId.includes(':') ? blockId.split(':') : ['minecraft', blockId];
        const direct = `assets/${ns}/textures/block/${slug}.png`;
        try {
            const cat = scopedAssets(ownerPack);
            cat.bytes(direct);
            return direct;
        } catch {
            // Check block model texture map if slug differs from texture filename
            try {
                const cat = scopedAssets(ownerPack);
                const modelJson = JSON.parse(cat.bytes(`assets/${ns}/models/block/${slug}.json`).toString('utf8'));
                const texMap = {};
                for (const [k, v] of Object.entries(modelJson.textures || {})) if (typeof v === 'string' && !v.startsWith('#') && !(k in texMap)) texMap[k] = v;
                // Prefer the same visual-primary face key the world-ecology profiler profiles,
                // so the painted texture is the one the collapse was measured on.
                const preferred = ['front', 'side', 'all', 'top', 'wall', 'texture', '0', 'shell', 'wool', 'board', 'still', 'particle'];
                const ordered = [...preferred.map(k => [k, texMap[k]]), ...Object.entries(texMap)];
                for (const [, firstTex] of ordered) {
                    if (!firstTex) continue;
                    const [tNs, tRel] = firstTex.includes(':') ? firstTex.split(':') : [ns, firstTex];
                    const candidate = `assets/${tNs}/textures/${tRel}.png`;
                    try { cat.bytes(candidate); return candidate; } catch {}
                }
            } catch {}
        }
        return null;
    };

    const considerCandidate = (blockId, packId, hex, faces, gapId) => {
        if (!blockId || !packId || !hex) return;
        if (packId === 'core' && !allowCore && !selectedAssetLogicalIds.has(blockId)) return;
        if (selectedPacks.size && !selectedPacks.has(packId)) return;
        if (selectedAssetLogicalIds.size && !selectedAssetLogicalIds.has(blockId)) return;

        const meta = packMeta.get(packId);
        if (meta?.jarPinned && !allowJarPinned) {
            if (!skippedJarPinned.some(s => s.blockId === blockId)) {
                skippedJarPinned.push({
                    blockId,
                    pack: packId,
                    artifact: meta.artifact,
                    reason: `Pack ${packId} pins prebuilt artifact ${meta.artifact}; pass allowJarPinned=true only when rebuilding its Gradle JAR.`
                });
            }
            return;
        }
        const target = resolveBlockTextureTarget(blockId, packId);
        if (!target) return;
        if (packId === 'core') {
            try {
                const info = inspectSourceImage({pack: 'core', target, config: packConfig});
                if (info?.pinnedConstruction) return;
            } catch {}
        }
        const existing = candidateBlocks.get(blockId) || {
            blockId,
            pack: packId,
            target,
            hex,
            collapseFaces: 0,
            gapIds: []
        };
        existing.collapseFaces += faces;
        if (gapId && !existing.gapIds.includes(gapId)) existing.gapIds.push(gapId);
        candidateBlocks.set(blockId, existing);
    };

    for (const gap of collapseGaps) {
        if (selectedScenes.size && !(gap.scenes || []).some(s => selectedScenes.has(s))) continue;
        const [blockA, blockB] = String(gap.target || '').split('↔').map(s => s.trim());
        const infoA = blockInfo.get(blockA) || {pack: blockA?.startsWith('minecraft:') ? 'core' : blockA?.split(':')[0], hex: gap.hexA};
        const infoB = blockInfo.get(blockB) || {pack: blockB?.startsWith('minecraft:') ? 'core' : blockB?.split(':')[0], hex: gap.hexB};

        if (blockA && blockB && gap.hexA && gap.hexB) {
            if (!blockNeighbors.has(blockA)) blockNeighbors.set(blockA, new Map());
            if (!blockNeighbors.get(blockA).has(blockB)) {
                blockNeighbors.get(blockA).set(blockB, {blockId: blockB, hex: gap.hexB, pack: infoB.pack, faces: gap.contactFaces || 0, scenes: new Set(gap.scenes || [])});
            }
            if (!blockNeighbors.has(blockB)) blockNeighbors.set(blockB, new Map());
            if (!blockNeighbors.get(blockB).has(blockA)) {
                blockNeighbors.get(blockB).set(blockA, {blockId: blockA, hex: gap.hexA, pack: infoA.pack, faces: gap.contactFaces || 0, scenes: new Set(gap.scenes || [])});
            }
        }

        // Prefer adjusting modded non-core blocks first; if both are same-pack modded blocks, adjust the secondary/first non-graded candidate
        if (infoA.pack !== 'core') considerCandidate(blockA, infoA.pack, gap.hexA, gap.contactFaces || 0, gap.id);
        else if (infoB.pack !== 'core') considerCandidate(blockB, infoB.pack, gap.hexB, gap.contactFaces || 0, gap.id);
        else considerCandidate(blockA, infoA.pack, gap.hexA, gap.contactFaces || 0, gap.id);
    }

    // Also allow explicit asset refs even when already near-threshold
    for (const [logicalId, assetSpec] of explicitAssets.entries()) {
        if (!candidateBlocks.has(logicalId)) {
            const info = blockInfo.get(logicalId);
            if (info?.hex) considerCandidate(logicalId, assetSpec.pack, info.hex, minContact, null);
        }
    }

    // One texture can serve several blocks; painting it once must serve all
    // of them. Keep the strongest collapse per resolved paint target so a
    // shared texture is never shifted more than once per run.
    const seenTargets=new Set();
    const ordered=[...candidateBlocks.values()]
        .sort((a,b)=>b.collapseFaces-a.collapseFaces||a.blockId.localeCompare(b.blockId))
        .filter(c=>{const target=resolveBlockTextureTarget(c.blockId,c.pack);if(target&&seenTargets.has(target))return false;if(target)seenTargets.add(target);return true;})
        .slice(0,maxTargets);

    const candidateOffsets = [
        0.09, -0.09, 0.11, -0.11, 0.13, -0.13, 0.15, -0.15,
        0.17, -0.17, 0.19, -0.19, 0.22, -0.22
    ];

    const solutions = [];
    const gradedRefs = [];
    const skippedSharedTexture = [];

    for (const cand of ordered) {
        const allNeighbors=[...(blockNeighbors.get(cand.blockId)?.values() || [])].filter(n=>n.hex&&n.blockId!==cand.blockId);
        // Shifting a texture that a collapse neighbor also uses moves both sides
        // together, so those pairs can never separate. Score only against
        // independently-textured neighbors and skip all-shared candidates.
        const candTarget=resolveBlockTextureTarget(cand.blockId,cand.pack);
        const shared=allNeighbors.filter(n=>candTarget&&resolveBlockTextureTarget(n.blockId,n.pack)===candTarget);
        const neighbors=allNeighbors.filter(n=>!shared.includes(n));
        if (shared.length) skippedSharedTexture.push({blockId:cand.blockId,pack:cand.pack,target:candTarget,sharedFaces:shared.reduce((sum,n)=>sum+(n.faces||0),0),unsharedNeighbors:neighbors.length});
        if (!neighbors.length) continue;

        const baseOklch = hexToOklch(cand.hex);
        const scoreHex = testHex => {
            let weighted = 0;
            let totalFaces = 0;
            let collapses = 0;
            const details = [];
            for (const n of neighbors) {
                const h = evaluatePairHarmony(testHex, n.hex);
                const w = Math.max(1, n.faces);
                weighted += h.score * w;
                totalFaces += w;
                if (h.relation === 'value-collapse') collapses += w;
                details.push({
                    neighbor: n.blockId,
                    neighborHex: n.hex,
                    contactFaces: n.faces,
                    relation: h.relation,
                    quality: h.quality,
                    score: h.score,
                    deltaL: h.deltaL
                });
            }
            return {
                weightedScore: totalFaces ? Math.round((weighted / totalFaces) * 10) / 10 : 75,
                collapseFacesRemaining: collapses,
                details
            };
        };

        const baseline = scoreHex(cand.hex);
        let best = null;
        for (const deltaL of candidateOffsets) {
            const targetL = clamp(baseOklch.L + deltaL, 0.10, 0.90);
            if (Math.abs(targetL - baseOklch.L) < 0.06) continue;
            const trialHex = oklchToHex({L: targetL, C: baseOklch.C, H: baseOklch.H});
            const evalRes = scoreHex(trialHex);
            const objective = evalRes.weightedScore - (evalRes.collapseFacesRemaining * 0.5) - (Math.abs(deltaL) * 18);
            if (!best || objective > best.objective) {
                best = {
                    deltaL: Math.round((targetL - baseOklch.L) * 1000) / 1000,
                    predictedHex: trialHex,
                    objective,
                    ...evalRes
                };
            }
        }

        if (!best || best.weightedScore <= baseline.weightedScore) continue;

        const ops = [{op: 'grade', deltaL: best.deltaL}];
        const applied = paintExecutor ? paintExecutor(ctx, {
            pack: cand.pack,
            target: cand.target,
            ops,
            dryRun,
            commit: !dryRun,
            pbr: 'auto',
            mode: 'exact',
            note: `Auto-graded OKLCH deltaL=${best.deltaL > 0 ? '+' : ''}${best.deltaL} to resolve 3D palette value collapse (${cand.collapseFaces} voxel faces)`
        }) : null;

        const refUri = `forge:asset/${cand.pack}/${cand.target}`;
        gradedRefs.push(refUri);
        solutions.push({
            blockId: cand.blockId,
            pack: cand.pack,
            target: cand.target,
            refUri,
            dryRun,
            beforeHex: cand.hex,
            predictedHex: best.predictedHex,
            deltaL: best.deltaL,
            beforeWeightedScore: baseline.weightedScore,
            afterWeightedScore: best.weightedScore,
            collapseFacesBefore: baseline.collapseFacesRemaining,
            collapseFacesAfter: best.collapseFacesRemaining,
            neighborImpacts: best.details,
            ops,
            committed: applied?.committed || null,
            regradeCli: formatCliCommand('asset.grade', [refUri], {
                grade: 'pass',
                note: `Verified OKLCH deltaL=${best.deltaL} value separation against 3D neighbors`
            })
        });
    }

    return {
        schema: 1,
        stack,
        dryRun,
        evaluatedCollapseGaps: collapseGaps.length,
        solvedCount: solutions.length,
        skippedJarPinned,
        skippedSharedTexture,
        gradedRefs,
        solutions,
        followUpReconcileCli: solutions.length
            ? formatCliCommand('pack.reconcile', [...new Set(solutions.map(s => `forge:pack/${s.pack}`))], {previews: 'true', staleGrades: 'report'})
            : null
    };
}

// Synthesize the 4-stage Agent Trajectory (01 Brief T2 → 02 Author T3 → 03 Studio T4/T5 → 04 In-Game & Release T6/T7)
// with blockers, JAR-pinning guards, and a directly runnable batch playbook.
export function planAgentTrajectory(ctx, {
    selection = [],
    stack = 'enigmatica_2_179',
    pack = '',
    stage = '',
    agentRole = ''
} = {}) {
    const {repoRoot, outDir, packConfig, runtimeConfig, store, scopedAssets} = ctx;
    const refs = normalizeSelection(selection);
    const packMeta = packArtifactStatus(repoRoot, packConfig);

    // Determine target packs in scope
    const scopedPackSet = new Set();
    if (pack) scopedPackSet.add(pack);
    for (const ref of refs) {
        if (ref.kind === 'pack') scopedPackSet.add(ref.pack);
        else if (ref.pack && ref.pack !== '@draft') scopedPackSet.add(ref.pack);
        else if (ref.kind === 'world-scene' && ref.sceneId !== 'overview' && ref.sceneId.includes(':')) {
            scopedPackSet.add(ref.sceneId.split(':')[0]);
        }
    }

    const mm = multiModOverview(packConfig, {store});
    const activeStack = mm.stacks.find(s => s.id === stack) || mm.stacks[0];
    const allPacks = discoverContentPacks(packConfig);
    const targetPackIds = scopedPackSet.size
        ? [...scopedPackSet]
        : ['core', ...allPacks.filter(p => p.kind === 'mod').map(p => p.id)];

    const jarPinnedPacks = targetPackIds.filter(id => packMeta.get(id)?.jarPinned);
    const liveEditablePacks = targetPackIds.filter(id => !packMeta.get(id)?.jarPinned);

    // Stage 01: Brief & Reference (T2)
    const designDb = readDesign(join(repoRoot, 'db/design-properties.json'));
    const designBriefCount = Object.keys(designDb?.assets || {}).length;
    let openPackRequests = 0;
    const requestsByPack = {};
    for (const p of allPacks) {
        if (!targetPackIds.includes(p.id)) continue;
        try {
            const reqs = contentRequests(p).filter(r => r.status === 'requested' || r.status === 'open');
            if (reqs.length) {
                openPackRequests += reqs.length;
                requestsByPack[p.id] = reqs.length;
            }
        } catch {}
    }

    // Stage 02: Author & Produce (T3)
    const dirFilter = {};
    if (pack) dirFilter.pack = pack;
    if (agentRole) dirFilter.agentRole = agentRole;
    const allDirectives = store.queryDirectives(dirFilter, true).directives.filter(d => targetPackIds.includes(d.pack || 'core'));
    const openDirectives = allDirectives.filter(d => d.status === 'open');
    const claimedDirectives = allDirectives.filter(d => d.status === 'claimed');
    const candidateReadyDirectives = allDirectives.filter(d => d.status === 'candidate-ready');

    const eco = analyzeModpackWorldEcology(packConfig, {stack, packFilter: scopedPackSet.size === 1 ? [...scopedPackSet][0] : null});
    const editableGaps = (eco.gaps || []).filter(g => targetPackIds.includes(g.pack) && !packMeta.get(g.pack)?.jarPinned);
    const jarPinnedGaps = (eco.gaps || []).filter(g => targetPackIds.includes(g.pack) && packMeta.get(g.pack)?.jarPinned);
    const editableTransitions = editableGaps.filter(g => g.kind === 'missing-transition-variant');
    const editablePbrGaps = editableGaps.filter(g => g.kind === 'pbr-shader-discontinuity');
    const editableValueCollapses = editableGaps.filter(g => g.kind === 'palette-value-collapse');

    // Stage 03: Studio Review & Catalog Grades (T4 / T5)
    const includeCoreCohorts = targetPackIds.includes('core');
    const cohorts = includeCoreCohorts
        ? (listCohortReviews(repoRoot, {store, scopedAssets, outDir}).reviews || [])
        : [];
    const pinnedCohorts = includeCoreCohorts ? pinnedGalleryCohortIds(repoRoot) : new Set();
    const driftedCohorts = cohorts.filter(c => (c.liveStatus === 'drifted' || c.driftedEntries > 0) && !pinnedCohorts.has(c.id));

    // Only invoke Python JAR zip-inspection when a JAR-pinned pack is explicitly targeted
    const modTargetIds = targetPackIds.filter(id =>
        id !== 'core' && packMeta.has(id) && (!packMeta.get(id)?.jarPinned || scopedPackSet.has(id))
    );
    const modRows = modTargetIds.length ? auditInventory(runtimeConfig || packConfig, {packIds: modTargetIds}) : [];
    const incompletePreviewPacks = new Set();
    const staleGradeRows = [];
    const otherFlaggedRows = [];
    for (const r of modRows) {
        if (r.issues?.includes('Incomplete studio previews')) incompletePreviewPacks.add(r.pack);
        if (r.stale) staleGradeRows.push({pack: r.pack, target: r.target});
        const nonDriftIssues = (r.issues || []).filter(i => i !== 'Incomplete studio previews' && i !== 'Stale grade');
        if (nonDriftIssues.length) otherFlaggedRows.push({pack: r.pack, scope: r.scope, target: r.target, issues: nonDriftIssues});
    }

    // Stage 04: In-Game Minosoft & Human Release Gate (T6 / T7)
    const minosoftQueue = readJsonIfExists(join(repoRoot, 'work/queue.json'));
    const queueGenerate = minosoftQueue?.counts?.generate ?? 0;
    const queueSelect = minosoftQueue?.counts?.select ?? 0;
    const runtimeManifest = readJsonIfExists(join(repoRoot, 'work/runtimes/minosoft/composition-manifest.json'));
    const releaseManifest = readJsonIfExists(join(repoRoot, 'db/release-manifest.json'));

    // Build Playbook Steps (safe T3/T4 automated steps vs T5/T6/T7 gated steps)
    const playbook = [];
    let stepIndex = 0;
    const pushStep = step => {
        stepIndex++;
        const cli = step.action === 'inspect'
            ? `node scripts/forge.mjs inspect ${step.selection[0]}`
            : step.action === 'query'
                ? `node scripts/forge.mjs query ${step.domain}${Object.entries(step.params || {}).map(([k, v]) => ` --${k} ${v}`).join('')}`
                : formatCliCommand(step.command, step.selection, step.params).replace(/^npm run forge --/, 'node scripts/forge.mjs');
        playbook.push({id: `step-${String(stepIndex).padStart(2, '0')}`, ...step, cli});
    };

    if (openDirectives.length) {
        const topRole = agentRole || openDirectives[0].agentRole || 'generation';
        pushStep({
            stage: 'author',
            title: `Claim highest-priority open ${topRole} directive (${openDirectives.length} open)`,
            automated: true,
            evidenceTier: 'directive-task',
            action: 'act',
            command: 'directive.claim-next',
            selection: pack ? [`forge:pack/${pack}`] : [],
            params: {agentRole: topRole, ...(pack ? {pack} : {}), dryRun: 'false'}
        });
    }

    if (editableTransitions.length) {
        const packsWithTransitions = [...new Set(editableTransitions.map(g => `forge:pack/${g.pack}`))];
        pushStep({
            stage: 'author',
            title: `Author ${editableTransitions.length} missing 3D _slab & _stairs transition block family(ies)`,
            automated: true,
            evidenceTier: 'studio-preview',
            action: 'act',
            command: 'world.author-variants',
            selection: packsWithTransitions.slice(0, 8),
            params: {dryRun: 'false'}
        });
    }

    if (editablePbrGaps.length) {
        const packsWithPbr = [...new Set(editablePbrGaps.map(g => `forge:pack/${g.pack}`))];
        pushStep({
            stage: 'author',
            title: `Sync LabPBR 1.3 _n.png / _s.png shader companions across ${packsWithPbr.length} pack(s)`,
            automated: true,
            evidenceTier: 'studio-preview',
            action: 'act',
            command: 'world.sync-pbr',
            selection: packsWithPbr.slice(0, 16),
            params: {dryRun: 'false'}
        });
    }

    if (editableValueCollapses.length) {
        const collapsePacks = [...new Set(editableValueCollapses.map(g => `forge:pack/${g.pack}`))];
        pushStep({
            stage: 'author',
            title: `Solve OKLCH lightness separation across ${editableValueCollapses.length} editable 3D value-collapse pair(s)`,
            automated: true,
            evidenceTier: 'studio-preview',
            action: 'act',
            command: 'world.grade-harmony',
            selection: collapsePacks.slice(0, 16),
            params: {stack, dryRun: 'false', limit: '8'}
        });
    }

    const packsNeedingReconcile = [...new Set([
        ...incompletePreviewPacks,
        ...staleGradeRows.map(r => r.pack),
        ...(driftedCohorts.length && targetPackIds.includes('core') ? ['core'] : [])
    ])];
    if (packsNeedingReconcile.length) {
        pushStep({
            stage: 'review',
            title: `Reconcile post-authoring drift (${incompletePreviewPacks.size} preview pack(s), ${driftedCohorts.length} drifted cohort(s), ${staleGradeRows.length} stale grade(s))`,
            automated: true,
            evidenceTier: 'studio-preview',
            action: 'act',
            command: 'pack.reconcile',
            selection: packsNeedingReconcile.slice(0, 16).map(id => `forge:pack/${id}`),
            params: {previews: 'true', cohorts: driftedCohorts.length ? 'rebuild' : 'report', staleGrades: 'report'}
        });
    }

    if (staleGradeRows.length) {
        pushStep({
            stage: 'review',
            title: `Inspect & record T5 catalog grades on ${staleGradeRows.length} updated asset(s)`,
            automated: false,
            requiresVisualInspection: true,
            evidenceTier: 'catalog-grade',
            action: 'act',
            command: 'asset.grade',
            selection: staleGradeRows.slice(0, 16).map(r => `forge:asset/${r.pack}/${r.target}`),
            params: {grade: 'pass', note: 'Visually inspected updated texture/model & previews'}
        });
    }

    pushStep({
        stage: 'verify',
        title: `Compose & verify ${stack} runtime stack on Minosoft (T6 consumer evidence)`,
        automated: false,
        requiresConsumerRuntime: true,
        evidenceTier: 'consumer-evidence',
        action: 'act',
        command: 'runtime.control',
        selection: ['forge:runtime/minosoft'],
        params: {action: 'compose', trajectory: 'default'}
    });

    const stages = [
        {
            ...JOURNEY_STAGES[0],
            evidenceCeiling: evidenceTierById('design-guidance'),
            state: 'done',
            metrics: {
                designBriefs: designBriefCount,
                openPackRequests,
                requestsByPack,
                liveEditablePacks,
                jarPinnedPacks
            },
            blockers: jarPinnedPacks.length
                ? [`${jarPinnedPacks.length} pack(s) (${jarPinnedPacks.join(', ')}) pin prebuilt JAR artifacts; resource edits require rebuilding their Gradle JARs.`]
                : []
        },
        {
            ...JOURNEY_STAGES[1],
            evidenceCeiling: evidenceTierById('directive-task'),
            state: (openDirectives.length || editableTransitions.length || editablePbrGaps.length || editableValueCollapses.length) ? 'active' : 'done',
            metrics: {
                openDirectives: openDirectives.length,
                claimedDirectives: claimedDirectives.length,
                candidateReadyDirectives: candidateReadyDirectives.length,
                editableWorldGaps: editableGaps.length,
                editableTransitions: editableTransitions.length,
                editablePbrGaps: editablePbrGaps.length,
                editableValueCollapses: editableValueCollapses.length,
                jarPinnedWorldGaps: jarPinnedGaps.length
            },
            blockers: [
                ...(openDirectives.length ? [`${openDirectives.length} open agent directive(s) awaiting claim.`] : []),
                ...(editableTransitions.length ? [`${editableTransitions.length} missing structural _slab/_stairs transition variant(s) in editable packs.`] : []),
                ...(editablePbrGaps.length ? [`${editablePbrGaps.length} LabPBR shader discontinuity gap(s) in editable packs.`] : []),
                ...(editableValueCollapses.length ? [`${editableValueCollapses.length} OKLCH palette value-collapse pair(s) in editable packs.`] : [])
            ]
        },
        {
            ...JOURNEY_STAGES[2],
            evidenceCeiling: evidenceTierById('catalog-grade'),
            state: (otherFlaggedRows.length || incompletePreviewPacks.size || staleGradeRows.length || driftedCohorts.length) ? 'attention' : 'done',
            metrics: {
                modAuditItems: modRows.length,
                modAuditFlaggedNonDrift: otherFlaggedRows.length,
                packsMissingStructurePreviews: [...incompletePreviewPacks],
                staleCatalogGrades: staleGradeRows.length,
                driftedCohorts: driftedCohorts.length,
                totalCohorts: cohorts.length
            },
            blockers: [
                ...(incompletePreviewPacks.size ? [`Incomplete .nbt studio previews in ${[...incompletePreviewPacks].join(', ')}.`] : []),
                ...(driftedCohorts.length ? [`${driftedCohorts.length} non-pinned 3D review cohort(s) drifted from pack files.`] : []),
                ...(staleGradeRows.length ? [`${staleGradeRows.length} asset(s) have stale T5 catalog grades.`] : []),
                ...(otherFlaggedRows.length ? [`${otherFlaggedRows.length} mod-audit structural/reference issue(s) flagged.`] : [])
            ]
        },
        {
            ...JOURNEY_STAGES[3],
            evidenceCeiling: evidenceTierById('human-approval'),
            state: (queueGenerate === 0 && queueSelect === 0 && runtimeManifest) ? 'active' : 'pending',
            metrics: {
                minosoftQueueGenerate: queueGenerate,
                minosoftQueueSelect: queueSelect,
                composedStack: runtimeManifest?.stack || null,
                composedFiles: runtimeManifest?.filesProcessed || 0,
                composedFingerprint: runtimeManifest?.compositionFingerprint?.slice(0, 16) || null,
                weightedWorldHarmonyScore: eco.summary?.weightedHarmonyScore ?? null,
                releaseManifestPresent: Boolean(releaseManifest),
                activeStackParitySlots: activeStack?.entries?.length || 0
            },
            blockers: [
                ...((queueGenerate > 0 || queueSelect > 0) ? [`Minosoft queue still has ${queueGenerate} generate / ${queueSelect} select item(s).`] : []),
                ...(!runtimeManifest ? ['Minosoft stack composition manifest not built yet (run runtimes.mjs compose).'] : []),
                'T7 release sign-off always requires an independent human reviewer after T6 Minosoft consumer verification.'
            ]
        }
    ];

    const filteredStages = stage ? stages.filter(s => s.id === stage) : stages;
    const filteredPlaybook = stage ? playbook.filter(p => p.stage === stage) : playbook;
    const automatedSteps = filteredPlaybook.filter(p => p.automated).map(p => ({
        id: p.id,
        op: p.action,
        ...(p.command ? {command: p.command} : {}),
        ...(p.domain ? {domain: p.domain} : {}),
        selection: p.selection,
        params: p.params || {}
    }));

    return {
        schema: 1,
        stack,
        scopedPacks: targetPackIds,
        jarPinnedPacks,
        liveEditablePacks,
        overallReadyForStudio: stages[1].blockers.length === 0 && stages[2].blockers.length === 0,
        stages: filteredStages,
        playbook: filteredPlaybook,
        batchSpec: {
            schema: 1,
            stopOnError: true,
            steps: automatedSteps
        }
    };
}

// Atomically claim (or dry-run peek) the highest-priority open directive for an agentRole
// and return its inspected target graph + trajectory playbook in a single call.
export async function claimNextAgentDirective(ctx, {
    selection = [],
    agentRole = 'generation',
    pack = '',
    dryRun = false,
    leaseMinutes = 0,
    inspectEntity
} = {}) {
    const {store, events = null, actor = {name: 'Local Author', role: 'author'}} = ctx;
    const refs = normalizeSelection(selection);
    let targetPack = pack || '';
    const explicitDirectiveIds = new Set();
    for (const r of refs) {
        if (r.kind === 'pack' && !targetPack) targetPack = r.pack;
        if (r.kind === 'directive') explicitDirectiveIds.add(r.id);
    }

    // Peeking reads; claiming takes the first fitting item inside one transaction, so two agents never get the same one.
    const filter = {agentRole, pack: targetPack, ids: explicitDirectiveIds.size ? explicitDirectiveIds : null};
    let directive;
    if (dryRun) {
        const rank = {high: 0, normal: 1, low: 2};
        directive = store.queryDirectives({status: 'open', ...(agentRole ? {agentRole} : {}), ...(targetPack ? {pack: targetPack} : {})}, true).directives
            .filter(d => !filter.ids || filter.ids.has(d.id))
            .sort((a, b) => (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1)
                || String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id)))[0] ?? null;
    } else {
        directive = store.claimNextDirective({...filter, actorKind: actor.kind, ...(leaseMinutes ? {leaseMinutes} : {})}, actor.name);
        if (directive) events?.emit('directive:updated', {action: 'updated', directive});
    }
    if (!directive) {
        return {
            schema: 1,
            claimed: false,
            dryRun,
            agentRole,
            pack: targetPack || null,
            directive: null,
            message: `No open directives matching role=${agentRole || 'any'}${targetPack ? ` pack=${targetPack}` : ''}.`
        };
    }

    // Resolve directive target back into a canonical ForgeRef when possible
    let targetRef = null;
    try {
        const rawTarget = String(directive.target || '').trim();
        if (rawTarget.startsWith('assets/') || rawTarget.startsWith('data/')) {
            targetRef = parseForgeRef(`forge:asset/${directive.pack || 'core'}/${rawTarget}`);
        } else if (rawTarget.startsWith('actor:')) {
            targetRef = parseForgeRef(`forge:actor/${directive.pack || 'core'}/${rawTarget.slice(6)}`);
        } else if (rawTarget.startsWith('clip:')) {
            targetRef = parseForgeRef(`forge:clip/${directive.pack || 'core'}/${rawTarget.slice(5)}`);
        } else {
            targetRef = parseForgeRef(rawTarget, {defaultPack: directive.pack || 'core'});
        }
    } catch {
        targetRef = directive.pack ? parseForgeRef(`forge:pack/${directive.pack}`) : null;
    }

    let targetGraph = null;
    if (targetRef && inspectEntity) {
        try { targetGraph = await inspectEntity(targetRef, ctx); } catch {}
    }

    const trajectory = planAgentTrajectory(ctx, {
        selection: targetRef ? [targetRef] : [],
        pack: directive.pack || targetPack || '',
        agentRole: directive.agentRole
    });

    return {
        schema: 1,
        claimed: !dryRun,
        dryRun,
        directiveRef: `forge:directive/${directive.id}`,
        directive,
        targetRef,
        targetJourney: targetGraph?.journey || null,
        trajectorySummary: {
            scopedPacks: trajectory.scopedPacks,
            jarPinnedPacks: trajectory.jarPinnedPacks,
            nextPlaybookSteps: trajectory.playbook.slice(0, 4)
        },
        completeCli: formatCliCommand('directive.transition', [`forge:directive/${directive.id}`], {
            status: 'candidate-ready',
            resolutionNote: 'Authored & reconciled candidate'
        }).replace(/^npm run forge --/, 'node scripts/forge.mjs')
    };
}
