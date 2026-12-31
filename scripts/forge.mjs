// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {userInfo} from 'node:os';
import {readFileSync} from 'node:fs';
import {loadConfig} from './config.mjs';
import {catalogOptions} from './content-packs.mjs';
import {
    parseForgeRef,
    normalizeSelection,
    applicableCommands
} from './domain.js';
import {WorkspaceStore} from './workspace/store.mjs';
import {AssetCatalog} from './workspace/asset-catalog.mjs';
import {
    domainSchema,
    inspectDomainEntity,
    queryDomainEntities,
    executeDomainCommand,
    executeDomainBatch
} from './workspace/domain-service.mjs';

const HELP = `Content Forge · Unified Domain & Composable Interaction CLI
Usage:
  npm run forge -- schema
  npm run forge -- parse <ref...>
  npm run forge -- inspect <ref> [--remote URL] [--token cf_...]
  npm run forge -- commands [--ref <ref>...] [--stdin] [--role author|reviewer]
  npm run forge -- query <assets|cohorts|cohort-entries|directives|families|packs|actors|clips|world-biomes|world-scenes|world-gaps|corners|documents|trajectory|enigmatica|jobs> [filters]
  npm run forge -- act <command-id> [--ref <ref>...] [--stdin] [--param key=value...] [--remote URL] [--token cf_...]
  npm run forge -- batch [--file playbook.json | --stdin] [--continue-on-error] [--remote URL] [--token cf_...]

Composable UNIX pipe examples:
  node scripts/forge.mjs act corner.compose
  node scripts/forge.mjs query corners --issues true
  node scripts/forge.mjs query trajectory --pack forge_machinery
  node scripts/forge.mjs act pack.reconcile --ref forge_machinery
  node scripts/forge.mjs act world.grade-harmony --ref world:enigmatica_2_179 --param dryRun=true
  node scripts/forge.mjs inspect world:enigmatica_2_179
  node scripts/forge.mjs query world-gaps --stack enigmatica_2_179 --kind missing-transition-variant
  node scripts/forge.mjs inspect artwork-models-001#minecraft:crimson_nylium
  node scripts/forge.mjs act paint.inspect --ref assets/minecraft/textures/item/apple.png
  node scripts/forge.mjs query clips --pack seven_kettles --paired true \\
    | node scripts/forge.mjs act directive.queue --stdin --param agentRole=testing
  node scripts/forge.mjs query assets --pack core --kind models --q nylium --limit 4 \\
    | node scripts/forge.mjs act cohort.build --stdin --param title="Nylium Study"

Accepted ForgeRef shorthands & canonical URIs:
  forge:pack/core                                       | core
  forge:asset/core/assets/minecraft/textures/...png     | assets/minecraft/textures/...png
  forge:actor/seven_kettles/glass_widow                 | actor:seven_kettles/glass_widow
  forge:clip/seven_kettles/glass_widow#animation...walk | clip:seven_kettles/glass_widow#animation...walk
  forge:design/block:minecraft:crimson_nylium           | block:minecraft:crimson_nylium | minecraft:crimson_nylium
  forge:cohort/artwork-models-001                       | artwork-models-001 | /reviews/artwork-models-001.html
  forge:cohort/artwork-models-001#minecraft:bedrock     | artwork-models-001#minecraft:bedrock
  forge:passage/seven_kettles/ferryman                  | passage:seven_kettles/ferryman (also story, subject, lore)
  forge:directive/dir-8f3a12                            | dir-8f3a12
  forge:family/ingots                                   | ingots | family:ingots
  forge:reference/enigmatica2/thermalexpansion          | e2:thermalexpansion`;

const {values, positionals} = parseArgs({
    allowPositionals: true,
    options: {
        help: {type: 'boolean'},
        stdin: {type: 'boolean'},
        file: {type: 'string'},
        'continue-on-error': {type: 'boolean'},
        remote: {type: 'string'},
        token: {type: 'string'},
        by: {type: 'string'},
        role: {type: 'string'},
        stage: {type: 'string'},
        ref: {type: 'string', multiple: true},
        param: {type: 'string', multiple: true},
        pack: {type: 'string'},
        stack: {type: 'string'},
        cohort: {type: 'string'},
        decision: {type: 'string'},
        liveStatus: {type: 'string'},
        q: {type: 'string'},
        kind: {type: 'string'},
        status: {type: 'string'},
        category: {type: 'string'},
        family: {type: 'string'},
        producer: {type: 'string'},
        grade: {type: 'string'},
        group: {type: 'string'},
        priority: {type: 'string'},
        suite: {type: 'string'},
        size: {type: 'string'},
        issues: {type: 'string'},
        paired: {type: 'string'},
        limit: {type: 'string'},
        offset: {type: 'string'}
    }
});

