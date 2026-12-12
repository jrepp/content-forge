// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {catalogOptions} from './content-packs.mjs';
import {AssetCatalog} from './workspace/asset-catalog.mjs';

const help = `Content Forge asset catalog
  npm run catalog -- list [filters]
  npm run catalog -- export --output DIRECTORY [filters]
  npm run catalog -- import --input DIRECTORY/grades.json [--dry-run]
Scope: --pack core|MOD_ID (separate source roots, grades and batches)
Filters: --q TEXT --kind VALUE --status VALUE --category VALUE --family VALUE
         --producer VALUE --tag TAG (repeatable) --property key=value (repeatable)
         --classification VALUE --grade ungraded|pass|needs-work|reject --limit 1..1000 --offset N
Exports include manifest.json, grades.json, sheet.html, and original image/model files.
Fill by and grades in grades.json; import validates the entire submitted batch first.
Grades and classifications do not grant release approval.
Local batch and grade history: .forge-workspace/catalog.sqlite (back up this file).`;
const {values, positionals} = parseArgs({allowPositionals: true, options: {
    pack:{type:'string',default:'core'}, help: {type:'boolean'}, 'dry-run': {type:'boolean'}, input: {type:'string'}, output: {type:'string'},
    ...Object.fromEntries(['q','kind','status','category','family','producer','classification','grade','limit','offset'].map(k => [k,{type:'string'}])),
    tag: {type:'string', multiple:true}, property: {type:'string', multiple:true}
}});
if (values.help || !positionals.length) console.log(help);
else {
    const config = loadConfig(), catalog = new AssetCatalog(catalogOptions(config,values.pack));
    try {
        const [command, ...extra] = positionals;
        if (extra.length) throw new Error('Unexpected arguments');
        const {input, output, pack: _pack, help: _, 'dry-run': dryRun, ...filters} = values;
        let result;
        if (command === 'list') result = catalog.query(filters);
        else if (command === 'export') {
            if (!output) throw new Error('export requires --output DIRECTORY');
            const manifest = catalog.exportBatch(filters, resolve(output));
            result = {batch:manifest.id, count:manifest.entries.length, total:manifest.total, nextOffset:manifest.nextOffset, output:resolve(output)};
        } else if (command === 'import') {
            if (!input) throw new Error('import requires --input grades.json');
            if (Object.keys(filters).length) throw new Error('import does not accept selection filters');
            result = catalog.importGrades(JSON.parse(readFileSync(resolve(input), 'utf8')), {dryRun});
        } else throw new Error('Unknown command; use --help');
        console.log(JSON.stringify(result, null, 2));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
    finally { catalog.close(); }
}
