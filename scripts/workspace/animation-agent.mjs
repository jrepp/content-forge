// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Server-side Animation Journey Agent Service:
// - Structured .bbmodel rig, bone, keyframe, loop-seam, and motion-cue diagnostics
// - Exact 256x256 single-renderer and 512x256 paired Blockbench-vs-Minosoft pose PNG extraction
// - Non-destructive programmatic keyframe authoring into immutable @draft revisions
import {randomUUID} from 'node:crypto';
import {decodePNG, encodePNG} from '../../producers/raster/png.mjs';
import {keyPlan, keyTimes} from '../review/animation-keys.mjs';
import {DRAFT_PACK} from './character-drafts.mjs';

const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const near = (a, b, eps = 1e-4) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;

function collectBones(model) {
    const bones = new Map();
    for (const g of model.groups || []) {
        if (g?.uuid) bones.set(g.uuid, g.name || g.uuid);
    }
    const walk = (nodes) => {
        for (const n of nodes || []) {
            if (n && typeof n === 'object') {
                if (n.uuid && n.name) bones.set(n.uuid, n.name);
                if (Array.isArray(n.children)) walk(n.children);
            }
        }
    };
    walk(model.outliner);
    return bones;
}

function readPointVec(dp) {
    if (!dp) return [0, 0, 0];
    return ['x', 'y', 'z'].map(ax => {
        const v = Number(dp[ax] ?? 0);
        return Number.isFinite(v) ? v : 0;
    });
}

function analyzeClipModel(anim, boneNames) {
    const times = keyTimes(anim);
    const animators = Object.entries(anim.animators || {});
    const channels = {rotation: 0, position: 0, scale: 0};
    const snapCues = [];
    const openSeamBones = [];

    for (const [uuid, animator] of animators) {
        const bName = animator?.name || boneNames.get(uuid) || uuid;
        const kfs = Array.isArray(animator?.keyframes) ? animator.keyframes : [];
        for (const ch of ['rotation', 'position', 'scale']) {
            const list = kfs.filter(k => k.channel === ch).sort((a, b) => a.time - b.time);
            if (!list.length) continue;
            channels[ch] += list.length;

            if (ch === 'rotation') {
                for (let i = 1; i < list.length; i++) {
                    const prev = list[i - 1], cur = list[i];
                    if (cur.time - prev.time > 0.050001) continue;
                    const p0 = readPointVec(prev.data_points?.at(-1) || prev.data_points?.[0]);
                    const p1 = readPointVec(cur.data_points?.[0]);
                    if (p0.some((v, idx) => Math.abs(p1[idx] - v) >= 30)) {
                        snapCues.push(`${bName} rotates >=30 deg in <=50 ms at ${cur.time}s`);
                    }
                }
            }

            if (anim.loop === 'loop' && list.length >= 2) {
                const first = list[0], last = list.at(-1);
                if (near(first.time, 0, 1e-3) && near(last.time, anim.length, 1e-3)) {
                    const v0 = readPointVec(first.data_points?.[0]);
                    const v1 = readPointVec(last.data_points?.at(-1) || last.data_points?.[0]);
                    const maxDelta = Math.max(...v0.map((v, idx) => Math.abs(v1[idx] - v)));
                    if (maxDelta > (ch === 'rotation' ? 1.0 : 0.25)) {
                        openSeamBones.push({bone: bName, channel: ch, maxDelta: Math.round(maxDelta * 100) / 100});
                    }
                }
            }
        }
    }

    return {
        name: anim.name,
        loop: anim.loop || 'once',
        length: anim.length,
        distinctKeyTimes: times.length,
        keyTimes: times,
        animatedBones: animators.filter(([, a]) => (a?.keyframes?.length || 0) > 0).length,
        keyframeCounts: channels,
        totalKeyframes: channels.rotation + channels.position + channels.scale,
        openLoopSeams: openSeamBones,
        authoredSnapCues: [...new Set(snapCues)].slice(0, 8)
    };
}

