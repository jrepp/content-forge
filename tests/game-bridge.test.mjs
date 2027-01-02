// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// One test for each rule of docs/game-contract.md that Content Forge keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repoRoot, loadConfig} from '../scripts/config.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {GameBridge, inspectPicture, REPORT_BODY_LIMIT} from '../scripts/workspace/game-bridge.mjs';
import {buildDirectiveBrief} from '../scripts/workspace/multi-mod.mjs';

const memory = t => { const store = new WorkspaceStore({repoRoot, path: ':memory:'}); t.after(() => store.close()); return store; };
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reporter = 'Zk3vQ9rT1xYb8LmN';
const report = (extra = {}) => ({contract: 1, id: randomUUID(), kind: 'visual', subject: {type: 'block', id: 'forge_machinery:alloy_smelter', state: {facing: 'north', lit: 'true'}},
    text: 'The side texture is upside down', game: {minecraft: '1.21.1', mods: {forge_machinery: '0.4.0'}}, reporter, created: '2026-12-30T18:04:11Z', ...extra});
const scene = (extra = {}) => ({
    player: {dimension: 'minecraft:overworld', position: [12.5, 64, -7.5], eye: [12.5, 65.62, -7.5], yaw: 91.4, pitch: 12, pose: 'standing', mode: 'survival'},
    world: {time: 13450, weather: 'clear', biome: 'minecraft:plains'},
    target: {type: 'block', id: 'forge_machinery:alloy_smelter', position: [10, 64, -7], face: 'east', hit: [10.98, 64.41, -6.52], state: {facing: 'north'}, nbt: '{Items:[]}'},
    blocks: {from: [6, 60, -11], size: [9, 9, 9], palette: ['minecraft:air', 'forge_machinery:alloy_smelter[facing=north]'], data: Array(729).fill(0)},
    entities: [{id: 'minecraft:zombie', position: [14.2, 64, -3.1]}], client: {name: 'neoforge', version: '21.1.77'}, ...extra});
function png(width = 2, height = 2) {
    const chunk = (name, data) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(name, 4, 'latin1'); data.copy(out, 8); return out; };
    const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.alloc((width * 3 + 1) * height))), chunk('IEND', Buffer.alloc(0))]);
}
function jpeg(width = 4, height = 4) {
    const frame = Buffer.from([0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0]);
    return Buffer.concat([Buffer.from([0xff, 0xd8]), frame, Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0]), Buffer.from([1, 2, 3, 0xff, 0xd9])]);
}
async function workspace(t, options = {}) {
    const store = memory(t), sessions = new WorkspaceSessions(store, null);
    const server = createWorkspaceServer(store, {authenticated: true, ...options});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await server.shutdown(); });
    const base = `http://127.0.0.1:${server.address().port}`, bridge = new GameBridge(store);
    const minted = bridge.mintServerToken({name: 'Test world'});
    const agent = sessions.mintAgentToken({name: 'Agent', role: 'author'});
    const person = {Cookie: `forge_login=${sessions.login(sessions.invite({name: 'Writer', role: 'author'}).token).secret}`, Origin: base};
    const call = async (method, path, {token = minted.token, body, type = 'application/json', headers = {}} = {}) => {
        const response = await fetch(base + path, {method, headers: {...(token ? {Authorization: `Bearer ${token}`} : {}), ...(body !== undefined ? {'Content-Type': type} : {}), ...headers},
            body: body === undefined ? undefined : Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body)});
        const text = await response.text();
        let json = null; try { json = JSON.parse(text); } catch {}
        return {status: response.status, json, text, headers: response.headers};
    };
    const act = (command, refs, params, headers = person) => fetch(base + '/api/domain/act', {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
        body: JSON.stringify({command, selection: refs, params})}).then(async r => ({status: r.status, json: await r.json()}));
    return {store, sessions, bridge, base, minted, agent, person, call, act};
}

