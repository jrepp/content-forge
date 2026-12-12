// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {basename, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {sha256} from '../../../scripts/asset-files.mjs';
import {selectContentPack} from '../../../scripts/content-packs.mjs';
import {blockSheet} from '../../../scripts/review/block-sheet.mjs';
import {rendererId} from '../../../scripts/review/catalog-preview.mjs';
import {AssetCatalog} from '../../../scripts/workspace/asset-catalog.mjs';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const pack = selectContentPack({repoRoot}, 'lantern_road');
const output = resolve(process.argv[2] ?? join(pack.root, 'build/proofs'));
const catalog = new AssetCatalog({repoRoot, outDir: pack.resources, contentPack: pack, path: ':memory:'});
try {
    const {png, manifest: blocks} = blockSheet(pack);
    assert.deepEqual(blocks.flatMap(row => row.warnings ?? []), [], 'Block studio warnings');
    const images = new Map([['blocks.png', png]]);
    const structures = catalog.query({kind: 'structures', limit: 256}).assets.map(asset => {
        const evidence = catalog.evidence(asset.target, false);
        assert.deepEqual(evidence.issues, [], asset.target);
        const name = basename(asset.target, '.nbt');
        return {
            target: asset.target,
            fingerprint: evidence.fingerprint,
            dependencies: evidence.dependencies,
            views: asset.views.map(view => {
                const file = `${name}-${view}.png`;
                const {bytes, sha256} = catalog.studio(evidence, view);
                assert(!images.has(file), 'Duplicate studio proof filename: ' + file);
                images.set(file, bytes);
                return {view, file, sha256};
            }),
        };
    });
    assert(structures.length > 0, 'No Lantern Road structures indexed');
    const proof = {
        schema: 1, pack: pack.id, kind: 'studio', rendererId,
        blocks: {file: 'blocks.png', sha256: sha256(png), models: blocks},
        structures,
    };
    mkdirSync(output, {recursive: true});
    for (const [file, bytes] of images) writeFileSync(join(output, file), bytes);
    writeFileSync(join(output, 'studio.json'), JSON.stringify(proof, null, 2) + '\n');
    console.log(`Rendered ${blocks.length} block icons and ${structures.length} structures to ${output}`);
} finally {
    catalog.close();
}
