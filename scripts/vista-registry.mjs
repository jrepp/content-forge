// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Export only pack-declared blocks. Resource pack overlays alone cannot register blocks.
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {resolveStackReadiness} from './packs.mjs';
import {loadConfig} from './config.mjs';

const read = path => JSON.parse(readFileSync(path,'utf8'));
const resources = resolveStackReadiness(loadConfig(),'enigmatica_2_179').contentDirectories;
const blocks = [];
for (const [namespace, file] of Object.entries({
    lantern_road:'lantern-road-blocks.json',
    seven_kettles:'seven-kettles-cabin.json',
    veilstone:'veilstone.json'
})) {
    const root = resources.find(dir => dir.endsWith('/'+namespace.replaceAll('_','-')+'/src/main/resources'));
    if (!root) throw new Error('Missing Enigmatica resource directory for '+namespace);
    const manifest = read(join(root,file));
    const dir = join(root,'assets',namespace,'blockstates');
    for (const filename of readdirSync(dir).filter(f=>f.endsWith('.json')).sort()) {
        const name = filename.slice(0,-5);
        const id = namespace+':'+name;
        const spec = namespace === 'veilstone'
            ? manifest.includes(name) && {light:name==='beacon' ? 11 : 0}
            : (manifest.entries ?? manifest)[name];
        if (!spec || !Number.isInteger(spec.light) || spec.light<0 || spec.light>15)
            throw new Error('Missing block declaration or invalid luminance for '+id);
        blocks.push({id,light:spec.light,state:read(join(dir,filename))});
    }
}
console.log(JSON.stringify({schema:1,blocks}));
