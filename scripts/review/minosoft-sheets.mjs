// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {isAbsolute, join} from 'node:path';
import {decodePNG, encodePNG, readPngSize} from '../../producers/raster/png.mjs';
import {keyPlan} from './animation-keys.mjs';
import {label} from './block-sheet.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const sheetColor = [17, 22, 30, 255];
const textColor = [219, 229, 238, 255];
const detailColor = [154, 174, 192, 255];
const inputNames = ['source.bbmodel', 'fixture.geo.json', 'fixture.animation.json'];
const normalizeYaw = yaw => ((yaw % 360) + 360) % 360;

function verified(bytes, expected, name) {
    if (digest(bytes) !== expected) throw new Error(`Hash mismatch for ${name}`);
    return bytes;
}

function loadCandidate(candidate, capture) {
    const manifestBytes = verified(readFileSync(join(candidate, 'manifest.json')),
        capture.candidateManifestSha256, 'candidate manifest');
    const manifest = JSON.parse(manifestBytes);
    const texture = manifest.textures?.[0]?.path;
    if (manifest.schema !== 1 || manifest.textures?.length !== 1 ||
        !/^textures\/texture-\d{2}\.png$/.test(texture)) {
        throw new Error('Expected a single-texture Minosoft candidate');
    }
    const names = [...inputNames, texture];
    if (Object.keys(capture.inputs ?? {}).length !== names.length ||
        Object.keys(manifest.files ?? {}).length !== names.length) {
        throw new Error('Unexpected Minosoft candidate inputs');
    }
    const files = new Map();
    for (const name of names) {
        const bytes = verified(readFileSync(join(candidate, name)), manifest.files[name], name);
        verified(bytes, capture.inputs[name], `captured ${name}`);
        files.set(name, bytes);
    }
    const animations=JSON.parse(files.get('fixture.animation.json')).animations;
    const plan=capture.views?.some?.(v=>v.authoredKey===true)?keyPlan(JSON.parse(files.get('source.bbmodel')).animations):null;
    return {animations,plan};
}

function loadViews(native, capture, animations, plan) {
    if (!animations || typeof animations !== 'object' || Array.isArray(animations) ||
        Object.keys(animations).length > 16 || !Array.isArray(capture.views) || capture.views.length > (plan?648:136) ||
        Object.keys(capture.images ?? {}).length !== capture.views.length) {
        throw new Error('Invalid Minosoft capture or clip list');
    }
    const neutral = [];
    const clips = new Map(Object.entries(animations).map(([name, animation]) => {
        const length = animation.animation_length;
        if (!Number.isFinite(length) || length <= 0) throw new Error(`Invalid animation length for ${name}`);
        return [name, {name, length, frames: [],keys:[]}];
    }));
    const seen = new Set();
    for (const view of capture.views) {
        const {image, clip, yawDegrees, seconds} = view;
        if (typeof image !== 'string' || !/^[a-z0-9][a-z0-9_-]*\.png$/i.test(image) ||
            seen.has(image) || !Number.isFinite(yawDegrees)) {
            throw new Error(`Invalid Minosoft frame: ${image}`);
        }
        seen.add(image);
        if(view.authoredKey!==undefined&&(typeof view.authoredKey!=='boolean'||clip===undefined&&view.authoredKey))throw Error('Invalid key pose');
        if (clip === undefined) {
            neutral.push({image, yawDegrees, label: `YAW ${yawDegrees}`});
            continue;
        }
        const animation = clips.get(clip);
        if (!animation || !Number.isFinite(seconds) || seconds < 0 || seconds > animation.length + 1e-5) {
            throw new Error(`Unexpected Minosoft clip sample: ${image}`);
        }
        (view.authoredKey?animation.keys:animation.frames).push({image, seconds, yawDegrees, label: `${seconds.toFixed(3)} S`});
    }

    if (![4, 8].includes(neutral.length) ||
        new Set(neutral.map(view => normalizeYaw(view.yawDegrees))).size !== neutral.length) {
        throw new Error('Expected four or eight distinct Minosoft turnaround yaws');
    }
    for (const {name, frames,keys} of clips.values()) {
        if(plan){
            const expected=plan.get(name);
            keys.sort((a,b)=>a.seconds-b.seconds);
            if(expected?.length!==keys.length||keys.some((v,i)=>Math.abs(v.seconds-expected[i])>1e-5||v.yawDegrees!==frames[0]?.yawDegrees))
                throw Error('Missing or mismatched Minosoft key poses for '+name);
        }
        frames.sort((a, b) => a.seconds - b.seconds);
        if (![4, 8].includes(frames.length) || new Set(frames.map(view => view.seconds)).size !== frames.length) {
            throw new Error(`Expected four or eight distinct Minosoft samples for ${name}`);
        }
    }

    const frontYaw = clips.values().next().value?.frames[0].yawDegrees ?? 0;
    neutral.sort((a, b) => normalizeYaw(a.yawDegrees - frontYaw) - normalizeYaw(b.yawDegrees - frontYaw));

    // Verify all frames before creating public sheet artifacts.
    const frames = new Map();
    let imageSize;
    for (const image of seen) {
        const bytes = verified(readFileSync(join(native, image)), capture.images[image], image);
        const {width, height} = readPngSize(bytes);
        if (width < 1 || height < 1 || width > 512 || height > 512 ||
            (imageSize && (width !== imageSize.width || height !== imageSize.height))) {
            throw new Error(`Unexpected Minosoft image size for ${image}`);
        }
        imageSize = {width, height};
        frames.set(image, decodePNG(bytes));
    }
    return {neutral, clips, frames, imageSize};
}

