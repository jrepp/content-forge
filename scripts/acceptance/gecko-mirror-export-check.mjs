// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Exercise all bone/cube mirror combinations through the actual isolated editor.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadConfig, repoRoot} from '../config.mjs';

const source = join(loadConfig().consumerRoot, 'src/integration-test/resources/content_fidelity/blockbench-gecko-inherited-mirror/source.bbmodel');
const original = JSON.parse(readFileSync(source, 'utf8'));
const directory = mkdtempSync(join(tmpdir(), 'forge-mirror-export-check-'));
try {
    for (const boneMirror of [false, true]) for (const cubeMirror of [false, true]) {
        const document = structuredClone(original);
        document.groups.find(group => group.name === 'root').mirror_uv = boneMirror;
        document.elements.find(element => element.name === 'body').mirror_uv = cubeMirror;
        const name = `${Number(boneMirror)}-${Number(cubeMirror)}`;
        const input = join(directory, name + '.bbmodel');
        const output = join(directory, name);
        writeFileSync(input, JSON.stringify(document));
        execFileSync(process.execPath, ['scripts/acceptance/gecko-fixture.mjs', output, '--source', input], {cwd: repoRoot, stdio: 'pipe'});
        const geometry = JSON.parse(readFileSync(join(output, 'fixture.geo.json'), 'utf8'));
        const root = geometry['minecraft:geometry'][0].bones.find(bone => bone.name === 'root');
        assert.equal(root.mirror === true, boneMirror, `${name}: bone mirror`);
        const cube = root.cubes[0];
        // Bedrock applies bone inheritance; pinned GeckoLib reads the cube flag only.
        assert.equal(cube.mirror ?? root.mirror ?? false, cubeMirror, `${name}: Bedrock effective mirror`);
        assert.equal(cube.mirror === true, cubeMirror, `${name}: GeckoLib effective mirror`);
        assert.deepEqual(cube.uv, [0, 0], `${name}: box UV is retained`);
        console.log(`bone=${boneMirror} cube=${cubeMirror}: exported flags resolve correctly for Bedrock and GeckoLib 4.4.4`);
    }
} finally {
    rmSync(directory, {recursive: true, force: true});
}
