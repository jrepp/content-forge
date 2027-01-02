// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isomorphic Domain Kernel & Composable Interaction Model shared across
// Workspace Services (.mjs), Unified CLI (scripts/forge.mjs), and Browser UI (/platform.js).

export const DOMAIN_SCHEMA_VERSION = 1;
export const DOCUMENT_KINDS = Object.freeze(['story', 'passage', 'subject', 'lore']);

export const ENTITY_TYPES = Object.freeze({
    pack: {
        kind: 'pack',
        label: 'Content Pack',
        uriExample: 'forge:pack/core',
        description: 'Authoring or target resource/mod package with isolated catalog, budgets, and worldgen.'
    },
    asset: {
        kind: 'asset',
        label: 'Pack Asset',
        uriExample: 'forge:asset/core/assets/minecraft/textures/block/crimson_nylium.png',
        description: 'Concrete pack-relative resource output (texture, model, blockstate, structure, sound, worldgen).'
    },
    design: {
        kind: 'design',
        label: 'Design Brief',
        uriExample: 'forge:design/block:minecraft:crimson_nylium',
        description: 'Versioned artistic and structural guidance in db/design-properties.json.'
    },
    family: {
        kind: 'family',
        label: 'Editable Source Family',
        uriExample: 'forge:family/ingots',
        description: 'Retained Blockbench .bbmodel source and immutable revision lineage.'
    },
    candidate: {
        kind: 'candidate',
        label: 'Export Candidate',
        uriExample: 'forge:candidate/<sha256>',
        description: 'Toolchain-verified export artifact bundle produced from a saved family revision.'
    },
    cohort: {
        kind: 'cohort',
        label: '3D Review Cohort',
        uriExample: 'forge:cohort/artwork-models-001',
        description: 'Bounded 1–12 asset Three.js 3D studio inspection sheet and snapshot.'
    },
    'cohort-entry': {
        kind: 'cohort-entry',
        label: '3D Cohort Entry',
        uriExample: 'forge:cohort/artwork-models-001#minecraft:crimson_nylium',
        description: 'Individual model/block/texture member inside a snapshot-verified 3D review cohort.'
    },
    'stack-slot': {
        kind: 'stack-slot',
        label: 'Target Stack Capability Slot',
        uriExample: 'forge:stack-slot/enigmatica2-minosoft/core_vanilla_replacement',
        description: 'Replacement capability slot mapping legacy modpack features to authored packages and dependencies.'
    },
    directive: {
        kind: 'directive',
        label: 'Agent Directive',
        uriExample: 'forge:directive/dir-8a4c12f0',
        description: 'Versioned task-orchestration work item for generation, testing, worldgen, integration, or audit agents.'
    },
    reference: {
        kind: 'reference',
        label: 'Reference Mod Object',
        uriExample: 'forge:reference/enigmatica2/thermalexpansion',
        description: 'Indexed upstream mod or JAR asset in a target reference stack (e.g. Enigmatica 2 1.79).'
    },
    runtime: {
        kind: 'runtime',
        label: 'Managed Runtime',
        uriExample: 'forge:runtime/minosoft',
        description: 'Local consumer or reference process (Minosoft, Minecraft Java, Fabric/NeoForge RCON server).'
    },
    job: {
        kind: 'job',
        label: 'Background Job',
        uriExample: 'forge:job/<uuid>',
        description: 'Durable asynchronous execution record with crash recovery and real-time SSE progress.'
    },
    actor: {
        kind: 'actor',
        label: 'Character Actor',
        uriExample: 'forge:actor/seven_kettles/glass_widow',
        description: 'Retained Blockbench character or entity rig with Blockbench/Minosoft preview sheets and animation clips.'
    },
    clip: {
        kind: 'clip',
        label: 'Animation Clip',
        uriExample: 'forge:clip/seven_kettles/glass_widow#animation.glass_widow.walk',
        description: 'Pose-indexed character turnaround or animation clip with paired renderer timings, motion cues, and proofs.'
    },
    'world-biome': {
        kind: 'world-biome',
        label: 'World Biome Ecology',
        uriExample: 'forge:world-biome/seven_kettles:desecrated_swamp',
        description: 'Biome atmosphere, natural terrain strata, co-spawning modpack structures, OKLCH palette harmony, and shader grading.'
    },
    'world-scene': {
        kind: 'world-scene',
        label: 'Generated World Scene',
        uriExample: 'forge:world-scene/enigmatica_2_179/forge_machinery:foundry_outpost',
        description: '3D voxel structure or connected modpack world composition with spatial block adjacency, color harmony, and content gaps.'
    },
    corner: {
        kind: 'corner',
        label: 'Asset Corner',
        uriExample: 'forge:corner/corner-foundry-smeltery',
        description: '4×3×4 L-shaped diorama combining co-located blocks, transition stairs/slabs, machines, lighting, and items for bug and polish evaluation.'
    },
    story: {
        kind: 'story',
        label: 'Story',
        uriExample: 'forge:story/seven_kettles/low_crossing',
        description: 'Ordered outline of passages.'
    },
    passage: {
        kind: 'passage',
        label: 'Passage',
        uriExample: 'forge:passage/seven_kettles/ferryman',
        description: 'Script, book or messages. Every line keeps its ID for good.'
    },
    subject: {
        kind: 'subject',
        label: 'Story Subject',
        uriExample: 'forge:subject/seven_kettles/ferryman',
        description: 'Named character, item, place, group or event that texts and lore refer to.'
    },
    lore: {
        kind: 'lore',
        label: 'Lore',
        uriExample: 'forge:lore/seven_kettles/7qd2',
        description: 'One thing that is true in the story, who knows it and whether players can find out.'
    }
});

export const EVIDENCE_TIERS = Object.freeze([
    {
        rank: 1,
        id: 'fixture-synthetic',
        label: 'Synthetic Fixture',
        authority: 'diagnostic-only',
        tone: 'neutral',
        grantsReleaseApproval: false,
        summary: 'Automated structural or codec test fixture; proves pipeline behavior, not artwork quality.'
    },
    {
        rank: 2,
        id: 'design-guidance',
        label: 'Design Brief',
        authority: 'authoring-guidance',
        tone: 'neutral',
        grantsReleaseApproval: false,
        summary: 'Versioned silhouette, material, palette, and behavior prose in db/design-properties.json.'
    },
    {
        rank: 3,
        id: 'directive-task',
        label: 'Agent Directive',
        authority: 'task-orchestration-only',
        tone: 'gold',
        grantsReleaseApproval: false,
        summary: 'Actionable work item for generation/testing agents; completion produces a candidate, not approval.'
    },
    {
        rank: 4,
        id: 'studio-preview',
        label: '3D Studio Preview & Cohort Note',
        authority: 'studio-inspection-only',
        tone: 'mint',
        grantsReleaseApproval: false,
        summary: 'Three.js / offline raster model & UV inspection and cohort_decisions; requires in-game check.'
    },
    {
        rank: 5,
        id: 'catalog-grade',
        label: 'Catalog Batch Grade',
        authority: 'triage-assessment-only',
        tone: 'mint',
        grantsReleaseApproval: false,
        summary: 'Fingerprint-bound pass / needs-work / reject classification in catalog.sqlite.'
    },
    {
        rank: 6,
        id: 'consumer-evidence',
        label: 'Minosoft Consumer Capture',
        authority: 'consumer-verification',
        tone: 'mint',
        grantsReleaseApproval: false,
        summary: 'Same-composition in-engine Minosoft capture matching exact dependency SHA-256 hashes.'
    },
    {
        rank: 7,
        id: 'human-approval',
        label: 'Human Release Approval',
        authority: 'release-gate',
        tone: 'mint',
        grantsReleaseApproval: true,
        summary: 'Independent reviewer sign-off on current source + consumer evidence, or db/release-manifest.json.'
    }
]);

export function evidenceTierById(id) {
    return EVIDENCE_TIERS.find(t => t.id === id) || EVIDENCE_TIERS[0];
}