export function inspectActorAnimations({pack, id, clipName = null, characters, clips, drafts = null}) {
    const actorRecord = pack === DRAFT_PACK && drafts
        ? drafts.read(id)
        : characters.lookup(pack, id).actor;
    const model = JSON.parse(actorRecord.source.toString('utf8'));
    const boneMap = collectBones(model);
    const clipState = clips.actor(pack, id);
    const byName = new Map((model.animations || []).map(a => [a.name, analyzeClipModel(a, boneMap)]));

    const mergedClips = clipState.clips
        .filter(c => !clipName || c.name === clipName)
        .map(c => {
            const authored = byName.get(c.name) || null;
            const sampleCount = c.views?.[0]?.times?.length || 0;
            const keyCount = c.keyViews?.[0]?.times?.length || 0;
            const poseUrls = {
                samples: Array.from({length: sampleCount}, (_, idx) =>
                    `/api/clip-pose.png?${new URLSearchParams({pack, id, clip: c.name, track: 'samples', pose: String(idx), backend: c.views.length > 1 ? 'pair' : (c.views[0]?.backend || 'blockbench')})}`
                ),
                keys: Array.from({length: keyCount}, (_, idx) =>
                    `/api/clip-pose.png?${new URLSearchParams({pack, id, clip: c.name, track: 'keys', pose: String(idx), backend: (c.keyViews?.length || 0) > 1 ? 'pair' : (c.keyViews?.[0]?.backend || 'blockbench')})}`
                )
            };
            return {
                name: c.name,
                status: c.status,
                paired: c.paired,
                passable: c.passable,
                canResolve: c.canResolve,
                openFindingEvent: c.open,
                headEvent: c.head,
                fingerprint: c.fingerprint,
                assignment: c.assignment,
                cues: [...new Set([...(c.cues || []), ...(authored?.authoredSnapCues || [])])],
                renderers: c.views.map(v => v.backend),
                sampleTimes: c.views[0]?.times || [],
                keyTimes: c.keyViews?.[0]?.times || authored?.keyTimes || [],
                authored,
                poseUrls,
                journeyUrl: `/journey#${new URLSearchParams({pack, id, clip: c.name})}`
            };
        });

    // Include authored clips even if sheets haven't been rendered yet
    for (const [aName, authored] of byName) {
        if (clipName && aName !== clipName) continue;
        if (!mergedClips.some(c => c.name === aName)) {
            mergedClips.push({
                name: aName,
                status: 'Unrendered',
                paired: false,
                passable: false,
                canResolve: false,
                openFindingEvent: null,
                headEvent: null,
                fingerprint: null,
                assignment: null,
                cues: authored.authoredSnapCues,
                renderers: [],
                sampleTimes: [],
                keyTimes: authored.keyTimes,
                authored,
                poseUrls: {samples: [], keys: []},
                journeyUrl: `/journey#${new URLSearchParams({pack, id, clip: aName})}`
            });
        }
    }

    return {
        schema: 1,
        pack,
        id,
        sourceSha256: actorRecord.sourceSha256,
        front: actorRecord.front,
        codec: model.meta?.model_format || 'free',
        boneCount: boneMap.size,
        bones: [...new Set(boneMap.values())].sort(),
        cubeCount: (model.elements || []).filter(e => !e.type || e.type === 'cube').length,
        textureCount: (model.textures || []).length,
        issues: clipState.issues,
        job: clipState.job,
        historyCount: clipState.history.length,
        recentHistory: clipState.history.slice(0, 8),
        clips: mergedClips
    };
}

// ---------- Exact Pose Cell Crop & Side-by-Side Pair Compositor ----------

function cropSheetCell(sheetPng, backend, index, outSize = 256) {
    const col = index % 4, row = Math.floor(index / 4);
    const [sx, sy, sw, sh] = backend === 'blockbench'
        ? [20 + 250 * col, 86 + 286 * row, 240, 240]
        : [12 + 268 * col, 40 + 296 * row, 256, 256];
    const out = new Uint8Array(outSize * outSize * 4);
    for (let y = 0; y < outSize; y++) {
        const srcY = Math.min(sheetPng.height - 1, Math.max(0, sy + Math.floor((y * sh) / outSize)));
        for (let x = 0; x < outSize; x++) {
            const srcX = Math.min(sheetPng.width - 1, Math.max(0, sx + Math.floor((x * sw) / outSize)));
            const sOff = (srcY * sheetPng.width + srcX) * 4;
            const dOff = (y * outSize + x) * 4;
            out[dOff] = sheetPng.data[sOff];
            out[dOff + 1] = sheetPng.data[sOff + 1];
            out[dOff + 2] = sheetPng.data[sOff + 2];
            out[dOff + 3] = sheetPng.data[sOff + 3];
        }
    }
    return {width: outSize, height: outSize, data: out};
}

