// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Some tests audit what the producers have generated, which is not source and so not in a clean checkout.
// They are skipped there, with the reason, and run wherever the generated files are.
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {loadConfig,repoRoot} from '../scripts/config.mjs';

const needs = (path, what) => existsSync(path) ? {} : {skip: `needs ${what}, which this checkout does not have`};

/** The generated core pack. */
export const needsPack = needs(join(loadConfig().outDir, '.producers.json'), 'the generated core pack in out/');
/** Rendered motion sheets from Blockbench and Minosoft. */
export const needsMotion = needs(join(repoRoot, '.forge-workspace/character-sheets'), 'rendered motion sheets in .forge-workspace/character-sheets/');
