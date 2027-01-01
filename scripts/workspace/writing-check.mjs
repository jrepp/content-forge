// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Someone writes in a real browser: nothing typed may be lost, saved twice, or replaced without asking.
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {repoRoot} from '../config.mjs';
import {parseForgeRef} from '../domain.js';
import {delay, launchChrome, removeProfile, until} from './chrome.mjs';
import {DocumentStore} from './documents.mjs';
import {createWorkspaceServer} from './server.mjs';
import {WorkspaceSessions} from './sessions.mjs';
import {WorkspaceStore} from './store.mjs';

const root = mkdtempSync(join(tmpdir(), 'forge-writing-')), shots = join(repoRoot, 'work/reviews');
for (const id of ['low_crossing', 'other_pack']) {
    mkdirSync(join(root, 'packs', id), {recursive: true});
    writeFileSync(join(root, 'packs', id, 'content-pack.json'), JSON.stringify({schema: 1, kind: 'mod', id, name: id, namespaces: [id], resources: 'resources', sources: 'source', requests: 'requests'}));
}
mkdirSync(join(root, 'out')); mkdirSync(shots, {recursive: true});
const store = new WorkspaceStore({repoRoot: root}), sessions = new WorkspaceSessions(store, null), documents = new DocumentStore(store);
const server = createWorkspaceServer(store, {authenticated: true, assetOutDir: join(root, 'out'), localDev: {enabled: true, author: 'Local', role: 'author'}});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`, P = 'low_crossing';
let chrome;
try {
    chrome = await launchChrome(join(root, 'chrome'), `${base}/writing#pack=${P}`);
    const {send, evaluate} = await chrome.page(p => p.url.startsWith(base)), js = JSON.stringify;
    const has = (q, label = q) => until(() => evaluate(`!!document.querySelector(${js(q)})`), label, 60);
    const click = async (q, text = '') => {
        const it = `[...document.querySelectorAll(${js(q)})].find(x => x.textContent.includes(${js(text)}) && !x.disabled)`;
        await until(() => evaluate(`!!${it}`), `${q} ${text}`, 60); await evaluate(`${it}.click()`);
    };
    const type = text => send('Input.insertText', {text});
    const key = async (key, code, modifiers = 0) => { for (const t of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {type: t, key, code: key, windowsVirtualKeyCode: code, modifiers}); };
    const enter = async () => { await send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r'}); await send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13}); };
    const choose = (q, value) => evaluate(`(() => { const x = document.querySelector(${js(q)}); x.value = ${js(value)}; if (x.value !== ${js(value)}) throw Error('No option ${value}'); x.dispatchEvent(new Event('change', {bubbles: true})); })()`);
    const state = text => until(() => evaluate(`[...document.querySelectorAll('.state')].some(x => x.textContent.includes(${js(text)}))`), `state ${text}`, 120);
    const saveNow = async () => { await evaluate(`dispatchEvent(new KeyboardEvent('keydown', {key: 's', ctrlKey: true}))`); await state('Saved'); };
    const doc = (kind, title) => { const d = documents.list({pack: P, kind}).find(x => x.title === title); return d && documents.inspect(parseForgeRef(d.document)); };
    const saved = (check, label) => until(check, label, 100);
    const shot = async file => { const {data} = await send('Page.captureScreenshot', {format: 'png'}); writeFileSync(join(shots, file), Buffer.from(data, 'base64')); };
    const size = (width, height, mobile = false) => send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile});
    await size(1280, 900);

    // Passwordless access gets no further than the door.
    await has('#sign-in');
    assert.equal(await evaluate(`document.body.textContent.includes('Sign in to write')`), true);
    await evaluate(`document.querySelector('#token').value = ${js(`${base}/#invite=${sessions.invite({name: 'Writer', role: 'author'}).token}`)}`);
    await click('#sign-in button');

    await click('[data-go=subject]', 'Add people');
    for (const [name, kind] of [['The Ferryman', 'character'], ['The Landing', 'place']]) {
        // A library refresh can redraw an unfocused form. Enter text through the focused field.
        await has('#add-name'); await evaluate("document.querySelector('#add-name').focus()");
        await type(name); await choose('#add-kind', kind); await click('#add button.primary');
        await has('.prose'); await type(kind === 'character' ? 'Says as little as he can.' : 'A jetty.'); await click('[data-library]');
    }
    await saved(() => doc('subject', 'The Ferryman')?.content.voice, 'voice saved');
    assert.equal(doc('subject', 'The Ferryman').document, `subject:${P}/ferryman`);

    // A secret, and a script that reveals it.
    await click('#nav a', 'Lore'); await click('[data-new]'); await has('#title');
    await type('Which of us came out'); await enter(); await type('The ferryman is Tam. Osk drowned.');
    await key('Enter', 13, 2); await has('[data-secret]');
    await evaluate(`document.querySelector('[data-secret]').click()`); await click('[data-toggle=known_by]', 'Ferryman'); await saveNow();
    const lore = doc('lore', 'Which of us came out');
    assert.deepEqual([lore.content.truth, lore.content.secret, lore.content.known_by], ['The ferryman is Tam. Osk drowned.', true, ['ferryman']]);
    assert.ok(!/which|came/.test(lore.document), 'the ID of lore says nothing about it');

    await click('[data-library]'); await click('#nav a', 'Scripts'); await click('[data-new-story]'); await has('[data-story]:focus'); await type('The Low Crossing');
    await click('[data-new]'); await has('#title'); await type('At the landing'); await enter();
    await type('The Ferryman: The ferry is not running.'); await enter(); await type('(quietly) I was cold.'); await saveNow();
    const script = () => doc('passage', 'At the landing'), first = script();
    assert.deepEqual(first.content.blocks[0].lines.map(l => [l.by, l.direction, l.text]), [['ferryman', undefined, 'The ferry is not running.'], ['ferryman', 'quietly', 'I was cold.']]);
    const ids = first.content.blocks[0].lines.map(l => l.id);
    await enter(); await type('I said yes.'); await saveNow();
    assert.deepEqual(script().content.blocks[0].lines.map(l => l.id).slice(0, 2), ids, 'lines keep their IDs from the first save on');
    assert.equal(await evaluate(`document.activeElement.classList.contains('prose')`), true, 'saving does not take the caret away');
    await shot('writing-script.png');
    await key('Enter', 13, 2); await has('[data-tell]');
    await choose('[data-tell]', `reveals ${lore.document.split('/')[1]}`); await saveNow();
    assert.equal(script().content.blocks[0].tells[0].how, 'reveals');
    await shot('writing-connect.png');
    await key('Enter', 13, 2); await until(() => evaluate(`document.querySelector('h1').textContent.includes('Every line can be heard')`), 'nothing left to settle');
    await click('[data-library]', 'Done');
    await saved(() => doc('story', 'The Low Crossing')?.content.passages.length === 1, 'the outline lists it');

    // The answer to a save is lost. The next try must not save it again.
    const open = async () => { await click('.entry', 'At the landing'); await has('.prose'); };
    const append = async text => { await evaluate(`(() => { const x = document.querySelector('.prose'); x.focus(); getSelection().selectAllChildren(x); getSelection().collapseToEnd(); })()`); await enter(); await type(text); };
    await open(); const before = script().history.length;
    await evaluate(`(() => { const real = fetch; let lost = false; window.fetch = async (...a) => { const r = await real(...a); if (!lost && a[1]?.method === 'POST') { lost = true; throw new TypeError('lost'); } return r; }; })()`);
    await append('Go home.'); await evaluate(`dispatchEvent(new KeyboardEvent('keydown', {key: 's', ctrlKey: true}))`); await state('Trying again'); await state('Saved');
    assert.equal(script().history.length, before + 1);

    // The server is gone and the page is closed. The text is still there afterwards.
    await evaluate(`window.fetch = async () => { throw new TypeError('gone'); }`);
    await append('Written while offline.'); await evaluate(`dispatchEvent(new KeyboardEvent('keydown', {key: 's', ctrlKey: true}))`); await state('Trying again');
    await send('Page.reload'); await delay(300);
    await saved(() => script().content.blocks[0].lines.some(l => l.text === 'Written while offline.'), 'the draft came back and was saved');
    await until(() => evaluate(`document.querySelector('.prose')?.textContent.includes('Written while offline.')`), 'and is on the page');
    await state('Saved');
    assert.equal(await evaluate(`Object.keys(localStorage).filter(k => k.startsWith('forge-draft')).length`), 0, 'nothing stays behind in the browser');

    // Someone else saves the same script meanwhile.
    const elsewhere = () => { const now = script(), content = structuredClone(now.content); content.blocks[0].lines[0].text = 'No ferry.';
        return documents.save({ref: parseForgeRef(now.document), content, expectedRevision: now.head, requestId: randomUUID(), author: {id: randomUUID(), name: 'Ana'}}); };
    const theirs = elsewhere(); await append('Mine.'); await evaluate(`dispatchEvent(new KeyboardEvent('keydown', {key: 's', ctrlKey: true}))`);
    await until(() => evaluate(`!document.querySelector('#clash').hidden && document.querySelector('#clash').textContent.includes('Ana saved this')`), 'the choice', 60);
    assert.equal(script().head, theirs.revision, 'nothing was replaced'); await shot('writing-conflict.png');
    await click('[data-clash=mine]'); await saved(() => script().content.blocks[0].lines.at(-1).text === 'Mine.', 'mine is what everybody sees'); await state('Saved');
    elsewhere(); await append('Not this.'); await evaluate(`dispatchEvent(new KeyboardEvent('keydown', {key: 's', ctrlKey: true}))`);
    await until(() => evaluate(`!document.querySelector('#clash').hidden`), 'the second choice', 60);
    await append('Typed while it asked.'); await click('[data-clash=theirs]');
    await until(() => evaluate(`document.querySelector('.prose').textContent.includes('No ferry.') && !document.querySelector('.prose').textContent.includes('Not this.')`), 'theirs is on the page');

    assert.ok(script().history.some(h => h.conflict && documents.inspect(parseForgeRef(`${script().document}@${h.revision}`)).content.blocks[0].lines.at(-1).text === 'Typed while it asked.'), 'what was typed in between is kept too');

    // An older text comes back as a new revision.
    await click('#earlier'); await until(() => evaluate(`document.querySelectorAll('[data-see]').length > 3`), 'history', 60); await shot('writing-history.png');
    await evaluate(`[...document.querySelectorAll('[data-see]')].at(-1).click()`); await click('[data-bring]');
    await saved(() => script().content.blocks[0].lines.length === 2, 'the first text is back');
    assert.deepEqual(script().content.blocks[0].lines.map(l => l.id), ids);

    // Taken out, and put back into the workspace.
    await state('Saved'); await click('#earlier'); await click('[data-remove]'); await click('[data-remove]', 'Take it out?');
    await click('[data-put-back]'); await saved(() => script(), 'put back'); await state('Saved');
    await choose('[data-place]', doc('story', 'The Low Crossing').document.split('/')[1]);
    await saved(() => doc('story', 'The Low Crossing').content.passages.length === 1, 'and listed again', 100);
    await shot('writing-outline.png');
    await choose('#pack', 'other_pack'); await until(() => evaluate(`document.querySelector('#pack').value === 'other_pack' && !document.querySelector('.entry')`), 'another pack is empty', 60);
    await choose('#pack', P); await has('.entry');

    // While something cannot be saved, its pack stays open.
    await evaluate(`window.realFetch = fetch; window.fetch = async (u, o) => { if (o?.method === 'POST') throw new TypeError('gone'); return realFetch(u, o); }`);
    await evaluate(`(() => { const x = document.querySelector('[data-story]'); x.value = 'The Low Crossing, again'; x.dispatchEvent(new Event('input', {bubbles: true})); })()`);
    await choose('#pack', 'other_pack'); await state('this pack stays open'); assert.equal(await evaluate(`document.querySelector('#pack').value`), P);
    await evaluate(`window.fetch = realFetch`); await saved(() => doc('story', 'The Low Crossing, again'), 'and is saved later'); await state('Saved');

    await size(390, 844, true); await open(); await shot('writing-phone.png');
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'a script fits a phone');
    await click('[data-library]'); await has('.entry'); assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true, 'the outline fits a phone');
    await size(1280, 900);

    // A reviewer reads and cannot change anything.
    await evaluate(`fetch('/api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: ${js(js({token: sessions.invite({name: 'Reader', role: 'reviewer'}).token}))}})`);
    await send('Page.reload'); await delay(300); await open(); await state('not change');
    assert.equal(await evaluate(`document.querySelector('.prose').contentEditable`), 'false');
    await click('[data-phase=connect]'); assert.equal(await evaluate(`[...document.querySelectorAll('.ask select, .ask input, .ask textarea')].every(x => x.disabled)`), true);
    console.log('Writing check passed: sign-in, people, lore, scripts, line IDs, lost answers, offline drafts, conflicts, history, removal, outline, phone and reviewer.');
} finally {
    await chrome?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await server.shutdown(); store.close(); removeProfile(root);
}