export function extractClipPosePng({pack, id, clipName, backend = 'pair', track = 'samples', pose = 0, characters, clips}) {
    check(track === 'samples' || track === 'keys', 'Track must be samples or keys');
    const actorClips = clips.actor(pack, id).clips;
    const clip = actorClips.find(c => c.name === clipName);
    check(clip, `Unknown animation clip '${clipName}' on ${pack}/${id}`);
    const views = track === 'keys' ? clip.keyViews : clip.views;
    check(Array.isArray(views) && views.length > 0, `No rendered '${track}' sheet available for ${clipName}`);
    const idx = Number(pose);
    check(Number.isInteger(idx) && idx >= 0 && idx < views[0].times.length, `Pose index ${pose} out of range (0..${views[0].times.length - 1})`);

    const renderView = (v) => {
        const sheetBytes = characters.image({pack, id, backend: v.backend, sheet: v.sheet, sha256: v.sha256});
        return cropSheetCell(decodePNG(sheetBytes), v.backend, idx, 256);
    };

    if (backend === 'pair' && views.length >= 2) {
        const left = renderView(views[0]);
        const right = renderView(views[1]);
        const pairData = new Uint8Array(512 * 256 * 4);
        for (let y = 0; y < 256; y++) {
            pairData.set(left.data.subarray(y * 256 * 4, (y + 1) * 256 * 4), y * 512 * 4);
            pairData.set(right.data.subarray(y * 256 * 4, (y + 1) * 256 * 4), (y * 512 + 256) * 4);
        }
        return {
            png: encodePNG(512, 256, pairData),
            width: 512,
            height: 256,
            backends: [views[0].backend, views[1].backend],
            time: views[0].times[idx]
        };
    }

    const chosen = backend === 'pair' ? views[0] : views.find(v => v.backend === backend);
    check(chosen, `Backend '${backend}' is not rendered for ${clipName}`);
    const single = renderView(chosen);
    return {
        png: encodePNG(256, 256, single.data),
        width: 256,
        height: 256,
        backends: [chosen.backend],
        time: chosen.times[idx]
    };
}

// ---------- Non-Destructive Programmatic Keyframe Editor (@draft) ----------

function resolveAnimator(anim, boneQuery, model) {
    anim.animators ??= {};
    // 1. Direct UUID or existing animator name match
    for (const [uuid, animEntry] of Object.entries(anim.animators)) {
        if (uuid === boneQuery || animEntry?.name === boneQuery) return {uuid, animator: animEntry};
    }
    // 2. Match bone name from groups or outliner
    const boneMap = collectBones(model);
    for (const [uuid, bName] of boneMap) {
        if (bName === boneQuery || uuid === boneQuery) {
            anim.animators[uuid] = {name: bName, type: 'bone', keyframes: []};
            return {uuid, animator: anim.animators[uuid]};
        }
    }
    throw new Error(`Unknown bone '${boneQuery}' in model`);
}

function makeVecPoint(x, y, z) {
    return {x: String(Number(x) || 0), y: String(Number(y) || 0), z: String(Number(z) || 0)};
}

