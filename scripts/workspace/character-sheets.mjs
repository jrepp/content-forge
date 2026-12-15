// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createServer} from 'node:http';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, extname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG, encodeAPNG} from '../../producers/raster/png.mjs';
import {containedPath, sha256} from '../asset-files.mjs';
import {repoRoot} from '../config.mjs';
import {selectContentPack} from '../content-packs.mjs';
import {launchChrome, until} from './chrome.mjs';
import {readEditorBuild} from './editor-build.mjs';
import {label} from '../review/block-sheet.mjs';
import {keyPlan,motionCues} from '../review/animation-keys.mjs';
import {character} from './native-render.mjs';

const FRAME_SIZE = 240;
const SAMPLE_COUNT = 8;
const SOURCE_LIMIT = 8 * 1024 * 1024;
const RENDERER = new URL('./animation-render.js', import.meta.url);
const VIEWS = ['Front', 'Front right', 'Right', 'Rear right', 'Rear', 'Rear left', 'Left', 'Front left'];
const MIME = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
    '.png':'image/png', '.svg':'image/svg+xml', '.woff':'font/woff', '.woff2':'font/woff2'};

function editorServer(editor) {
    const files = new Set(editor.manifest.files.map(entry => entry.path));
    return createServer((request, response) => {
        try {
            const name = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1);
            if (!files.has(name)) throw new Error('Unavailable editor asset');
            response.setHeader('Content-Type', MIME[extname(name)] ?? 'application/octet-stream');
            response.end(readFileSync(containedPath(editor.path, name)));
        } catch {
            response.writeHead(404);
            response.end();
        }
    });
}

function sourceBounds(model) {
    const cubes = model.elements?.filter(element => element.type === 'cube' && element.export !== false) ?? [];
    const low = [0, 1, 2].map(axis => Math.min(...cubes.map(cube => cube.from[axis])));
    const high = [0, 1, 2].map(axis => Math.max(...cubes.map(cube => cube.to[axis])));
    const center = high.map((edge, axis) => (edge + low[axis]) / 2);
    const span = Math.max(...high.map((edge, axis) => edge - low[axis]));
    if (!(span > 0 && span <= 1024) || !center.every(Number.isFinite)) throw new Error('Invalid cube bounds');
    return {center, span};
}

function cameraFor(bounds, frontZ, degrees, action = false) {
    const {center, span} = bounds;
    const yaw = degrees * Math.PI / 180;
    const target = action ? [center[0], center[1] - span * .15, center[2]] : center;
    const distance = span * (action ? 2.45 : 1.9);
    const offset = [-frontZ * distance * Math.sin(yaw), span * .28, frontZ * distance * Math.cos(yaw)];
    return {projection:'perspective', target, position:target.map((coordinate, axis) => coordinate + offset[axis]), focal_length:35};
}

export function sampleTimes(animation, paired) {
    // Minosoft samples [0, duration) even for one-shot clips. Keep the endpoint
    // in standalone core studies where there is no exported client view.
    const intervals = paired || animation.loop === 'loop' ? SAMPLE_COUNT : SAMPLE_COUNT - 1;
    return Array.from({length:SAMPLE_COUNT}, (_, frame) => frame / intervals * animation.length);
}

async function frame(page, uuid, time, camera, size=FRAME_SIZE) {
    const image = await page.evaluate(`(() => {
        ${camera ? `MediaPreview.loadAnglePreset(${JSON.stringify(camera)}); MediaPreview.controls.update();` : ''}
        return ForgeAnimationRender.frame(${JSON.stringify(uuid)}, ${time});
    })()`);
    if (typeof image !== 'string' || !image.startsWith('data:image/png;base64,'))
        throw new Error('Blockbench did not return a PNG');
    const png = Buffer.from(image.slice('data:image/png;base64,'.length), 'base64');
    const decoded = decodePNG(png);
    if (decoded.width !== size || decoded.height !== size ||
        !decoded.data.some((value, index) => index % 4 === 3 && value > 0))
        throw new Error('Blockbench returned an empty frame or changed frame dimensions');
    return decoded.data;
}

