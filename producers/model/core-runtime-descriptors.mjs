// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 6 Core Runtime Engine Descriptors:
// - All 93 assets/minecraft/particles/*.json bound exclusively to verified particle PNGs in out/
// - All 7 assets/minecraft/font/*.json bound to Content Forge's 5 bitmap font atlases
// - All 13 assets/minecraft/atlases/*.json sprite atlas stitching & trim permutation manifests
// - Root engine configs: assets/minecraft/gpu_warnlist.json & regional_compliancies.json
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';

export const PRODUCER = 'core-runtime-descriptors';

const seq = (prefix, count, rev = false) => {
    const list = Array.from({length: count}, (_, i) => `minecraft:${prefix}_${i}`);
    return rev ? list.reverse() : list;
};

const GENERIC_ASC = seq('generic', 8, false);
const GENERIC_DESC = seq('generic', 8, true);
const EFFECT_DESC = seq('effect', 8, true);
const SPELL_DESC = seq('spell', 8, true);
const GLITTER_DESC = seq('glitter', 8, true);
const SPARK_DESC = seq('spark', 8, true);
const SPLASH_ASC = seq('splash', 4, false);

const PARTICLE_MAP = Object.freeze({
    ambient_entity_effect: EFFECT_DESC,
    angry_villager: ['minecraft:angry'],
    ash: GENERIC_DESC,
    bubble: ['minecraft:bubble'],
    bubble_column_up: ['minecraft:bubble'],
    bubble_pop: seq('bubble_pop', 5),
    campfire_cosy_smoke: seq('big_smoke', 12),
    campfire_signal_smoke: seq('big_smoke', 12),
    cherry_leaves: seq('cherry', 12),
    cloud: GENERIC_DESC,
    composter: ['minecraft:glint'],
    crimson_spore: GENERIC_DESC,
    crit: ['minecraft:critical_hit'],
    current_down: ['minecraft:bubble'],
    damage_indicator: ['minecraft:damage'],
    dolphin: GENERIC_ASC,
    dragon_breath: ['minecraft:generic_5', 'minecraft:generic_6', 'minecraft:generic_7'],
    dripping_dripstone_lava: ['minecraft:drip_hang'],
    dripping_dripstone_water: ['minecraft:drip_hang'],
    dripping_honey: ['minecraft:drip_hang'],
    dripping_lava: ['minecraft:drip_hang'],
    dripping_obsidian_tear: ['minecraft:drip_hang'],
    dripping_water: ['minecraft:drip_hang'],
    dust: GENERIC_DESC,
    dust_color_transition: GENERIC_DESC,
    dust_plume: GENERIC_DESC,
    effect: EFFECT_DESC,
    egg_crack: ['minecraft:glint'],
    electric_spark: ['minecraft:glow'],
    enchant: Array.from({length: 26}, (_, i) => `minecraft:sga_${String.fromCharCode(97 + i)}`),
    enchanted_hit: ['minecraft:enchanted_hit'],
    end_rod: GLITTER_DESC,
    entity_effect: EFFECT_DESC,
    explosion: seq('explosion', 16),
    falling_dripstone_lava: ['minecraft:drip_fall'],
    falling_dripstone_water: ['minecraft:drip_fall'],
    falling_dust: GENERIC_DESC,
    falling_honey: ['minecraft:drip_fall'],
    falling_lava: ['minecraft:drip_fall'],
    falling_nectar: ['minecraft:drip_fall'],
    falling_obsidian_tear: ['minecraft:drip_fall'],
    falling_spore_blossom: GENERIC_DESC,
    falling_water: ['minecraft:drip_fall'],
    firework: SPARK_DESC,
    fishing: SPLASH_ASC,
    flame: ['minecraft:flame'],
    flash: ['minecraft:flash'],
    glow: ['minecraft:glow'],
    glow_squid_ink: GENERIC_DESC,
    gust: seq('gust', 12),
    gust_dust: GENERIC_DESC,
    happy_villager: ['minecraft:glint'],
    heart: ['minecraft:heart'],
    instant_effect: SPELL_DESC,
    landing_honey: ['minecraft:drip_land'],
    landing_lava: ['minecraft:drip_land'],
    landing_obsidian_tear: ['minecraft:drip_land'],
    large_smoke: GENERIC_DESC,
    lava: ['minecraft:lava'],
    mycelium: GENERIC_ASC,
    nautilus: ['minecraft:nautilus'],
    note: ['minecraft:note'],
    poof: GENERIC_DESC,
    portal: seq('portal', 8),
    rain: SPLASH_ASC,
    reverse_portal: seq('portal', 8),
    scrape: ['minecraft:glow'],
    sculk_charge: seq('sculk_charge', 7),
    sculk_charge_pop: seq('sculk_charge_pop', 4),
    sculk_soul: seq('sculk_soul', 11),
    shriek: ['minecraft:shriek'],
    small_flame: ['minecraft:flame'],
    smoke: GENERIC_DESC,
    sneeze: GENERIC_DESC,
    snowflake: GENERIC_DESC,
    sonic_boom: seq('sonic_boom', 16),
    soul: seq('soul', 11),
    soul_fire_flame: ['minecraft:soul_fire_flame'],
    spit: GENERIC_DESC,
    splash: SPLASH_ASC,
    spore_blossom_air: GENERIC_DESC,
    squid_ink: GENERIC_DESC,
    sweep_attack: seq('sweep', 8),
    totem_of_undying: GLITTER_DESC,
    trial_spawner_detection: seq('trial_spawner_detection', 5),
    underwater: ['minecraft:bubble'],
    vibration: ['minecraft:vibration'],
    warped_spore: GENERIC_DESC,
    wax_off: ['minecraft:glow'],
    wax_on: ['minecraft:glow'],
    white_ash: GENERIC_DESC,
    white_smoke: GENERIC_DESC,
    witch: SPELL_DESC
});

