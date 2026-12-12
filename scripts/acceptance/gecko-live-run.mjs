// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Launch the opt-in Minosoft live fixture review from the configured checkout.
import {uvCommand,uvPython} from '../python.mjs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {loadConfig} from '../config.mjs';

const args = process.argv.slice(2);
const facing = args[0] === '--facing-ladder';
const candidate = args[0] === '--candidate-reference';
if (facing || candidate) args.shift();
const runner = join(loadConfig().consumerRoot, 'acceptance', 'geckolib-reference-client',
    facing ? 'entity_facing_capture.py' : candidate ? 'candidate_capture.py' : 'live_client_run.py');
const result = spawnSync(uvCommand,[...uvPython,runner, ...args], {stdio: 'inherit'});
if (result.error) {
    console.error(`Could not start Minosoft live fixture runner: ${result.error.message}`);
    process.exitCode = 1;
} else {
    process.exitCode = result.status ?? 1;
}