// Use one translation across a clip so root motion and relative scale remain intact.
// The native camera also includes the horizontal death pose in its bounds.
function sheetOffset(views,frames,{width,height}){
    let min=width,max=-1;
    for(const view of views){
        const {data}=frames.get(view.image);
        const pixels=new Uint32Array(data.buffer,data.byteOffset,width*height);
        for(let i=0;i<pixels.length;i++)if(pixels[i]!==pixels[0]){
            const x=i%width;
            min=Math.min(min,x);max=Math.max(max,x);
        }
    }
    return max<0?0:Math.round((width-1-min-max)/2);
}

function contactSheet(title, views, frames, imageSize) {
    const shift=sheetOffset(views,frames,imageSize);
    const columns = 4, gap = 12, headerHeight = 40;
    const {width: imageWidth, height: imageHeight} = imageSize;
    const panelWidth = Math.max(96, imageWidth);
    const panelHeight = imageHeight + 28;
    const width = columns * panelWidth + (columns + 1) * gap;
    const height = headerHeight + Math.ceil(views.length / columns) * (panelHeight + gap);
    const pixels = new Uint8Array(width * height * 4);
    for (let offset = 0; offset < pixels.length; offset += 4) pixels.set(sheetColor, offset);

    const maxTitle = Math.floor((width - 2 * gap) / 12);
    label(pixels, width, Math.floor(width / 2), 14, title.slice(0, maxTitle), 2, textColor);
    for (const [index, view] of views.entries()) {
        const x = gap + (index % columns) * (panelWidth + gap);
        const y = headerHeight + Math.floor(index / columns) * (panelHeight + gap);
        const inset = Math.floor((panelWidth - imageWidth) / 2);
        const {data} = frames.get(view.image);
        for (let row = 0; row < imageHeight; row++) {
            const offset = row * imageWidth * 4;
            const dest=((y+row)*width+x+inset)*4;
            for(let pad=0;pad<Math.abs(shift);pad++){
                const column=shift>0?pad:imageWidth-1-pad;
                pixels.set(data.subarray(0,4),dest+column*4);
            }
            pixels.set(data.subarray(offset+Math.max(0,-shift)*4,offset+(imageWidth+Math.min(0,shift))*4),dest+Math.max(0,shift)*4);
        }
        label(pixels, width, x + Math.floor(panelWidth / 2), y + imageHeight + 10,
            view.label.slice(0, Math.floor(panelWidth / 6)), 1, detailColor);
    }
    return encodePNG(width, height, pixels);
}

/** Compose PNG sheets from a verified, isolated Minosoft skeletal render. */
export function composeNative({pack, id, candidate, native, output}) {
    if (![candidate, native, output].every(path => typeof path === 'string' && isAbsolute(path))) {
        throw new Error('Minosoft candidate, native capture and sheet paths must be absolute');
    }
    const captureBytes = readFileSync(join(native, 'manifest.json'));
    const capture = JSON.parse(captureBytes);
    if (capture.schema !== 1 || typeof capture.renderer !== 'string' || !capture.renderer) {
        throw new Error('Invalid Minosoft capture manifest');
    }
    const {animations,plan} = loadCandidate(candidate, capture);
    const {neutral, clips, frames, imageSize} = loadViews(native, capture, animations,plan);
    mkdirSync(output);
    const save = (sheet, title, views) => {
        const bytes = contactSheet(title, views, frames, imageSize);
        writeFileSync(join(output, sheet), bytes);
        return {sheet, sha256: digest(bytes)};
    };

    const turnaround = {
        ...save('turnaround.png', `${id} / TURNAROUND`, neutral),
        yaws: neutral.map(view => view.yawDegrees),
    };
    const clipSheets = [];
    for (const {name, length, frames: views,keys} of clips.values()) {
        const title = name.replace(`animation.${id}.`, '').replaceAll('_', ' ');
        const sheet = save(`clip-${clipSheets.length + 1}.png`, `${id} / ${title}`, views);
        const samples = views.map(({seconds, yawDegrees}) => ({seconds, yawDegrees}));
        const clip={name,length,...sheet,samples};
        if(keys.length)clip.keys={...save('keys-'+(clipSheets.length+1)+'.png',id+' / '+title+' / KEYS',keys),times:keys.map(v=>v.seconds)};
        clipSheets.push(clip);
    }
    const result = {
        schema: 1, pack, id, backend: 'minosoft', sourceSha256: capture.inputs['source.bbmodel'],
        inputs: capture.inputs, renderer: capture.renderer,
        candidateManifestSha256: capture.candidateManifestSha256, nativeManifestSha256: digest(captureBytes),
        clips: clipSheets, turnaround,
    };
    for (const key of ['openGlVersion', 'scope', 'camera', 'notAssessed']) {
        if (capture[key] !== undefined) result[key] = capture[key];
    }
    writeFileSync(join(output, 'manifest.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
}