test('a game server token opens the game requests and nothing else', async t => {
    const w = await workspace(t);
    const agentToken = w.agent.token, expired = w.bridge.mintServerToken({name: 'Old world'}), revoked = w.bridge.mintServerToken({name: 'Closed world'});
    w.store.db.prepare('UPDATE game_servers SET expires = 1 WHERE id = ?').run(expired.id);
    w.bridge.revokeServer(revoked.id);
    const paths = [['GET', '/api/game/board'], ['GET', '/api/game/updates'], ['GET', '/api/game/content'], ['POST', '/api/game/reports']];
    const tokens = {'no token': '', 'an agent token': agentToken, 'an expired token': expired.token, 'a revoked token': revoked.token, 'a made-up token': 'cfg_' + 'a'.repeat(43)};
    for (const [name, token] of Object.entries(tokens)) await t.test(name + ' is refused', async () => {
        for (const [method, path] of paths) assert.equal((await w.call(method, path, {token, body: method === 'POST' ? report() : undefined})).status, 401, path);
    });
    await t.test('a person signed in is refused too', async () => {
        assert.equal((await w.call('GET', '/api/game/board', {token: '', headers: w.person})).status, 401);
    });
    await t.test('the token does not open the workspace', async () => {
        for (const path of ['/api/directives', '/api/domain', '/api/game-reports?directive=dir-00000000', '/api/work-board', '/api/pack-builds', '/api/events'])
            assert.equal((await w.call('GET', path)).status, 401, path);
        assert.equal((await w.act('directive.claim-next', [], {}, {Authorization: `Bearer ${w.minted.token}`})).status, 401);
    });
    await t.test('it is stored as a hash, lasts a year unless told and at most two', () => {
        assert.match(w.minted.token, /^cfg_[A-Za-z0-9_-]{43}$/);
        assert.equal(JSON.stringify(w.store.db.prepare('SELECT * FROM game_servers').all()).includes(w.minted.token), false);
        assert.ok(Math.abs(Date.parse(w.minted.expiresAt) - Date.now() - 365 * 86400000) < 60000);
        assert.throws(() => w.bridge.mintServerToken({name: 'x', days: 731}), /1–730 days/);
        assert.throws(() => w.bridge.mintServerToken({name: ''}), /name/);
    });
    await t.test('unknown game requests and methods', async () => {
        assert.equal((await w.call('GET', '/api/game/nothing')).status, 404);
        assert.equal((await w.call('DELETE', '/api/game/reports')).status, 405);
    });
});