function asciiRows16x16() {
    const rows = [];
    for (let r = 0; r < 16; r++) {
        let s = '';
        for (let c = 0; c < 16; c++) {
            const code = r * 16 + c;
            s += code === 0 ? '\u0000' : String.fromCharCode(code);
        }
        rows.push(s);
    }
    return rows;
}

function buildFontDescriptors() {
    const asciiGrid = asciiRows16x16();
    const spaceProvider = {
        type: 'space',
        advances: {' ': 4, '\u200c': 0}
    };
    const asciiProvider = {
        type: 'bitmap',
        file: 'minecraft:font/ascii.png',
        ascent: 7,
        chars: asciiGrid
    };
    const accentedProvider = {
        type: 'bitmap',
        file: 'minecraft:font/accented.png',
        ascent: 10,
        height: 12,
        chars: [
            '\u00c0\u00c1\u00c2\u00c3\u00c4\u00c5\u00c6\u00c7\u00c8\u00c9\u00ca\u00cb\u00cc\u00cd\u00ce\u00cf',
            '\u00d0\u00d1\u00d2\u00d3\u00d4\u00d5\u00d6\u00d8\u00d9\u00da\u00db\u00dc\u00dd\u00de\u00df\u00e0',
            '\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e7\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f0',
            '\u00f1\u00f2\u00f3\u00f4\u00f5\u00f6\u00f8\u00f9\u00fa\u00fb\u00fc\u00fd\u00fe\u00ff\u0152\u0153'
        ]
    };
    const nonlatinProvider = {
        type: 'bitmap',
        file: 'minecraft:font/nonlatin_european.png',
        ascent: 7,
        chars: [
            '\u00a1\u00a9\u00ae\u00b0\u00b1\u00b6\u00bf\u00d7\u00f7\u0394\u03a9\u03c0\u2013\u2014\u2022\u2026',
            '\u0410\u0411\u0412\u0413\u0414\u0415\u0416\u0417\u0418\u0419\u041a\u041b\u041c\u041d\u041e\u041f',
            '\u0420\u0421\u0422\u0423\u0424\u0425\u0426\u0427\u0428\u0429\u042a\u042b\u042c\u042d\u042e\u042f',
            '\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f'
        ]
    };
    return {
        'font/include/space.json': {providers: [spaceProvider]},
        'font/include/default.json': {providers: [asciiProvider, accentedProvider, nonlatinProvider]},
        'font/include/unifont.json': {providers: [nonlatinProvider]},
        'font/default.json': {
            providers: [
                {type: 'reference', id: 'minecraft:include/space'},
                {type: 'reference', id: 'minecraft:include/default'}
            ]
        },
        'font/uniform.json': {
            providers: [
                {type: 'reference', id: 'minecraft:include/space'},
                {type: 'reference', id: 'minecraft:include/unifont'}
            ]
        },
        'font/alt.json': {
            providers: [
                spaceProvider,
                {
                    type: 'bitmap',
                    file: 'minecraft:font/ascii_sga.png',
                    ascent: 7,
                    chars: [
                        '\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000',
                        '\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000',
                        ' !"#$$%&\'()*+,-./'.replace('$$', '$'),
                        '0123456789:;<=>?',
                        '@ABCDEFGHIJKLMNO',
                        'PQRSTUVWXYZ[\\]^_',
                        '`abcdefghijklmno',
                        'pqrstuvwxyz{|}~\u0000'
                    ]
                }
            ]
        },
        'font/illageralt.json': {
            providers: [
                spaceProvider,
                {
                    type: 'bitmap',
                    file: 'minecraft:font/asciillager.png',
                    ascent: 7,
                    chars: [
                        'ABCDEFGHIJKLMNOP',
                        'QRSTUVWXYZabcdef',
                        'ghijklmnopqrstuv',
                        'wxyz0123456789.!'
                    ]
                }
            ]
        }
    };
}

