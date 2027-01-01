// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {userInfo} from 'node:os';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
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
  ./forge schema
  ./forge parse <ref...>
  ./forge inspect <ref> [--remote URL] [--token cf_...]
  ./forge commands [--ref <ref>...] [--stdin] [--role author|reviewer]
  ./forge query <assets|cohorts|cohort-entries|directives|families|packs|actors|clips|world-biomes|world-scenes|world-gaps|corners|documents|trajectory|enigmatica|jobs> [filters]
  ./forge act <command-id> [--ref <ref>...] [--stdin] [--param key=value...] [--remote URL] [--token cf_...]
  ./forge batch [--file playbook.json | --stdin] [--continue-on-error] [--remote URL] [--token cf_...]
  ./forge check [plan|lab|e2|full]
  ./forge lab next [mods] [--shard 1/3]
  ./forge lab textures [mods] [--limit 12]
  ./forge distribution --help
  ./forge lab --help
  ./forge find <term>

Use --compact for single-line domain JSON or --refs-only for one URI per line
with parse, commands and query. Pass these lines directly to --stdin.

Composable UNIX pipe examples:
  node scripts/forge.mjs act corner.compose
  node scripts/forge.mjs query corners --issues true
  node scripts/forge.mjs query corners --size-override 4x
  ./forge query references --pack forge_logistics --priority P0
  ./forge inspect e2:appliedenergistics2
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

const OPTIONS = {
        help: {type: 'boolean'},
        stdin: {type: 'boolean'},
        file: {type: 'string'},
        'continue-on-error': {type: 'boolean'},
        compact: {type: 'boolean'},
        'refs-only': {type: 'boolean'},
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
        slot: {type: 'string'},
        priority: {type: 'string'},
        suite: {type: 'string'},
        size: {type: 'string'},
        'size-override': {type: 'string'},
        issues: {type: 'string'},
        paired: {type: 'string'},
        limit: {type: 'string'},
        offset: {type: 'string'}
    };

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

function printResult(result, compact, refsOnly = false) {
    if (refsOnly) {
        const selection = result?.selection || result?.refs?.map(ref => typeof ref === 'string' ? ref : ref.uri) || [];
        process.stdout.write(selection.join('\n') + (selection.length ? '\n' : ''));
        return;
    }
    console.log(JSON.stringify(result, null, compact ? 0 : 2));
}