export function applyAnimationOpsToModel(rawModel, ops = []) {
    check(Array.isArray(ops) && ops.length >= 1 && ops.length <= 512, 'Provide 1–512 animation edit operations');
    const model = JSON.parse(JSON.stringify(rawModel));
    check(Array.isArray(model.animations), 'Project has no animations array');
    const findClip = (name) => {
        const c = model.animations.find(a => a.name === name);
        check(c, `Unknown animation clip '${name}'`);
        return c;
    };
    const receipts = [];

    for (const step of ops) {
        check(step && typeof step === 'object' && typeof step.op === 'string', 'Each animation step requires an "op" string');
        const {op} = step;

        if (op === 'setKeyframe') {
            const anim = findClip(step.clip);
            const ch = step.channel || 'rotation';
            check(['rotation', 'position', 'scale'].includes(ch), `Unsupported channel '${ch}'`);
            const t = Number(step.time);
            check(Number.isFinite(t) && t >= 0 && t <= anim.length, `Keyframe time ${step.time} outside clip length 0..${anim.length}`);
            const {animator} = resolveAnimator(anim, step.bone, model);
            animator.keyframes ??= [];
            const existing = animator.keyframes.find(k => k.channel === ch && near(k.time, t));
            const dp = makeVecPoint(step.x, step.y, step.z);
            if (existing) {
                existing.data_points = [dp];
                if (step.interpolation) existing.interpolation = step.interpolation;
                receipts.push({op, clip: anim.name, bone: step.bone, channel: ch, time: existing.time, action: 'updated'});
            } else {
                animator.keyframes.push({
                    channel: ch,
                    data_points: [dp],
                    uuid: randomUUID(),
                    time: Math.round(t * 10000) / 10000,
                    color: -1,
                    interpolation: step.interpolation || 'linear'
                });
                animator.keyframes.sort((a, b) => a.time - b.time);
                receipts.push({op, clip: anim.name, bone: step.bone, channel: ch, time: t, action: 'inserted'});
            }
        } else if (op === 'offsetBone') {
            const anim = findClip(step.clip);
            const ch = step.channel || 'rotation';
            check(['rotation', 'position', 'scale'].includes(ch), `Unsupported channel '${ch}'`);
            const {animator} = resolveAnimator(anim, step.bone, model);
            const dx = Number(step.dx || 0), dy = Number(step.dy || 0), dz = Number(step.dz || 0);
            const tMin = step.fromTime !== undefined ? Number(step.fromTime) : -Infinity;
            const tMax = step.toTime !== undefined ? Number(step.toTime) : Infinity;
            let count = 0;
            for (const kf of animator.keyframes || []) {
                if (kf.channel !== ch || kf.time < tMin - 1e-5 || kf.time > tMax + 1e-5) continue;
                for (const dp of kf.data_points || []) {
                    const [vx, vy, vz] = readPointVec(dp);
                    Object.assign(dp, makeVecPoint(vx + dx, vy + dy, vz + dz));
                }
                count++;
            }
            receipts.push({op, clip: anim.name, bone: step.bone, channel: ch, adjustedKeyframes: count});
        } else if (op === 'deleteKeyframe') {
            const anim = findClip(step.clip);
            const ch = step.channel || 'rotation';
            const t = Number(step.time);
            const {animator} = resolveAnimator(anim, step.bone, model);
            const before = (animator.keyframes || []).length;
            animator.keyframes = (animator.keyframes || []).filter(k => !(k.channel === ch && near(k.time, t)));
            receipts.push({op, clip: anim.name, bone: step.bone, channel: ch, removed: before - animator.keyframes.length});
        } else if (op === 'closeLoopSeam') {
            const anim = findClip(step.clip);
            const filterBones = Array.isArray(step.bones) && step.bones.length ? new Set(step.bones) : null;
            let closed = 0;
            for (const [uuid, animator] of Object.entries(anim.animators || {})) {
                if (filterBones && !filterBones.has(uuid) && !filterBones.has(animator?.name)) continue;
                for (const ch of ['rotation', 'position', 'scale']) {
                    const list = (animator?.keyframes || []).filter(k => k.channel === ch).sort((a, b) => a.time - b.time);
                    if (!list.length || !near(list[0].time, 0, 1e-3)) continue;
                    const startPt = JSON.parse(JSON.stringify(list[0].data_points?.[0] || makeVecPoint(0, 0, 0)));
                    const endKf = list.find(k => near(k.time, anim.length, 1e-3));
                    if (endKf) endKf.data_points = [startPt];
                    else {
                        animator.keyframes.push({
                            channel: ch,
                            data_points: [startPt],
                            uuid: randomUUID(),
                            time: anim.length,
                            color: -1,
                            interpolation: list[0].interpolation || 'linear'
                        });
                    }
                    closed++;
                }
            }
            anim.loop = 'loop';
            receipts.push({op, clip: anim.name, closedChannels: closed});
        } else if (op === 'scaleTiming') {
            const anim = findClip(step.clip);
            const factor = Number(step.factor);
            check(Number.isFinite(factor) && factor >= 0.1 && factor <= 10, 'scaleTiming factor must be in [0.1, 10]');
            const nextLen = Math.round(anim.length * factor * 10000) / 10000;
            check(nextLen > 0 && nextLen <= 60, `Scaled clip length ${nextLen}s exceeds (0, 60] budget`);
            anim.length = nextLen;
            for (const animator of Object.values(anim.animators || {})) {
                for (const kf of animator.keyframes || []) {
                    kf.time = Math.min(nextLen, Math.round(kf.time * factor * 10000) / 10000);
                }
            }
            receipts.push({op, clip: anim.name, length: nextLen});
        } else if (op === 'cloneClip') {
            const src = findClip(step.fromClip);
            const toName = String(step.toClip || '').trim();
            check(toName && toName !== '@turn' && !model.animations.some(a => a.name === toName), `Invalid or duplicate target clip '${toName}'`);
            const cloned = JSON.parse(JSON.stringify(src));
            cloned.uuid = randomUUID();
            cloned.name = toName;
            if (step.length !== undefined) {
                const nl = Number(step.length);
                check(Number.isFinite(nl) && nl > 0 && nl <= 60, 'Invalid cloned clip length');
                cloned.length = nl;
            }
            for (const animator of Object.values(cloned.animators || {})) {
                for (const kf of animator.keyframes || []) kf.uuid = randomUUID();
            }
            model.animations.push(cloned);
            receipts.push({op, fromClip: src.name, toClip: toName});
        } else {
            throw new Error(`Unsupported animation edit op '${op}'`);
        }
    }

    // Verify keyPlan integrity (<= 32 distinct key times per clip, <= 512 total key poses, in-bounds times)
    keyPlan(model.animations);
    const boneMap = collectBones(model);
    const diagnostics = model.animations.map(a => analyzeClipModel(a, boneMap));
    return {model, receipts, diagnostics};
}

