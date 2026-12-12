// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {repoRoot} from './config.mjs';

// Use this repository's lock even when a workspace is opened from another cwd.
// Keep the caller's cwd for relative input/output names and external consumers.
export const uvCommand = 'uv';
export const uvPython = ['run', '--project', repoRoot, '--locked', 'python'];
