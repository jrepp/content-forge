// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG} from '../producers/raster/png.mjs';
import {loadConfig} from './config.mjs';
import {applyPaintOps, joinStripFrames, splitStripFrames} from './paint-agent.js';

import {discoverContentPacks} from './content-packs.mjs';
import {pruneInterior} from './e2-solid-models.mjs';

const models = JSON.parse(readFileSync(new URL('./e2-solid-models.json', import.meta.url)));
function sources(repoRoot, outDir) {
    const roots = discoverContentPacks({repoRoot, outDir}).filter(p => p.kind === 'mod').map(p => p.resources).reverse();
    return key => join(roots.find(root => existsSync(join(root, key))) || outDir, key);
}

// Inherit normals and the authored LabPBR
// response (including emission) from the base pack, at the same UV coordinates.
const grades = JSON.parse(readFileSync(new URL('./e2-materials.json', import.meta.url)));
const hash = data => createHash('sha256').update(data).digest('hex');
const target = name => 'assets/minecraft/textures/block/' + name + '.png';
const folder = root => join(root, 'work/e2-materials');
export const activationFile = root => join(folder(root), 'active.json');

function activate(root, id) {
    const file = activationFile(root);
    mkdirSync(folder(root), {recursive: true});
    const tmp = file + '.' + process.pid;
    writeFileSync(tmp, JSON.stringify({id}) + '\n');
    renameSync(tmp, file);
}

export function buildMaterials({repoRoot, outDir}, {enable = false} = {}) {
    const files = new Map();
    const inputs = {};
    for (const [name, grade] of Object.entries(grades)) {
        const file = target(name);
        const bytes = readFileSync(join(outDir, file));
        inputs[file] = hash(bytes);
        const base = splitStripFrames(decodePNG(bytes));
        const ops = base.frames.map((_, frame) => ({op: 'grade', frame, ...(typeof grade === 'number' ? {deltaL: grade} : grade)}));
        const graded = joinStripFrames(applyPaintOps(base, ops).project);
        files.set(file, encodePNG(graded.width, graded.height, graded.data));
        // Minecraft searches for animation metadata in the layer providing the PNG.
        const meta = file + '.mcmeta';
        if (existsSync(join(outDir, meta))) {
            const bytes = readFileSync(join(outDir, meta));
            inputs[meta] = hash(bytes);
            files.set(meta, bytes);
        }
    }
    const source = sources(repoRoot, outDir);
    let removed = 0;
    for (const id of models) {
        const [ns, name] = id.split(':');
        const key = 'assets/' + ns + '/models/block/' + name + '.json';
        const path = source(key);
        if (!existsSync(path)) continue;
        const bytes = readFileSync(path);
        const model = JSON.parse(bytes);
        const textures = new Map();
        const count = pruneInterior(model, ref => {
            const value = ref.startsWith('#') ? model.textures?.[ref.slice(1)] : ref;
            if (!/^[a-z0-9_]+:[a-z0-9_/.-]+$/.test(value) || value.includes('..')) return false;
            const file = 'assets/' + value.replace(':', '/textures/') + '.png';
            if (!textures.has(file)) {
                const src = source(file);
                if (!existsSync(src)) return false;
                const data = readFileSync(src);
                const opaque = decodePNG(data).data.every((v,i) => i % 4 !== 3 || v === 255);
                textures.set(file, {opaque, digest: hash(data)});
            }
            return textures.get(file).opaque;
        });
        if (!count) continue;
        removed += count;
        inputs[key] = hash(bytes);
        for (const [file, texture] of textures) inputs[file] = texture.digest;
        files.set(key, Buffer.from(JSON.stringify(model) + '\n'));
    }
    files.set('pack.mcmeta', Buffer.from(JSON.stringify({pack: {
        pack_format: 22, description: 'Content Forge • Enigmatica 2 materials • 1.20.4 review'
    }}) + '\n'));
    const receipt = {inputs, outputs: Object.fromEntries([...files].map(([key, bytes]) => [key, hash(bytes)]))};
    const record = JSON.stringify(receipt) + '\n';
    const id = hash(record);
    const root = join(folder(repoRoot), id);
    for (const [file, bytes] of files) {
        mkdirSync(dirname(join(root, file)), {recursive: true});
        writeFileSync(join(root, file), bytes);
    }
    writeFileSync(join(root, 'materials.json'), record);
    if (enable) activate(repoRoot, id);
    return {id, root, removed, count: Object.keys(grades).length, enabled: enable};
}

export function activeMaterials(repoRoot, outDir) {
    const file = activationFile(repoRoot);
    if (!existsSync(file)) return null;
    const {id} = JSON.parse(readFileSync(file));
    if (id === null) return null;
    if (!/^[0-9a-f]{64}$/.test(id)) throw Error('Invalid E2 materials version');
    const root = join(folder(repoRoot), id);
    const record = readFileSync(join(root, 'materials.json'));
    const stale = () => { throw Error('E2 material inputs or output changed. Rebuild with node scripts/e2-materials.mjs enable or use disable.'); };
    if (hash(record) !== id) stale();
    const {inputs, outputs} = JSON.parse(record);
    const source = sources(repoRoot, outDir);
    for (const name of Object.keys(grades)) {
        const png = target(name);
        if (!inputs[png] || !outputs[png] || existsSync(join(outDir, png + '.mcmeta')) !== !!inputs[png + '.mcmeta']) stale();
    }
    for (const [key, digest] of Object.entries(inputs)) {
        const path = source(key);
        if (!existsSync(path) || hash(readFileSync(path)) !== digest) stale();
    }
    for (const [key, digest] of Object.entries(outputs)) {
        const path = join(root, key);
        if (!existsSync(path) || hash(readFileSync(path)) !== digest) stale();
    }
    return root;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const mode = process.argv[2] || 'build';
    const config = loadConfig();
    if (mode === 'disable') {
        activate(config.repoRoot, null);
        console.log(JSON.stringify({enabled: false}));
    } else if (mode === 'build' || mode === 'enable') {
        console.log(JSON.stringify(buildMaterials(config, {enable: mode === 'enable'})));
    } else throw Error('Usage: node scripts/e2-materials.mjs [build|enable|disable]');
}
