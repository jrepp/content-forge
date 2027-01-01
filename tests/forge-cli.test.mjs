// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';

const root = resolve(import.meta.dirname, '..');
const forge = (...args) => spawnSync(resolve(root, 'forge'), args, {
    cwd: root, encoding: 'utf8', timeout: 30000
});

test('./forge supports compact JSON and URI-only parse output', () => {
    const compact = forge('parse', 'core', '--compact');
    assert.equal(compact.status, 0, compact.stderr);
    assert.equal(compact.stdout.trim()[0], '{');
    assert.ok(!compact.stdout.includes('\n  "schema"'));

    const refs = forge('parse', 'core', '--refs-only');
    assert.equal(refs.status, 0, refs.stderr);
    assert.deepEqual(refs.stdout.trim().split('\n'), ['forge:pack/core']);
});

test('./forge find searches command IDs, descriptions, and parameter names', () => {
    const result = forge('find', 'title', '--compact');
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout);
    assert.ok(parsed.commands.some(command => command.id === 'cohort.build'));
    assert.ok(parsed.commands[0].params.some(param => param.name === 'title'));
});

test('usage failures stay concise and refs-only cannot reach write commands', () => {
    const invalid = forge('parse', '--not-a-flag');
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Invalid arguments:/);
    assert.doesNotMatch(invalid.stderr, /\n\s+at /);

    const write = forge('act', 'pack.reconcile', '--refs-only');
    assert.equal(write.status, 1);
    assert.match(write.stderr, /read-only/);
});

test('./forge check plan returns the existing check report', () => {
    const result = forge('check', 'plan');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).mode, 'plan');
});

test('pack queries filter before paging and return a pipeable selection', () => {
    const result = forge('query','packs','--q','forge_','--limit','2','--offset','1','--compact');
    assert.equal(result.status,0,result.stderr);
    const page=JSON.parse(result.stdout);
    assert.ok(page.total>2);
    assert.equal(page.items.length,2);
    assert.deepEqual(page.selection,page.items.map(p=>'forge:pack/'+p.id));
    const parsed=spawnSync(resolve(root,'forge'),['parse','--stdin','--refs-only'],{input:result.stdout,encoding:'utf8'});
    assert.deepEqual(parsed.stdout.trim().split('\n'),page.selection);
});

test('lab usage is discoverable without staging, and invalid options never boot a worker',()=>{
    assert.match(forge('lab','--help').stdout,/textures/);
    for(const args of [['full','forestry'],['test','forestry','--page','-1'],['behavior','forestry','--shard','1/2'],['next','--shard','2/1']]){
        const result=forge('lab',...args);
        assert.equal(result.status,1);
        assert.equal(result.stdout,'');
        assert.doesNotMatch(result.stderr,/E2_PRIVATE|\n\s+at /);
    }
});

test('corner resize rejects ambiguous or unsupported size filters', () => {
    for (const args of [['--size', '1x', '--size-override', '4x'], ['--size-override', '5x']]) {
        const result = forge('query', 'corners', ...args);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /query corners --size-override/);
    }
});