test('a report becomes an item of the one queue', async t => {
    const w = await workspace(t);
    const first = report({scene: scene()});
    const answer = await w.call('POST', '/api/game/reports', {body: first});
    await t.test('the answer names the item', () => {
        assert.equal(answer.status, 200);
        assert.deepEqual(Object.keys(answer.json), ['contract', 'id', 'status', 'task']);
        assert.deepEqual([answer.json.contract, answer.json.id, answer.json.status], [1, first.id, 'open']);
    });
    const item = () => w.store.queryDirectives({}, true).directives.find(d => d.id === answer.json.task);
    await t.test('the item is an ordinary one, about the block, and holds nothing the player sent', () => {
        const made = item();
        assert.deepEqual([made.source, made.pack, made.target, made.subject, made.status, made.agentRole, made.finding, made.authority],
            ['game', 'forge_machinery', 'block:forge_machinery:alloy_smelter', 'forge_machinery:alloy_smelter', 'open', 'generation', 'visual-defect', 'task-orchestration-only']);
        const everything = JSON.stringify([made, w.store.directiveHistory(made.id), buildDirectiveBrief(w.store, loadConfig(), {})]);
        for (const secret of [first.text, reporter, '12.5', 'Items', 'zombie']) assert.equal(everything.includes(secret), false, secret);
    });
    await t.test('sending it again changes nothing, even with other words', async () => {
        const again = await w.call('POST', '/api/game/reports', {body: {...first, text: 'Something else', kind: 'idea'}});
        assert.deepEqual(again.json, answer.json);
        assert.equal(w.store.db.prepare('SELECT count(*) AS n FROM game_reports').get().n, 1);
        assert.equal(w.bridge.reportsFor(answer.json.task)[0].text, first.text);
    });
    await t.test('the same kind about the same thing joins the item and confirms it', async () => {
        const same = await w.call('POST', '/api/game/reports', {body: report({reporter: 'AnotherPlayer0001', subject: {type: 'block', id: 'forge_machinery:alloy_smelter'}})});
        assert.deepEqual([same.json.task, same.json.status], [answer.json.task, 'confirmed']);
        const own = await w.call('POST', '/api/game/reports', {body: report()});
        assert.deepEqual([own.json.task, own.json.status], [answer.json.task, 'confirmed'], 'the same player twice adds a report, not a second witness');
        assert.equal(w.store.queryDirectives({}, true).directives.length, 1);
    });
    await t.test('another kind, another thing, or no thing opens another item', async () => {
        const tasks = new Set([answer.json.task]);
        for (const extra of [{kind: 'behavior'}, {subject: {type: 'item', id: 'forge_machinery:alloy_smelter'}}, {kind: 'idea', subject: {type: 'none'}}, {kind: 'idea', subject: {type: 'none'}},
            {subject: {type: 'none'}, scene: scene({target: undefined})}, {subject: {type: 'none'}, scene: scene({target: undefined})}])
            tasks.add((await w.call('POST', '/api/game/reports', {body: report(extra)})).json.task);
        assert.equal(tasks.size, 7, 'a report about nothing, such as the sky, is always its own');
        const idea = w.store.queryDirectives({q: 'player-idea'}, true).directives[0];
        assert.deepEqual([idea.pack, idea.scope, idea.subject], ['core', 'package', null]);
    });
    await t.test('people and agents answer it where they answer everything else', async () => {
        const ref = `forge:directive/${answer.json.task}`;
        const before = (await w.call('GET', '/api/game/updates')).json;
        assert.equal(before.reports.find(r => r.id === first.id).status, 'confirmed');
        const claimed = await w.act('directive.claim-next', [ref], {agentRole: 'generation'}, {Authorization: `Bearer ${w.agent.token}`});
        assert.equal(claimed.status, 200, JSON.stringify(claimed.json));
        const during = (await w.call('GET', '/api/game/updates?after=' + before.cursor)).json;
        assert.deepEqual(during.reports.map(r => r.status), ['accepted', 'accepted', 'accepted']);
        assert.ok(during.reports.every(r => r.note === undefined && Number.isInteger(r.version)));
        await w.act('directive.message', [ref], {text: 'Repainting the east face'}, {Authorization: `Bearer ${w.agent.token}`});
        await w.act('directive.transition', [ref], {status: 'candidate-ready', resolutionNote: 'Private note about the candidate'}, {Authorization: `Bearer ${w.agent.token}`});
        const ready = (await w.call('GET', '/api/game/updates?after=' + during.cursor)).json;
        assert.ok(ready.reports.every(r => r.status === 'accepted' && r.note === undefined));
        await w.act('directive.transition', [ref], {status: 'verified', answer: 'Fixed in 0.4.1'});
        const end = (await w.call('GET', '/api/game/updates?after=' + ready.cursor)).json;
        assert.deepEqual(end.reports.map(r => [r.status, r.note]), Array(3).fill(['fixed', 'Fixed in 0.4.1']));
        assert.deepEqual((await w.call('GET', '/api/game/updates?after=' + end.cursor)).json, {contract: 1, cursor: end.cursor, reports: []});
        assert.equal(/Agent|Writer|Private/.test(JSON.stringify(end)), false, 'no name of who did it and no note that was not written for players');
    });
    await t.test('a fixed item is closed: the next report of it opens a new one', async () => {
        const next = await w.call('POST', '/api/game/reports', {body: report()});
        assert.notEqual(next.json.task, answer.json.task);
        assert.equal(next.json.status, 'open');
        const declined = await w.act('directive.transition', [`forge:directive/${next.json.task}`], {status: 'dismissed'});
        assert.notEqual(declined.status, 200, 'a report is not declined without a reason');
        assert.notEqual((await w.act('directive.transition', [`forge:directive/${next.json.task}`], {status: 'dismissed', answer: 'x'.repeat(201)})).status, 200, 'and the answer fits a chat line');
        await w.act('directive.transition', [`forge:directive/${next.json.task}`], {status: 'dismissed', answer: 'That is how the block is meant to look'});
        const told = (await w.call('GET', '/api/game/updates')).json.reports.find(r => r.id === next.json.id);
        assert.deepEqual([told.status, told.note], ['declined', 'That is how the block is meant to look']);
    });
    await t.test('one server never hears of another server\'s reports', async () => {
        const other = w.bridge.mintServerToken({name: 'Other world'});
        assert.deepEqual((await w.call('GET', '/api/game/updates', {token: other.token})).json.reports, []);
        const same = await w.call('POST', '/api/game/reports', {token: other.token, body: {...first}});
        assert.equal(same.status, 200);
        assert.equal(w.store.db.prepare('SELECT count(*) AS n FROM game_reports WHERE id = ?').get(first.id).n, 2, 'an id belongs to the server that sent it');
    });
    await t.test('updates come in pages of 100 and the cursor loses none', async () => {
        const many = w.bridge.mintServerToken({name: 'Busy world'}), server = {id: many.id}, ids = [];
        for (let i = 0; i < 230; i++) ids.push(w.bridge.report(server, report({subject: {type: 'item', id: 'forge_machinery:gear'}})).id);
        const seen = new Set(); let cursor = '', pages = 0;
        for (;;) {
            const page = (await w.call('GET', '/api/game/updates?after=' + cursor, {token: many.token})).json;
            assert.ok(page.reports.length <= 100);
            if (!page.reports.length) break;
            for (const r of page.reports) { assert.equal(seen.has(r.id), false); seen.add(r.id); }
            cursor = page.cursor; pages++;
        }
        assert.deepEqual([seen.size, pages], [230, 3]);
        assert.equal((await w.call('GET', '/api/game/updates?after=nonsense', {token: many.token})).status, 400);
    });
});

