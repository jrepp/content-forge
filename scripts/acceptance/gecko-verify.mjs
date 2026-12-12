// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Check retained acceptance inputs using the configured Minosoft checkout.
import {uvCommand,uvPython} from '../python.mjs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {loadConfig} from '../config.mjs';

const verifier = join(loadConfig().consumerRoot, 'dev', 'gecko-verify-report.py');
const result = spawnSync(uvCommand,[...uvPython,verifier, ...process.argv.slice(2)], {stdio:'inherit'});
if (result.error) {
    console.error(`Could not start Minosoft report verifier: ${result.error.message}`);
    process.exitCode = 1;
} else {
    process.exitCode = result.status ?? 1;
}
