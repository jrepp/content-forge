// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256} from '../../scripts/asset-files.mjs';
import {loadConfig} from '../../scripts/config.mjs';
import {decodePNG} from '../raster/png.mjs';
import {cdpEval} from './cdp.mjs';

// Serialized into a dedicated desktop renderer. Never adopt or close a pre-existing tab.
async function roundTrip(name, content, maxBytes) {
    const runtime = window.AutomationRuntime;
    if (!runtime?.send || !window.Codecs?.java_block?.compile || !window.Codecs?.project?.load) {
        throw Error('Launch an isolated Blockbench editor with BLOCKBENCH_AUTOMATION=1 and both project and java_block codecs');
    }
    let owned = null;
    async function send(method, params = {}) {
        for (let retry = 0; retry < 50; retry++) {
            if (owned ? Project !== owned : Project) throw Error('Use a dedicated editor with no open project. Active project changed or occupied');
            const response = await runtime.send({protocol_version:1, id:crypto.randomUUID(), method, params});
            if (response.error?.code === 'rate_limited') {
                await new Promise(resolve => setTimeout(resolve, 1100));
                continue;
            }
            const {result, error} = response;
            if (!response.ok || !result || result.ok === false || ['error','unavailable','too_large','stale'].includes(result.status)) {
                throw Error(method + ': ' + JSON.stringify(error || result));
            }
            return result;
        }
        throw Error(method + ': editor rate limit persisted, check for another client');
    }
    const loaded = await send('load_project', {codec:'project', name, content});
    if (!loaded.uuid || Project?.uuid !== loaded.uuid || Project.format.id !== 'java_block') {
        throw Error('Could not verify loaded java_block project identity');
    }
    owned = Project;
    const {revision} = await send('observe_project');
    if (!revision) throw Error('Missing project revision');
    const output = {version:Blockbench.version, plugins:Plugins.all.filter(p => p.installed).map(p => [p.id, p.version]), revision};
    for (const codec of ['project','java_block']) {
        const exported = await send('export_model', {codec, max_bytes:maxBytes, expected_revision:revision});
        if (exported.codec !== codec || !exported.content) throw Error('Missing or mismatched export for ' + codec);
        output[codec] = exported.content;
    }
    const after = await send('observe_project');
    if (Project !== owned || JSON.stringify(after.revision) !== JSON.stringify(revision)) {
        throw Error('Project or revision changed during export. Inspect the open project before retrying');
    }
    await owned.close(true);
    return output;
}

function describeProject(project) {
    assert.equal(project.meta?.model_format, 'java_block', 'Expected a java_block project');
    assert(!project.animations?.length, 'Animations require a character exporter');
    assert(project.elements?.length && project.elements.every(e => (!e.type || e.type === 'cube') && e.export !== false),
        'Expected a nonempty static project with only exported cubes');
    assert(project.textures?.length, 'Embed the source PNG textures in the project');
    return project.textures.map(texture => {
        assert(texture.source?.startsWith('data:image/png;base64,'), 'Missing embedded PNG for ' + texture.name);
        const {width,height,data} = decodePNG(Buffer.from(texture.source.split(',')[1], 'base64'));
        return {name:texture.name, width, height, rgbaSha256:sha256(data)};
    });
}

function validateExport(source, textures, result) {
    const project = JSON.parse(result.project), model = JSON.parse(result.java_block);
    assert.deepEqual(describeProject(project), textures, 'Editable texture content changed on export');
    for (const [label,doc] of [['project',project], ['java_block',model]]) {
        assert.equal(doc.elements?.length, source.elements.length, label + ' cube count changed');
        for (const [i,e] of doc.elements.entries()) {
            const before = source.elements[i];
            for (const key of ['from','to']) {
                assert(e[key]?.length === 3 && e[key].every(Number.isFinite), label + ' invalid cube coordinates');
                assert.deepEqual(e[key], before[key], label + ' cube ' + i + ' changed ' + key);
            }
        }
    }
    for (const [i,e] of model.elements.entries()) {
        assert(Object.keys(e.faces || {}).length, 'Empty Java cube ' + i);
        for (const [side, face] of Object.entries(e.faces)) {
            assert(face.texture?.startsWith('#') && model.textures?.[face.texture.slice(1)],
                'Unresolved texture on cube ' + i + ' ' + side);
            if (face.uv) assert(face.uv.length === 4 && face.uv.every(Number.isFinite), 'Invalid UV on cube ' + i);
        }
    }
    return model;
}

export async function exportProjects(input, output, port, evaluate = cdpEval) {
    const {producerRoot, cdpPort} = loadConfig();
    port = Number(port ?? cdpPort);
    assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Expected a CDP port from 1 to 65535');
    const index = readFileSync(join(input,'names.json'));
    const names = JSON.parse(index);
    assert(Array.isArray(names) && names.length && names.every(n => typeof n === 'string' && /^[a-z0-9_][a-z0-9_.-]*$/.test(n) && n !== 'editor'),
        'names.json must contain safe project basenames. The name editor is reserved');
    assert.equal(new Set(names).size, names.length, 'Duplicate project in names.json');
    const projects = names.map(name => {
        const file = join(input, name + '.bbmodel');
        try {
            const content = readFileSync(file, 'utf8'), source = JSON.parse(content);
            return {name, content, source, textures:describeProject(source)};
        } catch (error) { throw Error(file + ': ' + error.message, {cause:error}); }
    });
    let checkout = null;
    try { checkout = execFileSync('git',['-C',producerRoot,'rev-parse','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); }
    catch { /* The configured checkout is optional when using an installed build. */ }
    const maxBytes = 8 * 1024 * 1024;
    const receipt = {schema:1, configuredCheckout:checkout, port, protocol:1, codecs:['project','java_block'],
        maxBytes, namesSha256:sha256(index), projects:[]};
    mkdirSync(output);
    const write = (file, bytes) => writeFileSync(join(output,file), bytes, {flag:'wx'});
    let editor;
    for (const {name,content,source,textures} of projects) {
        try {
            const expr = '(' + roundTrip.toString() + ')(' + JSON.stringify(name) + ',' + JSON.stringify(content) + ',' + maxBytes + ')';
            const result = await evaluate(expr, {port,timeoutMs:120000});
            const current = {version:result.version,plugins:result.plugins};
            editor ??= current;
            assert.deepEqual(current, editor, 'Editor or plugins changed during batch');
            const model = validateExport(source, textures, result);
            write(name + '.bbmodel', result.project);
            write(name + '.json', result.java_block);
            receipt.projects.push({name, revision:result.revision, cubes:model.elements.length, textures,
                inputSha256:sha256(content), projectSha256:sha256(result.project), javaSha256:sha256(result.java_block)});
            console.log(name, model.elements.length, model.textures);
        } catch (error) {
            throw Error(name + ' on CDP port ' + port + ': ' + error.message + '. Incomplete staging folder ' + output + '. Retry with a fresh folder and an empty editor.', {cause:error});
        }
    }
    // Consumers use editor.json as the completion marker. Write it only after every project passes.
    Object.assign(receipt, editor);
    write('editor.json', JSON.stringify(receipt, null, 2) + '\n');
    return receipt;
}

export async function main(args = process.argv.slice(2)) {
    if (args.length < 2 || args.length > 3) throw Error('Usage: node producers/blockbench/export-projects.mjs INPUT NEW_OUTPUT [CDP_PORT]');
    await exportProjects(...args);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