function buildAtlasDescriptors() {
    const dirSource = (source, prefix = `${source}/`) => ({type: 'directory', source, prefix});
    const trimPermutations = {
        quartz: 'trims/color_palettes/quartz',
        iron: 'trims/color_palettes/iron',
        gold: 'trims/color_palettes/gold',
        diamond: 'trims/color_palettes/diamond',
        netherite: 'trims/color_palettes/netherite',
        redstone: 'trims/color_palettes/redstone',
        copper: 'trims/color_palettes/copper',
        emerald: 'trims/color_palettes/emerald',
        lapis: 'trims/color_palettes/lapis',
        amethyst: 'trims/color_palettes/amethyst',
        iron_darker: 'trims/color_palettes/iron_darker',
        gold_darker: 'trims/color_palettes/gold_darker',
        diamond_darker: 'trims/color_palettes/diamond_darker',
        netherite_darker: 'trims/color_palettes/netherite_darker'
    };
    const armorPatterns = [
        'coast', 'sentry', 'dune', 'wild', 'ward', 'eye', 'vex', 'tide',
        'snout', 'rib', 'spire', 'wayfinder', 'shaper', 'silence', 'raiser', 'host'
    ];
    return {
        'atlases/armor_trims.json': {
            sources: [{
                type: 'paletted_permutations',
                textures: armorPatterns.flatMap(p => [`trims/models/armor/${p}`, `trims/models/armor/${p}_leggings`]),
                palette_key: 'trims/color_palettes/trim_palette',
                permutations: trimPermutations
            }]
        },
        'atlases/banner_patterns.json': {sources: [dirSource('entity/banner')]},
        'atlases/beds.json': {sources: [dirSource('entity/bed')]},
        'atlases/blocks.json': {
            sources: [
                dirSource('block'),
                dirSource('item'),
                dirSource('entity/conduit'),
                {type: 'single', resource: 'entity/bell/bell_body'},
                {type: 'single', resource: 'entity/enchanting_table_book'},
                {
                    type: 'paletted_permutations',
                    textures: ['trims/items/leggings_trim', 'trims/items/chestplate_trim', 'trims/items/helmet_trim', 'trims/items/boots_trim'],
                    palette_key: 'trims/color_palettes/trim_palette',
                    permutations: trimPermutations
                }
            ]
        },
        'atlases/chests.json': {sources: [dirSource('entity/chest')]},
        'atlases/decorated_pot.json': {sources: [dirSource('entity/decorated_pot')]},
        'atlases/gui.json': {sources: [dirSource('gui/sprites', '')]},
        'atlases/mob_effects.json': {sources: [dirSource('mob_effect', '')]},
        'atlases/paintings.json': {sources: [dirSource('painting', '')]},
        'atlases/particles.json': {sources: [dirSource('particle', '')]},
        'atlases/shield_patterns.json': {sources: [dirSource('entity/shield')]},
        'atlases/shulker_boxes.json': {sources: [dirSource('entity/shulker')]},
        'atlases/signs.json': {sources: [dirSource('entity/signs')]}
    };
}

