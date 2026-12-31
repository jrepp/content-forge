// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tokenCss, writingPages} from '../../scripts/workspace/design-tokens.mjs';
import {repoRoot} from '../../scripts/config.mjs';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const dest = join(repoRoot, 'work/reviews/writing-journey');
mkdirSync(dest, {recursive: true});
writeFileSync(join(dest, 'index.html'), read('index.html')
    .replace('/* style */', () => tokenCss({standalone: true}) + read('../animation-journey/journey.css') + read('writing.css') + read('desk.css') + writingPages())
    .replace('/* data */{}', () => read('story.json').replaceAll('<', '\\u003c'))
    .replace('/* interaction */', () => read('../../scripts/story.js').replace(/^export /gm, '') + read('desk.js') + read('lore.js') + read('script.js') + read('writing.js')));
console.log(join(dest, 'index.html'));