test('a bad report is refused with a reason and leaves nothing behind', async t => {
    const w = await workspace(t);
    const cases = {
        'another contract': report({contract: 2}), 'no id': report({id: undefined}), 'an id that is no UUID': report({id: '../../etc/passwd'}),
        'an unknown kind': report({kind: 'praise'}), 'a kind named like a property': report({kind: 'constructor'}),
        'no subject': report({subject: undefined}), 'a subject of players': report({subject: {type: 'player', id: 'minecraft:player'}}),
        'a subject id with markup': report({subject: {type: 'block', id: 'a:<script>'}}), 'a subject id with a path out': report({subject: {type: 'block', id: 'a:../../b c'}}),
        'a state on an item': report({subject: {type: 'item', id: 'a:b', state: {lit: 'true'}}}), 'a state that is no property list': report({subject: {type: 'block', id: 'a:b', state: {'<b>': 'x'}}}),
        'none with an id': report({subject: {type: 'none', id: 'a:b'}}), 'text over 500 characters': report({text: 'x'.repeat(501)}), 'text that is no text': report({text: {html: '<b>'}}),
        'a reporter that is a name': report({reporter: 'Steve'}), 'a reporter with markup': report({reporter: '<b>aaaaaaaaaaaa</b>'}),
        'no time': report({created: 'yesterday'}), 'too many mods': report({game: {mods: Object.fromEntries(Array.from({length: 9}, (_, i) => ['m' + i, '1']))}}),
        'a mod version that is an object': report({game: {mods: {a: {}}}}),
        'a scene without the player': report({scene: scene({player: undefined})}), 'a scene position that is text': report({scene: scene({player: {...scene().player, position: ['1', '2', '3']}})}),
        'a scene of 10 blocks a side': report({scene: scene({blocks: {...scene().blocks, size: [10, 9, 9], data: Array(810).fill(0)}})}),
        'blocks that do not fill the box': report({scene: scene({blocks: {...scene().blocks, data: Array(700).fill(0)}})}),
        'blocks that point outside the palette': report({scene: scene({blocks: {...scene().blocks, data: Array(729).fill(2)}})}),
        '33 entities': report({scene: scene({entities: Array(33).fill({id: 'minecraft:zombie', position: [1, 2, 3]})})}),
        'a player among the entities': report({scene: scene({entities: [{id: 'minecraft:player', position: [1, 2, 3]}]})}),
        'nbt over 16 KiB': report({scene: scene({target: {...scene().target, nbt: 'x'.repeat(16385)}})}),
        'nbt that is an object': report({scene: scene({target: {...scene().target, nbt: {a: 1}}})}),
        'a picture of 9 MiB': report({picture: {type: 'image/png', size: 9 * 1024 * 1024, sha256: 'a'.repeat(64)}}),
        'a picture that is a page': report({picture: {type: 'text/html', size: 10, sha256: 'a'.repeat(64)}}),
        'a picture without a hash': report({picture: {type: 'image/png', size: 10}}),
    };
    for (const [name, body] of Object.entries(cases)) await t.test(name, async () => {
        const answer = await w.call('POST', '/api/game/reports', {body});
        assert.equal(answer.status, 400, answer.text);
        assert.equal(typeof answer.json.error, 'string');
        assert.equal(answer.text.includes('<'), false, 'the refusal repeats nothing that was sent');
    });
    await t.test('not JSON', async () => {
        assert.equal((await w.call('POST', '/api/game/reports', {body: '{"contract":', type: 'application/json'})).status, 400);
        assert.equal((await w.call('POST', '/api/game/reports', {body: JSON.stringify(report()), type: 'text/plain'})).status, 400);
    });
    await t.test('over 256 KiB', async () => {
        const answer = await w.call('POST', '/api/game/reports', {body: JSON.stringify({...report(), pad: 'x'.repeat(REPORT_BODY_LIMIT)})}).catch(error => ({status: 413, error}));
        assert.equal(answer.status, 413);
    });
    await t.test('nothing was stored', () => {
        assert.equal(w.store.db.prepare('SELECT count(*) AS n FROM game_reports').get().n, 0);
        assert.equal(w.store.queryDirectives({}, true).directives.length, 0);
    });
});

