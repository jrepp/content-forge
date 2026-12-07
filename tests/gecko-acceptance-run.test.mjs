// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const wrapper = resolve('scripts/acceptance/gecko-run.mjs');

test('acceptance wrapper uses configured Minosoft and preserves arguments and failure status', () => {
    const root = mkdtempSync(join(tmpdir(), 'forge-gecko-run-'));
    try {
        mkdirSync(join(root, 'dev'));
        const output = join(root, 'arguments.json');
        writeFileSync(join(root, 'dev', 'gecko-acceptance.py'),
            'import json, os, sys\nopen(os.environ["TEST_ARGUMENT_FILE"], "w").write(json.dumps({"args":sys.argv[1:],"cwd":os.getcwd()}))\nsys.exit(7)\n');
        const result = spawnSync(process.execPath, [wrapper, '--output', 'a path', '--candidate', 'literal$(x)'], {
            cwd: root, env: {...process.env, MINOSOFT_ROOT: root, TEST_ARGUMENT_FILE: output}, encoding:'utf8',
        });
        assert.equal(result.status, 7);
        assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), {
            args:['--output', 'a path', '--candidate', 'literal$(x)'], cwd:realpathSync(root),
        });
    } finally {
        rmSync(root, {recursive:true, force:true});
    }
});

test('freshness wrapper preserves report and candidate arguments and verifier status', () => {
    const root = mkdtempSync(join(tmpdir(), 'forge-gecko-verify-'));
    try {
        mkdirSync(join(root, 'dev'));
        const output = join(root, 'arguments.json');
        writeFileSync(join(root, 'dev', 'gecko-verify-report.py'),
            'import json, os, sys\nopen(os.environ["TEST_ARGUMENT_FILE"], "w").write(json.dumps(sys.argv[1:]))\nsys.exit(2)\n');
        const verifier = resolve('scripts/acceptance/gecko-verify.mjs');
        const result = spawnSync(process.execPath, [verifier, '--report', 'report path', '--candidate', 'literal$(x)'], {
            cwd: root, env: {...process.env, MINOSOFT_ROOT: root, TEST_ARGUMENT_FILE: output}, encoding:'utf8',
        });
        assert.equal(result.status, 2);
        assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), ['--report', 'report path', '--candidate', 'literal$(x)']);
    } finally {
        rmSync(root, {recursive:true, force:true});
    }
});

test('live and facing wrappers select their runner and preserve arguments and failure status', () => {
    const root = mkdtempSync(join(tmpdir(), 'forge-gecko-live-'));
    try {
        const scripts = join(root, 'acceptance', 'geckolib-reference-client');
        mkdirSync(scripts, {recursive:true});
        const output = join(root, 'arguments.json');
        for (const name of ['live_client_run.py', 'entity_facing_capture.py', 'candidate_capture.py']) {
            writeFileSync(join(scripts, name),
                'import json, os, sys\nopen(os.environ["TEST_ARGUMENT_FILE"], "w").write(json.dumps({"script":os.path.basename(sys.argv[0]),"args":sys.argv[1:]}))\nsys.exit(7)\n');
        }
        const live = resolve('scripts/acceptance/gecko-live-run.mjs');
        for (const [prefix, script] of [[[], 'live_client_run.py'], [['--facing-ladder'], 'entity_facing_capture.py'], [['--candidate-reference'], 'candidate_capture.py']]) {
            const result = spawnSync(process.execPath, [live, ...prefix, '--output', 'a path', '--client-java', 'literal$(x)'], {
                cwd: root, env: {...process.env, MINOSOFT_ROOT: root, TEST_ARGUMENT_FILE: output}, encoding:'utf8',
            });
            assert.equal(result.status, 7);
            assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), {script, args:['--output', 'a path', '--client-java', 'literal$(x)']});
        }
    } finally {
        rmSync(root, {recursive:true, force:true});
    }
});