function sheet(title, subtitle, frames, captions) {
    const margin = 20, gap = 10, columns = 4, masthead = 86;
    const cellHeight = FRAME_SIZE + 36;
    const width = columns * FRAME_SIZE + (columns - 1) * gap + 2 * margin;
    const height = masthead + Math.ceil(frames.length / columns) * (cellHeight + gap) + margin - gap;
    const data = new Uint8Array(width * height * 4);
    const page = [18, 20, 24, 255];
    for (let index = 0; index < data.length; index += 4) data.set(page, index);
    label(data, width, width / 2, 18, title.slice(0, 52), 3, [223, 202, 169, 255]);
    label(data, width, width / 2, 52, subtitle, 2, [169, 175, 172, 255]);
    for (const [index, pixels] of frames.entries()) {
        const x = margin + index % columns * (FRAME_SIZE + gap);
        const y = masthead + Math.floor(index / columns) * (cellHeight + gap);
        for (let j = 0; j < cellHeight; j++) {
            for (let i = 0; i < FRAME_SIZE; i++) {
                const target = ((y + j) * width + x + i) * 4;
                const offset = (j * FRAME_SIZE + i) * 4;
                const isImage = j < FRAME_SIZE;
                const border = i === 0 || i === FRAME_SIZE - 1 || j === 0 || j === FRAME_SIZE || j === cellHeight - 1;
                const background = border ? [61, 60, 56] : isImage ? [36, 39, 45] : [26, 29, 32];
                const alpha = isImage ? pixels[offset + 3] / 255 : 0;
                for (let c = 0; c < 3; c++)
                    data[target + c] = isImage ? Math.round(pixels[offset + c] * alpha + background[c] * (1 - alpha)) : background[c];
                data[target + 3] = 255;
            }
        }
        label(data, width, x + FRAME_SIZE / 2, y + FRAME_SIZE + 11, captions[index], 2, [211, 216, 213, 255]);
    }
    return encodePNG(width, height, data);
}

