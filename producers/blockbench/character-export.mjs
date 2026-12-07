// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync, writeFileSync, mkdirSync, existsSync, renameSync, rmSync, mkdtempSync} from 'node:fs';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {decodePNG, encodePNG} from '../raster/png.mjs';
import {expression, identity, multiply, translation, scaling, rotation} from './character-expression.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (condition, message) => { if (!condition) throw new Error(message); };
const vector = (v, name) => { check(Array.isArray(v) && v.length === 3 && v.every(n => Number.isFinite(n) && Math.abs(n) <= 4096), `Invalid ${name}`); return v; };
const zero = [0,0,0];

function textureBytes(texture) {
    check(typeof texture.source === 'string' && texture.source.startsWith('data:image/png;base64,') && texture.source.length < 2_000_000, 'Expected bounded embedded PNG');
    const bytes = Buffer.from(texture.source.slice(22), 'base64');
    check(bytes.length >= 33 && bytes.readUInt32BE(16) <= 256 && bytes.readUInt32BE(20) <= 4096, 'Texture dimensions exceed character limits');
    const png = decodePNG(bytes), width = texture.uv_width, height = texture.uv_height;
    check(width === png.width && Number.isInteger(height) && height > 0 && png.height % height === 0, 'Unsupported character texture layout');
    const frames = png.height / height;
    check(frames <= 128, 'Too many texture frames');
    if (frames === 1) return {bytes, sourceHash: hash(bytes)};
    const fps = texture.fps;
    check(Number.isInteger(fps) && fps > 0 && fps <= 20 && Number.isInteger(frames * 20 / fps), 'Texture loop must fit whole 20 Hz ticks');
    const count = frames * 20 / fps, frameBytes = width * height * 4;
    check(count <= 256, 'Texture loop exceeds 256 ticks');
    const pixels = new Uint8Array(frameBytes * count);
    for (let tick = 0; tick < count; tick++) {
        const position = tick * fps / 20, a = Math.floor(position), b = (a + 1) % frames;
        const mix = texture.frame_interpolate ? position - a : 0;
        for (let n = 0; n < frameBytes; n++) pixels[tick*frameBytes+n] = Math.round(png.data[a*frameBytes+n]*(1-mix) + png.data[b*frameBytes+n]*mix);
    }
    return {bytes: encodePNG(width, height * count, pixels), sourceHash: hash(bytes), animation: {animation: {width, height, frametime: 1, interpolate: !!texture.frame_interpolate}}};
}

