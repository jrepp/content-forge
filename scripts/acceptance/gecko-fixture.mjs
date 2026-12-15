// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Build a disposable Bedrock fixture using the pinned Blockbench browser build.
import {createServer} from 'node:http';
import {mkdtempSync, readFileSync, rmSync, mkdirSync, writeFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve, join, extname} from 'node:path';
import {readEditorBuild} from '../workspace/editor-build.mjs';
import {launchChrome, until} from '../workspace/chrome.mjs';
import {sha256} from '../asset-files.mjs';

const SCALE_CASES = [
    ['uniform_positive', [2,2,2], [1,1,1]], ['uniform_negative', [-2,-2,-2], [1,1,1]],
    ['nonuniform_positive', [1.5,.75,1.25], [1,1,1]], ['negative_x', [-1,1.2,.8], [1,1,1]],
    ['negative_y', [1,-1.2,.8], [1,1,1]], ['negative_z', [1,1.2,-.8], [1,1,1]],
    ['negative_xy', [-1,-1.2,.8], [1,1,1]], ['negative_xyz', [-1,-1.2,-.8], [1,1,1]],
    ['tiny_positive', [.0001,.0001,.001], [1,1,1]], ['zero_x', [0,1,1], [1,1,1]],
    ['zero_y', [1,0,1], [1,1,1]], ['zero_z', [1,1,0], [1,1,1]], ['zero_all', [0,0,0], [1,1,1]],
    ['double_reflection', [-1,1.2,.8], [-.75,1.5,.5]],
];

