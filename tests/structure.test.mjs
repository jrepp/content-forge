// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {imports,violations} from '../scripts/structure.mjs';

test('production imports respect module boundaries',async()=>{
    const graph=await imports();
    assert.ok(graph.get('scripts/workspace/server.mjs').includes('scripts/workspace/registry.mjs'));
    assert.deepEqual(violations(graph),[]);
});
test('forbidden dependencies and cycles produce actionable findings',()=>{
    const graph=new Map([
        ['scripts/workspace/app.js',['node:sqlite']],
        ['producers/model/a.mjs',['scripts/workspace/service.mjs']],
        ['scripts/workspace/service.mjs',['scripts/workspace/server.mjs']],
        ['scripts/workspace/server.mjs',['scripts/workspace/service.mjs']],
        ['scripts/config.mjs',['packs/local/tools/build.mjs']]
    ]);
    const errors=violations(graph);
    for(const reason of ['Circular import','Database access','Producer imports','Service imports','Shared code imports','Browser code'])
        assert.ok(errors.some(e=>e.startsWith(reason)),reason);
});
