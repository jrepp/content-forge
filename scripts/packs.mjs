// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {delimiter, join} from 'node:path';
import {parseArgs} from 'node:util';
import {loadConfig, repoRoot} from './config.mjs';
import {discoverContentPacks, selectContentPack, contentRequests, scanModAssets} from './content-packs.mjs';

function walkFiles(dir, out = []) {
    if (!existsSync(dir)) return out;
    for (const entry of readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name))) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, out);
        else if (entry.isFile()) out.push(full);
    }
    return out;
}

export function resolveStackReadiness(config, stackId = 'enigmatica_2_179') {
    const stackDoc = JSON.parse(readFileSync(join(repoRoot, 'stack-targets.json'), 'utf8'));
    const stack = (stackDoc.stacks || []).find(s => s.id === stackId) || stackDoc.stacks?.[0];
    if (!stack) throw new Error(`Unknown stack target: ${stackId}`);

    const discovered = new Map(discoverContentPacks(config).map(p => [p.id, p]));
    const entriesById = new Map((stack.entries || []).map(e => [e.id, e]));
    const visited = new Set(), orderedSlots = [];

    const visit = id => {
        if (visited.has(id)) return;
        visited.add(id);
        const slot = entriesById.get(id);
        if (!slot) return;
        for (const dep of slot.dependsOn || []) visit(dep);
        orderedSlots.push(slot);
    };
    for (const slot of stack.entries || []) visit(slot.id);

    const seenPacks = new Set();
    const packRows = [];
    const contentDirectories = [];
    const missingCoreRefs = [];

    for (const slot of orderedSlots) {
        for (const pkgId of slot.packages || []) {
            if (seenPacks.has(pkgId) || !discovered.has(pkgId)) continue;
            seenPacks.add(pkgId);
            const meta = discovered.get(pkgId);
            const pack = selectContentPack(config, pkgId);
            const resourceRoot = pack.kind === 'core' ? config.outDir : pack.resources;
            // Data-only server packs still contribute recipes and quests. Minosoft
            // only accepts loose content roots with an actual assets directory.
            if (pack.kind === 'core' || existsSync(join(resourceRoot, 'assets'))) contentDirectories.push(resourceRoot);

            const hasPackMcmeta = existsSync(join(resourceRoot, 'pack.mcmeta'));
            const hasFabricMod = pack.kind === 'core' ? null : existsSync(join(resourceRoot, 'fabric.mod.json'));
            let assetCount = 0;

            if (pack.kind === 'mod') {
                const scanned = scanModAssets(pack, {measure: false});
                assetCount = scanned.rows.length;
                for (const file of walkFiles(join(resourceRoot, 'assets'))) {
                    if (!file.endsWith('.json') || !file.includes('/models/')) continue;
                    const doc = JSON.parse(readFileSync(file, 'utf8'));
                    if (typeof doc.parent === 'string' && (doc.parent.startsWith('minecraft:') || !doc.parent.includes(':'))) {
                        const rel = doc.parent.replace(/^minecraft:/, '');
                        if (!rel.startsWith('builtin/') && !existsSync(join(config.outDir, `assets/minecraft/models/${rel}.json`))) {
                            missingCoreRefs.push({pack: pkgId, file, missing: `assets/minecraft/models/${rel}.json`});
                        }
                    }
                    for (const tex of Object.values(doc.textures || {})) {
                        if (typeof tex === 'string' && !tex.startsWith('#') && (tex.startsWith('minecraft:') || !tex.includes(':'))) {
                            const rel = tex.replace(/^minecraft:/, '');
                            if (!existsSync(join(config.outDir, `assets/minecraft/textures/${rel}.png`))) {
                                missingCoreRefs.push({pack: pkgId, file, missing: `assets/minecraft/textures/${rel}.png`});
                            }
                        }
                    }
                }
            } else {
                const provFile = join(config.outDir, 'provenance.json');
                assetCount = existsSync(provFile) ? (JSON.parse(readFileSync(provFile, 'utf8')).targets?.length || 0) : 0;
            }

            packRows.push({
                id: pkgId,
                kind: pack.kind,
                name: meta.name,
                slot: slot.id,
                legacyMod: slot.legacyMod,
                resourceRoot,
                hasPackMcmeta,
                hasFabricMod,
                assetCount,
                openRequests: contentRequests(pack).length
            });
        }
    }

    return {
        schema: 1,
        stack: stack.id,
        name: stack.name,
        baseline: stack.baseline,
        consumer: stack.consumer,
        recovery: stack.recovery,
        readyForClientCompose: missingCoreRefs.length === 0 && packRows.every(p => p.hasPackMcmeta || p.hasFabricMod),
        packCount: packRows.length,
        missingCoreRefs,
        contentDirectories,
        minosoftContentDirectoriesEnv: contentDirectories.join(delimiter),
        packs: packRows
    };
}