/** Export only supported features; authored input remains byte-for-byte retained. */
export function exportCharacter(sourceBytes, {id = 'wizard', modelDataBase = 730000} = {}) {
    check(sourceBytes.length <= 2_000_000, 'Character source exceeds 2 MB');
    check(/^[a-z][a-z0-9_]{0,47}$/.test(id), 'Invalid character id');
    check(Number.isInteger(modelDataBase) && modelDataBase > 0 && modelDataBase < 16_000_000, 'Invalid model data base');
    const source = JSON.parse(sourceBytes);
    check(source.meta?.model_format === 'free', 'Expected Blockbench free format');
    check(source.elements?.length > 0 && source.elements.length <= 128 && source.groups?.length <= 64 && source.textures?.length <= 32, 'Character exceeds element/group/texture limits');
    check(source.animations?.length > 0 && source.animations.length <= 20, 'Expected 1..20 animations');
    const files = new Map(), put = (path, value) => files.set(path, Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value)));
    const namespace = 'forge_characters', base = `assets/${namespace}`;
    put('resources/pack.mcmeta', {pack: {pack_format: 22, description: `content-forge character laboratory: ${id}`}});
    const textures = source.textures.map((texture, index) => {
        check(['default','emissive','additive'].includes(texture.render_mode), `Unsupported material ${texture.render_mode}`);
        const exported = textureBytes(texture), path = `${base}/textures/character/${id}/${index}.png`;
        put(`resources/${path}`, exported.bytes);
        if (exported.animation) put(`resources/${path}.mcmeta`, exported.animation);
        return {resource: `${namespace}:character/${id}/${index}`, mode: texture.render_mode, sourceSha256: exported.sourceHash};
    });
    const groups = new Map(source.groups.map(g => [g.uuid, g])), elements = new Map(source.elements.map(e => [e.uuid,e]));
    check(groups.size === source.groups.length && elements.size === source.elements.length, 'Duplicate source UUID');
    const parents = new Map(), visited = new Set();
    function hierarchy(nodes, parent, depth) {
        check(Array.isArray(nodes) && depth <= 32, 'Invalid or deeply nested hierarchy');
        for (const node of nodes) {
            const uuid = typeof node === 'string' ? node : node.uuid;
            check(!visited.has(uuid) && (groups.has(uuid) || elements.has(uuid)), 'Duplicate or missing hierarchy node');
            visited.add(uuid); parents.set(uuid, parent);
            if (typeof node !== 'string') hierarchy(node.children, uuid, depth + 1);
        }
    }
    hierarchy(source.outliner, null, 0);
    check(visited.size === groups.size + elements.size, 'Unparented source node');
    for (const group of groups.values()) {
        vector(group.origin, 'group origin'); vector(group.rotation || zero, 'group rotation');
        check(group.export !== false && group.visibility !== false && !group.reset && !group.mirror_uv && !group.scale, 'Unsupported group feature');
    }
    const parts = [], overrides = [];
    for (const element of elements.values()) {
        check(element.type === 'cube' && element.export !== false && element.visibility !== false && !element.rescale && !element.stretch && !element.box_uv, 'Unsupported cube feature');
        vector(element.from, 'cube from'); vector(element.to, 'cube to'); vector(element.origin, 'cube origin'); vector(element.rotation || zero, 'cube rotation');
        const inflate = element.inflate || 0;
        check(Number.isFinite(inflate) && Math.abs(inflate) <= 16, 'Invalid cube inflation');
        const size = element.to.map((n,i) => n - element.from[i] + 2*inflate);
        check(size.every(n => n >= 0), 'Negative cube size');
        const faces = {}, materials = new Set();
        for (const [direction,face] of Object.entries(element.faces)) {
            check(['north','south','east','west','up','down'].includes(direction), 'Unsupported face');
            if (face.texture === null) continue;
            const texture = textures[face.texture];
            check(texture && Array.isArray(face.uv) && face.uv.length === 4 && face.uv.every(Number.isFinite), 'Invalid face texture/UV');
            check(!face.rotation || [90,180,270].includes(face.rotation), 'Unsupported UV rotation');
            materials.add(texture.mode);
            const original = source.textures[face.texture];
            faces[direction] = {texture: `#${face.texture}`, uv: face.uv.map((v,i) => v * 16 / (i%2 ? original.uv_height : original.uv_width)), ...(face.rotation ? {rotation: face.rotation} : {})};
        }
        check(materials.size === 1, 'Each exported cube must use one material mode');
        const index = parts.length, model = `${namespace}:character/${id}/${index}`;
        put(`resources/${base}/models/character/${id}/${index}.json`, {
            textures: Object.fromEntries(textures.map((t,i) => [i,t.resource])),
            // Minosoft item features center X/Z; explicit fixed Y translation centers Y.
            display: {fixed: {translation: [0,-8,0]}},
            elements: [{from: [0,0,0], to: [16,16,16], faces}],
        });
        const part = {name: element.name, customModelData: modelDataBase + index, material: [...materials][0]};
        parts.push(part); overrides.push({predicate: {custom_model_data: part.customModelData}, model});
    }
    put(`resources/${base}/models/character/paper_base.json`, {parent: 'minecraft:item/generated', textures: {layer0: 'minecraft:item/paper'}});
    put('resources/assets/minecraft/models/item/paper.json', {parent: 'minecraft:item/generated', textures: {layer0: 'minecraft:item/paper'}, overrides: [...overrides, {predicate: {custom_model_data: modelDataBase + parts.length}, model: `${namespace}:character/paper_base`}]});

    function channels(animation) {
        const result = new Map();
        check(animation.loop === 'loop' && !animation.anim_time_update && !animation.blend_weight && !animation.start_delay && !animation.loop_delay, 'Unsupported animation timing');
        for (const [uuid, animator] of Object.entries(animation.animators)) {
            check(groups.has(uuid) && animator.type === 'bone' && !animator.rotation_global && !animator.quaternion_interpolation, 'Unsupported animator');
            const byChannel = new Map();
            check((animator.keyframes?.length || 0) <= 512, 'Too many keyframes');
            for (const key of animator.keyframes || []) {
                check(['position','rotation','scale'].includes(key.channel) && key.interpolation === 'linear' && key.data_points.length === 1 && Number.isFinite(key.time) && key.time >= 0 && key.time <= animation.length, 'Unsupported keyframe');
                const entries = byChannel.get(key.channel) || [];
                check(!entries.some(k => k.time === key.time), 'Duplicate channel timestamp');
                entries.push({time: key.time, value: ['x','y','z'].map(axis => expression(key.data_points[0][axis]))});
                byChannel.set(key.channel, entries);
            }
            for (const entries of byChannel.values()) entries.sort((a,b) => a.time-b.time);
            result.set(uuid, byChannel);
        }
        return result;
    }
    function sample(entries, time, fallback) {
        if (!entries?.length) return fallback;
        const right = entries.find(k => k.time >= time) || entries.at(-1), left = entries.findLast(k => k.time <= time) || entries[0];
        const mix = left.time === right.time ? 0 : (time-left.time)/(right.time-left.time);
        return left.value.map((f,i) => f(time)*(1-mix)+right.value[i](time)*mix);
    }
    const clips = {};
    let totalFrames = 0;
    for (const animation of source.animations) {
        check(/^[a-z][a-z0-9_]{0,47}$/.test(animation.name) && !Object.hasOwn(clips, animation.name), 'Invalid/duplicate clip name');
        check(Number.isFinite(animation.length) && animation.length > 0 && animation.length <= 10 && Math.abs(animation.length*20 - Math.round(animation.length*20)) < 1e-6, 'Clip must fit 20 Hz ticks and last at most 10 seconds');
        const count = Math.round(animation.length*20); totalFrames += count;
        check(totalFrames <= 1200, 'Total animation frames exceed 1200');
        const byBone = channels(animation), frames = [];
        for (let tick = 0; tick < count; tick++) {
            const time = tick/20, cache = new Map();
            function bone(uuid) {
                if (!uuid) return identity();
                if (cache.has(uuid)) return cache.get(uuid);
                const g = groups.get(uuid), parent = parents.get(uuid), origin = parent ? groups.get(parent).origin : zero, ch = byBone.get(uuid);
                const position = sample(ch?.get('position'),time,zero), rotate = sample(ch?.get('rotation'),time,zero), scale = sample(ch?.get('scale'),time,[1,1,1]);
                const local = multiply(multiply(translation(g.origin.map((v,i) => v-origin[i]+position[i])), rotation((g.rotation || zero).map((v,i) => v+rotate[i]))), scaling(scale));
                const matrix = multiply(bone(parent),local); cache.set(uuid,matrix); return matrix;
            }
            frames.push([...elements.values()].map(element => {
                const parent = parents.get(element.uuid), parentOrigin = parent ? groups.get(parent).origin : zero;
                const center = element.from.map((v,i) => (v+element.to[i])/2-element.origin[i]);
                const size = element.to.map((v,i) => (v-element.from[i]+2*(element.inflate || 0))/16);
                let matrix = multiply(bone(parent),translation(element.origin.map((v,i) => v-parentOrigin[i])));
                matrix = multiply(multiply(matrix,rotation(element.rotation || zero)),translation(center));
                // Bone translations are pixels, unit item geometry is blocks.
                matrix[3] /= 16; matrix[7] /= 16; matrix[11] /= 16;
                matrix = multiply(matrix,scaling(size));
                check(matrix.every(Number.isFinite), 'Non-finite sampled transform');
                return matrix.map(n => Math.round(n*1e7)/1e7);
            }));
        }
        clips[animation.name] = {frames};
    }
    const catalog = {schema: 1, id, sourceSha256: hash(sourceBytes), tickRate: 20, parts, clips};
    put(`server/${id}.json`, catalog);
    put('source.bbmodel', Buffer.from(sourceBytes));
    put('export-report.json', {schema: 1, id, sourceSha256: catalog.sourceSha256, target: 'Minosoft / Minecraft 1.20.4 item_display', parts: parts.length, clips: Object.keys(clips), textures,
        fidelity: ['ZYX hierarchy, pivots, inflation and cube rotations sampled at 20 Hz', 'Molang sin/cos use degrees; unsupported expressions fail export', 'Emissive and additive parts use full-bright display lighting', 'Additive blending requires Minosoft character material support', 'Texture flipbooks resampled at 20 Hz; interpolation retained', 'No AI or collision; temporary server-owned display rig'],
        files: [...files].map(([path,bytes]) => ({path,sha256: hash(bytes)}))});
    return files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [source, output, id = 'wizard', modelDataBase = '730000'] = process.argv.slice(2);
    check(source && output && process.argv.length <= 6, 'Usage: node producers/blockbench/character-export.mjs SOURCE.bbmodel OUTPUT [ID] [MODEL_DATA_BASE]');
    const destination = resolve(output);
    check(!existsSync(destination), 'Export destination already exists; choose a new immutable output');
    const files = exportCharacter(readFileSync(source), {id, modelDataBase: Number(modelDataBase)});
    mkdirSync(dirname(destination), {recursive:true});
    const temporary = mkdtempSync(join(dirname(destination), '.character-export-'));
    try {
        for (const [path, bytes] of files) { const target = join(temporary,path); mkdirSync(dirname(target),{recursive:true}); writeFileSync(target,bytes); }
        renameSync(temporary,destination);
    } finally { rmSync(temporary,{recursive:true,force:true}); }
    console.log(`Exported ${id}: ${files.size} files to ${destination}`);
}
