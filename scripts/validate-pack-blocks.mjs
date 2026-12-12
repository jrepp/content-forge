// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Static Java 1.20.4 model checks. No editor, game, catalog writes or mod execution.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {repoRoot} from './config.mjs';
import {scanModAssets, selectContentPack} from './content-packs.mjs';
import {containedPath} from './asset-files.mjs';

const directions = new Set(['north','east','south','west','up','down']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const vector = (array, length) => Array.isArray(array) && array.length === length && array.every(Number.isFinite);
const quarterTurn = value => [0, 90, 180, 270].includes(value);

export function validatePackBlocks(pack, {expectBlocks} = {}) {
    const {rows} = scanModAssets(pack, {measure: false});
    const targets = new Set(rows.map(row => row.target));
    const states = rows.filter(r => r.kind === 'blockstates' && r.target.endsWith('.json'));
    const models = new Map(), roots = new Set(), checked = new Set(), textures = new Set();
    const external = new Set(), errors = new Set();
    const issue = (where, message) => errors.add(where + ': ' + message);
    const read = target => readFileSync(containedPath(pack.resources, target));
    const json = target => {
        try {
            const value = JSON.parse(read(target));
            if (object(value)) return value;
            issue(target, 'expected a JSON object');
        } catch (e) { issue(target, e.message); }
    };
    if (expectBlocks !== undefined && expectBlocks !== states.length)
        issue(pack.id, `expected ${expectBlocks} blockstates, found ${states.length}`);
    if (!states.length && !rows.some(r => r.kind === 'models'))
        issue(pack.id, 'no blockstates or Java models found');

    // Never open an arbitrary path assembled from a model. Only owned catalog entries are read.
    function reference(where, id, kind) {
        if (typeof id !== 'string' || !/^(?:[a-z0-9_.-]+:)?[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/.test(id) ||
            id.split(/[:/]/).some(s => s === '.' || s === '..')) {
            issue(where, 'invalid ' + kind + ' reference ' + JSON.stringify(id));
            return;
        }
        const [namespace, path] = id.includes(':') ? id.split(':') : ['minecraft', id];
        const target = 'assets/' + namespace + '/' + kind + '/' + path + (kind === 'models' ? '.json' : '.png');
        if (targets.has(target)) return target;
        if (namespace === 'minecraft' && !pack.namespaces.includes(namespace)) external.add(target);
        else issue(where, 'missing ' + target);
    }
    function texture(where, value, slots) {
        const seen = new Set();
        while (typeof value === 'string' && value.startsWith('#')) {
            if (seen.has(value)) return issue(where, 'cyclic texture alias ' + value);
            seen.add(value);
            if (!Object.hasOwn(slots, value.slice(1))) return issue(where, 'undefined texture slot ' + value);
            value = slots[value.slice(1)];
        }
        const target = reference(where, value, 'textures');
        if (!target || textures.has(target)) return;
        textures.add(target);
        const bytes = read(target);
        if (bytes.length < 45 || bytes.toString('hex',0,8) !== '89504e470d0a1a0a' ||
            bytes.toString('ascii',12,16) !== 'IHDR' || !bytes.readUInt32BE(16) || !bytes.readUInt32BE(20) ||
            bytes.toString('ascii',bytes.length-8,bytes.length-4) !== 'IEND')
            issue(target, 'invalid or truncated PNG');
    }
    function geometry(where, e) {
        if (!object(e) || !vector(e.from,3) || !vector(e.to,3) ||
            e.from.some((v,i) => v < -16 || e.to[i] > 32 || v > e.to[i]) ||
            e.from.filter((v,i) => v === e.to[i]).length > 1)
            issue(where, 'expected ordered from/to vectors within Java bounds [-16, 32], at most one flat axis');
        if (!object(e?.faces) || !Object.keys(e.faces).length) return issue(where, 'missing faces');
        if (e.rotation !== undefined && (!object(e.rotation) || !vector(e.rotation.origin,3) ||
            !['x','y','z'].includes(e.rotation.axis) || ![0,22.5,45].includes(Math.abs(e.rotation.angle)) ||
            !Number.isFinite(e.rotation.angle))) issue(where, 'invalid Java element rotation');
        for (const [dir, face] of Object.entries(e.faces)) {
            const location = where + '.faces.' + dir;
            if (!directions.has(dir) || !object(face)) { issue(location, 'invalid face'); continue; }
            if (face.uv !== undefined && (!vector(face.uv,4) || face.uv.some(v => v < 0 || v > 16)))
                issue(location, 'expected four finite UV coordinates in [0, 16]');
            if (face.rotation !== undefined && !quarterTurn(face.rotation)) issue(location, 'invalid face rotation');
            if (face.cullface !== undefined && !directions.has(face.cullface)) issue(location, 'invalid cullface');
        }
    }
    function variants(where, value) {
        const options = Array.isArray(value) ? value : [value];
        if (!options.length) issue(where, 'empty model alternatives');
        options.forEach((entry,i) => {
            const location = where + '[' + i + ']';
            const ref = reference(location, entry?.model, 'models');
            if (ref) roots.add(ref);
            for (const axis of ['x','y']) if (entry?.[axis] !== undefined && !quarterTurn(entry[axis]))
                issue(location, 'invalid ' + axis + ' rotation');
            if (entry?.weight !== undefined && (!Number.isInteger(entry.weight) || entry.weight < 1))
                issue(location, 'expected a positive integer weight');
            if (entry?.uvlock !== undefined && typeof entry.uvlock !== 'boolean') issue(location, 'expected boolean uvlock');
        });
    }
    for (const {target} of states) {
        const item = target.replace('/blockstates/', '/models/item/');
        if (!targets.has(item)) issue(target, 'missing block item ' + item);
        const state = json(target);
        if (!state) continue;
        if (state.variants === undefined && state.multipart === undefined) issue(target, 'missing variants or multipart');
        if (state.variants !== undefined) {
            if (!object(state.variants) || !Object.keys(state.variants).length) issue(target, 'empty or invalid variants');
            else for (const [key, value] of Object.entries(state.variants)) variants(target + '.variants.' + key, value);
        }
        if (state.multipart !== undefined) {
            if (!Array.isArray(state.multipart) || !state.multipart.length) issue(target, 'empty or invalid multipart');
            else state.multipart.forEach((part,i) => variants(target + '.multipart[' + i + '].apply',part?.apply));
        }
    }

    for (const {target,kind} of rows) {
        if (kind !== 'models' || !target.endsWith('.json')) continue;
        if (target.includes('/models/item/')) roots.add(target);
        const model = json(target);
        if (!model) continue;
        if (model.textures !== undefined && !object(model.textures)) issue(target, 'invalid textures object');
        if (model.elements !== undefined) {
            if (!Array.isArray(model.elements) || !model.elements.length) issue(target, 'empty or invalid elements');
            else model.elements.forEach((e,i) => geometry(target + '.elements[' + i + ']', e));
        }
        if (model.parent === undefined && model.elements === undefined) issue(target, 'missing parent or elements');
        const parent = model.parent === undefined ? undefined : reference(target + '.parent', model.parent, 'models');
        models.set(target, {model, parent});
        if (model.overrides !== undefined) {
            if (!Array.isArray(model.overrides)) issue(target, 'invalid overrides');
            else model.overrides.forEach((entry,i) => {
                const ref = reference(target + '.overrides[' + i + ']', entry?.model, 'models');
                if (ref) roots.add(ref);
            });
        }
    }

    // A parent may legitimately use a placeholder bound only by a concrete child.
    // Resolve slots in each effective model, checking geometry once per definition.
    function checkModel(root) {
        const chain = new Set(), slots = Object.create(null);
        let elements, source, current = root, base;
        while (current && models.has(current)) {
            if (chain.has(current)) return issue(root, 'cyclic parent chain through ' + current);
            chain.add(current);
            checked.add(current);
            const {model,parent} = models.get(current);
            if (object(model.textures)) for (const [key,value] of Object.entries(model.textures))
                if (!Object.hasOwn(slots,key)) slots[key] = value;
            if (!elements && Array.isArray(model.elements)) { elements = model.elements; source = current; }
            base = model.parent;
            current = parent;
        }
        for (const key of Object.keys(slots)) texture(root + '.textures.' + key, '#' + key, slots);
        if (!elements && /^(?:minecraft:)?item\/(generated|handheld|handheld_rod)$/.test(base) && !Object.hasOwn(slots,'layer0'))
            issue(root, 'missing layer0 for ' + base);
        elements?.forEach((e,i) => {
            if (!object(e?.faces)) return;
            for (const [dir,face] of Object.entries(e.faces)) {
                const origin = source === root ? root : root + ' inherits ' + source;
                texture(origin + '.elements[' + i + '].faces.' + dir, face?.texture, slots);
            }
        });
    }
    for (const root of roots) checkModel(root);
    const unreferenced = [...models.keys()].filter(target => !checked.has(target));
    const parents = new Set([...models.values()].map(m => m.parent));
    for (const target of unreferenced) if (!parents.has(target)) checkModel(target);
    for (const target of unreferenced) if (!checked.has(target)) checkModel(target);

    return {schema: 1, pack: pack.id, ok: errors.size === 0, blockstates: states.length,
        models: models.size, items: [...models.keys()].filter(p => p.includes('/models/item/')).length,
        textures: textures.size, external: [...external].sort(), unreferenced, errors: [...errors]};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const usage = 'node scripts/validate-pack-blocks.mjs --pack <mod-id> [--expect-blocks <count>]';
    try {
        const {values} = parseArgs({options: {pack: {type:'string'}, 'expect-blocks': {type:'string'}, help:{type:'boolean'}}});
        if (values.help) console.log(usage);
        else {
            const count = values['expect-blocks'];
            if (!values.pack || (count !== undefined && !/^\d+$/.test(count))) throw new Error(usage);
            const result = validatePackBlocks(selectContentPack({repoRoot},values.pack),
                {expectBlocks: count === undefined ? undefined : Number(count)});
            console.log(JSON.stringify(result,null,2));
            if (!result.ok) process.exitCode = 1;
        }
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