export function ensureForgePackHeaders(config, {dryRun = false} = {}) {
    const stackDoc = JSON.parse(readFileSync(join(repoRoot, 'stack-targets.json'), 'utf8'));
    const slots = stackDoc.stacks?.[0]?.entries || [];
    const updated = [];

    for (const info of discoverContentPacks(config)) {
        if (info.kind !== 'mod' || !info.id.startsWith('forge_')) continue;
        const pack = selectContentPack(config, info.id);
        const slot = slots.find(s => (s.packages || []).includes(info.id));
        const desc = slot ? `${info.name} — ${slot.legacyMod} replacement for Minosoft 1.20.4` : `${info.name} assets and data for Minecraft 1.20.4`;

        const mcmetaPath = join(pack.resources, 'pack.mcmeta');
        const fabricPath = join(pack.resources, 'fabric.mod.json');

        if (!existsSync(mcmetaPath)) {
            if (!dryRun) {
                writeFileSync(mcmetaPath, JSON.stringify({
                    pack: {pack_format: 22, description: desc}
                }, null, 2) + '\n');
            }
            updated.push({pack: info.id, file: 'pack.mcmeta'});
        }
        if (!existsSync(fabricPath)) {
            if (!dryRun) {
                writeFileSync(fabricPath, JSON.stringify({
                    schemaVersion: 1,
                    id: info.id,
                    version: '0.1.0',
                    name: info.name,
                    description: desc,
                    environment: '*',
                    license: 'GPL-3.0-or-later',
                    depends: {
                        minecraft: '1.20.4',
                        fabricloader: '>=0.15.11'
                    }
                }, null, 2) + '\n');
            }
            updated.push({pack: info.id, file: 'fabric.mod.json'});
        }
    }
    return {schema: 1, dryRun, updatedCount: updated.length, updated};
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const {values, positionals} = parseArgs({
        allowPositionals: true,
        options: {
            pack: {type: 'string', default: 'core'},
            stack: {type: 'string', default: 'enigmatica_2_179'},
            'dry-run': {type: 'boolean', default: false}
        }
    });
    try {
        const config = loadConfig();
        const command = positionals[0] || 'list';
        if (positionals.length > 1) throw new Error('Unexpected arguments');
        let data = null;
        if (command === 'list') data = discoverContentPacks(config);
        else if (command === 'stack') data = resolveStackReadiness(config, values.stack);
        else if (command === 'headers') data = ensureForgePackHeaders(config, {dryRun: values['dry-run']});
        else {
            const pack = selectContentPack(config, values.pack);
            if (command === 'requests') data = contentRequests(pack);
            else if (command === 'inspect') {
                data = {...pack, requests: contentRequests(pack), assets: pack.kind === 'mod' ? scanModAssets(pack).rows : undefined};
            }
        }
        if (!data) throw new Error('Usage: npm run packs -- list|inspect|requests|stack|headers [--pack ID] [--stack ID]');
        console.log(JSON.stringify(data, null, 2));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}