export async function renderCharacterSheets(packId, id, directory, draft, {playback=false}={}) {
    const pack = draft ? {kind:'draft'} : selectContentPack({repoRoot}, packId);
    const {source, front} = draft ?? character(pack, id);
    if (source.length > SOURCE_LIMIT) throw new Error('Character source exceeds 8 MiB');
    const model = JSON.parse(source);
    const animations = model.animations;
    if (!Array.isArray(animations) || !animations.length || animations.length > 32 ||
        animations.some(animation => !Number.isFinite(animation.length) || animation.length <= 0 || animation.length > 60))
        throw new Error('Expected 1–32 positive-length animations of at most 60 seconds each');
    let plan,keyIssue;
    try{plan=keyPlan(animations);}catch(error){keyIssue=error.message;}
    const bounds = sourceBounds(model);
    const frontZ = front === 180 ? 1 : -1;
    const output = resolve(directory);
    if (existsSync(output)) throw new Error('Character sheets output already exists: ' + output);
    const editor = readEditorBuild();
    const server = editorServer(editor);
    mkdirSync(dirname(output), {recursive:true});
    const staging = mkdtempSync(join(dirname(output), '.blockbench-'));
    const profile = mkdtempSync(join(tmpdir(), 'forge-character-sheets-'));
    let chrome;
    try {
        await new Promise((ready, reject) => {
            server.on('error', reject);
            server.listen(0, '127.0.0.1', ready);
        });
        const url = `http://127.0.0.1:${server.address().port}/index.html`;
        chrome = await launchChrome(profile, url);
        const page = await chrome.page(target => target.url === url);
        await until(() => page.evaluate('!!window.AutomationRuntime && !!window.Blockbench?.setup_successful && !!window.MediaPreview'),
            'pinned Blockbench renderer');
        const observed = await page.evaluate(`(async () => {
            if (Project) throw new Error('Expected an isolated empty Blockbench editor');
            window.characterSheetCall = async (method, params = {}) => {
                const response = await AutomationRuntime.send({protocol_version:1,id:crypto.randomUUID(),method,params});
                if (!response.ok || response.result?.ok === false || ['error','unavailable','too_large'].includes(response.result?.status))
                    throw new Error(method + ': ' + JSON.stringify(response.error || response.result));
                return response.result;
            };
            const loaded = await window.characterSheetCall('load_project', {codec:'project',name:${JSON.stringify(id)},content:${JSON.stringify(source.toString('utf8'))}});
            if (!loaded.uuid || loaded.uuid !== Project?.uuid) throw new Error('Unexpected Blockbench project identity');
            window.characterSheetProject = Project;
            return window.characterSheetCall('observe_project');
        })()`);
        if (!observed.revision) throw new Error('Could not observe the project revision');
        await until(() => page.evaluate('Texture.all.every(texture => texture.img?.complete && texture.img?.naturalWidth && !texture.error)'),
            'Blockbench embedded textures');
        const renderer = readFileSync(RENDERER);
        await page.evaluate(renderer.toString() + ';true');
        const standardCamera = cameraFor(bounds, frontZ, 28);
        const environment = await page.evaluate(`ForgeAnimationRender.setup(${JSON.stringify({
            width:FRAME_SIZE, height:FRAME_SIZE, camera:standardCamera,
        })})`);
        const actual = new Map(environment.animations.map(animation => [animation.uuid, animation]));
        if (actual.size !== animations.length || animations.some(animation => {
            const a = actual.get(animation.uuid);
            return !a || a.name !== animation.name || a.length !== animation.length;
        })) throw new Error('Blockbench loaded different animation identities or lengths');
        const idle = environment.animations.find(animation => /(?:^|\.)idle$/.test(animation.name)) ?? environment.animations[0];
        // Entering Animate mode and selecting clips initializes empty animators.
        // Compare revisions in the same preview state with the same selection.
        const previewRevision = await page.evaluate(`(async () => {
            Animation.all.forEach(animation => animation.select());
            Animation.all.find(animation => animation.uuid === ${JSON.stringify(idle.uuid)}).select();
            return (await window.characterSheetCall('observe_project')).revision;
        })()`);

        const clips = [];
        const title = id.replaceAll('_', ' ');
        for (const [index, animation] of environment.animations.entries()) {
            const action = /(?:^|\.)(?:death|attack|cast|flare)$/.test(animation.name);
            let camera = action ? cameraFor(bounds, frontZ, 28, true) : standardCamera;
            // The rising blade clears the crown. Frame the full arc from the open side.
            if (animation.name.endsWith('.slash')) {
                const {center,span}=bounds;
                const target=[center[0],center[1]+span*.17,center[2]+frontZ*span*.31];
                camera={projection:'perspective',target,position:[target[0]-frontZ*span*.45,
                    target[1]+span*.28,target[2]+frontZ*span*2.33],focal_length:35};
            }
            const times = sampleTimes(animation, pack.kind==='mod');
            const frames = [];
            for (const [i, time] of times.entries())
                frames.push(await frame(page, animation.uuid, time, i === 0 ? camera : undefined));
            const shortName = animation.name.startsWith(`animation.${id}.`) ? animation.name.slice(id.length + 11) : animation.name;
            const png = sheet(`${title} / ${shortName.replaceAll('_', ' ')}`, 'BLOCKBENCH ANIMATION STUDY',
                frames, times.map(time => time.toFixed(3) + ' S'));
            const filename = `clip-${String(index + 1).padStart(2, '0')}-${shortName.replace(/[^a-z0-9_-]/gi, '-')}.png`;
            writeFileSync(join(staging, filename), png);
            const sourceClip=animations.find(a=>a.uuid===animation.uuid);
            const cues=motionCues(sourceClip,frames);
            const clip={name:animation.name,length:animation.length,loop:animation.loop,sheet:filename,sha256:sha256(png),times,camera,cues};
            if(plan){
                const keyTimes=plan.get(animation.name),poses=[];
                for(const t of keyTimes){
                    const i=times.indexOf(t);
                    poses.push(i<0?await frame(page,animation.uuid,t):frames[i]);
                }
                const bytes=sheet(title+' / '+shortName,'BLOCKBENCH KEY POSES',poses,keyTimes.map(t=>t.toFixed(3)+' S'));
                const file='keys-'+(index+1)+'.png';
                writeFileSync(join(staging,file),bytes);
                clip.keys={sheet:file,sha256:sha256(bytes),times:keyTimes};
            }else clip.keyIssue=keyIssue;
            clips.push(clip);
        }

        const frames = [], views = [];
        for (const [index, name] of VIEWS.entries()) {
            const angle = index * 45;
            const camera = cameraFor(bounds, frontZ, angle);
            frames.push(await frame(page, idle.uuid, 0, camera));
            views.push({name, angle, camera});
        }
        const png = sheet(`${title} / TURNAROUND`, 'BLOCKBENCH STUDIO / POSE AT 0.000 S', frames, VIEWS);
        writeFileSync(join(staging, 'turnaround.png'), png);
        if (playback) {
            const fps=15, size=448;
            for (const [index,a] of environment.animations.entries()) {
                if (a.uuid===idle.uuid) continue;
                const count=Math.round(a.length*fps);
                if (count<1 || count>128) throw Error('Playback requires clips of 1–128 ticks');
                const clip=clips[index], camera=clip.camera;
                const options={width:size,height:size,camera};
                await page.evaluate('ForgeAnimationRender.setup('+JSON.stringify(options)+')');
                const frames=[];
                for(let tick=0;tick<count;tick++)
                    frames.push(await frame(page,a.uuid,tick/fps,null,size));
                const data=encodeAPNG(size,size,frames,fps);
                const file=clip.sheet.replace('clip-', 'play-');
                writeFileSync(join(staging,file),data);
                clip.playback={file,sha256:sha256(data),fps,count,size};
            }
            // Revision includes the active clip. Restore the same idle pose as the turnaround.
            await frame(page,idle.uuid,0,standardCamera,size);
        }
        const completed = await page.evaluate(`(async () => {
            if (Project !== window.characterSheetProject) throw new Error('Active Blockbench project changed');
            return window.characterSheetCall('observe_project');
        })()`);
        if (completed.revision !== previewRevision) throw new Error('Source revision changed during preview');
        const manifest = {schema:1, pack:packId, id, sourceSha256:sha256(source), backend:'blockbench',
            editor:{build:editor.id, version:editor.manifest.version, commit:editor.manifest.baseCommit},
            rendererSha256:sha256(renderer), environment, frameSize:FRAME_SIZE, frontZ, clips,
            turnaround:{sheet:'turnaround.png', sha256:sha256(png), clip:idle.name, time:0, views},
            limitations:['Studio evidence from pinned Blockbench. Texture flipbooks use discrete editor frames.']};
        writeFileSync(join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
        if (existsSync(output)) throw new Error('Character sheets output already exists: ' + output);
        renameSync(staging, output);
        return manifest;
    } finally {
        if (chrome) await chrome.close();
        if (server.listening) await new Promise(ready => server.close(ready));
        rmSync(profile, {recursive:true, force:true});
        rmSync(staging, {recursive:true, force:true});
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [pack, id, output, ...extra] = process.argv.slice(2);
    const playback = extra[0]==='--playback';
    if(playback) extra.shift();
    if (!pack || !id || !output || extra.length)
        throw new Error('Usage: node scripts/workspace/character-sheets.mjs PACK CHARACTER OUTPUT_DIRECTORY [--playback]');
    const manifest = await renderCharacterSheets(pack, id, output, undefined, {playback});
    console.log(`Rendered ${manifest.clips.length} animation sheets and ${manifest.turnaround.views.length} turnaround views for ${pack}/${id}`);
}
