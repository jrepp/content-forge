// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Repeatable source-image retention, mechanical sampling, LabPBR companion sync,
// immutable revision history, drift detection, and rollback across core & mod packs.
import {existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {basename, dirname, extname, join, relative, resolve} from 'node:path';
import {decodePNG, encodePNG, readPngSize} from './png.mjs';
import {buildModBlockPbr} from './mod-block-pbr.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {selectContentPack} from '../../scripts/content-packs.mjs';

const VALID_MODES = new Set(['auto', 'exact', 'sample-sprite', 'sample-tile']);
const VALID_PBR = new Set(['auto', 'labpbr', 'neutral', 'none']);

const check = (ok, msg) => { if (!ok) throw new Error(msg); };

export function sampleSprite(image, {size = 16, margin = 1} = {}) {
    const {width, height, data} = image;
    check(width >= size && height >= size && data.length === width * height * 4, 'Invalid source raster for sprite sampling');
    let x0 = width, y0 = height, x1 = -1, y1 = -1, opaque = 0;
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (data[(y * width + x) * 4 + 3] >= 128) {
                x0 = Math.min(x0, x); y0 = Math.min(y0, y);
                x1 = Math.max(x1, x); y1 = Math.max(y1, y);
                opaque++;
            }
        }
    }
    check(opaque > 0, 'Empty source image');
    check(opaque / (width * height) <= 0.995, 'Sprite sampling requires a transparent background (use mode=sample-tile or mode=exact for opaque tiles)');
    const inner = Math.max(1, size - margin * 2);
    const scale = inner / Math.max(x1 - x0 + 1, y1 - y0 + 1);
    const w = Math.max(1, Math.round((x1 - x0 + 1) * scale));
    const h = Math.max(1, Math.round((y1 - y0 + 1) * scale));
    const ox = Math.floor((size - w) / 2), oy = Math.floor((size - h) / 2);
    const output = new Uint8Array(size * size * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const sx = x0 + Math.min(x1 - x0, Math.floor((x + 0.5) * (x1 - x0 + 1) / w));
            const sy = y0 + Math.min(y1 - y0, Math.floor((y + 0.5) * (y1 - y0 + 1) / h));
            const i = (sy * width + sx) * 4, d = ((y + oy) * size + x + ox) * 4;
            if (data[i + 3] >= 128) output.set([data[i], data[i + 1], data[i + 2], 255], d);
        }
    }
    check(output.some((v, i) => i % 4 === 3 && v > 0), 'Sampling lost the sprite silhouette');
    return {
        width: size,
        height: size,
        data: output,
        bounds: [x0, y0, x1, y1],
        method: `alpha-bound crop; centered nearest-neighbor ${inner}px fit in ${size}x${size}; binary alpha threshold 128`
    };
}

export function sampleTile({width, height, data}, {size = 16} = {}) {
    check(width >= size && height >= size && data.length === width * height * 4, 'Invalid source raster for tile sampling');
    const output = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const sx = Math.min(width - 1, Math.floor((x + 0.5) * width / size));
            const sy = Math.min(height - 1, Math.floor((y + 0.5) * height / size));
            const i = (sy * width + sx) * 4;
            check(data[i + 3] >= 128, 'Opaque tile sampling encountered transparent pixel; use mode=sample-sprite or mode=exact');
            output.set([data[i], data[i + 1], data[i + 2], 255], (y * size + x) * 4);
        }
    }
    return {
        width: size,
        height: size,
        data: output,
        bounds: [0, 0, width - 1, height - 1],
        method: `full-canvas nearest-neighbor ${size}x${size} opaque tile sampling`
    };
}

export function neutralChannels(data) {
    const normal = new Uint8Array(data.length), specular = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 4) {
        normal.set([128, 128, 255, data[i + 3]], i);
        specular.set([0, 0, 0, data[i + 3]], i);
    }
    return {normal, specular};
}

function readJsonSafe(filePath, fallback) {
    try { return JSON.parse(readFileSync(filePath, 'utf8')); }
    catch { return fallback; }
}