// Project a pack-relative target path (e.g. assets/minecraft/textures/block/oak_planks.png)
// into all canonical domain projections (logicalId, designKey, cohortSpec, resourceKind).
export function projectAssetTarget(target, defaultPack = 'core') {
    const clean = String(target || '').trim().replace(/^\/+/, '');
    const parts = clean.split('/');
    if (parts.length < 3 || (parts[0] !== 'assets' && parts[0] !== 'data')) {
        return {
            pack: defaultPack || 'core',
            target: clean,
            namespace: 'minecraft',
            resourceKind: 'other',
            category: null,
            slug: clean.split('/').pop() || clean,
            logicalId: null,
            designKey: null,
            cohortSpec: null
        };
    }
    const namespace = parts[1];
    const pack = defaultPack || (namespace === 'minecraft' ? 'core' : namespace);
    const section = parts[2];
    const rest = parts.slice(3).join('/');
    const noExt = rest.replace(/\.(json|png|ogg|nbt|mcmeta)$/i, '');
    let resourceKind = section;
    let category = null;
    let slug = noExt;
    let logicalId = `${namespace}:${noExt}`;
    let designKey = null;
    let cohortSpec = null;

    if (parts[0] === 'assets') {
        if (section === 'blockstates' && clean.endsWith('.json')) {
            category = 'block';
            slug = noExt;
            logicalId = `${namespace}:${slug}`;
            designKey = `block:${logicalId}`;
            cohortSpec = {id: logicalId, kind: 'block'};
        } else if (section === 'models' && clean.endsWith('.json')) {
            const sub = parts[3];
            if (sub === 'block' || sub === 'item') {
                category = sub;
                slug = parts.slice(4).join('/').replace(/\.json$/i, '');
                logicalId = `${namespace}:${slug}`;
                designKey = `${sub}:${logicalId}`;
                cohortSpec = {id: logicalId, kind: 'item', model: `${namespace}:${noExt}`};
            }
        } else if (section === 'textures' && clean.endsWith('.png')) {
            const sub = parts[3];
            if (sub === 'block' || sub === 'item') {
                category = sub;
                slug = parts.slice(4).join('/').replace(/\.png$/i, '');
                logicalId = `${namespace}:${slug}`;
                designKey = `${sub}:${logicalId}`;
            }
            cohortSpec = {id: `${namespace}:${noExt}`, kind: 'texture'};
        }
    }

    return {
        pack,
        target: clean,
        namespace,
        resourceKind,
        category,
        slug,
        logicalId,
        designKey,
        cohortSpec
    };
}

const KNOWN_RUNTIMES = new Set(['minosoft', 'minecraft-java', 'minecraft-server']);
const KNOWN_PACKS = new Set([
    'core', 'seven_kettles', 'veilstone', 'ashen_winter', 'lantern_road',
    'forge_smeltery', 'forge_machinery', 'forge_storage', 'forge_conduits', 'forge_reactors', 'forge_arcane',
    'forge_agrarian', 'forge_unification', 'forge_logistics', 'forge_utilities', 'forge_cybernetics', 'forge_quests'
]);

