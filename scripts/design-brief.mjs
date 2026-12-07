// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {join} from 'node:path';
import {repoRoot} from './config.mjs';
import {readDesign} from './review/design-properties.mjs';
const [kind,id]=process.argv.slice(2);
if(!['item','block','texture'].includes(kind)||!id){console.error('Usage: npm run design:brief -- <item|block|texture> <namespace:id>');process.exitCode=1;}
else {const record=readDesign(join(repoRoot,'db/design-properties.json')).assets[`${kind}:${id}`];if(!record){console.error(`No retained design properties for ${kind}:${id}`);process.exitCode=1;}else console.log(JSON.stringify({schema:1,kind,id,version:record.version,updatedAt:record.updatedAt,properties:record.properties},null,2));}
