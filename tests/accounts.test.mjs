// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {repoRoot} from '../scripts/config.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

const memory = t => { const store = new WorkspaceStore({repoRoot, path: ':memory:'}); t.after(() => store.close()); return store; };

test('accounts made before they had a kind get the right one, once', t => {
    const store = memory(t);
    store.db.exec(`CREATE TABLE workspace_people (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, revoked INTEGER NOT NULL DEFAULT 0);
        INSERT INTO workspace_people VALUES ('5f0c', 'Writer', 'author', 0), ('oidc-1', 'Guest', 'reviewer', 1), ('agent-1', 'Agent', 'reviewer', 0), ('local-dev-operator', 'Local', 'author', 0)`);
    const kinds = () => Object.fromEntries(new WorkspaceSessions(store, null).listPeople().map(p => [p.id, p.kind]));
    const want = {'5f0c': 'person', 'oidc-1': 'person', 'agent-1': 'agent', 'local-dev-operator': 'local'};
    assert.deepEqual(kinds(), want);
    store.db.exec("INSERT INTO workspace_people (id, name, role) VALUES ('who', 'Unknown', 'author')");
    assert.deepEqual(kinds(), {...want, who: 'agent'}, 'an account of unknown kind may do the least');
});

test('only a person can let people in, and only agents are refused new agent tokens', async t => {
    const store = memory(t), sessions = new WorkspaceSessions(store, null);
    const server = createWorkspaceServer(store, {authenticated: true, localDev: {enabled: true, author: 'Local', role: 'author'}});
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await server.shutdown(); });
    const base = `http://127.0.0.1:${server.address().port}`;
    const colleague = sessions.invite({name: 'Colleague', role: 'author'}), minted = sessions.mintAgentToken({name: 'Agent', role: 'author'});
    const people = {
        person: [{Cookie: `forge_login=${sessions.login(sessions.invite({name: 'Writer', role: 'author'}).token).secret}`}, [201, 201, 200, 200]],
        agent: [{Authorization: `Bearer ${minted.token}`}, [403, 403, 403, 403]],
        // An agent that is let in through its account's invitation is still an agent.
        'agent with a cookie': [{Cookie: `forge_login=${sessions.login(sessions.renew(minted.id).token).secret}`}, [403, 403, 403, 403]],
        local: [{}, [403, 201, 403, 403]],
    };
    const count = () => store.db.prepare('SELECT (SELECT count(*) FROM workspace_people) + (SELECT count(*) FROM workspace_invites) AS n').get().n;
    for (const who of ['agent', 'agent with a cookie', 'local', 'person']) await t.test(who, async () => {
        const [headers, want] = people[who], before = count(), got = [];
        for (const [path, body] of [['', {name: 'New', role: 'author'}], ['/agent-token', {name: 'New agent'}], ['/renew', {person: colleague.id}], ['/revoke', {person: colleague.id}]])
            got.push((await fetch(`${base}/api/invitations${path}`, {method: 'POST', headers: {...headers, Origin: base, 'Content-Type': 'application/json'}, body: JSON.stringify(body)})).status);
        assert.deepEqual(got, want);
        if (who.startsWith('agent')) assert.equal(count(), before, 'and nothing was created');
    });
    assert.equal(sessions.login(sessions.invite({name: 'P', role: 'reviewer'}).token).person.kind, 'person');
    assert.equal(sessions.authenticate(sessions.federated({issuer: 'i', subject: 's', name: 'Guest', role: 'author', lifetime: 60})).kind, 'person');
});