const [output, option, sourcePath, ...extra] = process.argv.slice(2);
const studio = option === '--source' && extra[0] === '--studio';
if (studio) extra.shift();
const wide = studio && extra[0] === '--wide';
if (wide) extra.shift();
const portraits = studio && extra[0] === '--portraits';
if (portraits) extra.shift();
if (!output || extra.length || (option === '--source' ? !sourcePath : sourcePath || (option && option !== '--ladder' && option !== '--cutout' && option !== '--rotation-ladder' && option !== '--scale-ladder'))) throw new Error('Usage: node scripts/acceptance/gecko-fixture.mjs OUTPUT_DIRECTORY [--source PROJECT.bbmodel [--studio [--wide] [--portraits]] | --ladder | --cutout | --rotation-ladder | --scale-ladder]');
const cutout = option === '--cutout';
const scaleLadder = option === '--scale-ladder';
const rotationLadder = option === '--rotation-ladder' || scaleLadder;
const ladder = option === '--ladder' || cutout || rotationLadder;
const original = sourcePath ? readFileSync(sourcePath) : null;
if (original && (original.length > 8 * 1024 * 1024 || !JSON.parse(original.toString('utf8')))) throw new Error('Invalid or oversized source');
if (existsSync(output)) throw new Error('Output directory already exists');
const editor = readEditorBuild();
const root = resolve(editor.path);
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.png':'image/png', '.svg':'image/svg', '.woff':'font/woff', '.woff2':'font/woff2'};
const server = createServer((req, res) => {
    try {
        const path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
        if (!path.startsWith(root + '/')) throw new Error('outside editor');
        res.setHeader('Content-Type', mime[extname(path)] || 'application/octet-stream');
        res.end(readFileSync(path));
    } catch { res.writeHead(404); res.end(); }
});
const profile = mkdtempSync(join(tmpdir(), 'forge-gecko-editor-'));
let chrome;
try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}/index.html`;
    chrome = await launchChrome(profile, url);
    const page = await chrome.page(p => p.url === url);
    await until(() => page.evaluate('!!window.AutomationRuntime && !!window.Blockbench?.setup_successful'), 'Blockbench automation');
    const generated = await page.evaluate(`(async () => {
        let n = 0;
        const send = async (method, params = {}) => {
            const r = await AutomationRuntime.send({protocol_version: 1, id: 'gecko-' + (++n), method, params});
            if (!r.ok || r.result?.ok === false || ['error','unavailable','too_large'].includes(r.result?.status)) throw Error(method + ': ' + JSON.stringify(r.error || r.result));
            return r.result;
        };
        const input = ${JSON.stringify(original?.toString('utf8') ?? null)};
        const ladder = ${JSON.stringify(ladder)};
        const cutout = ${JSON.stringify(cutout)};
        const rotationLadder = ${JSON.stringify(rotationLadder)};
        const scaleLadder = ${JSON.stringify(scaleLadder)};
        if (Project) throw Error('Expected an empty isolated editor');
        if (input) {
            const loaded = await send('load_project', {codec:'project', name:'candidate', content:input});
            if (!loaded.uuid || loaded.uuid !== Project?.uuid) throw Error('Unexpected project identity');
        }
        else await send('surface_action', {action:'start_screen.create_model', format:'bedrock'});
        if (Project.format.id !== 'bedrock') throw Error('Candidate must use the Bedrock entity format');
        const initialObservation = await send('observe_project');
        if (!initialObservation.revision) throw Error('Could not observe the active Bedrock project');
        if (!input) {
        const root = (await send('add_group', {name:'root', origin:[0,8,0]})).effects.created[0];
        const arm = (await send('add_group', {name:'arm', origin:[0,12,0], parent:root})).effects.created[0];
        const body = (await send('add_cube', {name:'body', from:ladder ? [-2,0,1] : [-2,0,-2], to:ladder ? [2,8,5] : [2,8,2], parent:root})).effects.created[0];
        const hand = (await send('add_cube', {name:'hand', from:[0,8,-1], to:[4,12,1], parent:arm})).effects.created[0];
        if (rotationLadder) {
            await send('set_node_transform', {uuid:root, origin:[0,8,0], rotation:[15,-25,35], snap:false});
            await send('set_node_transform', {uuid:arm, origin:[0,12,0], rotation:[-10,30,-20], snap:false});
            await send('set_node_transform', {uuid:body, origin:[1,2,-3], rotation:[22.5,-45,67.5], snap:false});
            await send('set_node_transform', {uuid:hand, origin:[-1,10,2], rotation:[-30,15,0], snap:false});
        }
        let textureOptions = {name:'fixture', width:16, height:16, color:'#b46038'};
        if (ladder) {
            // The cube's unfolded box-UV atlas has six non-overlapping 4x4 or
            // 4x8 regions. Colors identify the face and two corner marks make
            // rotations and flips observable without relying on font rendering.
            const canvas = document.createElement('canvas');
            canvas.width = 16; canvas.height = 16;
            const context = canvas.getContext('2d');
            context.fillStyle = '#202020'; context.fillRect(0, 0, 16, 16);
            for (const [x,y,w,h,color] of [
                [4,0,4,4,'#ff3030'], [8,0,4,4,'#30ff30'],
                [0,4,4,8,'#3030ff'], [4,4,4,8,'#ffcc00'],
                [8,4,4,8,'#ff30ff'], [12,4,4,8,'#00dddd'],
            ]) {
                context.fillStyle = color; context.fillRect(x,y,w,h);
                context.fillStyle = '#ffffff'; context.fillRect(x,y,1,1);
                context.fillStyle = '#000000'; context.fillRect(x+w-1,y+h-1,1,1);
                // Cut an aligned opening into each atlas face so both front
                // and rear surfaces contain transparent samples.
                if (cutout) context.clearRect(x+1, y+1, 2, 2);
            }
            textureOptions = {name:cutout ? 'fixture_cutout' : 'fixture_faces', data_url:canvas.toDataURL('image/png')};
        }
        const texture = (await send('add_texture', textureOptions)).effects.created[0];
        await send('set_face_texture', {uuid:body, texture});
        await send('set_face_texture', {uuid:hand, texture});
        await send('add_animation', {name:'animation.fixture.wave', length:2, loop:'loop'});
        for (const [bone,channel,time,value] of [
            [root,'rotation',0,[0,0,0]], [root,'rotation',1,[0,90,0]], [root,'rotation',2,[0,0,0]],
            [arm,'rotation',0,[0,0,0]], [arm,'rotation',1,[90,0,0]], [arm,'rotation',2,[0,0,0]],
            [arm,'position',0,[0,0,0]], [arm,'position',1,[0,2,0]], [arm,'position',2,[0,0,0]],
            [arm,'scale',0,[1,1,1]], [arm,'scale',1,[2,1,1]], [arm,'scale',2,[1,1,1]]
        ]) await send('set_keyframe', {bone,channel,time,value,interpolation:'linear'});
        await send('add_animation', {name:'animation.fixture.trigger', length:1, loop:'once'});
        await send('set_keyframe', {bone:arm, channel:'rotation', time:0, value:[0,0,0], interpolation:'linear'});
        await send('set_keyframe', {bone:arm, channel:'rotation', time:1, value:[0,0,60], interpolation:'linear'});
        if (scaleLadder) {
            // Independent clips keep cases selectable. Negative-scale clips
            // intentionally cross zero while interpolating from identity.
            for (const [name, rootScale, armScale] of ${JSON.stringify(SCALE_CASES)}) {
                await send('add_animation', {name:'animation.fixture.scale_' + name, length:2, loop:'once'});
                for (const [bone, value] of [[root,rootScale], [arm,armScale]]) {
                    for (const [time, scale] of [[0,[1,1,1]], [1,value], [2,[1,1,1]]])
                        await send('set_keyframe', {bone,channel:'scale',time,value:scale,interpolation:'linear'});
                }
            }
        }
        }
        const owned = Project;
        const {revision} = await send('observe_project');
        if (!revision || (input && revision !== initialObservation.revision)) throw Error('Revision changed during loading');
        const source = await send('export_model', {codec:'project', expected_revision: revision, max_bytes: 8388608});
        const geometry = await send('export_model', {codec:'format', expected_revision: revision, max_bytes: 8388608});
        const animations = AnimationCodec.codecs.bedrock.compileFile(Animation.all);
        if (!animations || !source.content || !geometry.content) throw Error('Incomplete exports');
        const animationText = typeof animations === 'string' ? animations : JSON.stringify(animations,null,2);
        const names = Animation.all.map(animation => animation.name);
        const exported = Object.keys(JSON.parse(animationText).animations || {});
        if (!names.length || new Set(names).size !== names.length || names.length !== exported.length || names.some(name => !exported.includes(name))) throw Error('Animation export omitted or duplicated a clip');
        if (Texture.all.length > 32) throw Error('At most 32 textures are supported');
        for (let i = 0; i < 300 && Texture.all.some(texture => !texture.img?.complete || !texture.img?.naturalWidth); i++) await new Promise(resolve => setTimeout(resolve, 100));
        if (Texture.all.some(texture => !texture.img?.complete || !texture.img?.naturalWidth || texture.error)) throw Error('Texture could not be loaded');
        const textures = [];
        for (const texture of Texture.all) textures.push(await send('export_texture', {uuid:texture.uuid, max_bytes:8388608}));
        if (Project !== owned || (await send('observe_project')).revision !== revision) throw Error('Project changed during export');
        return {revision,plugins:Plugins.all.filter(p=>p.installed).map(p=>[p.id,p.version]),source:source.content, geometry:geometry.content, animation:animationText, textures, version:Blockbench.version};
    })()`);
    const files = [['source.bbmodel',original ?? generated.source], ['fixture.geo.json',generated.geometry], ['fixture.animation.json',generated.animation]];
    for (const [, value] of files) JSON.parse(value.toString());
    if (scaleLadder) {
        const clips = JSON.parse(generated.animation).animations;
        for (const [name, rootScale, armScale] of SCALE_CASES) {
            const clip = clips[`animation.fixture.scale_${name}`];
            if (!clip || clip.animation_length !== 2) throw new Error(`Scale ladder clip missing: ${name}`);
            for (const [bone, expected] of [['root', rootScale], ['arm', armScale]]) {
                const frames = clip.bones?.[bone]?.scale;
                for (const [time, value] of [['0.0',[1,1,1]], ['1.0',expected], ['2.0',[1,1,1]]]) {
                    if (JSON.stringify(frames?.[time]) !== JSON.stringify(value)) throw new Error(`Scale ladder export differs: ${name} ${bone} ${time}`);
                }
            }
        }
    }
    if (studio) {
        await page.evaluate(readFileSync(new URL('../workspace/animation-render.js',import.meta.url),'utf8')+';true');
        const model = JSON.parse(original);
        const low = Math.min(...model.elements.map(e=>e.from[1])), high = Math.max(...model.elements.map(e=>e.to[1]));
        const h=high-low, y=(low+high)/2;
        if (!(h>0 && h<1024)) throw Error('Invalid studio bounds');
        const span=wide?Math.max(h,...model.elements.flatMap(c=>[0,2].map(axis=>2*Math.max(Math.abs(c.from[axis]),Math.abs(c.to[axis]))))):h;
        const camera={projection:'perspective',position:[span*.54,y+span*(wide ? .36 : .21),span*1.55],target:[0,y,0],focal_length:35};
        const env=await page.evaluate('ForgeAnimationRender.setup('+JSON.stringify({width:512,height:512,camera})+')');
        const idle=env.animations.find(a=>a.name.endsWith('.idle')) || env.animations[0];
        const image=await page.evaluate('ForgeAnimationRender.frame('+JSON.stringify(idle.uuid)+',0)');
        if(!image.startsWith('data:image/png;base64,'))throw Error('Invalid studio frame');
        files.push(['studio.png',Buffer.from(image.split(',')[1],'base64')]);
        if (portraits) {
            for (const [view, degrees] of Object.entries({front:0, quarter:28, profile:90, back:180})) {
                const angle=degrees*Math.PI/180;
                const lens={...camera, position:[h*4*Math.sin(angle),y+h*.25,h*4*Math.cos(angle)],focal_length:101};
                const settings={width:1280,height:1280,camera:lens};
                await page.evaluate('ForgeAnimationRender.setup('+JSON.stringify(settings)+')');
                const png=await page.evaluate('ForgeAnimationRender.frame('+JSON.stringify(idle.uuid)+',0)');
                if(!png.startsWith('data:image/png;base64,'))throw Error('Invalid portrait');
                files.push([view+'.png',Buffer.from(png.split(',')[1],'base64')],[view+'.json',JSON.stringify(settings)]);
            }
        }
        files.push(['studio.json',JSON.stringify({camera,environment:env,clip:idle.name,time:0},null,2)]);
    }
    const textures = generated.textures.map((texture, index) => {
        if (texture.encoding !== 'base64' || texture.mime !== 'image/png' || !Number.isSafeInteger(texture.width) || !Number.isSafeInteger(texture.height)) throw new Error('Invalid texture export');
        const bytes = Buffer.from(texture.content, 'base64');
        if (bytes.length > 8 * 1024 * 1024 || !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Invalid PNG export');
        return {path:`textures/texture-${String(index + 1).padStart(2,'0')}.png`, name:texture.name, width:texture.width, height:texture.height, bytes};
    });
    mkdirSync(output);
    for (const [name, value] of files) writeFileSync(join(output,name), value, {flag:'wx'});
    if (textures.length) mkdirSync(join(output,'textures'));
    for (const texture of textures) writeFileSync(join(output,texture.path), texture.bytes, {flag:'wx'});
    const manifest = {schema:1, revision:generated.revision, plugins:generated.plugins, generator:'scripts/acceptance/gecko-fixture.mjs', sourceMode:original ? 'project' : 'synthetic', fixtureKind:scaleLadder ? 'scale-ladder' : rotationLadder ? 'rotation-ladder' : cutout ? 'cutout' : ladder ? 'face-ladder' : 'standard', editorBuild:editor.id, editorVersion:generated.version, editorCommit:editor.manifest.baseCommit,
        textures:textures.map(({bytes, ...texture}) => texture),
        files:Object.fromEntries([...files.map(([name]) => name), ...textures.map(texture => texture.path)].map(name => [name,sha256(readFileSync(join(output,name)))]))};
    writeFileSync(join(output,'manifest.json'), JSON.stringify(manifest,null,2)+'\n', {flag:'wx'});
    console.log(JSON.stringify(manifest,null,2));
} finally {
    if (chrome) await chrome.close();
    await new Promise(resolve => server.close(resolve));
    rmSync(profile,{recursive:true,force:true});
}