test('each token has its own limits', async t => {
    const store = memory(t), bridge = new GameBridge(store, {limits: {request: 5, report: 2, picture: 1}});
    const one = bridge.mintServerToken({name: 'One'}), two = bridge.mintServerToken({name: 'Two'});
    bridge.authenticate(one.token, 'report'); bridge.authenticate(one.token, 'report');
    assert.throws(() => bridge.authenticate(one.token, 'report'), error => error.status === 429);
    assert.doesNotThrow(() => bridge.authenticate(two.token, 'report'), 'a flood from one server does not close the door for another');
    bridge.authenticate(one.token); bridge.authenticate(one.token);
    assert.throws(() => bridge.authenticate(one.token), error => error.status === 429, 'and every request counts');
});

test('what the player saw is kept as it came, shown to the workspace only, and deleted with the report', async t => {
    const w = await workspace(t);
    const bytes = png(), hostile = '<img src=x onerror=alert(1)>{{7*7}}';
    const sent = report({text: hostile, scene: scene({target: {...scene().target, nbt: hostile}, client: {name: hostile.slice(0, 60), version: '1'}}),
        picture: {type: 'image/png', size: bytes.length, sha256: sha(bytes)}});
    const answer = (await w.call('POST', '/api/game/reports', {body: sent})).json;
    const put = (body, type = 'image/png', id = sent.id) => w.call('PUT', `/api/game/reports/${id}/picture`, {body, type});
    await t.test('a picture must be the one announced', async () => {
        const cases = {
            'other bytes': [png(3, 3), 'image/png', 400], 'another type': [bytes, 'image/jpeg', 400], 'a page': [Buffer.from('<html>'), 'text/html', 400],
            'for an unknown report': [bytes, 'image/png', 404, randomUUID()],
        };
        for (const [name, [body, type, status, id]] of Object.entries(cases)) assert.equal((await put(body, type, id)).status, status, name);
        const plain = report();
        await w.call('POST', '/api/game/reports', {body: plain});
        assert.equal((await put(bytes, 'image/png', plain.id)).status, 400, 'none was announced');
    });
    await t.test('it is checked before it is kept', () => {
        const huge = png(); huge.writeUInt32BE(70000, 16); huge.writeUInt32BE(70000, 20);
        const cut = png(8, 8).subarray(0, 50), lying = png(2, 2); lying.writeUInt32BE(64, 20);
        const cases = {'more pixels than allowed, said in the header': [huge, 'image/png', /too large/], 'a cut file': [cut, 'image/png', /cut off|Not a PNG/],
            'fewer pixels than the header says': [lying, 'image/png', /cannot be read/], 'text named PNG': [Buffer.from('<svg onload=alert(1)>'.repeat(3)), 'image/png', /Not a PNG/],
            'a JPEG without an end': [jpeg().subarray(0, 24), 'image/jpeg', /cut off|cannot be read/], 'a JPEG of too many pixels': [jpeg(65000, 65000), 'image/jpeg', /too large/],
            'over 8 MiB': [Buffer.alloc(8 * 1024 * 1024 + 1), 'image/png', /8 MiB/], 'another format': [png(), 'image/gif', /image\/png or image\/jpeg/]};
        for (const [name, [body, type, message]] of Object.entries(cases)) assert.throws(() => inspectPicture(body, type), message, name);
        assert.deepEqual(inspectPicture(png(5, 3), 'image/png'), {width: 5, height: 3});
        assert.deepEqual(inspectPicture(jpeg(640, 360), 'image/jpeg'), {width: 640, height: 360});
    });
    await t.test('sent once or twice, it is stored once', async () => {
        for (let i = 0; i < 2; i++) {
            const stored = await put(bytes);
            assert.deepEqual([stored.status, stored.json.id, stored.json.task], [200, sent.id, answer.task]);
        }
    });
    const [kept] = w.bridge.reportsFor(answer.task);
    await t.test('people and agents who are signed in see all of it, exactly as sent', async () => {
        for (const headers of [w.person, {Authorization: `Bearer ${w.agent.token}`}]) {
            const read = await w.call('GET', '/api/game-reports?directive=' + answer.task, {token: '', headers});
            assert.equal(read.status, 200);
            assert.deepEqual(read.json.reports[0].scene, sent.scene);
            assert.equal(read.json.reports[0].text, hostile);
            const picture = await fetch(w.base + read.json.reports[0].pictureUrl, {headers});
            assert.deepEqual([picture.status, picture.headers.get('content-type'), picture.headers.get('x-content-type-options')], [200, 'image/png', 'nosniff']);
            assert.match(picture.headers.get('content-security-policy'), /sandbox/);
            assert.ok(Buffer.from(await picture.arrayBuffer()).equals(bytes));
        }
    });
    await t.test('nobody else does', async () => {
        for (const token of ['', w.minted.token]) for (const path of ['/api/game-reports?directive=' + answer.task, kept.pictureUrl])
            assert.equal((await w.call('GET', path, {token})).status, 401, path);
    });
    await t.test('it is in no page, export, board or history', async () => {
        await w.act('directive.transition', [`forge:directive/${answer.task}`], {status: 'claimed'});
        const outside = [await w.call('GET', '/api/game/board'), await w.call('GET', '/api/game/updates'), await w.call('GET', '/api/directives.json', {token: '', headers: w.person}),
            await w.call('GET', '/api/directives', {token: '', headers: w.person}), await w.call('GET', '/api/directives?id=' + answer.task, {token: '', headers: w.person})];
        for (const answer of outside) {
            assert.equal(answer.status, 200);
            for (const secret of ['onerror', reporter, '65.62', 'zombie', 'overworld']) assert.equal(answer.text.includes(secret), false, secret);
        }
    });
    await t.test('only a person who is an author deletes a report, and then all of it is gone', async () => {
        const path = `/api/game-reports?server=${kept.server}&id=${sent.id}`;
        assert.equal((await w.call('DELETE', path, {token: w.agent.token})).status, 403);
        assert.equal((await w.call('DELETE', path, {token: '', headers: w.person})).status, 200);
        const left = JSON.stringify(w.store.db.prepare('SELECT server, id, record, scene, picture FROM game_reports').all());
        for (const secret of ['onerror', '65.62', sent.id]) assert.equal(left.includes(secret), false);
        assert.equal((await w.call('GET', kept.pictureUrl, {token: '', headers: w.person})).status, 404);
        assert.ok(w.store.queryDirectives({}, true).directives.some(d => d.id === answer.task), 'the item stays');
    });
});

