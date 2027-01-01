// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG} from '../producers/raster/png.mjs';
import {loadConfig} from './config.mjs';
import {applyPaintOps, joinStripFrames, splitStripFrames} from './paint-agent.js';

// The overlay changes only albedo. Inherit normals and the authored LabPBR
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
    for (const [name, deltaL] of Object.entries(grades)) {
        const file = target(name);
        const bytes = readFileSync(join(outDir, file));
        inputs[file] = hash(bytes);
        const base = splitStripFrames(decodePNG(bytes));
        const ops = base.frames.map((_, frame) => ({op: 'grade', frame, deltaL}));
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
    files.set('pack.mcmeta', Buffer.from(JSON.stringify({pack: {
        pack_format: 22, description: 'Content Forge • Enigmatica 2 materials • 1.20.4 review'
    }}) + '\n'));
    const receipt = {inputs, outputs: Object.fromEntries([...files].map(([key, bytes]) => [key, hash(bytes)]))};
    const record = JSON.stringify(receipt) + '\n';
    const id = hash(record);
    const root = join(folder(repoRoot), id);
    mkdirSync(join(root, 'assets/minecraft/textures/block'), {recursive: true});
    for (const [file, bytes] of files) writeFileSync(join(root, file), bytes);
    writeFileSync(join(root, 'materials.json'), record);
    if (enable) activate(repoRoot, id);
    return {id, root, count: Object.keys(grades).length, enabled: enable};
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
    for (const name of Object.keys(grades)) {
        const png = target(name);
        for (const key of [png, png + '.mcmeta']) {
            const src = join(outDir, key);
            if (key !== png && !inputs[key] && !existsSync(src)) continue;
            if (!existsSync(src) || hash(readFileSync(src)) !== inputs[key]
                || !existsSync(join(root, key)) || hash(readFileSync(join(root, key))) !== outputs[key]) stale();
        }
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
