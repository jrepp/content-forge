// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

test('missing-model generation retains blockers, promotes recipe dependencies, and preserves output on retry',()=>{
    const dir=mkdtempSync(join(tmpdir(),'forge-missing-'));
    try {
        const out=join(dir,'out');mkdirSync(out);writeFileSync(join(out,'.producers.json'),'{}');
        const config=join(dir,'config.json');writeFileSync(config,JSON.stringify({out}));
        const queue={fingerprint:'test',entries:[]}, queuePath=join(dir,'queue.json');writeFileSync(queuePath,JSON.stringify(queue));
        const target=n=>`assets/minecraft/models/item/${n}.json`;
        const input=join(dir,'input.json');
        writeFileSync(input,JSON.stringify({queueFingerprint:queue.fingerprint,assets:['iron_pickaxe','apple','bow'].map(n=>({target:target(n),category:'item'}))}));
        const run=()=>spawnSync(process.execPath,[resolve('scripts/missing-models.mjs'),input,'--build','--queue='+queuePath],{env:{...process.env,FORGE_CONFIG:config},encoding:'utf8'});
        const first=run();assert.equal(first.status,0,first.stderr);
        const report=JSON.parse(readFileSync(join(dir,'generation.json')));
        assert.deepEqual(report.counts,{generated:1,blocked:2});
        assert.ok(existsSync(join(out,'assets/minecraft/textures/item/iron_pickaxe.png')));
        assert.ok(!existsSync(join(out,target('apple'))));
        assert.match(report.entries.find(e=>e.target===target('bow')).reason,/predicate/);
        // A pre-existing output is never regenerated, even when edited after generation.
        writeFileSync(join(out,target('iron_pickaxe')),'{"retained":true}\n');
        const retry=run();assert.equal(retry.status,0,retry.stderr);
        assert.equal(readFileSync(join(out,target('iron_pickaxe')),'utf8'),'{"retained":true}\n');
        assert.deepEqual(JSON.parse(readFileSync(join(dir,'generation.json'))).counts,{existing:1,blocked:2});
    } finally {rmSync(dir,{recursive:true,force:true});}
});

test('missing-model generation rejects a changed queue before writing outputs',()=>{
    const dir=mkdtempSync(join(tmpdir(),'forge-missing-stale-'));
    try {
        const input=join(dir,'input.json');writeFileSync(input,JSON.stringify({queueFingerprint:'stale',assets:[]}));
        const queuePath=join(dir,'queue.json');writeFileSync(queuePath,JSON.stringify({fingerprint:'new',entries:[]}));
        const run=spawnSync(process.execPath,[resolve('scripts/missing-models.mjs'),input,'--build','--queue='+queuePath],{encoding:'utf8'});
        assert.notEqual(run.status,0);assert.match(run.stderr,/Queue changed/);
        assert.ok(!existsSync(join(dir,'pack')));
    } finally {rmSync(dir,{recursive:true,force:true});}
});