test('the board is a view of the queue', async t => {
    const w = await workspace(t), agent = {Authorization: `Bearer ${w.agent.token}`};
    const board = async (headers = {}) => w.call('GET', '/api/game/board', {headers});
    await t.test('empty at first', async () => {
        assert.deepEqual((await board()).json, {contract: 1, motd: '', focus: [], working: [], changes: []});
    });
    const make = (target, extra = {}) => w.store.createDirective({pack: 'forge_machinery', scope: 'asset', target, agentRole: 'generation', finding: 'visual-defect',
        note: 'Secret plan: replace the unreleased Mk II smelter', ...extra}, 'Jacob the Writer');
    const smelter = make('block:forge_machinery:alloy_smelter'), crusher = make('block:forge_machinery:crusher', {title: 'Crusher jaws'});
    const internal = make('corner:e2-alloy-wall'), family = make('forge_machinery:unreleased_mk2_family', {scope: 'package', target: 'forge_machinery'});
    await t.test('the message of the day is set by a person, through the command everything else uses', async () => {
        assert.equal((await w.act('board.motd', [], {text: 'New smelter models today.'}, agent)).status, 403);
        assert.equal((await w.act('board.motd', [], {text: 'x'.repeat(121)})).status, 400);
        assert.equal((await w.act('board.motd', [], {text: 'New smelter models today. <b>Look</b>'})).status, 200);
        assert.equal((await board()).json.motd, 'New smelter models today. <b>Look</b>', 'kept as text; the mod shows it as text');
    });
    await t.test('working: claimed items about something players can see, by an agent or a person, never by name', async () => {
        w.store.claimNextDirective({ids: new Set([smelter.id]), actorKind: 'agent'}, 'Fable the Agent');
        for (const made of [crusher, internal, family]) w.store.updateDirective({id: made.id, version: 1, status: 'claimed'}, 'Jacob the Writer');
        const {working} = (await board()).json;
        assert.deepEqual(working.toSorted((a, b) => a.subject.localeCompare(b.subject)), [
            {title: 'Alloy smelter', subject: 'forge_machinery:alloy_smelter', by: 'agent'},
            {title: 'Crusher jaws', subject: 'forge_machinery:crusher', by: 'person'}]);
    });
    await t.test('focus: what a person marked for testing, until its date', async () => {
        const ref = `forge:directive/${internal.id}`;
        const focus = {title: 'Smelters at night', text: 'Look at them from all sides', subjects: 'forge_machinery:alloy_smelter, forge_reactors:*', until: '2099-01-09'};
        assert.equal((await w.act('directive.focus', [ref], focus, agent)).status, 403, 'an agent does not decide what players test');
        assert.equal((await w.act('directive.focus', [ref], focus)).status, 200);
        assert.deepEqual((await board()).json.focus, [{id: 'f-' + internal.id.slice(4), title: 'Smelters at night', text: focus.text,
            until: '2099-01-09T00:00:00.000Z', subjects: ['forge_machinery:alloy_smelter', 'forge_reactors:*']}]);
        assert.deepEqual(w.bridge.board(new Date('2099-02-01')).focus, [], 'and no longer after it');
    });
    await t.test('changes: what was fixed, with the day and the number of reports', async () => {
        const sent = (await w.call('POST', '/api/game/reports', {body: report({subject: {type: 'entity', id: 'forge_fauna:ember_fox'}})})).json;
        await w.act('directive.transition', [`forge:directive/${sent.task}`], {status: 'verified', resolutionNote: 'Fixed'});
        assert.deepEqual((await board()).json.changes, [{title: 'Ember fox', subject: 'forge_fauna:ember_fox', date: new Date().toISOString().slice(0, 10), reports: 1}]);
    });
    await t.test('nothing private is on it', async () => {
        const text = (await board()).text;
        for (const secret of ['Jacob', 'Fable', 'Writer', 'Secret', 'Mk II', 'unreleased', 'e2-alloy-wall', 'dir-', 'Fixed', reporter])
            assert.equal(text.includes(secret), false, secret);
    });
    await t.test('it is short: 6 to test, 8 in work, 16 changes, the newest first', async () => {
        for (let i = 0; i < 20; i++) {
            const made = make(`item:forge_machinery:gear_${String(i).padStart(2, '0')}`);
            w.store.updateDirective({id: made.id, version: 1, status: i % 2 ? 'claimed' : 'verified', resolutionNote: 'Done',
                focus: {text: '', until: '2099-01-01', subjects: ['forge_machinery:*']}, title: 'x'.repeat(60)}, 'Writer');
        }
        const {focus, working, changes} = (await board()).json;
        assert.deepEqual([focus.length, working.length, changes.length], [6, 8, 11]);
        assert.ok([...focus, ...working, ...changes].every(entry => entry.title.length <= 60));
        for (let i = 0; i < 10; i++) {
            const made = make(`item:forge_machinery:bolt_${i}`);
            w.store.updateDirective({id: made.id, version: 1, status: 'verified', resolutionNote: 'Done'}, 'Writer');
        }
        const after = (await board()).json.changes;
        assert.equal(after.length, 16);
        assert.equal(after[0].subject, 'forge_machinery:bolt_9');
    });
    await t.test('asked again with its ETag, it answers 304 until something changes', async () => {
        const first = await board(), etag = first.headers.get('etag');
        assert.match(etag, /^"[a-f0-9]{32}"$/);
        const again = await board({'If-None-Match': etag});
        assert.deepEqual([again.status, again.text, again.headers.get('etag')], [304, '', etag]);
        await w.act('board.motd', [], {text: ''});
        const changed = await board({'If-None-Match': etag});
        assert.deepEqual([changed.status, changed.json.motd], [200, '']);
    });
    await t.test('the workspace shows the same board', async () => {
        const seen = await w.call('GET', '/api/work-board', {token: '', headers: w.person});
        assert.deepEqual(seen.json.board, (await board()).json);
        assert.equal(JSON.stringify(seen.json.servers).includes(w.minted.token), false);
        assert.deepEqual(seen.json.servers.map(s => s.name), ['Test world']);
    });
});

