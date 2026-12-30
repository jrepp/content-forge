// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';
import {encodePNG} from '../producers/raster/png.mjs';

test('consolidated architecture supports ETag 304 caching, scoped Bearer agent tokens, SSE streams, and crash-recovered async jobs', async t => {
    const root = mkdtempSync(join(tmpdir(), 'forge-arch-scale-'));
    t.after(() => rmSync(root, {recursive: true, force: true}));

    const tex = 'assets/minecraft/textures/block/oak_planks.png';
    mkdirSync(join(root, 'db'), {recursive: true});
    mkdirSync(join(root, 'out/assets/minecraft/textures/block'), {recursive: true});
    const indexDb = new DatabaseSync(join(root, 'db/asset-index.db'));
    indexDb.exec('CREATE TABLE assets (target TEXT PRIMARY KEY, kind TEXT, status TEXT, category TEXT, name TEXT, family TEXT, producer TEXT, recipe TEXT)');
    indexDb.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(tex, 'textures', 'published', 'block', 'block/oak_planks', 'wood', 'raster', 'planks');
    indexDb.close();
    writeFileSync(join(root, 'out', tex), encodePNG(2, 2, new Uint8Array(16).fill(210)));
    writeFileSync(join(root, 'db/design-properties.json'), JSON.stringify({schema: 1, assets: {}}));

    const store = new WorkspaceStore({repoRoot: root});
    // Seed an orphaned running job to verify crash recovery on server startup
    store.upsertJob({
        id: 'job-orphan-1',
        kind: 'mod-audit-scan',
        status: 'running',
        startedAt: new Date(Date.now() - 60000).toISOString()
    });

    const sessions = new WorkspaceSessions(store, null);
    const authorAgent = sessions.mintAgentToken({name: 'Gen Agent Alpha', role: 'author', expiresInHours: 24});
    const reviewerAgent = sessions.mintAgentToken({name: 'QA Agent Beta', role: 'reviewer', expiresInHours: 24});
    assert.ok(authorAgent.token.startsWith('cf_'));

    const server = createWorkspaceServer(store, {
        authenticated: true,
        assetOutDir: join(root, 'out'),
        localDev: {enabled: true, author: 'Human Operator', role: 'author'}
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await server.shutdown();
        store.close();
    });
    const base = `http://127.0.0.1:${server.address().port}`;

    // 1. Orphaned running job recovered to 'interrupted' on startup
    const jobsInitial = await (await fetch(`${base}/api/jobs`, {
        headers: {Authorization: `Bearer ${authorAgent.token}`}
    })).json();
    const orphan = jobsInitial.jobs.find(j => j.id === 'job-orphan-1');
    assert.equal(orphan?.status, 'interrupted');

    // 2. Binary ETag + 304 Not Modified conditional response
    const thumbUrl = `${base}/api/asset-thumbnail?target=${encodeURIComponent(tex)}`;
    const firstThumb = await fetch(thumbUrl, {headers: {Authorization: `Bearer ${authorAgent.token}`}});
    assert.equal(firstThumb.status, 200);
    const etag = firstThumb.headers.get('etag');
    assert.ok(etag && etag.startsWith('"'));
    const bytes = Buffer.from(await firstThumb.arrayBuffer());
    assert.ok(bytes.length > 0);

    const cachedThumb = await fetch(thumbUrl, {
        headers: {Authorization: `Bearer ${authorAgent.token}`, 'If-None-Match': etag}
    });
    assert.equal(cachedThumb.status, 304);
    assert.equal((await cachedThumb.arrayBuffer()).byteLength, 0);

    // 3. Open SSE stream and verify real-time push events from headless Bearer agent mutations
    const sseAbort = new AbortController();
    const sseRes = await fetch(`${base}/api/events`, {
        headers: {Authorization: `Bearer ${reviewerAgent.token}`},
        signal: sseAbort.signal
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') || '', /text\/event-stream/);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const receivedEvents = [];
    let sseBuffer = '';
    const pump = (async () => {
        try {
            while (true) {
                const {done, value} = await reader.read();
                if (done) break;
                sseBuffer += decoder.decode(value, {stream: true});
                let idx;
                while ((idx = sseBuffer.indexOf('\n\n')) >= 0) {
                    const chunk = sseBuffer.slice(0, idx);
                    sseBuffer = sseBuffer.slice(idx + 2);
                    for (const line of chunk.split('\n')) {
                        if (line.startsWith('data: ')) receivedEvents.push(JSON.parse(line.slice(6)));
                    }
                }
            }
        } catch {}
    })();

    // Headless Bearer POST without browser Origin succeeds for author, enforces role for reviewer
    const dirRes = await fetch(`${base}/api/directives`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${authorAgent.token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            pack: 'core',
            scope: 'asset',
            target: tex,
            agentRole: 'generation',
            priority: 'high',
            finding: 'visual-defect',
            note: 'Increase oak plank grain contrast for Minosoft PBR shader'
        })
    });
    assert.equal(dirRes.status, 201);
    const createdDir = await dirRes.json();
    assert.equal(createdDir.author, 'Gen Agent Alpha');

    // Reviewer Bearer token cannot launch author-only background job (even though localDev is author!)
    const forbiddenJob = await fetch(`${base}/api/jobs`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${reviewerAgent.token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({kind: 'mod-audit-scan', label: 'Reviewer attempt'})
    });
    assert.equal(forbiddenJob.status, 403);

    // Author Bearer token launches async mod-audit-scan background job off main thread
    const launchJob = await fetch(`${base}/api/jobs`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${authorAgent.token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({kind: 'mod-audit-scan', label: 'Automated scale audit'})
    });
    assert.equal(launchJob.status, 202);
    const {job: startedJob} = await launchJob.json();
    assert.equal(startedJob.kind, 'mod-audit-scan');

    // Wait for background job completion
    let finishedJob = null;
    for (let i = 0; i < 40; i++) {
        const poll = await (await fetch(`${base}/api/jobs`, {
            headers: {Authorization: `Bearer ${authorAgent.token}`}
        })).json();
        const cur = poll.jobs.find(j => j.id === startedJob.id);
        if (cur && cur.status === 'complete') {
            finishedJob = cur;
            break;
        }
        await new Promise(r => setTimeout(r, 100));
    }
    assert.ok(finishedJob, 'Expected background mod-audit-scan job to complete');
    assert.equal(typeof finishedJob.result?.scan, 'number');

    // Verify SSE stream delivered connected, directive:updated, job:updated, and audit:updated
    sseAbort.abort();
    await pump;
    const eventTypes = new Set(receivedEvents.map(e => e.type));
    assert.ok(eventTypes.has('connected'));
    assert.ok(eventTypes.has('directive:updated'));
    assert.ok(eventTypes.has('job:updated'));
    assert.ok(eventTypes.has('audit:updated'));

    // 4. Revoking the reviewer agent token immediately blocks Bearer requests (no fallback to localDev!)
    sessions.revokePerson(reviewerAgent.id);
    const afterRevoke = await fetch(`${base}/api/assets`, {
        headers: {Authorization: `Bearer ${reviewerAgent.token}`}
    });
    assert.equal(afterRevoke.status, 401);
});
