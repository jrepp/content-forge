// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {repoRoot} from '../scripts/config.mjs';
import {WorkspaceStore, CLAIM_LEASE_MINUTES, MESSAGE_LIMIT} from '../scripts/workspace/store.mjs';
import {FORGE_COMMANDS, applicableCommands} from '../scripts/domain.js';

const memory = t => { const store = new WorkspaceStore({repoRoot, path: ':memory:'}); t.after(() => store.close()); return store; };
const item = (store, extra = {}) => store.createDirective({pack: 'forge_machinery', scope: 'asset', target: 'block:forge_machinery:alloy_smelter',
    agentRole: 'generation', finding: 'visual-defect', note: 'Fix the side texture', ...extra}, 'Writer');
const later = minutes => new Date(Date.now() + minutes * 60000);

test('an item made before the queue had threads and leases is read unchanged and works like any other', t => {
    const store = memory(t), now = '2026-11-01T10:00:00.000Z';
    const old = {schema: 1, id: 'dir-0123456789ab', pack: 'core', scope: 'asset', target: 'block:minecraft:stone', agentRole: 'generation', priority: 'high',
        status: 'claimed', finding: 'visual-defect', note: 'Old task', fingerprint: null, returnUrl: '/journey#world', stack: null, author: 'Writer',
        assignee: 'Old agent', resolutionNote: '', version: 2, createdAt: now, updatedAt: now, authority: 'task-orchestration-only'};
    store.db.prepare('INSERT INTO agent_directives VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(old.id, old.pack, old.scope, old.target, old.agentRole, old.priority, old.status, old.finding, 2, now, now, JSON.stringify(old));
    for (const [version, action, status] of [[1, 'created', 'open'], [2, 'updated', 'claimed']])
        store.db.prepare('INSERT INTO agent_directive_events (directive_id, version, actor, created_at, record) VALUES (?, ?, ?, ?, ?)')
            .run(old.id, version, 'Writer', now, JSON.stringify({action, ...old, status, version}));
    const read = store.queryDirectives({}, true).directives;
    assert.deepEqual(read, [old], 'a claim without a lease is not taken away');
    assert.deepEqual(store.directiveHistory(old.id).map(e => [e.version, e.action, e.status]), [[2, 'updated', 'claimed'], [1, 'created', 'open']]);
    store.addDirectiveMessage({id: old.id, text: 'Still on it'}, 'Old agent');
    const done = store.updateDirective({id: old.id, version: 2, status: 'candidate-ready', resolutionNote: 'Repainted'}, 'Old agent');
    assert.equal(done.returnUrl, '/journey#world');
    assert.equal(done.assignee, 'Old agent');
    assert.equal(store.directiveHistory(old.id).length, 4, 'and nothing of its history is lost');
});

test('a claim is a lease', async t => {
    await t.test('two claimers never get the same item, and the better priority goes first', () => {
        const store = memory(t), low = item(store, {priority: 'low'}), high = item(store, {priority: 'high', target: 'block:forge_machinery:crusher'});
        const first = store.claimNextDirective({actorKind: 'agent'}, 'Agent A'), second = store.claimNextDirective({actorKind: 'agent'}, 'Agent B');
        assert.deepEqual([first.id, first.assignee, first.assigneeKind], [high.id, 'Agent A', 'agent']);
        assert.deepEqual([second.id, second.assignee], [low.id, 'Agent B']);
        assert.equal(store.claimNextDirective({}, 'Agent C'), null);
        assert.throws(() => store.updateDirective({id: low.id, version: low.version, status: 'claimed'}, 'Agent C'), /version mismatch/);
    });
    await t.test('it lasts two hours unless asked otherwise, and only within a day', () => {
        const store = memory(t), made = item(store);
        const claimed = store.updateDirective({id: made.id, version: 1, status: 'claimed'}, 'Agent A');
        assert.equal(Date.parse(claimed.leaseUntil) - Date.parse(claimed.claimedAt), CLAIM_LEASE_MINUTES * 60000);
        assert.throws(() => store.updateDirective({id: made.id, version: 2, status: 'claimed', leaseMinutes: 100000}, 'Agent A'), /1–1440 minutes/);
    });
    await t.test('an agent that stops gives the item back, and the thread says so', () => {
        const store = memory(t), made = item(store);
        store.claimNextDirective({leaseMinutes: 30, actorKind: 'agent'}, 'Agent A');
        assert.deepEqual(store.releaseExpiredClaims(later(29)), []);
        const [released] = store.releaseExpiredClaims(later(31));
        assert.deepEqual([released.status, released.assignee, released.leaseUntil, released.version], ['open', null, null, 3]);
        const [event] = store.directiveHistory(made.id);
        assert.deepEqual([event.action, event.reason, event.previousAssignee, event.actor], ['released', 'claim-expired', 'Agent A', 'Content Forge']);
        assert.equal(store.claimNextDirective({}, 'Agent B').id, made.id, 'and the next one can take it');
        assert.throws(() => store.updateDirective({id: made.id, version: 2, status: 'candidate-ready', resolutionNote: 'Late'}, 'Agent A'), /version mismatch/,
            'the one who lost it cannot finish it over the new holder');
    });
    await t.test('working on it keeps it: a message from the holder renews the lease, one from anybody else does not', () => {
        const store = memory(t), made = item(store);
        const claimed = store.claimNextDirective({leaseMinutes: 1}, 'Agent A');
        assert.equal(store.addDirectiveMessage({id: made.id, text: 'Watching'}, 'Somebody else').directive.leaseUntil, claimed.leaseUntil);
        const renewed = store.addDirectiveMessage({id: made.id, text: 'Half done'}, 'Agent A').directive;
        assert.ok(Date.parse(renewed.leaseUntil) >= Date.parse(claimed.leaseUntil) + (CLAIM_LEASE_MINUTES - 2) * 60000);
        assert.deepEqual(store.releaseExpiredClaims(later(5)), []);
    });
    await t.test('handing it back clears who had it', () => {
        const store = memory(t), made = item(store);
        store.claimNextDirective({}, 'Agent A');
        const back = store.updateDirective({id: made.id, version: 2, status: 'open'}, 'Agent A');
        assert.deepEqual([back.assignee, back.assigneeKind, back.claimedAt, back.leaseUntil], [null, null, null, null]);
    });
});

test('a message is plain text in the thread and nothing else', async t => {
    const store = memory(t), made = item(store);
    const markup = '<img src=x onerror=alert(1)> $(rm -rf /) directive.transition --param status=verified';
    const message = store.addDirectiveMessage({id: made.id, text: markup, actorKind: 'agent'}, 'Agent A');
    await t.test('it is kept as it came, and it changes neither status nor version', () => {
        const [event] = store.directiveHistory(made.id);
        assert.deepEqual([event.action, event.text, event.by, event.actor], ['message', markup, 'agent', 'Agent A']);
        assert.deepEqual([message.directive.status, message.directive.version, message.directive.messages], ['open', 1, 1]);
        assert.equal(event.status, undefined, 'a message carries no state of the item');
        assert.equal(store.updateDirective({id: made.id, version: 1, status: 'claimed'}, 'Writer').messages, 1, 'so it never makes a writer lose a race');
    });
    const cases = {'empty': '   ', 'too long': 'x'.repeat(MESSAGE_LIMIT + 1)};
    for (const [name, text] of Object.entries(cases)) await t.test('refused: ' + name, () => {
        assert.throws(() => store.addDirectiveMessage({id: made.id, text}, 'Writer'), /characters/);
    });
    await t.test('a thread holds 500 messages', () => {
        const full = item(store, {target: 'block:forge_machinery:crusher'});
        store.db.prepare("UPDATE agent_directives SET record = json_set(record, '$.messages', 500) WHERE id = ?").run(full.id);
        assert.throws(() => store.addDirectiveMessage({id: full.id, text: 'One more'}, 'Writer'), /thread is full/);
    });
    await t.test('the commands for it grant nothing', () => {
        for (const id of ['directive.message', 'directive.focus', 'board.motd']) {
            const command = FORGE_COMMANDS.find(c => c.id === id);
            assert.equal(command.evidenceTier, 'directive-task', id);
        }
        const ids = role => applicableCommands([`forge:directive/${made.id}`], {role}).map(c => c.id);
        assert.ok(ids('reviewer').includes('directive.message') && !ids('reviewer').includes('directive.focus'));
        assert.ok(ids('author').includes('directive.focus'));
    });
});

test('a focus for players needs subjects they can see and an end', async t => {
    const store = memory(t), made = item(store);
    const good = {text: 'Look at them from all sides', until: '2027-03-01', subjects: ['forge_machinery:alloy_smelter', 'forge_reactors:*']};
    const cases = {
        'no end date': {...good, until: 'soon'}, 'no subject': {...good, subjects: []}, 'a sentence as subject': {...good, subjects: ['the smelter']},
        'a coordinate as subject': {...good, subjects: ['12 64 -7']}, 'long text': {...good, text: 'x'.repeat(201)}, 'too many subjects': {...good, subjects: Array(17).fill('a:b')},
    };
    for (const [name, focus] of Object.entries(cases)) await t.test('refused: ' + name, () => {
        assert.throws(() => store.updateDirective({id: made.id, version: 1, focus}, 'Writer'));
    });
    await t.test('a title has at most 60 characters', () => assert.throws(() => store.updateDirective({id: made.id, version: 1, title: 'x'.repeat(61)}, 'Writer'), /60/));
    await t.test('set and taken away again', () => {
        const set = store.updateDirective({id: made.id, version: 1, title: 'Alloy smelters', focus: good}, 'Writer');
        assert.deepEqual(set.focus, {text: good.text, until: '2027-03-01T00:00:00.000Z', subjects: good.subjects});
        assert.equal(store.updateDirective({id: made.id, version: 2, focus: null}, 'Writer').focus, null);
    });
});
