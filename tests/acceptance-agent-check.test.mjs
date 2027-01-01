// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inputs,summarize} from '../scripts/agent-check.mjs';

test('partial generated checkouts identify missing inputs without exposing checkout paths',t=>{
    const root=mkdtempSync(join(tmpdir(),'cf-inputs-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    mkdirSync(join(root,'out'));
    writeFileSync(join(root,'out/.producers.json'),'{}');
    const result=inputs(root);
    assert.ok(result.generated);
    for(const name of ['work/queue.json','db/asset-index.db','work/reviews/asset-corners-001.html'])
        assert.ok(result.missing.includes(name));
    assert.ok(!JSON.stringify(result).includes(root));
});

test('strict checks reject skipped, incomplete, empty and unsuccessful runs',()=>{
    const stdout='# tests 1\n# pass 1\n# fail 0\n# skipped 0\n# cancelled 0\n# todo 0\n';
    assert.ok(summarize({status:0,stdout}).passed);
    assert.ok(!summarize({status:1,stdout}).passed);
    for(const text of ['',stdout.replace('skipped 0','skipped 1'),stdout.replace('tests 1','tests 0'),stdout.replace('# todo 0','')])
        assert.ok(!summarize({status:0,stdout:text}).passed);
});