export function normalizeTextureTarget(rawTarget, packMeta) {
    const clean = String(rawTarget || '').trim().replace(/^forge:asset\/[^/]+\//, '').replace(/^\/+/, '');
    check(clean.startsWith('assets/') && clean.endsWith('.png') && !clean.includes('..') && !clean.includes('\\'), 'Target must be an assets/<namespace>/.../*.png path');
    const parts = clean.split('/');
    check(parts.length >= 4 && parts[2] === 'textures', 'Target must reside under assets/<namespace>/textures/');
    const ns = parts[1];
    if (packMeta.kind === 'mod') {
        const allowed = new Set([packMeta.id, ...(packMeta.namespaces || [])]);
        check(allowed.has(ns), `Target namespace '${ns}' is not owned by pack '${packMeta.id}'`);
    }
    return clean;
}

export function resolvePackPaths(pack = 'core', config = null) {
    const cfg = config || loadConfig();
    const root = cfg.repoRoot || repoRoot;
    const packMeta = selectContentPack(cfg, pack || 'core');
    const resourcesRoot = packMeta.kind === 'core' ? (cfg.outDir || join(root, 'out')) : packMeta.resources;
    const storeRoot = packMeta.kind === 'core'
        ? join(root, 'producers/raster/sources/core')
        : join(packMeta.sources, 'raster');
    return {
        root,
        config: cfg,
        pack: packMeta.id,
        packMeta,
        resourcesRoot,
        storeRoot,
        originalsRoot: join(storeRoot, 'originals'),
        blobsRoot: join(storeRoot, 'blobs'),
        manifestPath: join(storeRoot, 'manifest.json')
    };
}

function loadPinnedConstructionTargets(root) {
    const assemblyPath = join(root, 'work/construction/assembly.json');
    const set = new Set();
    if (!existsSync(assemblyPath)) return set;
    const doc = readJsonSafe(assemblyPath, null);
    for (const entry of doc?.targets || []) {
        if (entry?.target) set.add(entry.target);
    }
    if (doc?.assembledDir && existsSync(join(root, doc.assembledDir))) {
        const base = join(root, doc.assembledDir);
        const walk = (dir) => {
            for (const d of readdirSync(dir, {withFileTypes: true})) {
                const p = join(dir, d.name);
                if (d.isDirectory()) walk(p);
                else if (d.isFile()) set.add(relative(base, p).split('\\').join('/'));
            }
        };
        try { walk(base); } catch {}
    }
    return set;
}

function loadLegacyArtworkMap(root) {
    const map = new Map();
    const artRoot = join(root, 'producers/raster/artwork');
    if (!existsSync(artRoot)) return map;
    for (const d of readdirSync(artRoot, {withFileTypes: true})) {
        if (!d.isDirectory()) continue;
        const mf = join(artRoot, d.name, 'manifest.json');
        if (!existsSync(mf)) continue;
        const doc = readJsonSafe(mf, null);
        for (const e of doc?.entries || []) {
            if (!e?.target) continue;
            const origPath = join(artRoot, d.name, 'originals', `${e.name}.png`);
            map.set(e.target, {
                batch: d.name,
                name: e.name,
                kind: e.kind || 'sprite',
                prompt: e.prompt || '',
                originalPath: existsSync(origPath) ? origPath : null,
                sourceSha256: e.sourceSha256 || null,
                outputSha256: e.sha256 || null,
                sourceDimensions: e.sourceDimensions || null
            });
        }
    }
    return map;
}

function loadStoreManifest(paths) {
    const existing = readJsonSafe(paths.manifestPath, null);
    if (existing && existing.schema === 1 && typeof existing.targets === 'object') return existing;
    return {schema: 1, pack: paths.pack, updatedAt: null, targets: {}};
}

function saveStoreManifest(paths, manifest) {
    mkdirSync(dirname(paths.manifestPath), {recursive: true});
    manifest.updatedAt = new Date().toISOString();
    const sortedTargets = Object.fromEntries(
        Object.keys(manifest.targets).sort().map(k => [k, manifest.targets[k]])
    );
    writeFileSync(paths.manifestPath, JSON.stringify({...manifest, targets: sortedTargets}, null, 2) + '\n');
}

function writeBlob(blobsRoot, bytes) {
    const hash = sha256(bytes);
    mkdirSync(blobsRoot, {recursive: true});
    const dest = join(blobsRoot, `${hash}.png`);
    if (!existsSync(dest)) writeFileSync(dest, bytes);
    return hash;
}

function detectSamplingMode(decoded, target, existingSize, requestedMode) {
    check(VALID_MODES.has(requestedMode), `Invalid mode '${requestedMode}'; expected auto, exact, sample-sprite, or sample-tile`);
    if (requestedMode !== 'auto') return requestedMode;
    const isCompanion = /_(?:n|s)\.png$/.test(target);
    if (isCompanion) return 'exact';
    const isBlock = target.includes('/textures/block/');
    const isItem = target.includes('/textures/item/');
    if (existingSize && decoded.width === existingSize.width && decoded.height === existingSize.height) return 'exact';
    if (decoded.width === 16 && (decoded.height === 16 || (isBlock && decoded.height > 16 && decoded.height % 16 === 0))) return 'exact';
    if (!isBlock && !isItem) return 'exact';
    if (decoded.width >= 32 && decoded.height >= 32 && Math.abs(decoded.width - decoded.height) <= Math.max(decoded.width, decoded.height) * 0.35) {
        let transparent = 0;
        const total = decoded.width * decoded.height;
        for (let i = 3; i < decoded.data.length; i += 4) if (decoded.data[i] < 128) transparent++;
        if (transparent / total > 0.02) return 'sample-sprite';
        if (isBlock) return 'sample-tile';
    }
    return 'exact';
}

function resolvePbrMode(target, resourcesRoot, requestedPbr) {
    check(VALID_PBR.has(requestedPbr), `Invalid pbr '${requestedPbr}'; expected auto, labpbr, neutral, or none`);
    if (/_(?:n|s)\.png$/.test(target)) return 'none';
    if (requestedPbr !== 'auto') return requestedPbr;
    const nTarget = target.replace(/\.png$/, '_n.png');
    const sTarget = target.replace(/\.png$/, '_s.png');
    const hasExistingCompanions = existsSync(containedPath(resourcesRoot, nTarget)) || existsSync(containedPath(resourcesRoot, sTarget));
    if (target.includes('/textures/block/') || hasExistingCompanions) return 'labpbr';
    return 'none';
}

export function syncCoreProvenanceEntries(outDir, lineageUpdates, root = repoRoot) {
    const prodPath = join(outDir, '.producers.json');
    const producers = readJsonSafe(prodPath, {});
    for (const [target, meta] of Object.entries(lineageUpdates)) {
        producers[target] = meta;
    }
    const sortedProd = Object.fromEntries(Object.keys(producers).sort().map(k => [k, producers[k]]));
    writeFileSync(prodPath, JSON.stringify(sortedProd, null, 2) + '\n');

    const provPath = join(outDir, 'provenance.json');
    const queueFp = readJsonSafe(join(root, 'work/queue.json'), {}).fingerprint ?? null;
    const existingProv = readJsonSafe(provPath, null);
    const byTarget = new Map();
    for (const row of existingProv?.targets || []) {
        if (row?.target) byTarget.set(row.target, row);
    }
    for (const [target, meta] of Object.entries(lineageUpdates)) {
        const abs = containedPath(outDir, target);
        if (!existsSync(abs)) continue;
        byTarget.set(target, {
            target,
            producer: meta.producer || 'retained-source',
            recipe: meta.recipe || null,
            sha256: sha256(readFileSync(abs))
        });
    }
    const targets = [...byTarget.keys()].sort().map(k => byTarget.get(k));
    writeFileSync(provPath, JSON.stringify({
        schema: 1,
        producer: 'content-forge',
        generatedAt: new Date().toISOString(),
        queueFingerprint: existingProv?.queueFingerprint ?? queueFp,
        targets
    }, null, 2) + '\n');
    return {producersCount: Object.keys(sortedProd).length, provenanceCount: targets.length};
}

export function inspectSourceImage({pack = 'core', target, config = null} = {}) {
    const paths = resolvePackPaths(pack, config);
    const cleanTarget = normalizeTextureTarget(target, paths.packMeta);
    const absTarget = containedPath(paths.resourcesRoot, cleanTarget);
    const exists = existsSync(absTarget);
    const bytes = exists ? readFileSync(absTarget) : null;
    const size = bytes ? readPngSize(bytes) : null;
    const currentSha256 = bytes ? sha256(bytes) : null;

    const pinnedSet = paths.pack === 'core' ? loadPinnedConstructionTargets(paths.root) : new Set();
    const pinnedConstruction = pinnedSet.has(cleanTarget);

    const producers = paths.pack === 'core' ? readJsonSafe(join(paths.resourcesRoot, '.producers.json'), {}) : {};
    const lineage = producers[cleanTarget] || null;

    const manifest = loadStoreManifest(paths);
    const record = manifest.targets[cleanTarget] || null;
    const legacy = paths.pack === 'core' ? loadLegacyArtworkMap(paths.root).get(cleanTarget) || null : null;

    let retainedOriginal = null;
    const origCandidate = containedPath(paths.originalsRoot, cleanTarget);
    if (existsSync(origCandidate)) {
        const origBytes = readFileSync(origCandidate);
        const origSize = readPngSize(origBytes);
        const origSha = sha256(origBytes);
        retainedOriginal = {
            kind: 'retained-source',
            path: relative(paths.root, origCandidate).split('\\').join('/'),
            sha256: origSha,
            dimensions: [origSize.width, origSize.height],
            drifted: Boolean(record?.sourceSha256 && record.sourceSha256 !== origSha)
        };
    } else if (legacy?.originalPath) {
        const origBytes = readFileSync(legacy.originalPath);
        const origSize = readPngSize(origBytes);
        const origSha = sha256(origBytes);
        retainedOriginal = {
            kind: 'legacy-artwork',
            batch: legacy.batch,
            path: relative(paths.root, legacy.originalPath).split('\\').join('/'),
            sha256: origSha,
            dimensions: [origSize.width, origSize.height],
            prompt: legacy.prompt || '',
            drifted: Boolean(legacy.sourceSha256 && legacy.sourceSha256 !== origSha)
        };
    }

    const isCompanion = /_(?:n|s)\.png$/.test(cleanTarget);
    const companions = [];
    if (!isCompanion) {
        for (const [channel, suffix] of [['normal', '_n.png'], ['specular', '_s.png']]) {
            const cTarget = cleanTarget.replace(/\.png$/, suffix);
            const cAbs = containedPath(paths.resourcesRoot, cTarget);
            if (existsSync(cAbs)) {
                const cBytes = readFileSync(cAbs);
                const cSize = readPngSize(cBytes);
                companions.push({
                    channel,
                    target: cTarget,
                    sha256: sha256(cBytes),
                    dimensions: [cSize.width, cSize.height],
                    producer: producers[cTarget]?.producer || null,
                    recipe: producers[cTarget]?.recipe || null
                });
            }
        }
    }

    return {
        schema: 1,
        pack: paths.pack,
        target: cleanTarget,
        exists,
        sha256: currentSha256,
        dimensions: size ? [size.width, size.height] : null,
        pinnedConstruction,
        producer: lineage?.producer || (paths.packMeta.kind === 'mod' ? 'mod-pack' : null),
        recipe: lineage?.recipe || null,
        retainedOriginal,
        mode: record?.mode || (legacy ? `sample-${legacy.kind}` : null),
        pbr: record?.pbr || (companions.length ? 'labpbr' : 'none'),
        prompt: record?.prompt || legacy?.prompt || '',
        revisions: record?.revisions || [],
        companions
    };
}

export function sourceImageStatus({pack = 'core', config = null} = {}) {
    const paths = resolvePackPaths(pack, config);
    const manifest = loadStoreManifest(paths);
    const legacyMap = paths.pack === 'core' ? loadLegacyArtworkMap(paths.root) : new Map();
    const pinnedSet = paths.pack === 'core' ? loadPinnedConstructionTargets(paths.root) : new Set();

    const drifted = [];
    let managedCount = 0;
    for (const [target, rec] of Object.entries(manifest.targets)) {
        managedCount++;
        const origAbs = containedPath(paths.originalsRoot, target);
        if (!existsSync(origAbs)) {
            drifted.push({target, reason: 'missing-original'});
            continue;
        }
        const diskOriginSha = sha256(readFileSync(origAbs));
        const outAbs = containedPath(paths.resourcesRoot, target);
        const diskOutSha = existsSync(outAbs) ? sha256(readFileSync(outAbs)) : null;
        if (diskOriginSha !== rec.sourceSha256) drifted.push({target, reason: 'original-modified', diskOriginSha, recordedSha: rec.sourceSha256});
        else if (diskOutSha !== rec.outputSha256) drifted.push({target, reason: 'output-modified', diskOutSha, recordedSha: rec.outputSha256});
    }

    let legacyDrifted = 0;
    for (const [target, leg] of legacyMap.entries()) {
        if (manifest.targets[target] || !leg.originalPath) continue;
        const sha = sha256(readFileSync(leg.originalPath));
        if (leg.sourceSha256 && sha !== leg.sourceSha256) {
            legacyDrifted++;
            drifted.push({target, reason: 'legacy-artwork-modified', path: relative(paths.root, leg.originalPath).split('\\').join('/')});
        }
    }

    return {
        schema: 1,
        pack: paths.pack,
        storeRoot: relative(paths.root, paths.storeRoot).split('\\').join('/'),
        managedTargets: managedCount,
        legacyArtworkOriginals: legacyMap.size,
        pinnedConstructionTargets: pinnedSet.size,
        driftedCount: drifted.length,
        legacyDriftedCount: legacyDrifted,
        drifted: drifted.slice(0, 100)
    };
}

export function readSourceImageBlob({pack = 'core', target = null, sha = null, kind = 'original', config = null} = {}) {
    const paths = resolvePackPaths(pack, config);
    if (sha) {
        check(/^[0-9a-f]{64}$/.test(sha), 'Invalid blob SHA-256');
        const blobPath = containedPath(paths.blobsRoot, `${sha}.png`);
        check(existsSync(blobPath), 'Revision blob not found');
        return readFileSync(blobPath);
    }
    const cleanTarget = normalizeTextureTarget(target, paths.packMeta);
    if (kind === 'original') {
        const origPath = containedPath(paths.originalsRoot, cleanTarget);
        if (existsSync(origPath)) return readFileSync(origPath);
        if (paths.pack === 'core') {
            const legacy = loadLegacyArtworkMap(paths.root).get(cleanTarget);
            if (legacy?.originalPath && existsSync(legacy.originalPath)) return readFileSync(legacy.originalPath);
        }
    }
    const outAbs = containedPath(paths.resourcesRoot, cleanTarget);
    check(existsSync(outAbs), 'Texture target not found');
    return readFileSync(outAbs);
}

export function updateSourceImage({
    pack = 'core',
    target,
    inputBytes = null,
    inputPath = null,
    preserveEmission = false,
    mode = 'auto',
    pbr = 'auto',
    size = 16,
    margin = 1,
    expectSize = null,
    prompt = '',
    note = '',
    by = 'author',
    allowPinned = false,
    dryRun = false,
    sealProvenance = true,
    config = null
} = {}) {
    const paths = resolvePackPaths(pack, config);
    const cleanTarget = normalizeTextureTarget(target, paths.packMeta);

    const pinnedSet = paths.pack === 'core' ? loadPinnedConstructionTargets(paths.root) : new Set();
    if (pinnedSet.has(cleanTarget) && !allowPinned) {
        throw new Error(`Target '${cleanTarget}' is pinned by construction assembly (work/construction/assembly.json). Edit recipes/construction.json or pass allowPinned to override.`);
    }

    const rawBytes = inputBytes
        ? (Buffer.isBuffer(inputBytes) ? inputBytes : Buffer.from(inputBytes))
        : (inputPath ? readFileSync(resolve(paths.root, inputPath)) : null);
    check(rawBytes && rawBytes.length > 0, 'Provide inputBytes or inputPath for source image update');
    check(rawBytes.length <= 16 * 1024 * 1024, 'Source image exceeds 16 MiB limit');

    const decodedSource = decodePNG(rawBytes);
    const absTarget = containedPath(paths.resourcesRoot, cleanTarget);
    const prevBytes = existsSync(absTarget) ? readFileSync(absTarget) : null;
    const prevSize = prevBytes ? readPngSize(prevBytes) : null;
    const prevSha256 = prevBytes ? sha256(prevBytes) : null;

    const resolvedMode = detectSamplingMode(decodedSource, cleanTarget, prevSize, mode);
    let outImage, samplingMethod, samplingBounds;
    if (resolvedMode === 'sample-sprite') {
        const sampled = sampleSprite(decodedSource, {size, margin});
        outImage = {width: sampled.width, height: sampled.height, data: sampled.data};
        samplingMethod = sampled.method;
        samplingBounds = sampled.bounds;
    } else if (resolvedMode === 'sample-tile') {
        const sampled = sampleTile(decodedSource, {size});
        outImage = {width: sampled.width, height: sampled.height, data: sampled.data};
        samplingMethod = sampled.method;
        samplingBounds = sampled.bounds;
    } else {
        outImage = decodedSource;
        samplingMethod = `exact 1:1 raster (${decodedSource.width}x${decodedSource.height})`;
        samplingBounds = [0, 0, decodedSource.width - 1, decodedSource.height - 1];
    }

    if (expectSize) {
        const [ew, eh] = Array.isArray(expectSize) ? expectSize : String(expectSize).split('x').map(Number);
        check(outImage.width === ew && outImage.height === eh, `Expected ${ew}x${eh} output, got ${outImage.width}x${outImage.height}`);
    }

    const outBytes = resolvedMode === 'exact' ? encodePNG(outImage.width, outImage.height, outImage.data) : encodePNG(outImage.width, outImage.height, outImage.data);
    const outSha256 = sha256(outBytes);
    const sourceSha256 = sha256(rawBytes);

    const resolvedPbr = resolvePbrMode(cleanTarget, paths.resourcesRoot, pbr);
    const baseName = basename(cleanTarget, '.png');
    const companionWrites = [];
    let pbrMaterial = null;
    if (resolvedPbr === 'labpbr') {
        const modBlock = pack !== 'core' && /^assets\/([^/]+)\/textures\/block\/[^/]+\.png$/.exec(cleanTarget);
        const built = modBlock ? buildModBlockPbr(modBlock[1], baseName, outImage)
            : buildPbrCompanions(baseName, outImage);
        pbrMaterial = built.material;
        // LabPBR stores emission in specular alpha. A colour grade must not
        // reclassify a display or indicator when it crosses a luma threshold.
        const specTarget = cleanTarget.replace(/\.png$/, '_s.png');
        const previousSpec = containedPath(paths.resourcesRoot, specTarget);
        const keepMask = preserveEmission && resolvedMode === 'exact' && prevBytes && existsSync(previousSpec);
        if (keepMask) {
            const previous = decodePNG(readFileSync(previousSpec));
            const next = decodePNG(built.specularBytes);
            check(previous.width === next.width && previous.height === next.height
                && prevSize.width === next.width && prevSize.height === next.height,
                'Emission mask dimensions must match the graded texture');
            for (let i = 3; i < next.data.length; i += 4) next.data[i] = previous.data[i];
            built.specularBytes = encodePNG(next.width, next.height, next.data);
        }
        companionWrites.push(
            {channel: 'normal', target: cleanTarget.replace(/\.png$/, '_n.png'), bytes: built.normalBytes, recipe: `retained-source:labpbr-normal-${built.material}-v1`},
            {channel: 'specular', target: specTarget, bytes: built.specularBytes, recipe: `retained-source:labpbr-specular-${built.material}${keepMask ? '-preserve-emission' : ''}-v1`}
        );
    } else if (resolvedPbr === 'neutral') {
        const neut = neutralChannels(outImage.data);
        companionWrites.push(
            {channel: 'normal', target: cleanTarget.replace(/\.png$/, '_n.png'), bytes: encodePNG(outImage.width, outImage.height, neut.normal), recipe: 'retained-source:neutral-normal-v1'},
            {channel: 'specular', target: cleanTarget.replace(/\.png$/, '_s.png'), bytes: encodePNG(outImage.width, outImage.height, neut.specular), recipe: 'retained-source:neutral-specular-v1'}
        );
    }

    const origDest = containedPath(paths.originalsRoot, cleanTarget);
    const relOriginal = relative(paths.root, origDest).split('\\').join('/');
    const recipe = `retained-source:${resolvedMode}-v1`;
    const lineageUpdates = {
        [cleanTarget]: {
            producer: 'retained-source',
            recipe,
            source: relOriginal,
            source_sha256: sourceSha256
        }
    };
    for (const cw of companionWrites) {
        lineageUpdates[cw.target] = {
            producer: 'retained-source',
            recipe: cw.recipe,
            source: relOriginal,
            source_sha256: sourceSha256
        };
    }

    const manifest = loadStoreManifest(paths);
    const existingRec = manifest.targets[cleanTarget] || {revisions: []};
    const nextRevision = (existingRec.revisions.at(-1)?.revision || 0) + 1;
    const timestamp = new Date().toISOString();
    const companionsSummary = companionWrites.map(c => ({
        channel: c.channel,
        target: c.target,
        sha256: sha256(c.bytes)
    }));

    const revisionRecord = {
        revision: nextRevision,
        at: timestamp,
        by: String(by || 'author'),
        mode: resolvedMode,
        pbr: resolvedPbr,
        pbrMaterial,
        sourceSha256,
        sourceDimensions: [decodedSource.width, decodedSource.height],
        outputSha256: outSha256,
        previousOutputSha256: prevSha256,
        outputDimensions: [outImage.width, outImage.height],
        sampling: samplingMethod,
        bounds: samplingBounds,
        note: String(note || ''),
        companions: companionsSummary
    };

    if (!dryRun) {
        if (prevBytes) writeBlob(paths.blobsRoot, prevBytes);
        writeBlob(paths.blobsRoot, rawBytes);
        writeBlob(paths.blobsRoot, outBytes);

        mkdirSync(dirname(origDest), {recursive: true});
        writeFileSync(origDest, rawBytes);

        mkdirSync(dirname(absTarget), {recursive: true});
        writeFileSync(absTarget, outBytes);

        for (const cw of companionWrites) {
            const cDest = containedPath(paths.resourcesRoot, cw.target);
            if (existsSync(cDest)) writeBlob(paths.blobsRoot, readFileSync(cDest));
            mkdirSync(dirname(cDest), {recursive: true});
            writeFileSync(cDest, cw.bytes);
            writeBlob(paths.blobsRoot, cw.bytes);
        }

        manifest.targets[cleanTarget] = {
            target: cleanTarget,
            original: relOriginal,
            mode: resolvedMode,
            pbr: resolvedPbr,
            size,
            margin,
            prompt: String(prompt || existingRec.prompt || ''),
            sourceSha256,
            outputSha256: outSha256,
            dimensions: [outImage.width, outImage.height],
            updatedAt: timestamp,
            revisions: [...existingRec.revisions, revisionRecord].slice(-32)
        };
        saveStoreManifest(paths, manifest);

        if (paths.pack === 'core' && sealProvenance) {
            syncCoreProvenanceEntries(paths.resourcesRoot, lineageUpdates, paths.root);
        }
    }

    return {
        schema: 1,
        dryRun,
        pack: paths.pack,
        target: cleanTarget,
        changed: prevSha256 !== outSha256,
        revision: nextRevision,
        mode: resolvedMode,
        pbr: resolvedPbr,
        pbrMaterial,
        sampling: samplingMethod,
        bounds: samplingBounds,
        sourceDimensions: [decodedSource.width, decodedSource.height],
        outputDimensions: [outImage.width, outImage.height],
        sourceSha256,
        previousSha256: prevSha256,
        outputSha256: outSha256,
        retainedOriginal: relOriginal,
        companions: companionsSummary,
        lineageUpdates,
        previewDataUrl: dryRun ? `data:image/png;base64,${outBytes.toString('base64')}` : undefined
    };
}

export function batchUpdateSourceImages({
    pack = 'core',
    entries = [],
    fromDir = null,
    targetPrefix = null,
    mode = 'auto',
    pbr = 'auto',
    by = 'author',
    note = '',
    allowPinned = false,
    dryRun = false,
    config = null
} = {}) {
    const paths = resolvePackPaths(pack, config);
    const list = [...entries];

    if (fromDir) {
        const absDir = resolve(paths.root, fromDir);
        check(existsSync(absDir) && statSync(absDir).isDirectory(), `Source directory not found: ${fromDir}`);
        const ns = paths.packMeta.kind === 'core' ? 'minecraft' : (paths.packMeta.namespaces?.[0] || paths.pack);
        const walk = (dir) => {
            for (const d of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
                const full = join(dir, d.name);
                if (d.isDirectory()) walk(full);
                else if (d.isFile() && extname(d.name).toLowerCase() === '.png') {
                    const rel = relative(absDir, full).split('\\').join('/');
                    let inferredTarget;
                    if (rel.startsWith('assets/')) inferredTarget = rel;
                    else if (targetPrefix) inferredTarget = `${targetPrefix.replace(/\/+$/, '')}/${rel}`;
                    else {
                        const blockCand = `assets/${ns}/textures/block/${rel}`;
                        const itemCand = `assets/${ns}/textures/item/${rel}`;
                        if (existsSync(containedPath(paths.resourcesRoot, blockCand))) inferredTarget = blockCand;
                        else if (existsSync(containedPath(paths.resourcesRoot, itemCand))) inferredTarget = itemCand;
                        else inferredTarget = itemCand;
                    }
                    list.push({target: inferredTarget, inputPath: full});
                }
            }
        };
        walk(absDir);
    }

    check(list.length > 0, 'No source-image entries to process');
    const results = [];
    const combinedLineage = {};
    for (const item of list) {
        const res = updateSourceImage({
            pack: paths.pack,
            target: item.target,
            inputBytes: item.inputBytes || null,
            inputPath: item.inputPath || item.source || null,
            mode: item.mode || mode,
            pbr: item.pbr || pbr,
            size: item.size || 16,
            margin: item.margin ?? 1,
            expectSize: item.expectSize || null,
            prompt: item.prompt || '',
            note: item.note || note,
            by: item.by || by,
            allowPinned: item.allowPinned ?? allowPinned,
            dryRun,
            sealProvenance: false,
            config: paths.config
        });
        Object.assign(combinedLineage, res.lineageUpdates);
        results.push(res);
    }

    if (!dryRun && paths.pack === 'core') {
        syncCoreProvenanceEntries(paths.resourcesRoot, combinedLineage, paths.root);
    }

    return {
        schema: 1,
        dryRun,
        pack: paths.pack,
        processed: results.length,
        changed: results.filter(r => r.changed).length,
        companionsWritten: results.reduce((n, r) => n + r.companions.length, 0),
        lineageUpdates: combinedLineage,
        results
    };
}

export function resyncSourceImages({
    pack = 'core',
    onlyDrifted = false,
    includeLegacyArtwork = false,
    pbr = null,
    by = 'source-resync',
    dryRun = false,
    config = null
} = {}) {
    const paths = resolvePackPaths(pack, config);
    const manifest = loadStoreManifest(paths);
    const entries = [];

    for (const [target, rec] of Object.entries(manifest.targets)) {
        const origAbs = containedPath(paths.originalsRoot, target);
        if (!existsSync(origAbs)) continue;
        if (onlyDrifted) {
            const diskSha = sha256(readFileSync(origAbs));
            const outAbs = containedPath(paths.resourcesRoot, target);
            const outSha = existsSync(outAbs) ? sha256(readFileSync(outAbs)) : null;
            if (diskSha === rec.sourceSha256 && outSha === rec.outputSha256) continue;
        }
        entries.push({
            target,
            inputPath: origAbs,
            mode: rec.mode || 'auto',
            pbr: pbr || rec.pbr || 'auto',
            size: rec.size || 16,
            margin: rec.margin ?? 1,
            prompt: rec.prompt || '',
            note: 'Resynced from retained original'
        });
    }

    if (includeLegacyArtwork && paths.pack === 'core') {
        const legacyMap = loadLegacyArtworkMap(paths.root);
        for (const [target, leg] of legacyMap.entries()) {
            if (manifest.targets[target] || !leg.originalPath) continue;
            if (onlyDrifted && leg.sourceSha256 && sha256(readFileSync(leg.originalPath)) === leg.sourceSha256) continue;
            entries.push({
                target,
                inputPath: leg.originalPath,
                mode: leg.kind === 'tile' ? 'sample-tile' : 'sample-sprite',
                pbr: pbr || 'labpbr',
                prompt: leg.prompt || '',
                note: `Resynced from artwork batch ${leg.batch}`
            });
        }
    }

    if (!entries.length) {
        return {schema: 1, dryRun, pack: paths.pack, processed: 0, changed: 0, companionsWritten: 0, lineageUpdates: {}, results: []};
    }
    return batchUpdateSourceImages({pack: paths.pack, entries, by, dryRun, config: paths.config});
}

export function rollbackSourceImage({
    pack = 'core',
    target,
    revision = null,
    sha = null,
    by = 'author',
    note = '',
    allowPinned = false,
    config = null
} = {}) {
    const paths = resolvePackPaths(pack, config);
    const cleanTarget = normalizeTextureTarget(target, paths.packMeta);
    const manifest = loadStoreManifest(paths);
    const rec = manifest.targets[cleanTarget];
    check(rec && Array.isArray(rec.revisions) && rec.revisions.length > 0, `No retained revision history for '${cleanTarget}'`);

    let targetSha = sha;
    if (!targetSha) {
        if (revision !== null && revision !== undefined) {
            const match = rec.revisions.find(r => r.revision === Number(revision));
            check(match, `Revision ${revision} not found for '${cleanTarget}'`);
            targetSha = match.outputSha256;
        } else {
            const latest = rec.revisions.at(-1);
            targetSha = latest?.previousOutputSha256 || (rec.revisions.length >= 2 ? rec.revisions.at(-2).outputSha256 : null);
        }
    }
    check(targetSha && /^[0-9a-f]{64}$/.test(targetSha), 'No prior output snapshot available to roll back to');
    const blobPath = containedPath(paths.blobsRoot, `${targetSha}.png`);
    check(existsSync(blobPath), `Archived PNG blob ${targetSha.slice(0, 12)} is unavailable`);

    const restoredBytes = readFileSync(blobPath);
    return updateSourceImage({
        pack: paths.pack,
        target: cleanTarget,
        inputBytes: restoredBytes,
        mode: 'exact',
        pbr: rec.pbr || 'auto',
        note: note || `Rolled back to snapshot ${targetSha.slice(0, 12)}`,
        by,
        allowPinned,
        config: paths.config
    });
}
