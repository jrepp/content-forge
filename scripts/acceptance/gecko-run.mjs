// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Run Minosoft's fail-closed acceptance report from the configured checkout.
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {loadConfig} from '../config.mjs';

const runner = join(loadConfig().consumerRoot, 'dev', 'gecko-acceptance.py');
const result = spawnSync('python3', [runner, ...process.argv.slice(2)], {stdio:'inherit'});
if (result.error) {
    console.error(`Could not start Minosoft acceptance runner: ${result.error.message}`);
    process.exitCode = 1;
} else {
    process.exitCode = result.status ?? 1;
}