// What the workflow keeps of a pack build and of the decision about each candidate in it.
const release = (w, id, archive, families, decision = 'approved') => {
    w.store.db.exec('CREATE TABLE IF NOT EXISTS workspace_pack_builds (id TEXT PRIMARY KEY, record TEXT NOT NULL, archive BLOB NOT NULL)');
    const selected = Object.entries(families).map(([family, candidate]) => ({family, candidate}));
    w.store.db.prepare('INSERT INTO workspace_pack_builds VALUES (?, ?, ?)').run(id, JSON.stringify({id, selected, archiveSha256: sha(archive)}), archive);
    for (const {candidate} of selected) decide(w, candidate, decision);
};
const decide = (w, candidate, decision) => {
    w.store.db.exec('CREATE TABLE IF NOT EXISTS workspace_reviews (id TEXT PRIMARY KEY, candidate TEXT NOT NULL, record TEXT NOT NULL)');
    w.store.db.prepare('INSERT INTO workspace_reviews (id, candidate, record) VALUES (?, ?, ?)').run(randomUUID(), candidate, JSON.stringify({decision}));
};

test('content is only what a person released', async t => {
    await t.test('nothing released: an empty list, not an exception', async () => {
        const w = await workspace(t);
        assert.deepEqual((await w.call('GET', '/api/game/content')).json, {contract: 1, packs: []});
        assert.equal((await w.call('GET', `/api/game/content/${'a'.repeat(64)}.zip`)).status, 404);
    });
    await t.test('a released pack is listed with its hashes and downloads as the same bytes', async () => {
        const archive = Buffer.from('PK released pack bytes'), id = 'b'.repeat(64);
        const workflow = {pack: wanted => { if (wanted !== id) throw new Error('Unknown pack build'); return {record: {id}, archive}; }};
        const w = await workspace(t, {workflow});
        release(w, id, archive, {wizard: 'c1'});
        const {packs} = (await w.call('GET', '/api/game/content')).json;
        assert.deepEqual(packs, [{id: 'content_forge', type: 'resourcepack', version: id.slice(0, 12), sha256: sha(archive),
            sha1: createHash('sha1').update(archive).digest('hex'), size: archive.length, url: `/api/game/content/${id}.zip`}]);
        const file = await fetch(w.base + packs[0].url, {headers: {Authorization: `Bearer ${w.minted.token}`}});
        assert.ok(Buffer.from(await file.arrayBuffer()).equals(archive));
        assert.equal((await w.call('GET', packs[0].url, {token: ''})).status, 401);
    });
    await t.test('older packs stay listed while they add something, and go when their approval does', async () => {
        const w = await workspace(t, {workflow: {}}), id = c => c.repeat(64), bytes = Buffer.from('PK');
        const listed = async () => (await w.call('GET', '/api/game/content')).json.packs.map(p => p.id);
        release(w, id('a'), bytes, {wizard: 'w1'});
        release(w, id('b'), bytes, {raven: 'r1', smelter: 's1'});
        release(w, id('c'), bytes, {wizard: 'w2'});
        assert.deepEqual(await listed(), ['content_forge', 'content_forge_bbbbbbbbbbbb'], 'the first wizard is replaced, the raven is not');
        assert.ok((await listed()).every(p => /^[a-z][a-z0-9_]{0,63}$/.test(p)), 'the mod takes these as names of files');
        decide(w, 's1', 'needs-work');
        assert.deepEqual(await listed(), ['content_forge']);
        decide(w, 'w2', 'needs-work');
        assert.deepEqual(await listed(), ['content_forge'], 'the first wizard is the approved one again');
    });
});