// Parse any canonical URI ("forge:...") OR human/CLI shorthand into a normalized ForgeRef.
export function parseForgeRef(input, {defaultPack = 'core'} = {}) {
    if (!input) throw new Error('Empty ForgeRef');
    if (typeof input === 'object' && input.uri && input.kind) return input;
    const raw = String(typeof input === 'object' ? (input.ref || input.target || input.id || '') : input).trim();
    if (!raw) throw new Error('Empty ForgeRef');

    // 1. Canonical forge:<kind>/<rest> URI
    if (raw.startsWith('forge:')) {
        const body = raw.slice(6);
        const slash = body.indexOf('/');
        if (slash < 1) throw new Error(`Malformed ForgeRef URI: ${raw}`);
        const prefix = body.slice(0, slash);
        const rest = body.slice(slash + 1);

        if (prefix === 'pack') {
            const pack = rest.trim();
            return {kind: 'pack', pack, id: pack, label: `Pack · ${pack}`, uri: `forge:pack/${pack}`};
        }
        if (prefix === 'asset') {
            const firstSlash = rest.indexOf('/');
            if (firstSlash < 1) throw new Error(`Expected forge:asset/<pack>/<target>: ${raw}`);
            const pack = rest.slice(0, firstSlash);
            const target = rest.slice(firstSlash + 1);
            const proj = projectAssetTarget(target, pack);
            return {
                kind: 'asset',
                pack,
                target: proj.target,
                id: proj.target,
                logicalId: proj.logicalId,
                designKey: proj.designKey,
                resourceKind: proj.resourceKind,
                cohortSpec: proj.cohortSpec,
                label: `${pack}:${proj.slug || proj.target}`,
                uri: `forge:asset/${pack}/${proj.target}`
            };
        }
        if (prefix === 'design') {
            return {kind: 'design', key: rest, id: rest, label: `Design · ${rest}`, uri: `forge:design/${rest}`};
        }
        if (prefix === 'family') {
            const [familyId, revision = null] = rest.split('@');
            return {
                kind: 'family',
                familyId,
                revision,
                id: familyId,
                label: revision ? `Family · ${familyId}@${revision.slice(0, 8)}` : `Family · ${familyId}`,
                uri: revision ? `forge:family/${familyId}@${revision}` : `forge:family/${familyId}`
            };
        }
        if (prefix === 'candidate') {
            return {kind: 'candidate', id: rest, label: `Candidate · ${rest.slice(0, 10)}`, uri: `forge:candidate/${rest}`};
        }
        if (prefix === 'cohort' || prefix === 'cohort-entry') {
            const hashIdx = rest.indexOf('#');
            if (hashIdx >= 0) {
                const cohortId = rest.slice(0, hashIdx);
                const entryId = rest.slice(hashIdx + 1);
                return {
                    kind: 'cohort-entry',
                    cohortId,
                    entryId,
                    id: `${cohortId}#${entryId}`,
                    label: `${cohortId} · ${entryId}`,
                    uri: `forge:cohort/${cohortId}#${entryId}`
                };
            }
            return {kind: 'cohort', cohortId: rest, id: rest, label: `Cohort · ${rest}`, uri: `forge:cohort/${rest}`};
        }
        if (prefix === 'directive') {
            return {kind: 'directive', id: rest, label: `Directive · ${rest}`, uri: `forge:directive/${rest}`};
        }
        if (prefix === 'stack-slot') {
            const slashIdx = rest.indexOf('/');
            const stackId = slashIdx > 0 ? rest.slice(0, slashIdx) : 'enigmatica2-minosoft';
            const slotId = slashIdx > 0 ? rest.slice(slashIdx + 1) : rest;
            return {
                kind: 'stack-slot',
                stackId,
                slotId,
                id: `${stackId}/${slotId}`,
                label: `Slot · ${slotId}`,
                uri: `forge:stack-slot/${stackId}/${slotId}`
            };
        }
        if (prefix === 'reference') {
            const parts = rest.split('/');
            const stack = parts[0] || 'enigmatica2';
            const modId = parts[1] || '';
            const entry = parts.slice(2).join('/') || null;
            return {
                kind: 'reference',
                stack,
                modId,
                entry,
                id: entry ? `${stack}/${modId}/${entry}` : `${stack}/${modId}`,
                label: entry ? `${modId} · ${entry.split('/').pop()}` : `E2 Mod · ${modId}`,
                uri: `forge:reference/${stack}/${modId}${entry ? '/' + entry : ''}`
            };
        }
        if (prefix === 'runtime') {
            return {kind: 'runtime', id: rest, label: `Runtime · ${rest}`, uri: `forge:runtime/${rest}`};
        }
        if (prefix === 'job') {
            return {kind: 'job', id: rest, label: `Job · ${rest.slice(0, 8)}`, uri: `forge:job/${rest}`};
        }
        if (prefix === 'actor') {
            const slashIdx = rest.indexOf('/');
            if (slashIdx < 1) throw new Error(`Expected forge:actor/<pack>/<actorId>: ${raw}`);
            const pack = rest.slice(0, slashIdx);
            const actorId = rest.slice(slashIdx + 1);
            return {
                kind: 'actor',
                pack,
                actorId,
                id: `${pack}/${actorId}`,
                label: `Actor · ${pack}/${actorId}`,
                uri: `forge:actor/${pack}/${actorId}`
            };
        }
        if (prefix === 'clip') {
            const hashIdx = rest.indexOf('#');
            const slashIdx = rest.indexOf('/');
            if (slashIdx < 1 || hashIdx < slashIdx + 2) {
                throw new Error(`Expected forge:clip/<pack>/<actorId>#<clipName>: ${raw}`);
            }
            const pack = rest.slice(0, slashIdx);
            const actorId = rest.slice(slashIdx + 1, hashIdx);
            const clipName = rest.slice(hashIdx + 1);
            return {
                kind: 'clip',
                pack,
                actorId,
                clipName,
                id: `${pack}/${actorId}#${clipName}`,
                label: `${actorId} · ${clipName === '@turn' ? 'Turnaround' : clipName.split('.').pop()}`,
                uri: `forge:clip/${pack}/${actorId}#${clipName}`
            };
        }
        if (prefix === 'world-biome') {
            const biomeId = rest.includes(':') ? rest : `minecraft:${rest}`;
            return {
                kind: 'world-biome',
                biomeId,
                id: biomeId,
                label: `Biome · ${biomeId}`,
                uri: `forge:world-biome/${biomeId}`
            };
        }
        if (prefix === 'world-scene') {
            const slashIdx = rest.indexOf('/');
            const stackId = slashIdx > 0 ? rest.slice(0, slashIdx) : 'enigmatica_2_179';
            const sceneId = slashIdx > 0 ? rest.slice(slashIdx + 1) : rest;
            return {
                kind: 'world-scene',
                stackId,
                sceneId,
                id: `${stackId}/${sceneId}`,
                label: sceneId === 'overview' ? `World Ecology · ${stackId}` : `Scene · ${sceneId}`,
                uri: `forge:world-scene/${stackId}/${sceneId}`
            };
        }
        if (prefix === 'corner') {
            const cornerId = rest.trim();
            return {
                kind: 'corner',
                cornerId,
                id: cornerId,
                label: `Corner · ${cornerId}`,
                uri: `forge:corner/${cornerId}`
            };
        }
        if (DOCUMENT_KINDS.includes(prefix)) {
            const m = rest.match(/^([a-z][a-z0-9_]{0,63})\/([a-z0-9][a-z0-9_]{0,63})(?:@([a-f0-9]{64}))?$/);
            if (!m) throw new Error(`Expected forge:${prefix}/<pack>/<name>: ${raw}`);
            const [, pack, name, revision = null] = m;
            return {
                kind: prefix,
                pack,
                name,
                revision,
                id: `${pack}/${name}`,
                label: `${ENTITY_TYPES[prefix].label} · ${name}${revision ? '@' + revision.slice(0, 8) : ''}`,
                uri: `forge:${prefix}/${pack}/${name}${revision ? '@' + revision : ''}`
            };
        }
        throw new Error(`Unknown ForgeRef entity kind: ${prefix}`);
    }

    // 2. Human / CLI shorthands
    if (/^dir-[a-f0-9-]{6,36}$/i.test(raw)) {
        return parseForgeRef(`forge:directive/${raw}`);
    }
    if (raw.startsWith('cohort:')) {
        return parseForgeRef(`forge:cohort/${raw.slice(7)}`);
    }
    if (raw.startsWith('slot:')) {
        const val = raw.slice(5);
        return parseForgeRef(val.includes('/') ? `forge:stack-slot/${val}` : `forge:stack-slot/enigmatica2-minosoft/${val}`);
    }
    if (raw.startsWith('e2:') || raw.startsWith('enigmatica:')) {
        const mod = raw.slice(raw.indexOf(':') + 1);
        return parseForgeRef(`forge:reference/enigmatica2/${mod}`);
    }
    if (raw.startsWith('family:')) {
        return parseForgeRef(`forge:family/${raw.slice(7)}`);
    }
    if (raw.startsWith('pack:')) {
        return parseForgeRef(`forge:pack/${raw.slice(5)}`);
    }
    if (raw.startsWith('runtime:')) {
        return parseForgeRef(`forge:runtime/${raw.slice(8)}`);
    }
    if (raw.startsWith('job:')) {
        return parseForgeRef(`forge:job/${raw.slice(4)}`);
    }
    if (raw.startsWith('actor:')) {
        return parseForgeRef(`forge:actor/${raw.slice(6).replace(':', '/')}`);
    }
    if (raw.startsWith('clip:')) {
        return parseForgeRef(`forge:clip/${raw.slice(5)}`);
    }
    if (raw.startsWith('biome:')) {
        const b = raw.slice(6);
        return parseForgeRef(`forge:world-biome/${b.includes(':') ? b : 'minecraft:' + b}`);
    }
    if (raw.startsWith('scene:')) {
        const s = raw.slice(6);
        return parseForgeRef(s.includes('/') && !s.includes(':') ? `forge:world-scene/${s}` : `forge:world-scene/enigmatica_2_179/${s}`);
    }
    if (raw.startsWith('world:')) {
        const w = raw.slice(6) || 'enigmatica_2_179';
        return parseForgeRef(w.includes('/') ? `forge:world-scene/${w}` : `forge:world-scene/${w}/overview`);
    }
    const documentKind = DOCUMENT_KINDS.find(kind => raw.startsWith(kind + ':') && raw.includes('/'));
    if (documentKind) {
        return parseForgeRef(`forge:${documentKind}/${raw.slice(documentKind.length + 1)}`);
    }
    if (raw.startsWith('corner:')) {
        return parseForgeRef(`forge:corner/${raw.slice(7)}`);
    }
    if (/^corner-[a-z0-9-]+$/.test(raw)) {
        return parseForgeRef(`forge:corner/${raw}`);
    }
    const journeyMatch = raw.match(/^\/?journey#(.+)$/);
    if (journeyMatch) {
        const qp = new URLSearchParams(journeyMatch[1]);
        const jPack = qp.get('pack');
        const jActor = qp.get('id');
        const jClip = qp.get('clip');
        if (jPack && jActor && jClip) return parseForgeRef(`forge:clip/${jPack}/${jActor}#${jClip}`);
        if (jPack && jActor) return parseForgeRef(`forge:actor/${jPack}/${jActor}`);
    }
    if (/^(block|item):[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(raw)) {
        return parseForgeRef(`forge:design/${raw}`);
    }
    if (raw.startsWith('assets/') || raw.startsWith('data/')) {
        const proj = projectAssetTarget(raw, defaultPack);
        return parseForgeRef(`forge:asset/${proj.pack}/${proj.target}`);
    }
    // <pack>:assets/...
    if (/^[a-z0-9_]+:(assets|data)\//.test(raw)) {
        const colon = raw.indexOf(':');
        return parseForgeRef(`forge:asset/${raw.slice(0, colon)}/${raw.slice(colon + 1)}`);
    }
    // <cohortId>#<entryId>
    if (/^[a-z0-9]+(?:-[a-z0-9]+)*#[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(raw)) {
        return parseForgeRef(`forge:cohort/${raw}`);
    }
    // /reviews/<cohortId>.html
    const reviewUrlMatch = raw.match(/^\/?reviews\/([a-z0-9-]+)\.html(?:#(.+))?$/);
    if (reviewUrlMatch) {
        return parseForgeRef(`forge:cohort/${reviewUrlMatch[1]}${reviewUrlMatch[2] ? '#' + reviewUrlMatch[2] : ''}`);
    }
    if (KNOWN_RUNTIMES.has(raw)) {
        return parseForgeRef(`forge:runtime/${raw}`);
    }
    if (KNOWN_PACKS.has(raw) || /^forge_[a-z0-9_]+$/.test(raw)) {
        return parseForgeRef(`forge:pack/${raw}`);
    }
    // Logical resource ID like minecraft:crimson_nylium -> design key or block asset lookup
    if (/^[a-z0-9_.-]+:[a-z0-9_./-]+$/i.test(raw)) {
        return parseForgeRef(`forge:design/block:${raw}`);
    }
    // Cohort ID pattern (e.g. artwork-models-001, survival-stone)
    if (/^[a-z0-9]+-[a-z0-9-]+$/.test(raw)) {
        return parseForgeRef(`forge:cohort/${raw}`);
    }
    // Single word fallback (e.g. ingots, wizard)
    if (/^[a-z0-9_]+$/.test(raw)) {
        return parseForgeRef(`forge:family/${raw}`);
    }
    throw new Error(`Unrecognized ForgeRef shorthand: ${raw}`);
}

export function normalizeSelection(inputs = [], options = {}) {
    const list = Array.isArray(inputs) ? inputs : [inputs];
    const seen = new Set();
    const out = [];
    for (const item of list) {
        if (!item) continue;
        const ref = parseForgeRef(item, options);
        if (seen.has(ref.uri)) continue;
        seen.add(ref.uri);
        out.push(ref);
    }
    return out;
}

// Composable Command & Navigation Catalog shared by Server, CLI, and Browser UI.
export const FORGE_COMMANDS = Object.freeze([
    {
        id: 'entity.inspect',
        title: 'View Journey & Details',
        shortLabel: 'Journey',
        category: 'inspect',
        kind: 'query',
        minSelection: 1,
        maxSelection: 1,
        accepts: Object.keys(ENTITY_TYPES),
        requiredRole: null,
        evidenceTier: 'studio-preview',
        description: 'See where this item sits across Brief, Authoring, Studio Review, and In-Game Verification.',
        params: []
    },
    {
        id: 'cohort.build',
        title: 'Compare in 3D Review Sheet',
        shortLabel: 'Compare in 3D',
        category: '3d-review',
        kind: 'command',
        minSelection: 1,
        maxSelection: 12,
        accepts: ['asset', 'design', 'cohort-entry'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Open 1–12 selected assets together in an interactive Three.js 3D turntable & UV sheet.',
        params: [
            {name: 'title', label: 'Review set title', type: 'text', placeholder: '3D Comparison Study…', defaultValue: ''},
            {name: 'id', label: 'Optional URL slug', type: 'text', placeholder: 'dynamic-study-01', defaultValue: ''}
        ]
    },
    {
        id: 'cohort.rebuild',
        title: 'Refresh 3D Models from Latest Files',
        shortLabel: 'Refresh 3D',
        category: '3d-review',
        kind: 'command',
        minSelection: 1,
        maxSelection: 6,
        accepts: ['cohort', 'cohort-entry'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Re-render 3D geometry and textures from the latest files on disk.',
        params: []
    },
    {
        id: 'cohort.decide',
        title: 'Record Studio Review Decision',
        shortLabel: 'Review decision',
        category: '3d-review',
        kind: 'command',
        minSelection: 1,
        maxSelection: 64,
        accepts: ['cohort-entry'],
        requiredRole: 'reviewer',
        evidenceTier: 'studio-preview',
        description: 'Mark selected 3D models as Looks good, Needs work, or In-game check.',
        params: [
            {
                name: 'status',
                label: 'Decision',
                type: 'select',
                options: [
                    ['looks-good', 'Looks good'],
                    ['needs-work', 'Needs work'],
                    ['in-game-check', 'In-game check'],
                    ['unreviewed', 'Unreviewed']
                ],
                defaultValue: 'needs-work'
            },
            {
                name: 'rating',
                label: 'Rating (optional)',
                type: 'select',
                options: [['', 'No rating'], ['5', '5 — Excellent'], ['4', '4 — Good'], ['3', '3 — Adequate'], ['2', '2 — Weak'], ['1', '1 — Reject']],
                defaultValue: ''
            },
            {name: 'note', label: 'What should change?', type: 'textarea', placeholder: 'Silhouette, UV seam, or material note…', defaultValue: ''}
        ]
    },
    {
        id: 'cohort.sync-grades',
        title: 'Publish Cohort Decisions to Catalog Grades',
        shortLabel: 'Publish grades',
        category: 'grading',
        kind: 'command',
        minSelection: 1,
        maxSelection: 64,
        accepts: ['cohort', 'cohort-entry'],
        requiredRole: 'reviewer',
        evidenceTier: 'catalog-grade',
        description: 'Record Looks good and Needs work decisions as official catalog grades.',
        params: []
    },
    {
        id: 'asset.grade',
        title: 'Grade Selected Assets',
        shortLabel: 'Grade',
        category: 'grading',
        kind: 'command',
        minSelection: 1,
        maxSelection: 64,
        accepts: ['asset'],
        requiredRole: 'reviewer',
        evidenceTier: 'catalog-grade',
        description: 'Record Pass, Needs work, or Reject grades in the asset catalog.',
        params: [
            {
                name: 'grade',
                label: 'Grade',
                type: 'select',
                options: [['pass', 'Pass'], ['needs-work', 'Needs work'], ['reject', 'Reject']],
                defaultValue: 'pass'
            },
            {name: 'classification', label: 'Category / material', type: 'text', placeholder: 'wood-construction, stone-terrain…', defaultValue: ''},
            {name: 'tags', label: 'Tags (comma-separated)', type: 'text', placeholder: 'tiling, contrast…', defaultValue: ''},
            {name: 'note', label: 'Note', type: 'textarea', placeholder: 'Assessment note…', defaultValue: ''}
        ]
    },
    {
        id: 'asset.update-source',
        title: 'Update Retained Source Image & Companions',
        shortLabel: 'Update source',
        category: 'authoring',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: ['asset'],
        requiredRole: 'author',
        evidenceTier: 'candidate',
        description: 'Replace a texture from an exact PNG or high-res original, retain revision history, sync LabPBR _n/_s companions, and reseal provenance.',
        params: [
            {name: 'inputPath', label: 'Source PNG path (CLI)', type: 'text', placeholder: 'work/artwork/new_sprite.png', defaultValue: ''},
            {
                name: 'mode',
                label: 'Sampling mode',
                type: 'select',
                options: [
                    ['auto', 'Auto detect (1:1 exact or 16×16 sample)'],
                    ['exact', 'Exact 1:1 pixels'],
                    ['sample-sprite', 'Sample high-res → 16×16 sprite'],
                    ['sample-tile', 'Sample high-res → 16×16 opaque tile']
                ],
                defaultValue: 'auto'
            },
            {
                name: 'pbr',
                label: 'Shader companions (_n / _s)',
                type: 'select',
                options: [
                    ['auto', 'Auto LabPBR 1.3 (blocks & existing companions)'],
                    ['labpbr', 'Force LabPBR 1.3 _n + _s'],
                    ['neutral', 'Neutral flat _n + _s'],
                    ['none', 'Diffuse only']
                ],
                defaultValue: 'auto'
            },
            {name: 'note', label: 'Revision note', type: 'text', placeholder: 'What changed in this revision…', defaultValue: ''}
        ]
    },
    {
        id: 'asset.rollback-source',
        title: 'Roll Back Source Image Revision',
        shortLabel: 'Rollback source',
        category: 'authoring',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: ['asset'],
        requiredRole: 'author',
        evidenceTier: 'candidate',
        description: 'Restore a texture and its _n/_s companions to a previous retained revision snapshot.',
        params: [
            {name: 'revision', label: 'Revision number (blank = previous)', type: 'text', placeholder: '1', defaultValue: ''},
            {name: 'note', label: 'Rollback note', type: 'text', placeholder: 'Reason for rollback…', defaultValue: ''}
        ]
    },
    {
        id: 'paint.inspect',
        title: 'Inspect Pixel Grid, Palette & Flipbook Telemetry',
        shortLabel: 'Inspect pixels',
        category: 'pixel-painter',
        kind: 'query',
        minSelection: 1,
        maxSelection: 8,
        accepts: ['asset'],
        requiredRole: null,
        evidenceTier: 'studio-preview',
        description: 'Read structured ASCII pixel coordinates, palette histogram, silhouette bounds, tile seam score, and multi-frame flipbook motion.',
        params: [
            {name: 'frameHeight', label: 'Optional flipbook frame height (px)', type: 'text', placeholder: '16', defaultValue: ''}
        ]
    },
    {
        id: 'paint.apply',
        title: 'Run Automated Pixel Painter Operations',
        shortLabel: 'Paint ops',
        category: 'pixel-painter',
        kind: 'command',
        minSelection: 1,
        maxSelection: 16,
        accepts: ['asset'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Execute deterministic JSON drawing, OKLCH grading, palette, mirror, wrap-shift, or multi-frame flipbook ops on 1–16 textures with dry-run telemetry or pack commit.',
        params: [
            {name: 'opsJson', label: 'Operations JSON array', type: 'textarea', placeholder: '[{"op":"replace","from":"#8d8d8d","to":"#9e7b47"}]', defaultValue: ''},
            {name: 'opsFile', label: 'Operations JSON file path (CLI)', type: 'text', placeholder: 'work/paint-ops.json', defaultValue: ''},
            {
                name: 'dryRun',
                label: 'Execution mode',
                type: 'select',
                options: [['true', 'Dry-run preview & telemetry only'], ['false', 'Commit to pack & sync LabPBR']],
                defaultValue: 'true'
            },
            {
                name: 'pbr',
                label: 'Shader companions (_n / _s)',
                type: 'select',
                options: [['auto', 'Auto LabPBR 1.3'], ['labpbr', 'Force LabPBR 1.3'], ['neutral', 'Neutral flat'], ['none', 'Diffuse only']],
                defaultValue: 'auto'
            },
            {name: 'note', label: 'Commit note', type: 'text', placeholder: 'Automated Pixel Painter pass…', defaultValue: ''}
        ]
    },
    {
        id: 'clip.decide',
        title: 'Record Pose-Pinned Animation Clip Review',
        shortLabel: 'Review clip',
        category: 'animation',
        kind: 'command',
        minSelection: 1,
        maxSelection: 16,
        accepts: ['clip'],
        requiredRole: 'reviewer',
        evidenceTier: 'studio-preview',
        description: 'Record Pass clip (when paired), Needs work, or Defer at a specific sample or key pose with archived proof PNGs.',
        params: [
            {
                name: 'decision',
                label: 'Decision',
                type: 'select',
                options: [['Needs work', 'Needs work'], ['Pass clip', 'Pass clip (requires paired sheets)'], ['Defer', 'Defer']],
                defaultValue: 'Needs work'
            },
            {name: 'pose', label: 'Pose index (0-based)', type: 'text', placeholder: '0', defaultValue: '0'},
            {
                name: 'track',
                label: 'Pose track',
                type: 'select',
                options: [['samples', '8 timed samples'], ['keys', 'Authored key poses']],
                defaultValue: 'samples'
            },
            {name: 'note', label: 'Pose feedback note', type: 'textarea', placeholder: 'Describe motion seam, foot slip, or silhouette issue…', defaultValue: ''}
        ]
    },
    {
        id: 'clip.assign',
        title: 'Assign Pose Question to Reviewer or Agent',
        shortLabel: 'Assign clip',
        category: 'animation',
        kind: 'command',
        minSelection: 1,
        maxSelection: 16,
        accepts: ['clip'],
        requiredRole: 'author',
        evidenceTier: 'directive-task',
        description: 'Pin a specific animation pose and review question to an active workspace person or agent identity.',
        params: [
            {name: 'assignee', label: 'Assignee person ID or name', type: 'text', placeholder: 'Reviewer name or person ID…', defaultValue: ''},
            {name: 'pose', label: 'Pose index (0-based)', type: 'text', placeholder: '0', defaultValue: '0'},
            {
                name: 'track',
                label: 'Pose track',
                type: 'select',
                options: [['samples', '8 timed samples'], ['keys', 'Authored key poses']],
                defaultValue: 'samples'
            },
            {name: 'question', label: 'Review question', type: 'textarea', placeholder: 'Check stride contact or loop seam at this key…', defaultValue: ''}
        ]
    },
    {
        id: 'actor.edit-animation',
        title: 'Edit Character Keyframes into Workspace Draft',
        shortLabel: 'Edit keyframes',
        category: 'animation',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: ['actor', 'clip'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Apply deterministic keyframe ops (setKeyframe, offsetBone, closeLoopSeam, scaleTiming, cloneClip) and validate/save an immutable @draft revision.',
        params: [
            {name: 'opsJson', label: 'Animation ops JSON array', type: 'textarea', placeholder: '[{"op":"closeLoopSeam","clip":"walk"}]', defaultValue: ''},
            {name: 'opsFile', label: 'Animation ops JSON file (CLI)', type: 'text', placeholder: 'work/anim-ops.json', defaultValue: ''},
            {name: 'draftId', label: 'Target @draft actor ID (optional)', type: 'text', placeholder: 'wizard_agent', defaultValue: ''},
            {
                name: 'commit',
                label: 'Commit mode',
                type: 'select',
                options: [['false', 'Dry-run keyPlan & diagnostics only'], ['true', 'Save immutable @draft revision']],
                defaultValue: 'false'
            }
        ]
    },
    {
        id: 'actor.render',
        title: 'Render Character Preview Sheets',
        shortLabel: 'Render sheets',
        category: 'animation',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: ['actor', 'clip'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Start an isolated Blockbench or Minosoft turnaround & 8-sample/key-pose sheet render job.',
        params: [
            {
                name: 'backend',
                label: 'Renderer backend',
                type: 'select',
                options: [['blockbench', 'Blockbench studio renderer'], ['minosoft', 'Minosoft native skeletal renderer']],
                defaultValue: 'blockbench'
            }
        ]
    },
    {
        id: 'design.update',
        title: 'Edit Design Brief',
        shortLabel: 'Edit brief',
        category: 'design',
        kind: 'command',
        minSelection: 1,
        maxSelection: 12,
        accepts: ['asset', 'design', 'cohort-entry'],
        requiredRole: 'author',
        evidenceTier: 'design-guidance',
        description: 'Set material, palette, or generation guidance for authors and agents.',
        params: [
            {name: 'material', label: 'Material & structure', type: 'text', placeholder: 'Keep existing if blank…', defaultValue: ''},
            {name: 'palette', label: 'Palette & shading', type: 'text', placeholder: 'Keep existing if blank…', defaultValue: ''},
            {name: 'guidance', label: 'Generation guidance', type: 'textarea', placeholder: 'Guidance for producers and agents…', defaultValue: ''}
        ]
    },
    {
        id: 'directive.queue',
        title: 'Assign Agent Task',
        shortLabel: 'Assign agent',
        category: 'orchestration',
        kind: 'command',
        minSelection: 1,
        maxSelection: 64,
        accepts: ['asset', 'pack', 'cohort', 'cohort-entry', 'design', 'family', 'reference', 'stack-slot', 'actor', 'clip', 'world-biome', 'world-scene', 'corner'],
        requiredRole: 'reviewer',
        evidenceTier: 'directive-task',
        description: 'Hand off generation, Minosoft testing, worldgen, or integration work to an agent.',
        params: [
            {
                name: 'agentRole',
                label: 'Assign to',
                type: 'select',
                options: [
                    ['generation', 'Generation agent (create / fix art)'],
                    ['testing', 'Minosoft testing agent (in-game capture)'],
                    ['worldgen', 'Worldgen agent'],
                    ['integration', 'Stack integration agent'],
                    ['audit', 'Audit agent']
                ],
                defaultValue: 'generation'
            },
            {
                name: 'priority',
                label: 'Priority',
                type: 'select',
                options: [['high', 'High'], ['normal', 'Normal'], ['low', 'Low']],
                defaultValue: 'normal'
            },
            {
                name: 'finding',
                label: 'Reason',
                type: 'select',
                options: [
                    ['visual-defect', 'Visual defect'],
                    ['minosoft-test-needed', 'In-game Minosoft check needed'],
                    ['missing-replacement', 'Missing replacement'],
                    ['style-guidance', 'Style guidance'],
                    ['behavior-defect', 'Behaves wrongly in the game'],
                    ['text-defect', 'Wrong name or text'],
                    ['player-idea', 'Idea from a player'],
                    ['dependency-conflict', 'Dependency conflict'],
                    ['worldgen-balance', 'Worldgen balance'],
                    ['budget-exceeded', 'Budget exceeded']
                ],
                defaultValue: 'visual-defect'
            },
            {name: 'note', label: 'Instructions', type: 'textarea', placeholder: 'What should the agent build, fix, or verify?', defaultValue: ''}
        ]
    },
    {
        id: 'directive.transition',
        title: 'Update Agent Task Status',
        shortLabel: 'Update task',
        category: 'orchestration',
        kind: 'command',
        minSelection: 1,
        maxSelection: 32,
        accepts: ['directive'],
        requiredRole: 'reviewer',
        evidenceTier: 'directive-task',
        description: 'Claim, mark candidate-ready, verify, close or hand back selected work items. The answer is the only text players are told.',
        params: [
            {
                name: 'status',
                label: 'New status',
                type: 'select',
                options: [
                    ['claimed', 'Claimed'],
                    ['candidate-ready', 'Candidate ready'],
                    ['verified', 'Verified'],
                    ['dismissed', 'Dismissed'],
                    ['open', 'Reopen']
                ],
                defaultValue: 'claimed'
            },
            {name: 'resolutionNote', label: 'Summary note', type: 'textarea', placeholder: 'What was changed or verified?', defaultValue: ''},
            {name: 'answer', label: 'Answer for players (game reports)', type: 'text', placeholder: 'Fixed in the next update', defaultValue: ''}
        ]
    },
    {
        id: 'directive.message',
        title: 'Write in the Thread of a Work Item',
        shortLabel: 'Message',
        category: 'orchestration',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: ['directive'],
        requiredRole: 'reviewer',
        evidenceTier: 'directive-task',
        description: 'Add a message to a work item for the people and agents working on it. A message changes no status and is never evidence.',
        params: [
            {name: 'text', label: 'Message', type: 'textarea', placeholder: 'What did you find, or what do you need?', defaultValue: ''}
        ]
    },
    {
        id: 'directive.focus',
        title: 'Ask Players to Test a Work Item',
        shortLabel: 'Set focus',
        category: 'orchestration',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: ['directive'],
        requiredRole: 'author',
        evidenceTier: 'directive-task',
        description: 'Give a work item a title for players and put it on the game board as something to test until a date. Leave the subjects empty to take it off.',
        params: [
            {name: 'title', label: 'Title for players', type: 'text', placeholder: 'Alloy smelters', defaultValue: ''},
            {name: 'text', label: 'What to look at', type: 'text', placeholder: 'Look at them from all sides', defaultValue: ''},
            {name: 'subjects', label: 'Subjects, separated by commas', type: 'text', placeholder: 'forge_machinery:alloy_smelter, forge_reactors:*', defaultValue: ''},
            {name: 'until', label: 'Until', type: 'text', placeholder: '2027-01-09', defaultValue: ''}
        ]
    },
    {
        id: 'board.motd',
        title: 'Set the Message of the Day for Players',
        shortLabel: 'Set message of the day',
        category: 'orchestration',
        kind: 'command',
        minSelection: 0,
        maxSelection: 0,
        accepts: [],
        requiredRole: 'author',
        evidenceTier: 'directive-task',
        description: 'One line that game servers show players when they join. Empty clears it.',
        params: [
            {name: 'text', label: 'Message of the day', type: 'text', placeholder: 'New smelter models today. Tell us how they look at night!', defaultValue: ''}
        ]
    },
    {
        id: 'job.enqueue',
        title: 'Run Background Workspace Scan',
        shortLabel: 'Run scan',
        category: 'operations',
        kind: 'command',
        minSelection: 0,
        maxSelection: 16,
        accepts: Object.keys(ENTITY_TYPES),
        requiredRole: 'author',
        evidenceTier: 'fixture-synthetic',
        description: 'Scan modpack registries, pack inventories, or Enigmatica 2 reference indexes in the background.',
        params: [
            {
                name: 'kind',
                label: 'Scan type',
                type: 'select',
                options: [
                    ['mod-audit-scan', 'Mod inventory & JAR audit'],
                    ['registry-scan', 'Modpack dependency registry scan'],
                    ['enigmatica-index', 'Enigmatica 2 reference sync']
                ],
                defaultValue: 'mod-audit-scan'
            },
            {name: 'label', label: 'Optional label', type: 'text', placeholder: 'Snapshot note…', defaultValue: ''}
        ]
    },
    {
        id: 'runtime.control',
        title: 'Control Minosoft / Game Server',
        shortLabel: 'Game runtime',
        category: 'operations',
        kind: 'command',
        minSelection: 1,
        maxSelection: 4,
        accepts: ['runtime'],
        requiredRole: 'author',
        evidenceTier: 'consumer-evidence',
        description: 'Compose stack, refresh demand queue, diagnose, start, or stop Minosoft or a local server.',
        params: [
            {
                name: 'action',
                label: 'Action',
                type: 'select',
                options: [
                    ['diagnose', 'Check runtime readiness'],
                    ['compose', 'Compose Minosoft content stack'],
                    ['queue', 'Refresh Minosoft demand queue'],
                    ['start', 'Start process'],
                    ['stop', 'Stop process']
                ],
                defaultValue: 'diagnose'
            },
            {name: 'trajectory', label: 'Trajectory', type: 'text', placeholder: 'default', defaultValue: 'default'}
        ]
    },
    {
        id: 'world.analyze',
        title: 'Analyze Connected World Data, Palettes & Shaders',
        shortLabel: 'World ecology',
        category: 'world-ecology',
        kind: 'query',
        minSelection: 1,
        maxSelection: 8,
        accepts: ['pack', 'world-biome', 'world-scene', 'stack-slot'],
        requiredRole: null,
        evidenceTier: 'studio-preview',
        description: 'Inspect 3D block-to-block adjacency, 60-30-10 OKLCH color harmony, Bliss/LabPBR shader grading, and content gaps.',
        params: [
            {name: 'stack', label: 'Modpack stack ID', type: 'text', placeholder: 'enigmatica_2_179', defaultValue: 'enigmatica_2_179'}
        ]
    },
    {
        id: 'world.sync-pbr',
        title: 'Sync LabPBR Shader Companions Across Modpack',
        shortLabel: 'Sync LabPBR',
        category: 'world-ecology',
        kind: 'command',
        minSelection: 1,
        maxSelection: 16,
        accepts: ['pack', 'world-scene', 'world-biome'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Material-classify modded block textures and generate missing LabPBR 1.3 _n.png & _s.png normal/specular/emissive maps.',
        params: [
            {
                name: 'dryRun',
                label: 'Execution mode',
                type: 'select',
                options: [['false', 'Write _n.png / _s.png companions'], ['true', 'Dry-run plan only']],
                defaultValue: 'false'
            }
        ]
    },
    {
        id: 'world.author-variants',
        title: 'Author Missing Slab & Stairs Transition Blocks',
        shortLabel: 'Author transitions',
        category: 'world-ecology',
        kind: 'command',
        minSelection: 1,
        maxSelection: 8,
        accepts: ['pack', 'asset', 'world-scene'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Generate missing _slab and _stairs blockstates, 3D models, recipes, loot tables, and en_us.json entries for structural mod blocks.',
        params: [
            {name: 'baseBlock', label: 'Base structural block ID(s)', type: 'text', placeholder: 'forge_machinery:steel_casing', defaultValue: ''},
            {
                name: 'dryRun',
                label: 'Execution mode',
                type: 'select',
                options: [['false', 'Author pack files'], ['true', 'Dry-run plan only']],
                defaultValue: 'false'
            }
        ]
    },
    {
        id: 'world.grade-harmony',
        title: 'Auto-Grade Adjacent Palette Value Collapses (OKLCH)',
        shortLabel: 'Grade harmony',
        category: 'world-ecology',
        kind: 'command',
        minSelection: 1,
        maxSelection: 16,
        accepts: ['world-scene', 'pack', 'asset'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Solve and apply minimal OKLCH lightness/temperature shifts on modded textures to separate 3D voxel value collapses with LabPBR sync.',
        params: [
            {name: 'stack', label: 'Modpack stack ID', type: 'text', placeholder: 'enigmatica_2_179', defaultValue: 'enigmatica_2_179'},
            {name: 'minFaces', label: 'Minimum shared voxel contact faces', type: 'text', placeholder: '24', defaultValue: '24'},
            {name: 'limit', label: 'Maximum textures to grade', type: 'text', placeholder: '8', defaultValue: '8'},
            {
                name: 'dryRun',
                label: 'Execution mode',
                type: 'select',
                options: [['true', 'Dry-run OKLCH solver & predicted harmony'], ['false', 'Commit to pack & sync LabPBR']],
                defaultValue: 'true'
            }
        ]
    },
    {
        id: 'pack.reconcile',
        title: 'Reconcile Post-Authoring Pack Drift & Previews',
        shortLabel: 'Reconcile drift',
        category: 'operations',
        kind: 'command',
        minSelection: 1,
        maxSelection: 16,
        accepts: ['pack'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Refresh catalog, render missing .nbt structure studio previews, repair/rebuild drifted 3D cohorts, report stale T5 grades, and run scoped mod-audit.',
        params: [
            {
                name: 'previews',
                label: 'Render missing structure previews',
                type: 'select',
                options: [['true', 'Render exterior & cutaway PNGs'], ['false', 'Report missing only']],
                defaultValue: 'true'
            },
            {
                name: 'cohorts',
                label: 'Drifted 3D cohorts',
                type: 'select',
                options: [['report', 'Report drifted cohorts'], ['rebuild', 'Repair selectors & rebuild sheets']],
                defaultValue: 'report'
            },
            {
                name: 'staleGrades',
                label: 'Stale T5 catalog grades',
                type: 'select',
                options: [['report', 'Report stale targets & grade CLI'], ['flag-needs-work', 'Mark stale targets needs-work for re-review']],
                defaultValue: 'report'
            }
        ]
    },
    {
        id: 'trajectory.plan',
        title: 'Synthesize 4-Stage Agent Trajectory & Playbook',
        shortLabel: 'Trajectory plan',
        category: 'orchestration',
        kind: 'query',
        minSelection: 0,
        maxSelection: 16,
        accepts: Object.keys(ENTITY_TYPES),
        requiredRole: null,
        evidenceTier: 'directive-task',
        description: 'Audit 01 Brief (T2) → 02 Author (T3) → 03 Studio (T4/T5) → 04 In-Game & Release (T6/T7) blockers and emit a runnable batch playbook.',
        params: [
            {name: 'stack', label: 'Modpack stack ID', type: 'text', placeholder: 'enigmatica_2_179', defaultValue: 'enigmatica_2_179'},
            {name: 'pack', label: 'Optional pack filter', type: 'text', placeholder: 'forge_machinery', defaultValue: ''},
            {
                name: 'agentRole',
                label: 'Focus agent role',
                type: 'select',
                options: [['', 'All roles'], ['generation', 'generation'], ['testing', 'testing'], ['worldgen', 'worldgen'], ['integration', 'integration'], ['audit', 'audit']],
                defaultValue: ''
            }
        ]
    },
    {
        id: 'directive.claim-next',
        title: 'Claim Next Priority Agent Directive with Context',
        shortLabel: 'Claim next task',
        category: 'orchestration',
        kind: 'command',
        minSelection: 0,
        maxSelection: 4,
        accepts: ['pack', 'directive'],
        requiredRole: 'reviewer',
        evidenceTier: 'directive-task',
        description: 'Atomically claim the highest-priority open directive for an agent role and return its inspected entity graph and trajectory playbook.',
        params: [
            {
                name: 'agentRole',
                label: 'Agent role',
                type: 'select',
                options: [['generation', 'generation'], ['testing', 'testing'], ['worldgen', 'worldgen'], ['integration', 'integration'], ['audit', 'audit']],
                defaultValue: 'generation'
            },
            {name: 'pack', label: 'Optional pack filter', type: 'text', placeholder: 'core', defaultValue: ''},
            {name: 'leaseMinutes', label: 'Hold it for (minutes)', type: 'text', placeholder: '120', defaultValue: ''},
            {
                name: 'dryRun',
                label: 'Claim mode',
                type: 'select',
                options: [['false', 'Claim task (open → claimed)'], ['true', 'Peek next open task without claiming']],
                defaultValue: 'false'
            }
        ]
    },
    {
        id: 'corner.compose',
        title: 'Compose & Render 3D Asset Corner Vignette',
        shortLabel: 'Build corner',
        category: 'asset-corners',
        kind: 'command',
        minSelection: 0,
        maxSelection: 16,
        accepts: ['corner', 'pack', 'world-scene', 'world-biome', 'asset'],
        requiredRole: 'author',
        evidenceTier: 'studio-preview',
        description: 'Assemble co-located blocks, transitions, trees, water, machines, lighting, and items into a 1x (4x3x4) to 4x (16x10x16) corner or biome vista with Default & Bliss PNG proofs and WebGL 3D sheet.',
        params: [
            {
                name: 'size',
                label: 'Corner size',
                type: 'select',
                options: [
                    ['', 'Preset (3x–4x for biome vistas, 1x for alcoves)'],
                    ['1x', '1x Alcove (4x3x4)'],
                    ['2x', '2x Courtyard (8x5x8)'],
                    ['3x', '3x Biome Landscape (12x8x12)'],
                    ['4x', '4x Grand Biome Vista (16x10x16)']
                ],
                defaultValue: ''
            },
            {name: 'suite', label: 'Optional suite ID', type: 'text', placeholder: 'asset-corners-005', defaultValue: ''},
            {name: 'id', label: 'Optional corner ID', type: 'text', placeholder: 'corner-vista-cherry-bamboo-valley', defaultValue: ''},
            {name: 'title', label: 'Optional title', type: 'text', placeholder: 'Cherry Blossom Valley Vista', defaultValue: ''},
            {
                name: 'webgl',
                label: 'Build interactive Three.js 3D sheet',
                type: 'select',
                options: [['true', 'Render PNGs + interactive /reviews/*.html'], ['false', 'Render offline PNG proofs only']],
                defaultValue: 'true'
            }
        ]
    },
    {
        id: 'corner.audit',
        title: 'Audit Asset Corner for Geometry, UV, Seam & Polish Bugs',
        shortLabel: 'Audit corner',
        category: 'asset-corners',
        kind: 'query',
        minSelection: 0,
        maxSelection: 16,
        accepts: ['corner', 'pack'],
        requiredRole: null,
        evidenceTier: 'studio-preview',
        description: 'Check assembled 1x–4x asset corners and biome vistas for coplanar Z-fighting, internal buried faces, missing UV-lock, tiling seams, value collapse, placeholder fills, and LabPBR discontinuities.',
        params: [
            {
                name: 'size',
                label: 'Scale override',
                type: 'select',
                options: [
                    ['', 'Native preset size'],
                    ['1x', '1x (4x3x4)'],
                    ['2x', '2x (8x5x8)'],
                    ['3x', '3x (12x8x12)'],
                    ['4x', '4x (16x10x16)']
                ],
                defaultValue: ''
            },
            {
                name: 'onlyIssues',
                label: 'Filter',
                type: 'select',
                options: [['false', 'All corners'], ['true', 'Corners with bugs or polish findings only']],
                defaultValue: 'false'
            }
        ]
    },
    {
        id: 'document.check',
        title: 'Check the Story',
        shortLabel: 'Check',
        category: 'writing',
        kind: 'query',
        minSelection: 1,
        maxSelection: 64,
        accepts: ['pack', ...DOCUMENT_KINDS],
        requiredRole: 'reviewer',
        evidenceTier: 'studio-preview',
        description: 'List missing references, lore nobody can find out, lines nobody can hear and texts that are too long.',
        params: []
    },
    {
        id: 'document.save',
        title: 'Save a Revision',
        shortLabel: 'Save',
        category: 'writing',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: DOCUMENT_KINDS,
        requiredRole: 'author',
        needsPerson: true,
        evidenceTier: 'design-guidance',
        description: 'Save a document based on the revision it was opened at. A stale save is kept as a conflict.',
        params: [
            {name: 'content', label: 'Content (JSON)', type: 'textarea', placeholder: '{"title": "…"}', defaultValue: ''},
            {name: 'expectedRevision', label: 'Based on revision (empty if new)', type: 'text', placeholder: '', defaultValue: ''},
            {name: 'requestId', label: 'Request ID (repeat it to retry)', type: 'text', placeholder: '', defaultValue: ''}
        ]
    },
    {
        id: 'document.remove',
        title: 'Remove a Document',
        shortLabel: 'Remove',
        category: 'writing',
        kind: 'command',
        minSelection: 1,
        maxSelection: 1,
        accepts: DOCUMENT_KINDS,
        requiredRole: 'author',
        needsPerson: true,
        evidenceTier: 'design-guidance',
        description: 'Take a document out of the story. Its history stays, and saving it again brings it back.',
        params: [
            {name: 'expectedRevision', label: 'Based on revision', type: 'text', placeholder: '', defaultValue: ''},
            {name: 'requestId', label: 'Request ID (repeat it to retry)', type: 'text', placeholder: '', defaultValue: ''}
        ]
    }
]);

function roleSatisfies(actorRole, requiredRole) {
    if (!requiredRole) return true;
    if (actorRole === 'author') return true;
    if (actorRole === 'reviewer' && requiredRole === 'reviewer') return true;
    return false;
}

export function applicableCommands(selection = [], {role = 'author', includeGlobal = false, person = true} = {}) {
    const refs = normalizeSelection(selection);
    return FORGE_COMMANDS.filter(cmd => {
        if (!roleSatisfies(role, cmd.requiredRole) || (cmd.needsPerson && !person)) return false;
        if (refs.length === 0) return includeGlobal && cmd.minSelection === 0;
        if (refs.length < cmd.minSelection || refs.length > cmd.maxSelection) return false;
        return refs.every(ref => cmd.accepts.includes(ref.kind));
    });
}

function shellQuote(val) {
    const str = String(val ?? '');
    if (!str) return "''";
    if (/^[a-zA-Z0-9_.:/#@-]+$/.test(str)) return str;
    return `'${str.replaceAll("'", "'\\''")}'`;
}

export function formatCliCommand(commandId, selection = [], params = {}) {
    const refs = normalizeSelection(selection);
    if (commandId === 'entity.inspect' && refs.length === 1) {
        return `npm run forge -- inspect ${shellQuote(refs[0].uri)}`;
    }
    const parts = ['npm run forge -- act', shellQuote(commandId)];
    for (const ref of refs) {
        parts.push('--ref', shellQuote(ref.uri));
    }
    for (const [key, val] of Object.entries(params || {})) {
        if (val === undefined || val === null || val === '') continue;
        parts.push('--param', shellQuote(`${key}=${val}`));
    }
    return parts.join(' ');
}

export const JOURNEY_STAGES = Object.freeze([
    {id: 'brief', step: '01', title: 'Brief & Reference', hint: 'Design intent, palette & upstream mod reference'},
    {id: 'author', step: '02', title: 'Author & Produce', hint: 'Blockbench, Pixel Painter, or agent generation'},
    {id: 'review', step: '03', title: 'Studio Review', hint: '3D model cohort, UV check & catalog grade'},
    {id: 'verify', step: '04', title: 'In-Game & Approval', hint: 'Minosoft runtime capture & reviewer release gate'}
]);

function humanizeSlug(raw) {
    return String(raw || '')
        .replace(/^minecraft:/, '')
        .replace(/\.(json|png|bbmodel)$/i, '')
        .split(/[/:]/)
        .pop()
        .replaceAll('_', ' ')
        .replaceAll('-', ' ')
        .trim() || String(raw || '');
}

// Project a formal cross-domain Entity Graph into a calm, 4-stage human User Journey
// with one synthesized status pill and one clear Recommended Next Step.
export function projectToJourney(graph) {
    if (!graph?.ref) return null;
    const {ref, summary = {}, routes = {}, evidenceLadder = []} = graph;
    const tier = id => evidenceLadder.find(t => t.id === id) || {status: 'absent', detail: ''};

    const tBrief = tier('design-guidance');
    const tTask = tier('directive-task');
    const tStudio = tier('studio-preview');
    const tGrade = tier('catalog-grade');
    const tGame = tier('consumer-evidence');
    const tApprove = tier('human-approval');

    const headline = summary.title || summary.name || humanizeSlug(ref.clipName || ref.actorId || ref.entryId || ref.slotId || ref.modId || ref.target || ref.id);
    const kindLabel = ENTITY_TYPES[ref.kind]?.label || ref.kind;
    const subtitle = ref.kind === 'cohort-entry' ? `${kindLabel} in ${ref.cohortId}`
        : ref.kind === 'clip' ? `${ref.pack} / ${ref.actorId} · ${summary.status || 'clip'}`
        : ref.kind === 'actor' ? `${ref.pack} · ${summary.clipCount ?? 0} clips`
        : ref.kind === 'asset' ? `${ref.pack} · ${ref.resourceKind || 'asset'}`
        : ref.kind === 'stack-slot' ? `${summary.legacyMod || ref.slotId} (${summary.domain || 'stack'})`
        : ref.kind === 'reference' ? `Enigmatica 2 (1.79) · ${summary.version || ''}`
        : ref.kind === 'world-biome' ? `${summary.origin || 'biome'} · ${summary.structureCount ?? 0} co-spawning structures`
        : ref.kind === 'world-scene' ? `${summary.pack || ref.stackId} · ${summary.distinctBlocks ?? summary.distinctBlocksPlaced ?? 0} block types`
        : kindLabel;

    // 4 Journey Stages
    const briefDone = tBrief.status === 'present' || ref.kind === 'reference' || ref.kind === 'stack-slot';
    const taskActive = tTask.status === 'active' || ['open', 'claimed', 'candidate-ready'].includes(tTask.status);
    const studioRework = tStudio.status === 'needs-work' || tGrade.status === 'needs-work' || tGrade.status === 'reject' || tStudio.status === 'stale';
    const studioPass = ['looks-good', 'present', 'current'].includes(tStudio.status) || tGrade.status === 'pass';
    const gameVerified = ['present', 'integrated', 'verified', 'render-ready', 'running'].includes(tGame.status);
    const approved = ['approved', 'ready'].includes(tApprove.status);

    const stages = [
        {
            ...JOURNEY_STAGES[0],
            state: briefDone ? 'done' : 'pending',
            summary: briefDone ? (tBrief.detail !== 'No record at this tier' ? tBrief.detail : 'Reference context linked') : 'Optional design brief not set yet'
        },
        {
            ...JOURNEY_STAGES[1],
            state: taskActive ? 'active' : 'done',
            summary: taskActive ? tTask.detail : 'Current files available in workspace'
        },
        {
            ...JOURNEY_STAGES[2],
            state: studioRework ? 'attention' : tGrade.status === 'pass' || tStudio.status === 'looks-good' ? 'done' : studioPass ? 'active' : 'pending',
            summary: tGrade.status !== 'absent' && tGrade.status !== 'ungraded'
                ? `Catalog: ${tGrade.status}`
                : tStudio.detail !== 'No record at this tier' ? tStudio.detail : 'Not reviewed in 3D studio yet'
        },
        {
            ...JOURNEY_STAGES[3],
            state: approved && gameVerified ? 'done' : gameVerified ? 'active' : tStudio.status === 'in-game-check' ? 'attention' : 'pending',
            summary: approved && gameVerified ? 'Verified & approved'
                : gameVerified ? tGame.detail
                : 'Awaiting Minosoft capture & reviewer sign-off'
        }
    ];

    // Single calm Stage Pill
    let stagePill = {label: 'Ready for review', tone: 'neutral'};
    if (summary.liveStatus === 'drifted' || summary.driftedEntries > 0) {
        stagePill = {label: 'Files updated · Refresh 3D', tone: 'gold'};
    } else if (studioRework) {
        stagePill = {label: 'Needs rework', tone: 'gold'};
    } else if (taskActive) {
        stagePill = {label: 'Agent assigned', tone: 'gold'};
    } else if (tStudio.status === 'in-game-check') {
        stagePill = {label: 'In-game check needed', tone: 'gold'};
    } else if (approved && gameVerified) {
        stagePill = {label: 'Verified & approved', tone: 'mint'};
    } else if (gameVerified) {
        stagePill = {label: 'In-game verified', tone: 'mint'};
    } else if (tGrade.status === 'pass' || tStudio.status === 'looks-good') {
        stagePill = {label: 'Studio pass', tone: 'mint'};
    }

    // Single Recommended Next Step along the trajectory
    let nextStep = null;
    if (summary.liveStatus === 'drifted' || summary.driftedEntries > 0) {
        nextStep = {
            label: 'Refresh 3D models from latest files',
            hint: 'Pack files changed since this 3D sheet was generated.',
            commandId: 'cohort.rebuild',
            params: {}
        };
    } else if (studioRework && !taskActive) {
        nextStep = {
            label: 'Assign generation agent to fix',
            hint: 'Hand off the review note so an agent produces an updated candidate.',
            commandId: 'directive.queue',
            params: {agentRole: 'generation', finding: 'visual-defect', priority: 'high'}
        };
    } else if ((tStudio.status === 'in-game-check' || tGrade.status === 'pass' || tStudio.status === 'looks-good') && !gameVerified && !taskActive) {
        nextStep = {
            label: 'Request Minosoft in-game check',
            hint: 'Studio preview looks good; verify lighting, scale, and placement in Minosoft.',
            commandId: 'directive.queue',
            params: {agentRole: 'testing', finding: 'minosoft-test-needed', priority: 'normal'}
        };
    } else if (ref.kind === 'asset' && !routes.cohort) {
        nextStep = {
            label: 'Open in 3D review study',
            hint: 'Inspect geometry, UVs, and tiling on a Three.js turntable.',
            commandId: 'cohort.build',
            params: {title: `3D Study · ${headline}`}
        };
    } else if (routes.cohort && ref.kind !== 'cohort-entry') {
        nextStep = {
            label: 'Open 3D review sheet',
            hint: 'Inspect models, states, and texture tiling.',
            route: routes.cohort
        };
    } else if (ref.kind === 'clip' && summary.passable && summary.status !== 'Pass clip') {
        nextStep = {
            label: 'Review & pass paired animation clip',
            hint: 'Both Blockbench and Minosoft sheets match timings; inspect poses and record decision.',
            commandId: 'clip.decide',
            params: {decision: 'Pass clip', pose: '0', track: 'samples'}
        };
    } else if ((ref.kind === 'actor' || ref.kind === 'clip') && routes.journey) {
        nextStep = {
            label: 'Open in Animation Review',
            hint: 'Compare Blockbench and Minosoft poses, key times, and motion cues.',
            route: routes.journey
        };
    } else if (ref.kind === 'reference' || ref.kind === 'stack-slot') {
        nextStep = {
            label: 'Assign replacement / parity task',
            hint: 'Queue authoring or integration work toward target stack parity.',
            commandId: 'directive.queue',
            params: {agentRole: 'generation', finding: 'missing-replacement', priority: 'normal'}
        };
    }

    return {
        headline,
        subtitle,
        stagePill,
        stages,
        nextStep
    };
}