function readStdinRefs() {
    const raw = readFileSync(0, 'utf8').trim();
    if (!raw) return [];
    if (raw.startsWith('{') || raw.startsWith('[')) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
        if (Array.isArray(parsed.selection)) return parsed.selection;
        if (Array.isArray(parsed.refs)) return parsed.refs;
        if (Array.isArray(parsed.producedRefs)) return parsed.producedRefs;
        if (parsed.ref) return [parsed.ref];
        return [];
    }
    return raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

function parseParamPairs(pairs = []) {
    const out = {};
    for (const pair of pairs) {
        const eq = pair.indexOf('=');
        if (eq < 1) throw new Error(`Expected --param key=value, got: ${pair}`);
        out[pair.slice(0, eq).trim()] = pair.slice(eq + 1);
    }
    return out;
}

async function remoteFetch(baseUrl, path, {token, body} = {}) {
    const base = baseUrl.replace(/\/+$/, '');
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    else headers.Origin = base;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${base}${path}`, {
        method: body !== undefined ? 'POST' : 'GET',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const payload = await res.json();
    if (!res.ok) throw new Error(payload.error || `Remote HTTP ${res.status}`);
    return payload;
}

async function main() {
    if (values.help || !positionals.length) {
        console.log(HELP);
        return;
    }

    const [subcommand, ...rest] = positionals;
    const remote = values.remote || process.env.FORGE_REMOTE || '';
    const token = values.token || process.env.FORGE_TOKEN || '';
    const actorRole = ['author', 'reviewer'].includes(values.role) ? values.role : 'author';
    const actorName = values.by || process.env.FORGE_AUTHOR || userInfo().username || 'cli-operator';

    if (subcommand === 'schema') {
        const out = remote ? await remoteFetch(remote, '/api/domain', {token}) : domainSchema();
        console.log(JSON.stringify(out, null, 2));
        return;
    }

    const collectRefs = () => {
        const list = [...(values.ref || [])];
        if (values.stdin) list.push(...readStdinRefs());
        return list;
    };

    if (subcommand === 'parse') {
        const inputs = [...rest, ...collectRefs()];
        if (!inputs.length) throw new Error('Pass one or more refs to parse');
        const refs = normalizeSelection(inputs, {defaultPack: values.pack || 'core'});
        console.log(JSON.stringify({
            schema: 1,
            selection: refs.map(r => r.uri),
            refs,
            applicableCommands: applicableCommands(refs, {role: actorRole}).map(c => c.id)
        }, null, 2));
        return;
    }

    if (subcommand === 'commands') {
        const inputs = [...rest, ...collectRefs()];
        const refs = normalizeSelection(inputs, {defaultPack: values.pack || 'core'});
        const cmds = applicableCommands(refs, {role: actorRole, includeGlobal: refs.length === 0});
        console.log(JSON.stringify({
            schema: 1,
            selection: refs.map(r => r.uri),
            role: actorRole,
            commands: cmds
        }, null, 2));
        return;
    }

    if (remote) {
        if (subcommand === 'inspect') {
            const target = rest[0] || collectRefs()[0];
            if (!target) throw new Error('inspect requires a target ref');
            const out = await remoteFetch(remote, `/api/domain/inspect?ref=${encodeURIComponent(target)}`, {token});
            console.log(JSON.stringify(out, null, 2));
            return;
        }
        if (subcommand === 'query') {
            const domain = rest[0] || 'assets';
            const params = new URLSearchParams({domain});
            for (const key of ['pack', 'stack', 'stage', 'role', 'cohort', 'decision', 'liveStatus', 'q', 'kind', 'status', 'category', 'family', 'producer', 'grade', 'group', 'priority', 'suite', 'size', 'issues', 'paired', 'limit', 'offset']) {
                if (values[key] !== undefined) params.set(key, values[key]);
            }
            const out = await remoteFetch(remote, `/api/domain/query?${params}`, {token});
            console.log(JSON.stringify(out, null, 2));
            return;
        }
        if (subcommand === 'batch') {
            const raw = values.file ? readFileSync(values.file, 'utf8') : readFileSync(0, 'utf8');
            const parsed = JSON.parse(raw);
            const payload = parsed?.batchSpec ? parsed.batchSpec : (Array.isArray(parsed) ? {steps: parsed} : parsed);
            if (values['continue-on-error']) payload.stopOnError = false;
            const out = await remoteFetch(remote, '/api/domain/batch', {token, body: payload});
            console.log(JSON.stringify(out, null, 2));
            if (!out.ok) process.exitCode = 1;
            return;
        }
        if (subcommand === 'act') {
            const commandId = rest[0];
            if (!commandId) throw new Error('act requires a command ID (e.g. directive.queue, cohort.build)');
            const refs = normalizeSelection([...rest.slice(1), ...collectRefs()], {defaultPack: values.pack || 'core'});
            const params = parseParamPairs(values.param || []);
            const out = await remoteFetch(remote, '/api/domain/act', {
                token,
                body: {command: commandId, selection: refs.map(r => r.uri), params}
            });
            console.log(JSON.stringify(out, null, 2));
            return;
        }
        throw new Error(`Unknown subcommand: ${subcommand}`);
    }

    // Local direct execution against .forge-workspace SQLite stores
    const config = loadConfig();
    const store = new WorkspaceStore({repoRoot: config.repoRoot});
    const catalogs = new Map();
    const packConfig = {repoRoot: config.repoRoot, outDir: config.outDir};
    const scopedAssets = (id = 'core') => {
        if (catalogs.has(id)) return catalogs.get(id);
        const cat = new AssetCatalog(catalogOptions(packConfig, id));
        catalogs.set(id, cat);
        return cat;
    };
    const ctx = {
        repoRoot: config.repoRoot,
        outDir: config.outDir,
        packConfig,
        runtimeConfig: config,
        store,
        scopedAssets,
        actor: {name: actorName, role: actorRole}
    };

    try {
        if (subcommand === 'inspect') {
            const target = rest[0] || collectRefs()[0];
            if (!target) throw new Error('inspect requires a target ref');
            console.log(JSON.stringify(await inspectDomainEntity(target, ctx), null, 2));
            return;
        }
        if (subcommand === 'query') {
            const domain = rest[0] || 'assets';
            const filters = {};
            for (const key of ['pack', 'stack', 'stage', 'role', 'cohort', 'decision', 'liveStatus', 'q', 'kind', 'status', 'category', 'family', 'producer', 'grade', 'group', 'priority', 'suite', 'size', 'issues', 'paired', 'limit', 'offset']) {
                if (values[key] !== undefined) filters[key] = values[key];
            }
            console.log(JSON.stringify(queryDomainEntities(domain, filters, ctx), null, 2));
            return;
        }
        if (subcommand === 'batch') {
            const raw = values.file ? readFileSync(values.file, 'utf8') : readFileSync(0, 'utf8');
            const parsed = JSON.parse(raw);
            const payload = parsed?.batchSpec ? parsed.batchSpec : (Array.isArray(parsed) ? {steps: parsed} : parsed);
            if (values['continue-on-error']) payload.stopOnError = false;
            const out = await executeDomainBatch(payload, ctx);
            console.log(JSON.stringify(out, null, 2));
            if (!out.ok) process.exitCode = 1;
            return;
        }
        if (subcommand === 'act') {
            const commandId = rest[0];
            if (!commandId) throw new Error('act requires a command ID (e.g. directive.queue, cohort.build)');
            const refs = normalizeSelection([...rest.slice(1), ...collectRefs()], {defaultPack: values.pack || 'core'});
            const params = parseParamPairs(values.param || []);
            const out = await executeDomainCommand({command: commandId, selection: refs, params}, ctx);
            console.log(JSON.stringify(out, null, 2));
            return;
        }
        throw new Error(`Unknown subcommand: ${subcommand}; pass --help for usage`);
    } finally {
        for (const cat of catalogs.values()) cat.close();
        store.close();
    }
}

main().catch(err => {
    console.error(err.message);
    process.exitCode = 1;
});