export async function runForgeCli(argv = process.argv.slice(2)) {
    if (argv[0] === 'check') {
        const {runCheck} = await import('./agent-check.mjs');
        const [mode = 'plan', ...extra] = argv.slice(1);
        if(mode==='--help'||mode==='help')return console.log('./forge check [plan|lab|e2|full]\nInspect prerequisites, run lab tests, run E2 and lab tests, or require the full suite. Skips fail the check.');
        printResult(runCheck(mode, extra), true);
        return;
    }
    if (argv[0] === "distribution") {
        const {distribution} = await import("./distribution.mjs");
        return distribution(loadConfig(),argv.slice(1));
    }
    if (argv[0] === 'lab') {
        const {runLabCli} = await import('./lab-cli.mjs');
        await runLabCli(argv.slice(1));
        return;
    }
    let values, positionals;
    try {
        ({values, positionals} = parseArgs({args: argv, allowPositionals: true, options: OPTIONS}));
    } catch (error) {
        throw new Error(`Invalid arguments: ${error.message}. Run ./forge --help for usage.`);
    }
    if (values.help || !positionals.length || positionals[0]==='help') {
        console.log(HELP);
        return;
    }

    const [subcommand, ...rest] = positionals;
    if (values['size-override'] !== undefined) {
        if (subcommand !== 'query' || rest[0] !== 'corners' || values.size !== undefined ||
            !/^[1-4]x$/.test(values['size-override'])) {
            throw new Error('Use query corners --size-override 1x..4x without the --size filter.');
        }
        values.sizeOverride = values['size-override'];
    }
    if (values['refs-only'] && ['act', 'batch'].includes(subcommand)) throw new Error('--refs-only is read-only and cannot be used with act or batch');
    const remote = values.remote || process.env.FORGE_REMOTE || '';
    const token = values.token || process.env.FORGE_TOKEN || '';
    const actorRole = ['author', 'reviewer'].includes(values.role) ? values.role : 'author';
    const actorName = values.by || process.env.FORGE_AUTHOR || userInfo().username || 'cli-operator';
    if (values['refs-only'] && !['parse', 'commands', 'query'].includes(subcommand)) throw new Error('--refs-only is available with parse, commands, and query');

    if (subcommand === 'schema') {
        const out = remote ? await remoteFetch(remote, '/api/domain', {token}) : domainSchema();
        printResult(out, values.compact);
        return;
    }

    if (subcommand === 'find') {
        const term = rest.join(' ').trim().toLowerCase();
        if (!term) throw new Error('find requires a search term');
        const schema = domainSchema();
        const entities = Object.entries(schema.entities || {}).flatMap(([id, entity]) =>
            [id, entity.label, entity.description, entity.uriExample].some(value => String(value || '').toLowerCase().includes(term))
                ? [{type: 'entity', id, ...entity}] : []);
        const commands = (schema.commands || []).filter(command =>
            [command.id, command.title, command.shortLabel, command.category, command.description,
                ...(command.params || []).flatMap(param => [param.name, param.label, param.type])]
                .some(value => String(value || '').toLowerCase().includes(term)));
        printResult({schema: 1, term, entities, commands}, values.compact);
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
        printResult({
            schema: 1,
            selection: refs.map(r => r.uri),
            refs,
            applicableCommands: applicableCommands(refs, {role: actorRole}).map(c => c.id)
        }, values.compact, values['refs-only']);
        return;
    }

    if (subcommand === 'commands') {
        const inputs = [...rest, ...collectRefs()];
        const refs = normalizeSelection(inputs, {defaultPack: values.pack || 'core'});
        const cmds = applicableCommands(refs, {role: actorRole, includeGlobal: refs.length === 0});
        printResult({
            schema: 1,
            selection: refs.map(r => r.uri),
            role: actorRole,
            commands: cmds
        }, values.compact, values['refs-only']);
        return;
    }

    if (remote) {
        if (subcommand === 'inspect') {
            const target = rest[0] || collectRefs()[0];
            if (!target) throw new Error('inspect requires a target ref');
            const out = await remoteFetch(remote, `/api/domain/inspect?ref=${encodeURIComponent(target)}`, {token});
            printResult(out, values.compact);
            return;
        }
        if (subcommand === 'query') {
            const domain = rest[0] || 'assets';
            const params = new URLSearchParams({domain});
            for (const key of ['pack', 'stack', 'stage', 'role', 'cohort', 'decision', 'liveStatus', 'q', 'kind', 'status', 'category', 'family', 'producer', 'grade', 'group', 'priority', 'slot', 'suite', 'size', 'sizeOverride', 'issues', 'paired', 'limit', 'offset']) {
                if (values[key] !== undefined) params.set(key, values[key]);
            }
            const out = await remoteFetch(remote, `/api/domain/query?${params}`, {token});
            printResult(out, values.compact, values['refs-only']);
            return;
        }
        if (subcommand === 'batch') {
            const raw = values.file ? readFileSync(values.file, 'utf8') : readFileSync(0, 'utf8');
            const parsed = JSON.parse(raw);
            const payload = parsed?.batchSpec ? parsed.batchSpec : (Array.isArray(parsed) ? {steps: parsed} : parsed);
            if (values['continue-on-error']) payload.stopOnError = false;
            const out = await remoteFetch(remote, '/api/domain/batch', {token, body: payload});
            printResult(out, values.compact);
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
            printResult(out, values.compact);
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
            printResult(await inspectDomainEntity(target, ctx), values.compact);
            return;
        }
        if (subcommand === 'query') {
            const domain = rest[0] || 'assets';
            const filters = {};
            for (const key of ['pack', 'stack', 'stage', 'role', 'cohort', 'decision', 'liveStatus', 'q', 'kind', 'status', 'category', 'family', 'producer', 'grade', 'group', 'priority', 'slot', 'suite', 'size', 'sizeOverride', 'issues', 'paired', 'limit', 'offset']) {
                if (values[key] !== undefined) filters[key] = values[key];
            }
            printResult(queryDomainEntities(domain, filters, ctx), values.compact, values['refs-only']);
            return;
        }
        if (subcommand === 'batch') {
            const raw = values.file ? readFileSync(values.file, 'utf8') : readFileSync(0, 'utf8');
            const parsed = JSON.parse(raw);
            const payload = parsed?.batchSpec ? parsed.batchSpec : (Array.isArray(parsed) ? {steps: parsed} : parsed);
            if (values['continue-on-error']) payload.stopOnError = false;
            const out = await executeDomainBatch(payload, ctx);
            printResult(out, values.compact);
            if (!out.ok) process.exitCode = 1;
            return;
        }
        if (subcommand === 'act') {
            const commandId = rest[0];
            if (!commandId) throw new Error('act requires a command ID (e.g. directive.queue, cohort.build)');
            const refs = normalizeSelection([...rest.slice(1), ...collectRefs()], {defaultPack: values.pack || 'core'});
            const params = parseParamPairs(values.param || []);
            const out = await executeDomainCommand({command: commandId, selection: refs, params}, ctx);
            printResult(out, values.compact);
            return;
        }
        throw new Error(`Unknown subcommand: ${subcommand}; pass --help for usage`);
    } finally {
        for (const cat of catalogs.values()) cat.close();
        store.close();
    }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    runForgeCli().catch(err => {
        console.error(err.message);
        process.exitCode = 1;
    });
}
