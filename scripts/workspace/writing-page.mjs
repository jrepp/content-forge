// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The writing pages as one script and one stylesheet, for the workspace and for the offline prototype.
import {readFileSync} from 'node:fs';
import {writingPages} from './design-tokens.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
export const writingScript = (...more) => ['../story.js', ...['desk', 'lore', 'script', ...more].map(n => `writing/${n}.js`)]
    .map(name => read(name).replace(/^export /gm, '')).join('\n');
export const writingStyles = (...more) => ['desk', ...more].map(n => read(`writing/${n}.css`)).join('\n') + writingPages();
