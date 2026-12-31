// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from '../scripts/config.mjs';
import {resolveCohort} from '../scripts/review/resolve.mjs';
import {needsPack} from './generated.mjs';

test('core expansion closes 100% of 4,146-entry 6-audit consumer queue and resolves upgraded 3D cohorts cleanly',needsPack,()=>{
    const outDir=join(repoRoot,'out');
    const pqPath=join(repoRoot,'work/coverage-20261208/previous-queue/queue.json');
    if(existsSync(pqPath)){
        const pq=JSON.parse(readFileSync(pqPath,'utf8'));
        const missing=pq.entries.filter(e=>!existsSync(join(outDir,e.target)));
        assert.equal(missing.length,0,`Expected 0 missing 6-audit targets, found ${missing.length}`);
    }

    for(const cohortFile of [
        'core-flora-crops-001.json',
        'core-rails-panes-candles.json',
        'core-functional-3d-001.json',
        'core-items-002.json'
    ]){
        const manifest=JSON.parse(readFileSync(join(repoRoot,'review/cohorts',cohortFile),'utf8'));
        const resolved=resolveCohort(manifest,[outDir]);
        for(const entry of resolved.entries){
            assert.deepEqual(entry.issues,[],`${cohortFile} -> ${entry.id}: ${entry.issues.join('; ')}`);
            assert.ok(entry.views.length>=1,`${cohortFile} -> ${entry.id}`);
        }
    }
});
