// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// CLI for repeatable source-image updates, batch high-res/1x sampling, LabPBR
// companion sync, drift checks, and revision rollback across core and mod packs.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {syncIndexedTargets} from './db.mjs';
import {
    sourceImageStatus,
    inspectSourceImage,
    updateSourceImage,
    batchUpdateSourceImages,
    resyncSourceImages,
    rollbackSourceImage
} from '../producers/raster/source-images.mjs';

const help = `Content Forge repeatable source-image tooling
  npm run source-images -- status [--pack core|MOD_ID]
  npm run source-images -- inspect --target assets/<ns>/textures/.../foo.png [--pack core|MOD_ID]
  npm run source-images -- update --target assets/<ns>/textures/.../foo.png --input FILE.png [options]
  npm run source-images -- batch [--manifest batch.json | --from-dir DIR] [--target-prefix PATH] [options]
  npm run source-images -- resync [--pack core|MOD_ID] [--only-drifted] [--include-legacy-artwork]
  npm run source-images -- rollback --target assets/<ns>/textures/.../foo.png [--revision N | --sha HEX64]

Options:
  --pack core|MOD_ID             Owner pack (default: core)
  --mode auto|exact|sample-sprite|sample-tile
                                 Sampling mode (default: auto)
  --pbr auto|labpbr|neutral|none Companion _n/_s generation (default: auto)
  --size N                       Sampled sprite/tile dimension (default: 16)
  --margin N                     Sprite margin inside --size (default: 1 -> 14x14)
  --expect-size WxH              Fail unless output matches exact dimensions
  --prompt TEXT                  Retained generation prompt metadata
  --note TEXT                    Revision note
  --by NAME                      Actor recording the update (default: USER)
  --allow-pinned                 Explicitly allow updating pinned construction targets
  --dry-run                      Preview sampling & companion hashes without writing files`;

const {values, positionals} = parseArgs({
    allowPositionals: true,
    options: {
        help: {type: 'boolean'},
        pack: {type: 'string', default: 'core'},
        target: {type: 'string'},
        input: {type: 'string'},
        manifest: {type: 'string'},
        'from-dir': {type: 'string'},
        'target-prefix': {type: 'string'},
        mode: {type: 'string', default: 'auto'},
        pbr: {type: 'string', default: 'auto'},
        size: {type: 'string', default: '16'},
        margin: {type: 'string', default: '1'},
        'expect-size': {type: 'string'},
        prompt: {type: 'string', default: ''},
        note: {type: 'string', default: ''},
        by: {type: 'string'},
        revision: {type: 'string'},
        sha: {type: 'string'},
        'only-drifted': {type: 'boolean'},
        'include-legacy-artwork': {type: 'boolean'},
        'allow-pinned': {type: 'boolean'},
        'dry-run': {type: 'boolean'}
    }
});

if (values.help || !positionals.length) {
    console.log(help);
    process.exit(0);
}

const config = loadConfig();
const actor = values.by || process.env.USER || 'cli-author';
const [cmd] = positionals;

try {
    let result;
    if (cmd === 'status') {
        result = sourceImageStatus({pack: values.pack, config});
    } else if (cmd === 'inspect') {
        if (!values.target) throw new Error('inspect requires --target PATH');
        result = inspectSourceImage({pack: values.pack, target: values.target, config});
    } else if (cmd === 'update') {
        if (!values.target || !values.input) throw new Error('update requires --target PATH and --input FILE.png');
        result = updateSourceImage({
            pack: values.pack,
            target: values.target,
            inputPath: values.input,
            mode: values.mode,
            pbr: values.pbr,
            size: Number(values.size) || 16,
            margin: Number(values.margin ?? 1),
            expectSize: values['expect-size'] || null,
            prompt: values.prompt,
            note: values.note,
            by: actor,
            allowPinned: Boolean(values['allow-pinned']),
            dryRun: Boolean(values['dry-run']),
            config
        });
        if (!values['dry-run'] && values.pack === 'core') {
            syncIndexedTargets(result.lineageUpdates, {outDir: config.outDir});
        }
    } else if (cmd === 'batch') {
        const manifestEntries = values.manifest
            ? (JSON.parse(readFileSync(resolve(values.manifest), 'utf8')).entries || JSON.parse(readFileSync(resolve(values.manifest), 'utf8')))
            : [];
        result = batchUpdateSourceImages({
            pack: values.pack,
            entries: Array.isArray(manifestEntries) ? manifestEntries : [],
            fromDir: values['from-dir'] || null,
            targetPrefix: values['target-prefix'] || null,
            mode: values.mode,
            pbr: values.pbr,
            by: actor,
            note: values.note,
            allowPinned: Boolean(values['allow-pinned']),
            dryRun: Boolean(values['dry-run']),
            config
        });
        if (!values['dry-run'] && values.pack === 'core') {
            syncIndexedTargets(result.lineageUpdates, {outDir: config.outDir});
        }
    } else if (cmd === 'resync') {
        result = resyncSourceImages({
            pack: values.pack,
            onlyDrifted: Boolean(values['only-drifted']),
            includeLegacyArtwork: Boolean(values['include-legacy-artwork']),
            pbr: values.pbr !== 'auto' ? values.pbr : null,
            by: actor,
            dryRun: Boolean(values['dry-run']),
            config
        });
        if (!values['dry-run'] && values.pack === 'core' && Object.keys(result.lineageUpdates || {}).length) {
            syncIndexedTargets(result.lineageUpdates, {outDir: config.outDir});
        }
    } else if (cmd === 'rollback') {
        if (!values.target) throw new Error('rollback requires --target PATH');
        result = rollbackSourceImage({
            pack: values.pack,
            target: values.target,
            revision: values.revision !== undefined ? Number(values.revision) : null,
            sha: values.sha || null,
            by: actor,
            note: values.note,
            allowPinned: Boolean(values['allow-pinned']),
            config
        });
        if (values.pack === 'core') {
            syncIndexedTargets(result.lineageUpdates, {outDir: config.outDir});
        }
    } else {
        throw new Error(`Unknown subcommand '${cmd}'; run with --help`);
    }
    const {previewDataUrl: _omitPreview, lineageUpdates: _omitLin, ...printable} = result;
    console.log(JSON.stringify(printable, null, 2));
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