export function editActorAnimationDraft({
    pack,
    id,
    draftId = null,
    ops = [],
    commit = false,
    person,
    characters,
    drafts
}) {
    check(person?.role === 'author', 'Author access is required to edit character animation drafts');
    check(drafts, 'CharacterDrafts store is not initialized');
    const isExistingDraft = pack === DRAFT_PACK;
    const sourceActor = isExistingDraft ? drafts.read(id) : characters.lookup(pack, id).actor;
    const rawModel = JSON.parse(sourceActor.source.toString('utf8'));
    const {model, receipts, diagnostics} = applyAnimationOpsToModel(rawModel, ops);

    const targetDraftId = String(draftId || (isExistingDraft ? id : `${id}_agent`)).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 63);
    const bytes = Buffer.from(JSON.stringify(model), 'utf8');
    const encoded = bytes.toString('base64');
    const origin = isExistingDraft
        ? sourceActor.origin
        : {pack: sourceActor.pack, id: sourceActor.id, source: sourceActor.sourceSha256};

    const preview = drafts.importSource({
        id: targetDraftId,
        front: sourceActor.front,
        encoded,
        origin
    }, person, characters);

    if (!commit) {
        return {
            schema: 1,
            committed: false,
            draftPack: DRAFT_PACK,
            draftId: targetDraftId,
            preview,
            receipts,
            diagnostics
        };
    }

    const saved = drafts.importSource({
        id: targetDraftId,
        front: sourceActor.front,
        encoded,
        expected: preview.expected,
        commit: preview.hash,
        origin
    }, person, characters);

    return {
        schema: 1,
        committed: true,
        draftPack: DRAFT_PACK,
        draftId: targetDraftId,
        revision: Number(saved.revision),
        hash: saved.hash,
        origin: saved.origin,
        receipts,
        diagnostics,
        journeyUrl: `/journey#${new URLSearchParams({pack: DRAFT_PACK, id: targetDraftId})}`
    };
}
