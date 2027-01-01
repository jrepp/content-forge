// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {loadConfig, repoRoot} from '../config.mjs';
import {syncIndexedTargets} from '../db.mjs';
import {encodePNG} from '../../producers/raster/png.mjs';
import {WorkspaceStore} from './store.mjs';
import {createWorkspaceServer} from './server.mjs';
import {removeProfile, until as pollChrome} from './chrome.mjs';

const temporary = mkdtempSync(join(tmpdir(), 'forge-workspace-browser-'));
const store = new WorkspaceStore({repoRoot, path: join(temporary, 'workspace.sqlite')});
const server = createWorkspaceServer(store, corePack());
// The generated core pack, or in a checkout without one just enough textures to search and page through.
function corePack() {
    if (existsSync(join(loadConfig().outDir, '.producers.json'))) return {};
    const out = join(temporary, 'out'), folder = 'assets/minecraft/textures/block', producers = {};
    mkdirSync(join(out, folder), {recursive: true});
    for (let i = 0; i < 150; i++) {
        const target = `${folder}/${i % 2 ? 'oak' : 'stone'}_${i}.png`;
        writeFileSync(join(out, target), encodePNG(16, 16, new Uint8Array(16 * 16 * 4).fill(i + 100)));
        producers[target] = {producer: 'browser-check', recipe: 'plain'};
    }
    syncIndexedTargets(producers, {outDir: out, root: temporary});
    return {assetOutDir: out, assetIndex: {indexPath: join(temporary, 'db/asset-index.db'), path: join(temporary, 'catalog.sqlite')}};
}
let browser, browserExit, ws;
const until = (check,label) => pollChrome(check,label,100);
try {
    store.initialize({author: 'Browser check'});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const profile = join(temporary, 'chrome');
    let launchError;
    browser = spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        ['--headless=new', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, base], {stdio: 'ignore'});
    browserExit = new Promise(resolve => { browser.once('exit', resolve); browser.once('error', error => { launchError = error; resolve(); }); });
    await until(() => { if (launchError) throw launchError; return existsSync(join(profile, 'DevToolsActivePort')); }, 'Chrome launch');
    const port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    const page = await until(async () => (await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json())).find(p => p.type === 'page'), 'browser page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let sequence = 0; const pending = new Map();
    ws.onmessage = event => {
        const response = JSON.parse(event.data), request = pending.get(response.id);
        if (!request) return;
        clearTimeout(request.timer); pending.delete(response.id);
        response.error ? request.reject(new Error(JSON.stringify(response.error))) : request.resolve(response.result);
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, 15000);
        pending.set(id, {resolve, reject, timer}); ws.send(JSON.stringify({id, method, params}));
    });
    const evaluate = async expression => {
        const result = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true});
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
        return result.result.value;
    };
    await until(() => evaluate('document.querySelectorAll("#families article").length > 0'), 'catalog rendered');
    assert.match(await evaluate('document.body.textContent'), /Iron and gold ingots/);
    await until(() => evaluate('document.querySelectorAll(".asset-tile").length > 0'), 'asset sheet rendered');
    assert.ok(await evaluate('document.querySelector(".asset-count").textContent.includes("of")'));
    await evaluate(`(() => {const input=document.querySelector('#asset-browser input'); input.value='oak'; input.dispatchEvent(new Event('input'));})()`);
    await until(() => evaluate('document.querySelector(".asset-count").textContent.includes("of") && [...document.querySelectorAll(".asset-tile")].every(t=>t.title.includes("oak"))'), 'sheet search narrowed');
    await evaluate(`document.querySelector('.asset-tile').click()`);
    assert.match(await evaluate('document.querySelector(".asset-detail").textContent'), /properties/);
    await evaluate(`(() => {const button=[...document.querySelectorAll('#asset-browser button')].find(b=>b.textContent==='Clear filters');button.click();})()`);
    await until(() => evaluate('document.querySelector(".asset-count").textContent.includes("of") && document.querySelectorAll(".asset-tile").length === 120'), 'sheet filters cleared');
    await until(() => evaluate(`[...document.querySelector('[aria-label="Content pack"]').options].some(o=>o.value==="seven_kettles")`), 'mod pack discovery');
    await evaluate(`(()=>{const p=document.querySelector('[aria-label="Content pack"]');p.value='seven_kettles';p.dispatchEvent(new Event('change'));})()`);
    await until(() => evaluate('document.querySelector(".asset-count").textContent.startsWith("seven_kettles") && document.querySelectorAll(".asset-tile").length>0 && [...document.querySelectorAll(".asset-tile")].every(t=>t.title.startsWith("assets/seven_kettles/"))'), 'mod pack asset sheet');
    assert.equal(await evaluate('fetch("/api/content-requests?pack=seven_kettles").then(r=>r.json()).then(d=>d.requests.length)'),24);
    await evaluate(`(()=>{const p=document.querySelector('[aria-label="Content pack"]');p.value='lantern_road';p.dispatchEvent(new Event('change'));})()`);
    await until(()=>evaluate('document.querySelector(".asset-count").textContent.startsWith("lantern_road") && document.querySelectorAll(".generation > details").length===2'),'Lantern Road controls');
    await evaluate('document.querySelectorAll(".generation > details")[1].open=true');
    await until(()=>evaluate('document.querySelectorAll(".placement-row").length>=11'),'placement comparison');
    await evaluate(`[...document.querySelectorAll('.generation button')].find(b=>b.textContent==='Preview saved rules').click()`);
    await until(()=>evaluate('document.querySelector(".candidate-map")?.hidden===false'),'candidate map');
    await evaluate(`(()=>{const p=document.querySelector('[aria-label="Content pack"]');p.value='core';p.dispatchEvent(new Event('change'));})()`);
    await until(() => evaluate('document.querySelector(".asset-count").textContent.startsWith("core") && document.querySelectorAll(".asset-tile").length===120'), 'core pack restored');
    const initial = store.head('ingots'), original = store.revision('ingots', initial).source;
    const model = JSON.parse(original); model.elements[0].to[2] += 1;
    const edited = Buffer.from(JSON.stringify(model));
    const upload = async bytes => {
        await evaluate(`(() => {
            document.querySelector('#families details').open = true;
            const author = document.querySelector('#families input:not([type=file])'); author.value = 'Browser author'; author.dispatchEvent(new Event('input'));
            const transfer = new DataTransfer(); transfer.items.add(new File([Uint8Array.from(atob(${JSON.stringify(bytes.toString('base64'))}), c => c.charCodeAt(0))], 'ingots.bbmodel', {type:'application/json'}));
            const input = document.querySelector('input[type=file]'); input.files = transfer.files; input.dispatchEvent(new Event('change'));
        })()`);
    };
    await upload(edited);
    const competing = store.save({familyId: 'ingots', expectedRevision: initial, source: original, author: 'Other author', requestId: randomUUID()});
    await evaluate("document.querySelector('#families form').requestSubmit()");
    await until(() => evaluate('document.querySelector("#loading").textContent.includes("Another save arrived first")'), 'conflict notice');
    assert.equal(store.head('ingots'), competing.revision);
    assert.equal(store.catalog()[0].conflicts.length, 1);
    assert.match(await evaluate('document.body.textContent'), /Preserved conflict draft/);
    const draft = store.catalog()[0].conflicts[0];
    assert.deepEqual(store.revision('ingots', draft).source, edited);
    await upload(edited);
    // Lose the first acknowledgment after the server has committed it. A retry
    // from the real form must reuse the request ID rather than add another draft.
    await evaluate(`(() => { const originalFetch = window.fetch; let lost = false; window.fetch = async (...args) => {
        const response = await originalFetch(...args);
        if (args[1]?.method === 'POST' && !lost) { lost = true; throw new Error('Simulated lost acknowledgment'); }
        return response;
    }; })()`);
    await evaluate("document.querySelector('#families form').requestSubmit()");
    await until(() => evaluate('document.querySelector("#families form .message").textContent.includes("Simulated lost acknowledgment")'), 'retry state');
    const count = store.catalog()[0].history.length;
    await evaluate("document.querySelector('#families form').requestSubmit()");
    await until(() => evaluate('document.querySelector("#loading").textContent.startsWith("Saved revision")'), 'save acknowledged');
    assert.equal(store.catalog()[0].history.length, count);
    assert.deepEqual(store.revision('ingots', store.head('ingots')).source, edited);
    // A completed command can still leave the old document visible for a frame.
    const loader = async () => (await send('Page.getFrameTree')).frameTree.frame.loaderId;
    const oldLoader = await loader();
    await send('Page.reload');
    await until(async () => (await loader()) !== oldLoader, 'new document after reload');
    await until(() => evaluate('document.querySelectorAll("#families article").length > 0'), 'catalog after reload');
    const downloaded = await evaluate("fetch(document.querySelector('article .summary a').href).then(r => r.text())");
    assert.deepEqual(Buffer.from(downloaded), edited);
    await send('Emulation.setDeviceMetricsOverride', {width: 1100, height: 1000, deviceScaleFactor: 1, mobile: false});
    await evaluate("document.querySelectorAll('#families details')[1].open = true");
    mkdirSync(join(repoRoot, 'work/reviews'), {recursive: true});
    const shot = await send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: true});
    writeFileSync(join(repoRoot, 'work/reviews/workspace.png'), Buffer.from(shot.data, 'base64'));
    await send('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
    assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true, 'mobile layout fits viewport');
    console.log('Workspace browser check passed: upload, conflict preservation, lost-ack retry, reload, exact download, and mobile layout.');
} finally {
    ws?.close();
    if (browser) { browser.kill('SIGTERM'); await browserExit; }
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close();
    removeProfile(temporary);
}