test('Content Forge gives no points and keeps no rewards', t => {
    const store = memory(t); new GameBridge(store);
    const schema = store.db.prepare("SELECT group_concat(sql, ' ') AS sql FROM sqlite_master WHERE name LIKE 'game_%' OR name = 'work_board'").get().sql;
    assert.equal(/point|reward|score|player_name|uuid/i.test(schema), false);
});

test('an operator mints, lists and revokes a game server token on the command line', t => {
    const folder = mkdtempSync(join(tmpdir(), 'forge-game-token-')), path = join(folder, 'workspace.sqlite');
    t.after(() => rmSync(folder, {recursive: true, force: true}));
    const run = (...args) => execFileSync(process.execPath, [join(repoRoot, 'scripts/workspace.mjs'), ...args],
        {env: {...process.env, FORGE_WORKSPACE_STORE: path}, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
    const minted = JSON.parse(run('game-token', '--name', 'Test world', '--days', '30'));
    assert.match(minted.token, /^cfg_[A-Za-z0-9_-]{43}$/);
    assert.deepEqual([minted.name, minted.scope], ['Test world', '/api/game/*']);
    assert.ok(Math.abs(Date.parse(minted.expiresAt) - Date.now() - 30 * 86400000) < 120000);
    const listed = JSON.parse(run('game-servers'));
    assert.deepEqual(listed.map(s => [s.id, s.name, s.revoked]), [[minted.id, 'Test world', false]]);
    assert.equal(JSON.stringify(listed).includes(minted.token), false, 'the token is shown once');
    const check = token => { const store = new WorkspaceStore({repoRoot, path}); try { return new GameBridge(store).authenticate(token).id; } finally { store.close(); } };
    assert.equal(check(minted.token), minted.id);
    assert.deepEqual(JSON.parse(run('revoke-game-server', '--server', minted.id)), {id: minted.id, revoked: true});
    assert.equal(JSON.parse(run('game-servers'))[0].revoked, true);
    assert.throws(() => check(minted.token), error => error.status === 401);
    const cases = {'no name': ['game-token'], 'too long': ['game-token', '--name', 'x', '--days', '9999'], 'an unknown server': ['revoke-game-server', '--server', 'game-none'],
        'an unknown option': ['game-token', '--name', 'x', '--forever', '1']};
    for (const [name, args] of Object.entries(cases)) assert.throws(() => run(...args), name);
});