export function buildCoreRuntimeDescriptors({outDir = loadConfig().outDir, overwrite = false, verifyParticlePngs = true} = {}) {
    const planned = new Map();
    const putJson = (relUnderMinecraft, doc, recipe) => {
        const target = `assets/minecraft/${relUnderMinecraft}`;
        planned.set(target, {
            target,
            bytes: Buffer.from(JSON.stringify(doc, null, 2) + '\n', 'utf8'),
            recipe
        });
    };

    // 1. 93 Particle JSONs (verify every sprite PNG exists in outDir)
    for (const [name, textures] of Object.entries(PARTICLE_MAP)) {
        if (verifyParticlePngs) {
            for (const ref of textures) {
                const spriteName = ref.replace(/^minecraft:/, '');
                const pngPath = containedPath(outDir, `assets/minecraft/textures/particle/${spriteName}.png`);
                if (!existsSync(pngPath)) {
                    throw new Error(`Particle descriptor '${name}' references missing sprite PNG: ${pngPath}`);
                }
            }
        }
        putJson(`particles/${name}.json`, {textures}, `particle-descriptor-${name}-v1`);
    }

    // 2. 7 Font Provider JSONs
    for (const [rel, doc] of Object.entries(buildFontDescriptors())) {
        putJson(rel, doc, `font-provider-${rel.replace(/[/.]/g, '-')}-v1`);
    }

    // 3. 13 Sprite Atlas Manifest JSONs
    for (const [rel, doc] of Object.entries(buildAtlasDescriptors())) {
        putJson(rel, doc, `atlas-manifest-${rel.replace(/[/.]/g, '-')}-v1`);
    }

    // 4. Root GPU warnlist & regional compliancies
    putJson('gpu_warnlist.json', {entries: []}, 'engine-gpu-warnlist-v1');
    putJson('regional_compliancies.json', {}, 'engine-regional-compliancies-v1');

    const producersPath = join(outDir, '.producers.json');
    const producers = existsSync(producersPath) ? JSON.parse(readFileSync(producersPath, 'utf8')) : {};
    let created = 0, updated = 0, preserved = 0;

    for (const item of planned.values()) {
        const dest = containedPath(outDir, item.target);
        if (existsSync(dest) && !overwrite) {
            preserved++;
            continue;
        }
        const existed = existsSync(dest);
        mkdirSync(dirname(dest), {recursive: true});
        writeFileSync(dest, item.bytes);
        producers[item.target] = {producer: PRODUCER, recipe: item.recipe};
        if (existed) updated++;
        else created++;
    }
    writeFileSync(producersPath, JSON.stringify(producers) + '\n');

    const receiptPath = join(repoRoot, 'work/wave-6-20261226/result-core-runtime-descriptors.json');
    mkdirSync(dirname(receiptPath), {recursive: true});
    writeFileSync(receiptPath, JSON.stringify({
        schema: 1,
        producer: PRODUCER,
        planned: planned.size,
        created,
        updated,
        preserved,
        sampleHashes: [...planned.values()].slice(0, 8).map(x => ({target: x.target, sha256: sha256(x.bytes)}))
    }, null, 2) + '\n');

    return {schema: 1, producer: PRODUCER, planned: planned.size, created, updated, preserved, receiptPath};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const overwrite = process.argv.includes('--overwrite');
    console.log(JSON.stringify(buildCoreRuntimeDescriptors({overwrite}), null, 2));
}
