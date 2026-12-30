// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 8 Core Client Stabilization:
// 1. Replaces world-breaking solid 16x16x16 cube_all meshes on invisible/marker blocks
//    (air, cave_air, void_air, barrier, structure_void, light, moving_piston, bubble_column)
//    with 0-element particle-bearing models (closing Minosoft's last `air.json` queue item).
// 2. Repairs misclassified non-cube block geometries (Nether crimson/warped stems, chain,
//    ladder, vine, glow_lichen, sculk_vein, stonecutter, daylight_detector, azalea,
//    dragon_egg, conduit, beacon, cherry_sign, cherry_wall_sign, whole-bed inventory models).
// 3. Upgrades 1-entry stub blockstates across stateful 1.20.4 blocks (snow layers, pressure
//    plates, copper bulbs, cake/candle-cakes, respawn anchor, archaeology, trial spawner,
//    sculk, redstone wire, fire/soul_fire, chorus, crops/flora/dripstone/eggs/pickles,
//    axis pillars, wall torches/banners/heads/hanging signs, command/structure/jigsaw).
// 4. Restores 3D isometric block-item bindings (stone, grass_block, ores/soils, shulker
//    boxes, beds, *_wall_inventory, *_button_inventory) and `item/handheld` tool parents.
import {existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DYE_PALETTE} from '../raster/pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';

export const PRODUCER = 'core-client-stabilization';

const DYES = Object.freeze(Object.keys(DYE_PALETTE));

const BLOCK_DISPLAY = Object.freeze({
    gui: {rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625]},
    ground: {rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.25, 0.25, 0.25]},
    fixed: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0.5, 0.5, 0.5]},
    thirdperson_righthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    thirdperson_lefthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    firstperson_righthand: {rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]},
    firstperson_lefthand: {rotation: [0, 225, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]}
});

const BED_ITEM_DISPLAY = Object.freeze({
    gui: {rotation: [30, 135, 0], translation: [0, -1, 0], scale: [0.44, 0.44, 0.44]},
    ground: {rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.22, 0.22, 0.22]},
    fixed: {rotation: [-90, 0, 0], translation: [0, 0, -3], scale: [0.42, 0.42, 0.42]},
    thirdperson_righthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.3, 0.3, 0.3]},
    thirdperson_lefthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.3, 0.3, 0.3]},
    firstperson_righthand: {rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.32, 0.32, 0.32]},
    firstperson_lefthand: {rotation: [0, 225, 0], translation: [0, 0, 0], scale: [0.32, 0.32, 0.32]}
});

function boxFaces(texKey) {
    return {
        down: {texture: texKey},
        up: {texture: texKey},
        north: {texture: texKey},
        south: {texture: texKey},
        west: {texture: texKey},
        east: {texture: texKey}
    };
}

function loadProtectedTargets(root, prods) {
    const guarded = new Set(['pack.mcmeta']);
    const readSafe = (p, fb) => {
        try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fb; }
    };
    for (const c of readSafe(join(root, 'db/conversions.json'), [])) {
        if (c?.target) guarded.add(c.target);
    }
    for (const t of Object.keys(readSafe(join(root, 'db/reviews.json'), {}))) {
        guarded.add(t);
    }
    const vf = readSafe(join(root, 'db/visual-feedback.json'), {entries: []});
    for (const entry of vf.entries || []) {
        if (entry?.state !== 'dismissed') {
            for (const t of entry?.targets || []) {
                if (t?.target) guarded.add(t.target);
            }
        }
    }
    for (const [target, meta] of Object.entries(prods)) {
        if (meta?.producer === 'content-forge' || meta?.producer === 'special-items' || meta?.producer === 'retained-consumer') {
            guarded.add(target);
        }
    }
    return guarded;
}

function buildWholeBedInventoryModel(dye) {
    return {
        display: BED_ITEM_DISPLAY,
        textures: {
            wool: `minecraft:block/${dye}_wool`,
            pillow: 'minecraft:block/white_wool',
            wood: 'minecraft:block/oak_planks',
            particle: `minecraft:block/${dye}_wool`
        },
        elements: [
            // Full two-block bedframe & blanket scaled cleanly in unit space (-8..24 Z)
            {from: [0, 3, -8], to: [16, 6, 24], faces: boxFaces('#wood')},
            {from: [0, 6, -8], to: [16, 9, 17], faces: boxFaces('#wool')},
            {from: [0, 6, 17], to: [16, 9, 24], faces: boxFaces('#pillow')},
            {from: [1, 9, 17.5], to: [15, 10, 23], faces: boxFaces('#pillow')},
            {from: [0, 0, -8], to: [3, 3, -5], faces: boxFaces('#wood')},
            {from: [13, 0, -8], to: [16, 3, -5], faces: boxFaces('#wood')},
            {from: [0, 0, 21], to: [3, 3, 24], faces: boxFaces('#wood')},
            {from: [13, 0, 21], to: [16, 3, 24], faces: boxFaces('#wood')}
        ]
    };
}

function buildFlatSurfaceDecalModel(texName, {tint = false} = {}) {
    const face = tint ? {uv: [0, 0, 16, 16], texture: '#decal', tintindex: 0} : {uv: [0, 0, 16, 16], texture: '#decal'};
    return {
        ambientocclusion: false,
        display: BLOCK_DISPLAY,
        textures: {
            decal: `minecraft:block/${texName}`,
            particle: `minecraft:block/${texName}`
        },
        elements: [
            {
                from: [0, 0, 0.8],
                to: [16, 16, 0.8],
                shade: false,
                faces: {north: face, south: face}
            }
        ]
    };
}

function buildChainModel() {
    return {
        ambientocclusion: false,
        display: BLOCK_DISPLAY,
        textures: {
            all: 'minecraft:block/chain',
            particle: 'minecraft:block/chain'
        },
        elements: [
            {
                from: [6, 0, 8],
                to: [10, 16, 8],
                rotation: {origin: [8, 8, 8], axis: 'y', angle: 45},
                shade: false,
                faces: {
                    north: {uv: [6, 0, 10, 16], texture: '#all'},
                    south: {uv: [6, 0, 10, 16], texture: '#all'}
                }
            },
            {
                from: [8, 0, 6],
                to: [8, 16, 10],
                rotation: {origin: [8, 8, 8], axis: 'y', angle: 45},
                shade: false,
                faces: {
                    west: {uv: [6, 0, 10, 16], texture: '#all'},
                    east: {uv: [6, 0, 10, 16], texture: '#all'}
                }
            }
        ]
    };
}

function buildStonecutterModel() {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            particle: 'minecraft:block/stonecutter_bottom',
            bottom: 'minecraft:block/stonecutter_bottom',
            top: 'minecraft:block/stonecutter_top',
            side: 'minecraft:block/stonecutter_side',
            saw: 'minecraft:block/stonecutter_saw'
        },
        elements: [
            {
                from: [0, 0, 0],
                to: [16, 9, 16],
                faces: {
                    down: {uv: [0, 0, 16, 16], texture: '#bottom', cullface: 'down'},
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    north: {uv: [0, 7, 16, 16], texture: '#side', cullface: 'north'},
                    south: {uv: [0, 7, 16, 16], texture: '#side', cullface: 'south'},
                    west: {uv: [0, 7, 16, 16], texture: '#side', cullface: 'west'},
                    east: {uv: [0, 7, 16, 16], texture: '#side', cullface: 'east'}
                }
            },
            {
                from: [1, 9, 8],
                to: [15, 16, 8],
                shade: false,
                faces: {
                    north: {uv: [1, 9, 15, 16], texture: '#saw'},
                    south: {uv: [15, 9, 1, 16], texture: '#saw'}
                }
            }
        ]
    };
}

function buildDaylightDetectorModel(inverted = false) {
    const topTex = inverted ? 'minecraft:block/daylight_detector_inverted_top' : 'minecraft:block/daylight_detector_top';
    return {
        display: BLOCK_DISPLAY,
        textures: {
            particle: topTex,
            top: topTex,
            side: 'minecraft:block/daylight_detector_side'
        },
        elements: [
            {
                from: [0, 0, 0],
                to: [16, 6, 16],
                faces: {
                    down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'},
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    north: {uv: [0, 10, 16, 16], texture: '#side', cullface: 'north'},
                    south: {uv: [0, 10, 16, 16], texture: '#side', cullface: 'south'},
                    west: {uv: [0, 10, 16, 16], texture: '#side', cullface: 'west'},
                    east: {uv: [0, 10, 16, 16], texture: '#side', cullface: 'east'}
                }
            }
        ]
    };
}

function buildAzaleaModel(topTex, sideTex) {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            particle: `minecraft:block/${topTex}`,
            top: `minecraft:block/${topTex}`,
            side: `minecraft:block/${sideTex}`,
            plant: 'minecraft:block/azalea_plant'
        },
        elements: [
            {
                from: [0, 4, 0],
                to: [16, 16, 16],
                faces: {
                    up: {uv: [0, 0, 16, 16], texture: '#top', cullface: 'up'},
                    down: {uv: [0, 0, 16, 16], texture: '#side'},
                    north: {uv: [0, 0, 16, 12], texture: '#side', cullface: 'north'},
                    south: {uv: [0, 0, 16, 12], texture: '#side', cullface: 'south'},
                    west: {uv: [0, 0, 16, 12], texture: '#side', cullface: 'west'},
                    east: {uv: [0, 0, 16, 12], texture: '#side', cullface: 'east'}
                }
            },
            {
                from: [2, 0, 8],
                to: [14, 15, 8],
                rotation: {origin: [8, 8, 8], axis: 'y', angle: 45},
                shade: false,
                faces: {north: {texture: '#plant'}, south: {texture: '#plant'}}
            },
            {
                from: [8, 0, 2],
                to: [8, 15, 14],
                rotation: {origin: [8, 8, 8], axis: 'y', angle: 45},
                shade: false,
                faces: {west: {texture: '#plant'}, east: {texture: '#plant'}}
            }
        ]
    };
}

function buildBeaconModel() {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            particle: 'minecraft:block/glass',
            glass: 'minecraft:block/glass',
            obsidian: 'minecraft:block/obsidian',
            beacon: 'minecraft:block/beacon'
        },
        elements: [
            {from: [0, 0, 0], to: [16, 16, 16], faces: boxFaces('#glass')},
            {from: [2, 0.1, 2], to: [14, 3, 14], faces: boxFaces('#obsidian')},
            {from: [3, 3, 3], to: [13, 14, 13], shade: false, faces: boxFaces('#beacon')}
        ]
    };
}

function buildConduitModel() {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            shell: 'minecraft:block/conduit',
            particle: 'minecraft:block/conduit'
        },
        elements: [
            {from: [5, 5, 5], to: [11, 11, 11], faces: boxFaces('#shell')}
        ]
    };
}

function buildDragonEggModel() {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            all: 'minecraft:block/dragon_egg',
            particle: 'minecraft:block/dragon_egg'
        },
        elements: [
            {from: [3, 0, 3], to: [13, 1, 13], faces: boxFaces('#all')},
            {from: [2, 1, 2], to: [14, 4, 14], faces: boxFaces('#all')},
            {from: [1, 4, 1], to: [15, 9, 15], faces: boxFaces('#all')},
            {from: [2, 9, 2], to: [14, 12, 14], faces: boxFaces('#all')},
            {from: [3, 12, 3], to: [13, 14, 13], faces: boxFaces('#all')},
            {from: [5, 14, 5], to: [11, 15, 11], faces: boxFaces('#all')},
            {from: [6, 15, 6], to: [10, 16, 10], faces: boxFaces('#all')}
        ]
    };
}

function buildSnifferEggModel(stage) {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            bottom: `minecraft:block/sniffer_egg_${stage}_bottom`,
            top: `minecraft:block/sniffer_egg_${stage}_top`,
            north: `minecraft:block/sniffer_egg_${stage}_north`,
            south: `minecraft:block/sniffer_egg_${stage}_south`,
            east: `minecraft:block/sniffer_egg_${stage}_east`,
            west: `minecraft:block/sniffer_egg_${stage}_west`,
            particle: `minecraft:block/sniffer_egg_${stage}_north`
        },
        elements: [
            {
                from: [1, 0, 2],
                to: [15, 16, 14],
                faces: {
                    down: {uv: [1, 2, 15, 14], texture: '#bottom', cullface: 'down'},
                    up: {uv: [1, 2, 15, 14], texture: '#top', cullface: 'up'},
                    north: {uv: [1, 0, 15, 16], texture: '#north'},
                    south: {uv: [1, 0, 15, 16], texture: '#south'},
                    east: {uv: [2, 0, 14, 16], texture: '#east'},
                    west: {uv: [2, 0, 14, 16], texture: '#west'}
                }
            }
        ]
    };
}

function buildStandingSignModel(planks, post) {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            board: `minecraft:block/${planks}`,
            post: `minecraft:block/${post}`,
            particle: `minecraft:block/${planks}`
        },
        elements: [
            {from: [7, 0, 7], to: [9, 9, 9], faces: boxFaces('#post')},
            {from: [1, 9, 7], to: [15, 16, 9], faces: boxFaces('#board')}
        ]
    };
}

function buildWallSignModel(planks) {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            board: `minecraft:block/${planks}`,
            particle: `minecraft:block/${planks}`
        },
        elements: [
            {from: [1, 4.5, 14], to: [15, 12.5, 16], faces: boxFaces('#board')}
        ]
    };
}

const HORIZ_Y = Object.freeze({north: 0, east: 90, south: 180, west: 270});
const WALL_TORCH_Y = Object.freeze({east: 0, south: 90, west: 180, north: 270});

function horizVariants(modelRef, yMap = HORIZ_Y, extra = '') {
    const variants = {};
    for (const [dir, y] of Object.entries(yMap)) {
        const key = extra ? `facing=${dir},${extra}` : `facing=${dir}`;
        variants[key] = y ? {model: modelRef, y} : {model: modelRef};
    }
    return {variants};
}

function axisVariants(vertModel, horizModel) {
    return {
        variants: {
            'axis=y': {model: vertModel},
            'axis=z': {model: horizModel, x: 90},
            'axis=x': {model: horizModel, x: 90, y: 90}
        }
    };
}

function sixWayMultipart(faceModel) {
    return {
        multipart: [
            {when: {north: 'true'}, apply: {model: faceModel}},
            {when: {east: 'true'}, apply: {model: faceModel, y: 90, uvlock: true}},
            {when: {south: 'true'}, apply: {model: faceModel, y: 180, uvlock: true}},
            {when: {west: 'true'}, apply: {model: faceModel, y: 270, uvlock: true}},
            {when: {up: 'true'}, apply: {model: faceModel, x: 270, uvlock: true}},
            {when: {down: 'true'}, apply: {model: faceModel, x: 90, uvlock: true}}
        ]
    };
}

function mushroomBlockMultipart(capFaceModel) {
    const inside = 'minecraft:block/mushroom_block_inside';
    return {
        multipart: [
            {when: {north: 'true'}, apply: {model: capFaceModel}},
            {when: {east: 'true'}, apply: {model: capFaceModel, y: 90, uvlock: true}},
            {when: {south: 'true'}, apply: {model: capFaceModel, y: 180, uvlock: true}},
            {when: {west: 'true'}, apply: {model: capFaceModel, y: 270, uvlock: true}},
            {when: {up: 'true'}, apply: {model: capFaceModel, x: 270, uvlock: true}},
            {when: {down: 'true'}, apply: {model: capFaceModel, x: 90, uvlock: true}},
            {when: {north: 'false'}, apply: {model: inside}},
            {when: {east: 'false'}, apply: {model: inside, y: 90, uvlock: false}},
            {when: {south: 'false'}, apply: {model: inside, y: 180, uvlock: false}},
            {when: {west: 'false'}, apply: {model: inside, y: 270, uvlock: false}},
            {when: {up: 'false'}, apply: {model: inside, x: 270, uvlock: false}},
            {when: {down: 'false'}, apply: {model: inside, x: 90, uvlock: false}}
        ]
    };
}

function commandBlockState(baseModel, condModel) {
    const SIX = [
        ['down', {x: 90}],
        ['up', {x: 270}],
        ['north', {}],
        ['south', {y: 180}],
        ['west', {y: 270}],
        ['east', {y: 90}]
    ];
    const variants = {};
    for (const [cond, m] of [['false', baseModel], ['true', condModel]]) {
        for (const [dir, rot] of SIX) {
            variants[`conditional=${cond},facing=${dir}`] = {model: m, ...rot};
        }
    }
    return {variants};
}

export function planCoreClientStabilization({outDir, root = repoRoot} = {}) {
    const producersPath = join(outDir, '.producers.json');
    const prods = existsSync(producersPath) ? JSON.parse(readFileSync(producersPath, 'utf8')) : {};
    const guarded = loadProtectedTargets(root, prods);
    const items = [];
    const stagedTargets = new Set();

    const hasFile = rel => stagedTargets.has(rel) || existsSync(join(outDir, rel));
    const hasBlockModel = name => hasFile(`assets/minecraft/models/block/${name}.json`);
    const hasBlockTex = name => hasFile(`assets/minecraft/textures/block/${name}.png`);

    const emit = (target, recipe, jsonObj) => {
        if (guarded.has(target)) return;
        stagedTargets.add(target);
        items.push({target, recipe, content: JSON.stringify(jsonObj, null, 2) + '\n'});
    };

    // --- 1. Invisible, Air, Void & Marker Block Geometry Repairs ---
    emit('assets/minecraft/models/block/air.json', 'invisible-model-air-v1', {
        parent: 'minecraft:block/block',
        textures: {particle: 'minecraft:block/cave_air'}
    });
    emit('assets/minecraft/models/item/air.json', 'invisible-item-air-v1', {
        parent: 'minecraft:block/air'
    });
    for (const [id, particleTex] of [
        ['cave_air', 'minecraft:block/cave_air'],
        ['void_air', 'minecraft:block/void_air'],
        ['barrier', 'minecraft:item/barrier'],
        ['structure_void', 'minecraft:item/structure_void'],
        ['light', 'minecraft:item/light'],
        ['moving_piston', 'minecraft:block/piston_side'],
        ['bubble_column', 'minecraft:block/water_still']
    ]) {
        emit(`assets/minecraft/models/block/${id}.json`, `invisible-model-${id}-v1`, {
            textures: {particle: particleTex}
        });
    }

    // --- 2. Non-Cube Block Geometry Repairs ---
    // 2a. Nether tree trunks (crimson/warped stems + horizontal variants)
    for (const [stem, sideTex, topTex] of [
        ['crimson_stem', 'crimson_stem', 'crimson_stem_top'],
        ['stripped_crimson_stem', 'stripped_crimson_stem', 'stripped_crimson_stem_top'],
        ['warped_stem', 'warped_stem', 'warped_stem_top'],
        ['stripped_warped_stem', 'stripped_warped_stem', 'stripped_warped_stem_top']
    ]) {
        emit(`assets/minecraft/models/block/${stem}.json`, `nether-stem-column-${stem}-v1`, {
            parent: 'minecraft:block/cube_column',
            textures: {end: `minecraft:block/${topTex}`, side: `minecraft:block/${sideTex}`}
        });
        emit(`assets/minecraft/models/block/${stem}_horizontal.json`, `nether-stem-horiz-${stem}-v1`, {
            parent: 'minecraft:block/cube_column_horizontal',
            textures: {end: `minecraft:block/${topTex}`, side: `minecraft:block/${sideTex}`}
        });
    }

    // 2b. Surface decals, ladders, chains, stonecutter, daylight_detector, azalea, cherry signs, beacon, conduit, dragon_egg, sniffer_egg
    emit('assets/minecraft/models/block/vine.json', 'decal-model-vine-v1', buildFlatSurfaceDecalModel('vine', {tint: true}));
    emit('assets/minecraft/models/block/glow_lichen.json', 'decal-model-glow-lichen-v1', buildFlatSurfaceDecalModel('glow_lichen'));
    emit('assets/minecraft/models/block/sculk_vein.json', 'decal-model-sculk-vein-v1', buildFlatSurfaceDecalModel('sculk_vein'));
    emit('assets/minecraft/models/block/ladder.json', 'decal-model-ladder-v1', buildFlatSurfaceDecalModel('ladder'));
    emit('assets/minecraft/models/block/chain.json', 'shaped-model-chain-v1', buildChainModel());
    emit('assets/minecraft/models/block/stonecutter.json', 'shaped-model-stonecutter-v1', buildStonecutterModel());
    emit('assets/minecraft/models/block/daylight_detector.json', 'shaped-model-daylight-detector-v1', buildDaylightDetectorModel(false));
    emit('assets/minecraft/models/block/daylight_detector_inverted.json', 'shaped-model-daylight-detector-inv-v1', buildDaylightDetectorModel(true));
    emit('assets/minecraft/models/block/azalea.json', 'shaped-model-azalea-v1', buildAzaleaModel('azalea_top', 'azalea_side'));
    emit('assets/minecraft/models/block/flowering_azalea.json', 'shaped-model-flowering-azalea-v1', buildAzaleaModel('flowering_azalea_top', 'flowering_azalea_side'));
    emit('assets/minecraft/models/block/beacon.json', 'shaped-model-beacon-v1', buildBeaconModel());
    emit('assets/minecraft/models/block/conduit.json', 'shaped-model-conduit-v1', buildConduitModel());
    emit('assets/minecraft/models/block/dragon_egg.json', 'shaped-model-dragon-egg-v1', buildDragonEggModel());
    emit('assets/minecraft/models/block/sniffer_egg.json', 'shaped-model-sniffer-egg-v1', buildSnifferEggModel('not_cracked'));
    emit('assets/minecraft/models/block/cherry_sign.json', 'sign-standing-cherry-v1', buildStandingSignModel('cherry_planks', 'cherry_log'));
    emit('assets/minecraft/models/block/cherry_wall_sign.json', 'sign-wall-cherry-v1', buildWallSignModel('cherry_planks'));

    // Single-face cap models for huge mushroom blocks
    for (const [mush, tex] of [
        ['brown_mushroom_block_face', 'brown_mushroom_block'],
        ['red_mushroom_block_face', 'red_mushroom_block'],
        ['mushroom_stem_face', 'mushroom_stem']
    ]) {
        emit(`assets/minecraft/models/block/${mush}.json`, `mushroom-face-${mush}-v1`, {
            parent: 'minecraft:block/template_single_face',
            textures: {texture: `minecraft:block/${tex}`}
        });
    }

    // Whole-bed 3D inventory models for all 16 dyed beds
    for (const dye of DYES) {
        emit(`assets/minecraft/models/block/${dye}_bed_inventory.json`, `bed-3d-inventory-${dye}-v1`, buildWholeBedInventoryModel(dye));
    }

    // --- 3. Stateful 1.20.4 Blockstate Wiring ---
    // 3a. Snow layers (layers=1..8)
    emit('assets/minecraft/blockstates/snow.json', 'blockstate-snow-layers-v1', {
        variants: {
            'layers=1': {model: 'minecraft:block/snow_height2'},
            'layers=2': {model: 'minecraft:block/snow_height4'},
            'layers=3': {model: 'minecraft:block/snow_height6'},
            'layers=4': {model: 'minecraft:block/snow_height8'},
            'layers=5': {model: 'minecraft:block/snow_height10'},
            'layers=6': {model: 'minecraft:block/snow_height12'},
            'layers=7': {model: 'minecraft:block/snow_height14'},
            'layers=8': {model: 'minecraft:block/snow_block'}
        }
    });

    // 3b. All pressure plates (powered=false|true)
    const bsDir = join(outDir, 'assets/minecraft/blockstates');
    for (const f of readdirSync(bsDir).filter(x => x.endsWith('_pressure_plate.json')).sort()) {
        const id = f.slice(0, -5);
        if (hasBlockModel(id) && hasBlockModel(`${id}_down`)) {
            emit(`assets/minecraft/blockstates/${f}`, `blockstate-pressure-plate-${id}-v1`, {
                variants: {
                    'powered=false': {model: `minecraft:block/${id}`},
                    'powered=true': {model: `minecraft:block/${id}_down`}
                }
            });
        }
    }

    // 3c. All 8 Copper Bulbs (lit x powered)
    for (const stage of ['', 'exposed_', 'weathered_', 'oxidized_']) {
        const base = `${stage}copper_bulb`;
        for (const prefix of ['', 'waxed_']) {
            const id = `${prefix}${base}`;
            emit(`assets/minecraft/blockstates/${id}.json`, `blockstate-copper-bulb-${id}-v1`, {
                variants: {
                    'lit=false,powered=false': {model: `minecraft:block/${base}`},
                    'lit=true,powered=false': {model: `minecraft:block/${base}_lit`},
                    'lit=false,powered=true': {model: `minecraft:block/${base}_powered`},
                    'lit=true,powered=true': {model: `minecraft:block/${base}_lit_powered`}
                }
            });
        }
    }

    // 3d. Axis-orientable pillars, stems, chains, froglights, deepslate
    for (const [id, vert, horiz] of [
        ['crimson_stem', 'crimson_stem', 'crimson_stem_horizontal'],
        ['stripped_crimson_stem', 'stripped_crimson_stem', 'stripped_crimson_stem_horizontal'],
        ['warped_stem', 'warped_stem', 'warped_stem_horizontal'],
        ['stripped_warped_stem', 'stripped_warped_stem', 'stripped_warped_stem_horizontal'],
        ['chain', 'chain', 'chain'],
        ['deepslate', 'deepslate', 'deepslate'],
        ['infested_deepslate', 'deepslate', 'deepslate'],
        ['muddy_mangrove_roots', 'muddy_mangrove_roots', 'muddy_mangrove_roots'],
        ['bone_block', 'bone_block', 'bone_block'],
        ['hay_block', 'hay_block', 'hay_block_horizontal'],
        ['purpur_pillar', 'purpur_pillar', 'purpur_pillar_horizontal'],
        ['ochre_froglight', 'ochre_froglight', 'ochre_froglight_horizontal'],
        ['pearlescent_froglight', 'pearlescent_froglight', 'pearlescent_froglight_horizontal'],
        ['verdant_froglight', 'verdant_froglight', 'verdant_froglight_horizontal']
    ]) {
        if (hasBlockModel(vert) && hasBlockModel(horiz)) {
            emit(`assets/minecraft/blockstates/${id}.json`, `blockstate-axis-${id}-v1`, axisVariants(`minecraft:block/${vert}`, `minecraft:block/${horiz}`));
        }
    }

    // 3e. Horizontal facing blocks (torches, stonecutter, ladder, stems, wall signs/banners/heads)
    for (const wt of ['wall_torch', 'soul_wall_torch']) {
        if (hasBlockModel(wt)) {
            emit(`assets/minecraft/blockstates/${wt}.json`, `blockstate-${wt}-v1`, horizVariants(`minecraft:block/${wt}`, WALL_TORCH_Y));
        }
    }
    emit('assets/minecraft/blockstates/redstone_torch.json', 'blockstate-redstone-torch-v1', {
        variants: {
            'lit=false': {model: 'minecraft:block/redstone_torch_off'},
            'lit=true': {model: 'minecraft:block/redstone_torch'}
        }
    });
    if (hasBlockModel('redstone_wall_torch') && hasBlockModel('redstone_wall_torch_off')) {
        const variants = {};
        for (const [dir, y] of Object.entries(WALL_TORCH_Y)) {
            variants[`facing=${dir},lit=false`] = y ? {model: 'minecraft:block/redstone_wall_torch_off', y} : {model: 'minecraft:block/redstone_wall_torch_off'};
            variants[`facing=${dir},lit=true`] = y ? {model: 'minecraft:block/redstone_wall_torch', y} : {model: 'minecraft:block/redstone_wall_torch'};
        }
        emit('assets/minecraft/blockstates/redstone_wall_torch.json', 'blockstate-redstone-wall-torch-v1', {variants});
    }

    for (const id of ['stonecutter', 'ladder', 'attached_melon_stem', 'attached_pumpkin_stem', 'big_dripleaf_stem', 'cherry_wall_sign']) {
        if (hasBlockModel(id)) {
            emit(`assets/minecraft/blockstates/${id}.json`, `blockstate-facing-${id}-v1`, horizVariants(`minecraft:block/${id}`));
        }
    }
    emit('assets/minecraft/blockstates/cherry_sign.json', 'blockstate-cherry-sign-v1', {
        variants: {'': {model: 'minecraft:block/cherry_sign'}}
    });

    for (const f of readdirSync(bsDir).filter(x => /_(wall_hanging_sign|wall_banner|wall_head|wall_skull)\.json$/.test(x)).sort()) {
        const id = f.slice(0, -5);
        if (hasBlockModel(id)) {
            emit(`assets/minecraft/blockstates/${f}`, `blockstate-wall-facing-${id}-v1`, horizVariants(`minecraft:block/${id}`));
        }
    }

    // 3f. Command blocks, Structure block, Jigsaw, Daylight detector, Cake, Candle-cakes, Respawn anchor
    for (const cb of ['command_block', 'chain_command_block', 'repeating_command_block']) {
        emit(`assets/minecraft/blockstates/${cb}.json`, `blockstate-${cb}-v1`,
            commandBlockState(`minecraft:block/${cb}`, `minecraft:block/${cb}_conditional`));
    }
    emit('assets/minecraft/blockstates/structure_block.json', 'blockstate-structure-block-v1', {
        variants: {
            'mode=save': {model: 'minecraft:block/structure_block_save'},
            'mode=load': {model: 'minecraft:block/structure_block_load'},
            'mode=corner': {model: 'minecraft:block/structure_block_corner'},
            'mode=data': {model: 'minecraft:block/structure_block_data'}
        }
    });
    if (hasBlockModel('jigsaw')) {
        const orientations = {
            down_east: {x: 90, y: 90}, down_north: {x: 90}, down_south: {x: 90, y: 180}, down_west: {x: 90, y: 270},
            up_east: {x: 270, y: 270}, up_north: {x: 270, y: 180}, up_south: {x: 270}, up_west: {x: 270, y: 90},
            east_up: {y: 90}, north_up: {}, south_up: {y: 180}, west_up: {y: 270}
        };
        const variants = {};
        for (const [o, rot] of Object.entries(orientations)) variants[`orientation=${o}`] = {model: 'minecraft:block/jigsaw', ...rot};
        emit('assets/minecraft/blockstates/jigsaw.json', 'blockstate-jigsaw-v1', {variants});
    }
    emit('assets/minecraft/blockstates/daylight_detector.json', 'blockstate-daylight-detector-v1', {
        variants: {
            'inverted=false': {model: 'minecraft:block/daylight_detector'},
            'inverted=true': {model: 'minecraft:block/daylight_detector_inverted'}
        }
    });
    emit('assets/minecraft/blockstates/cake.json', 'blockstate-cake-v1', {
        variants: {
            'bites=0': {model: 'minecraft:block/cake'},
            'bites=1': {model: 'minecraft:block/cake_slice1'},
            'bites=2': {model: 'minecraft:block/cake_slice2'},
            'bites=3': {model: 'minecraft:block/cake_slice3'},
            'bites=4': {model: 'minecraft:block/cake_slice4'},
            'bites=5': {model: 'minecraft:block/cake_slice5'},
            'bites=6': {model: 'minecraft:block/cake_slice6'}
        }
    });
    for (const cc of ['candle_cake', ...DYES.map(d => `${d}_candle_cake`)]) {
        if (hasBlockModel(cc) && hasBlockModel(`${cc}_lit`)) {
            emit(`assets/minecraft/blockstates/${cc}.json`, `blockstate-${cc}-v1`, {
                variants: {
                    'lit=false': {model: `minecraft:block/${cc}`},
                    'lit=true': {model: `minecraft:block/${cc}_lit`}
                }
            });
        }
    }
    emit('assets/minecraft/blockstates/respawn_anchor.json', 'blockstate-respawn-anchor-v1', {
        variants: {
            'charges=0': {model: 'minecraft:block/respawn_anchor_0'},
            'charges=1': {model: 'minecraft:block/respawn_anchor_1'},
            'charges=2': {model: 'minecraft:block/respawn_anchor_2'},
            'charges=3': {model: 'minecraft:block/respawn_anchor_3'},
            'charges=4': {model: 'minecraft:block/respawn_anchor_4'}
        }
    });

    // 3g. Archaeology, Trial Spawner, Sculk, Snowy Soil
    for (const arch of ['suspicious_sand', 'suspicious_gravel']) {
        emit(`assets/minecraft/blockstates/${arch}.json`, `blockstate-${arch}-v1`, {
            variants: {
                'dusted=0': {model: `minecraft:block/${arch}_0`},
                'dusted=1': {model: `minecraft:block/${arch}_1`},
                'dusted=2': {model: `minecraft:block/${arch}_2`},
                'dusted=3': {model: `minecraft:block/${arch}_3`}
            }
        });
    }
    emit('assets/minecraft/blockstates/trial_spawner.json', 'blockstate-trial-spawner-v1', {
        variants: {
            'trial_spawner_state=inactive': {model: 'minecraft:block/trial_spawner'},
            'trial_spawner_state=waiting_for_players': {model: 'minecraft:block/trial_spawner_active'},
            'trial_spawner_state=active': {model: 'minecraft:block/trial_spawner_active'},
            'trial_spawner_state=waiting_for_reward_ejection': {model: 'minecraft:block/trial_spawner_active'},
            'trial_spawner_state=ejecting_reward': {model: 'minecraft:block/trial_spawner_ejecting_reward'},
            'trial_spawner_state=cooldown': {model: 'minecraft:block/trial_spawner'}
        }
    });
    emit('assets/minecraft/blockstates/sculk_sensor.json', 'blockstate-sculk-sensor-v1', {
        variants: {
            'sculk_sensor_phase=inactive': {model: 'minecraft:block/sculk_sensor_inactive'},
            'sculk_sensor_phase=active': {model: 'minecraft:block/sculk_sensor_active'},
            'sculk_sensor_phase=cooldown': {model: 'minecraft:block/sculk_sensor_inactive'}
        }
    });
    {
        const variants = {};
        for (const [dir, y] of Object.entries(HORIZ_Y)) {
            for (const [phase, m] of [
                ['inactive', 'minecraft:block/calibrated_sculk_sensor_inactive'],
                ['active', 'minecraft:block/calibrated_sculk_sensor_active'],
                ['cooldown', 'minecraft:block/calibrated_sculk_sensor_inactive']
            ]) {
                variants[`facing=${dir},sculk_sensor_phase=${phase}`] = y ? {model: m, y} : {model: m};
            }
        }
        emit('assets/minecraft/blockstates/calibrated_sculk_sensor.json', 'blockstate-calibrated-sculk-sensor-v1', {variants});
    }
    emit('assets/minecraft/blockstates/sculk_shrieker.json', 'blockstate-sculk-shrieker-v1', {
        variants: {
            'can_summon=false': {model: 'minecraft:block/sculk_shrieker'},
            'can_summon=true': {model: 'minecraft:block/sculk_shrieker_can_summon'}
        }
    });
    for (const soil of ['mycelium', 'podzol']) {
        emit(`assets/minecraft/blockstates/${soil}.json`, `blockstate-${soil}-snowy-v1`, {
            variants: {
                'snowy=false': {model: `minecraft:block/${soil}`},
                'snowy=true': {model: 'minecraft:block/grass_block_snow'}
            }
        });
    }

    // 3h. Redstone wire, Fire, Soul fire, Vines/Decals, Huge Mushroom Blocks, Chorus, Tripwire
    emit('assets/minecraft/blockstates/redstone_wire.json', 'blockstate-redstone-wire-v1', {
        multipart: [
            {
                when: {OR: [
                    {north: 'none', east: 'none', south: 'none', west: 'none'},
                    {north: 'side|up', east: 'side|up'},
                    {east: 'side|up', south: 'side|up'},
                    {south: 'side|up', west: 'side|up'},
                    {west: 'side|up', north: 'side|up'}
                ]},
                apply: {model: 'minecraft:block/redstone_dust_dot'}
            },
            {when: {north: 'side|up'}, apply: {model: 'minecraft:block/redstone_dust_side0'}},
            {when: {south: 'side|up'}, apply: {model: 'minecraft:block/redstone_dust_side_alt0'}},
            {when: {east: 'side|up'}, apply: {model: 'minecraft:block/redstone_dust_side_alt0', y: 270}},
            {when: {west: 'side|up'}, apply: {model: 'minecraft:block/redstone_dust_side0', y: 270}},
            {when: {north: 'up'}, apply: {model: 'minecraft:block/redstone_dust_up'}},
            {when: {east: 'up'}, apply: {model: 'minecraft:block/redstone_dust_up', y: 90}},
            {when: {south: 'up'}, apply: {model: 'minecraft:block/redstone_dust_up', y: 180}},
            {when: {west: 'up'}, apply: {model: 'minecraft:block/redstone_dust_up', y: 270}}
        ]
    });

    emit('assets/minecraft/blockstates/fire.json', 'blockstate-fire-v1', {
        multipart: [
            {when: {north: 'false', east: 'false', south: 'false', west: 'false', up: 'false'}, apply: {model: 'minecraft:block/fire_floor0'}},
            {when: {OR: [{north: 'true'}, {north: 'false', east: 'false', south: 'false', west: 'false', up: 'false'}]}, apply: {model: 'minecraft:block/fire_side0'}},
            {when: {OR: [{east: 'true'}, {north: 'false', east: 'false', south: 'false', west: 'false', up: 'false'}]}, apply: {model: 'minecraft:block/fire_side0', y: 90}},
            {when: {OR: [{south: 'true'}, {north: 'false', east: 'false', south: 'false', west: 'false', up: 'false'}]}, apply: {model: 'minecraft:block/fire_side0', y: 180}},
            {when: {OR: [{west: 'true'}, {north: 'false', east: 'false', south: 'false', west: 'false', up: 'false'}]}, apply: {model: 'minecraft:block/fire_side0', y: 270}},
            {when: {up: 'true'}, apply: {model: 'minecraft:block/fire_up0'}}
        ]
    });

    emit('assets/minecraft/blockstates/soul_fire.json', 'blockstate-soul-fire-v1', {
        multipart: [
            {apply: {model: 'minecraft:block/soul_fire_floor0'}},
            {apply: {model: 'minecraft:block/soul_fire_side0'}},
            {apply: {model: 'minecraft:block/soul_fire_side0', y: 90}},
            {apply: {model: 'minecraft:block/soul_fire_side0', y: 180}},
            {apply: {model: 'minecraft:block/soul_fire_side0', y: 270}}
        ]
    });

    for (const decal of ['vine', 'glow_lichen', 'sculk_vein']) {
        emit(`assets/minecraft/blockstates/${decal}.json`, `blockstate-decal-${decal}-v1`, sixWayMultipart(`minecraft:block/${decal}`));
    }
    emit('assets/minecraft/blockstates/brown_mushroom_block.json', 'blockstate-brown-mushroom-block-v1', mushroomBlockMultipart('minecraft:block/brown_mushroom_block_face'));
    emit('assets/minecraft/blockstates/red_mushroom_block.json', 'blockstate-red-mushroom-block-v1', mushroomBlockMultipart('minecraft:block/red_mushroom_block_face'));
    emit('assets/minecraft/blockstates/mushroom_stem.json', 'blockstate-mushroom-stem-v1', mushroomBlockMultipart('minecraft:block/mushroom_stem_face'));

    emit('assets/minecraft/blockstates/chorus_plant.json', 'blockstate-chorus-plant-v1', {
        multipart: [
            {when: {north: 'true'}, apply: {model: 'minecraft:block/chorus_plant_side'}},
            {when: {east: 'true'}, apply: {model: 'minecraft:block/chorus_plant_side', y: 90, uvlock: true}},
            {when: {south: 'true'}, apply: {model: 'minecraft:block/chorus_plant_side', y: 180, uvlock: true}},
            {when: {west: 'true'}, apply: {model: 'minecraft:block/chorus_plant_side', y: 270, uvlock: true}},
            {when: {up: 'true'}, apply: {model: 'minecraft:block/chorus_plant_side', x: 270, uvlock: true}},
            {when: {down: 'true'}, apply: {model: 'minecraft:block/chorus_plant_side', x: 90, uvlock: true}},
            {when: {north: 'false'}, apply: {model: 'minecraft:block/chorus_plant_noside'}},
            {when: {east: 'false'}, apply: {model: 'minecraft:block/chorus_plant_noside1', y: 90, uvlock: true}},
            {when: {south: 'false'}, apply: {model: 'minecraft:block/chorus_plant_noside2', y: 180, uvlock: true}},
            {when: {west: 'false'}, apply: {model: 'minecraft:block/chorus_plant_noside3', y: 270, uvlock: true}},
            {when: {up: 'false'}, apply: {model: 'minecraft:block/chorus_plant_noside', x: 270, uvlock: true}},
            {when: {down: 'false'}, apply: {model: 'minecraft:block/chorus_plant_noside3', x: 90, uvlock: true}}
        ]
    });
    emit('assets/minecraft/blockstates/chorus_flower.json', 'blockstate-chorus-flower-v1', {
        variants: {
            'age=0': {model: 'minecraft:block/chorus_flower'},
            'age=1': {model: 'minecraft:block/chorus_flower'},
            'age=2': {model: 'minecraft:block/chorus_flower'},
            'age=3': {model: 'minecraft:block/chorus_flower'},
            'age=4': {model: 'minecraft:block/chorus_flower'},
            'age=5': {model: 'minecraft:block/chorus_flower_dead'}
        }
    });

    {
        const variants = {};
        for (const [dir, y] of Object.entries(HORIZ_Y)) {
            for (const [att, pow, m] of [
                ['false', 'false', 'minecraft:block/tripwire_hook'],
                ['false', 'true', 'minecraft:block/tripwire_hook_on'],
                ['true', 'false', 'minecraft:block/tripwire_hook_attached'],
                ['true', 'true', 'minecraft:block/tripwire_hook_attached_on']
            ]) {
                variants[`attached=${att},facing=${dir},powered=${pow}`] = y ? {model: m, y} : {model: m};
            }
        }
        emit('assets/minecraft/blockstates/tripwire_hook.json', 'blockstate-tripwire-hook-v1', {variants});
    }
    emit('assets/minecraft/blockstates/tripwire.json', 'blockstate-tripwire-v1', {
        multipart: [
            {when: {attached: 'false', north: 'false', east: 'false', south: 'false', west: 'false'}, apply: {model: 'minecraft:block/tripwire_ns'}},
            {when: {attached: 'true', north: 'false', east: 'false', south: 'false', west: 'false'}, apply: {model: 'minecraft:block/tripwire_attached_ns'}},
            {when: {attached: 'false', north: 'true'}, apply: {model: 'minecraft:block/tripwire_n'}},
            {when: {attached: 'false', east: 'true'}, apply: {model: 'minecraft:block/tripwire_n', y: 90}},
            {when: {attached: 'false', south: 'true'}, apply: {model: 'minecraft:block/tripwire_n', y: 180}},
            {when: {attached: 'false', west: 'true'}, apply: {model: 'minecraft:block/tripwire_n', y: 270}},
            {when: {attached: 'true', north: 'true'}, apply: {model: 'minecraft:block/tripwire_attached_n'}},
            {when: {attached: 'true', east: 'true'}, apply: {model: 'minecraft:block/tripwire_attached_n', y: 90}},
            {when: {attached: 'true', south: 'true'}, apply: {model: 'minecraft:block/tripwire_attached_n', y: 180}},
            {when: {attached: 'true', west: 'true'}, apply: {model: 'minecraft:block/tripwire_attached_n', y: 270}}
        ]
    });

    // 3i. Flora, Crops, Eggs, Pickles, Dripstone, Dripleaf, Bamboo
    emit('assets/minecraft/blockstates/sweet_berry_bush.json', 'blockstate-sweet-berry-bush-v1', {
        variants: {
            'age=0': {model: 'minecraft:block/sweet_berry_bush_stage0'},
            'age=1': {model: 'minecraft:block/sweet_berry_bush_stage1'},
            'age=2': {model: 'minecraft:block/sweet_berry_bush_stage2'},
            'age=3': {model: 'minecraft:block/sweet_berry_bush_stage3'}
        }
    });
    emit('assets/minecraft/blockstates/frosted_ice.json', 'blockstate-frosted-ice-v1', {
        variants: {
            'age=0': {model: 'minecraft:block/frosted_ice_0'},
            'age=1': {model: 'minecraft:block/frosted_ice_1'},
            'age=2': {model: 'minecraft:block/frosted_ice_2'},
            'age=3': {model: 'minecraft:block/frosted_ice_3'}
        }
    });
    for (const stem of ['melon_stem', 'pumpkin_stem']) {
        const variants = {};
        for (let age = 0; age <= 7; age++) variants[`age=${age}`] = {model: `minecraft:block/${stem}_stage${age}`};
        emit(`assets/minecraft/blockstates/${stem}.json`, `blockstate-${stem}-v1`, {variants});
    }
    {
        const variants = {};
        for (let age = 0; age <= 2; age++) {
            for (const [dir, y] of [['south', 0], ['west', 90], ['north', 180], ['east', 270]]) {
                variants[`age=${age},facing=${dir}`] = y ? {model: `minecraft:block/cocoa_stage${age}`, y} : {model: `minecraft:block/cocoa_stage${age}`};
            }
        }
        emit('assets/minecraft/blockstates/cocoa.json', 'blockstate-cocoa-v1', {variants});
    }
    {
        const variants = {};
        for (let age = 0; age <= 4; age++) {
            variants[`age=${age},half=lower`] = {model: `minecraft:block/pitcher_crop_bottom_stage_${age}`};
            variants[`age=${age},half=upper`] = {model: `minecraft:block/pitcher_crop_top_stage_${age}`};
        }
        emit('assets/minecraft/blockstates/pitcher_crop.json', 'blockstate-pitcher-crop-v1', {variants});
    }
    emit('assets/minecraft/blockstates/pitcher_plant.json', 'blockstate-pitcher-plant-v1', {
        variants: {
            'half=lower': {model: 'minecraft:block/pitcher_plant_bottom'},
            'half=upper': {model: 'minecraft:block/pitcher_plant_top'}
        }
    });
    {
        const variants = {};
        for (let age = 0; age <= 4; age++) {
            variants[`age=${age},hanging=false`] = {model: 'minecraft:block/mangrove_propagule'};
            variants[`age=${age},hanging=true`] = {model: `minecraft:block/mangrove_propagule_hanging_${age}`};
        }
        emit('assets/minecraft/blockstates/mangrove_propagule.json', 'blockstate-mangrove-propagule-v1', {variants});
    }
    for (const cv of ['cave_vines', 'cave_vines_plant']) {
        emit(`assets/minecraft/blockstates/${cv}.json`, `blockstate-${cv}-v1`, {
            variants: {
                'berries=false': {model: `minecraft:block/${cv}`},
                'berries=true': {model: `minecraft:block/${cv}_lit`}
            }
        });
    }
    {
        const variants = {};
        for (const dir of ['up', 'down']) {
            for (const th of ['tip', 'tip_merge', 'frustum', 'middle', 'base']) {
                variants[`thickness=${th},vertical_direction=${dir}`] = {model: `minecraft:block/pointed_dripstone_${dir}_${th}`};
            }
        }
        emit('assets/minecraft/blockstates/pointed_dripstone.json', 'blockstate-pointed-dripstone-v1', {variants});
    }
    emit('assets/minecraft/blockstates/sniffer_egg.json', 'blockstate-sniffer-egg-v1', {
        variants: {
            'hatch=0': {model: 'minecraft:block/sniffer_egg'},
            'hatch=1': {model: 'minecraft:block/sniffer_egg_slightly_cracked'},
            'hatch=2': {model: 'minecraft:block/sniffer_egg_very_cracked'}
        }
    });
    {
        const counts = ['', 'two_', 'three_', 'four_'];
        const cracks = ['', 'slightly_cracked_', 'very_cracked_'];
        const variants = {};
        for (let e = 1; e <= 4; e++) {
            for (let h = 0; h <= 2; h++) {
                const suffix = e === 1 ? 'turtle_egg' : 'turtle_eggs';
                const modelName = `${counts[e - 1]}${cracks[h]}${suffix}`;
                variants[`eggs=${e},hatch=${h}`] = {model: `minecraft:block/${modelName}`};
            }
        }
        emit('assets/minecraft/blockstates/turtle_egg.json', 'blockstate-turtle-egg-v1', {variants});
    }
    {
        const live = ['sea_pickle', 'two_sea_pickles', 'three_sea_pickles', 'four_sea_pickles'];
        const dead = ['dead_sea_pickle', 'two_dead_sea_pickles', 'three_dead_sea_pickles', 'four_dead_sea_pickles'];
        const variants = {};
        for (let p = 1; p <= 4; p++) {
            variants[`pickles=${p},waterlogged=true`] = {model: `minecraft:block/${live[p - 1]}`};
            variants[`pickles=${p},waterlogged=false`] = {model: `minecraft:block/${dead[p - 1]}`};
        }
        emit('assets/minecraft/blockstates/sea_pickle.json', 'blockstate-sea-pickle-v1', {variants});
    }
    {
        const variants = {};
        for (const [dir, y] of Object.entries(HORIZ_Y)) {
            for (const [tilt, m] of [
                ['none', 'minecraft:block/big_dripleaf'],
                ['unstable', 'minecraft:block/big_dripleaf'],
                ['partial', 'minecraft:block/big_dripleaf_partial_tilt'],
                ['full', 'minecraft:block/big_dripleaf_full_tilt']
            ]) {
                variants[`facing=${dir},tilt=${tilt}`] = y ? {model: m, y} : {model: m};
            }
        }
        emit('assets/minecraft/blockstates/big_dripleaf.json', 'blockstate-big-dripleaf-v1', {variants});
    }
    {
        const variants = {};
        for (const [dir, y] of Object.entries(HORIZ_Y)) {
            variants[`facing=${dir},half=lower`] = y ? {model: 'minecraft:block/small_dripleaf_bottom', y} : {model: 'minecraft:block/small_dripleaf_bottom'};
            variants[`facing=${dir},half=upper`] = y ? {model: 'minecraft:block/small_dripleaf_top', y} : {model: 'minecraft:block/small_dripleaf_top'};
        }
        emit('assets/minecraft/blockstates/small_dripleaf.json', 'blockstate-small-dripleaf-v1', {variants});
    }
    emit('assets/minecraft/blockstates/bamboo.json', 'blockstate-bamboo-v1', {
        multipart: [
            {when: {age: '0'}, apply: {model: 'minecraft:block/bamboo1_age0'}},
            {when: {age: '1'}, apply: {model: 'minecraft:block/bamboo1_age1'}},
            {when: {leaves: 'small'}, apply: {model: 'minecraft:block/bamboo_small_leaves'}},
            {when: {leaves: 'large'}, apply: {model: 'minecraft:block/bamboo_large_leaves'}}
        ]
    });

    // --- 4. 3D Block-Item, Inventory Sub-Model, Foliage & Handheld Tool Item Stabilization ---
    // 4a. Foundational 3D cube/stair/shulker blocks wrongly rendered as flat 2D item sprites
    for (const blockItem of [
        'stone', 'grass_block', 'coarse_dirt', 'farmland', 'bedrock', 'netherrack',
        'crimson_nylium', 'warped_nylium', 'glowstone', 'sea_lantern', 'note_block',
        'stone_brick_stairs', 'shulker_box', ...DYES.map(d => `${d}_shulker_box`)
    ]) {
        if (hasBlockModel(blockItem)) {
            emit(`assets/minecraft/models/item/${blockItem}.json`, `item-3d-block-${blockItem}-v1`, {
                parent: `minecraft:block/${blockItem}`
            });
        }
    }

    // 4b. 16 Dyed Beds -> 3D whole-bed inventory models
    for (const dye of DYES) {
        emit(`assets/minecraft/models/item/${dye}_bed.json`, `item-3d-bed-${dye}-v1`, {
            parent: `minecraft:block/${dye}_bed_inventory`
        });
    }

    // 4c. Walls & Buttons -> *_inventory sub-models
    const itemDir = join(outDir, 'assets/minecraft/models/item');
    for (const f of readdirSync(itemDir).filter(x => /_(wall|button)\.json$/.test(x)).sort()) {
        const id = f.slice(0, -5);
        if (hasBlockModel(`${id}_inventory`)) {
            emit(`assets/minecraft/models/item/${f}`, `item-inventory-submodel-${id}-v1`, {
                parent: `minecraft:block/${id}_inventory`
            });
        }
    }

    // 4d. All 17 Glass Panes + Iron Bars -> crisp 2D pane/bar inventory layer0
    emit('assets/minecraft/models/item/glass_pane.json', 'item-pane-glass-v1', {
        parent: 'minecraft:item/generated',
        textures: {layer0: 'minecraft:block/glass'}
    });
    for (const dye of DYES) {
        emit(`assets/minecraft/models/item/${dye}_stained_glass_pane.json`, `item-pane-${dye}-v1`, {
            parent: 'minecraft:item/generated',
            textures: {layer0: `minecraft:block/${dye}_stained_glass`}
        });
    }
    if (hasBlockTex('iron_bars')) {
        emit('assets/minecraft/models/item/iron_bars.json', 'item-iron-bars-v1', {
            parent: 'minecraft:item/generated',
            textures: {layer0: 'minecraft:block/iron_bars'}
        });
    }

    // 4e. Plant / Flower / Bud block-items -> item/generated with crisp block sprite (+ tintindex where vanilla tints)
    for (const plant of [
        'allium', 'azure_bluet', 'blue_orchid', 'brown_mushroom', 'crimson_fungus',
        'dandelion', 'lily_of_the_valley', 'poppy', 'red_mushroom', 'torch',
        'warped_fungus', 'warped_roots', 'amethyst_cluster',
        'small_amethyst_bud', 'medium_amethyst_bud', 'large_amethyst_bud'
    ]) {
        if (hasBlockTex(plant)) {
            emit(`assets/minecraft/models/item/${plant}.json`, `item-plant-block-sprite-${plant}-v1`, {
                parent: 'minecraft:item/generated',
                textures: {layer0: `minecraft:block/${plant}`}
            });
        }
    }
    for (const [tintedItem, blockTex] of [
        ['lily_pad', 'lily_pad'],
        ['short_grass', 'short_grass'],
        ['fern', 'fern'],
        ['vine', 'vine']
    ]) {
        if (hasBlockTex(blockTex)) {
            emit(`assets/minecraft/models/item/${tintedItem}.json`, `item-tinted-foliage-${tintedItem}-v1`, {
                parent: 'minecraft:item/generated',
                textures: {layer0: `minecraft:block/${blockTex}`}
            });
        }
    }

    // 4f. Handheld Tools, Weapons & Rods -> item/handheld or item/handheld_rod
    const handheldRx = /_(sword|pickaxe|axe|shovel|hoe)$|^(stick|blaze_rod|breeze_rod|bone|bamboo|debug_stick|mace)$/;
    const rodRx = /^(carrot_on_a_stick|warped_fungus_on_a_stick)$/;
    for (const f of readdirSync(itemDir).filter(x => x.endsWith('.json')).sort()) {
        const id = f.slice(0, -5);
        const target = `assets/minecraft/models/item/${f}`;
        if (guarded.has(target)) continue;
        if (!handheldRx.test(id) && !rodRx.test(id)) continue;
        const cur = JSON.parse(readFileSync(join(itemDir, f), 'utf8'));
        const layer0 = cur.textures?.layer0 || `minecraft:item/${id}`;
        emit(target, `item-handheld-${id}-v1`, {
            parent: rodRx.test(id) ? 'minecraft:item/handheld_rod' : 'minecraft:item/handheld',
            textures: {layer0}
        });
    }

    return items;
}

export function runCoreClientStabilization({outDir = loadConfig().outDir, overwrite = true, dryRun = false, receiptPath = null} = {}) {
    const items = planCoreClientStabilization({outDir});
    const producersPath = join(outDir, '.producers.json');
    const prods = existsSync(producersPath) ? JSON.parse(readFileSync(producersPath, 'utf8')) : {};

    let created = 0, updated = 0, preserved = 0;
    const sampleHashes = [];

    for (const item of items) {
        const dest = containedPath(outDir, item.target);
        const existed = existsSync(dest);
        if (existed && !overwrite) {
            preserved++;
            continue;
        }
        const buf = Buffer.from(item.content, 'utf8');
        if (!dryRun) {
            mkdirSync(dirname(dest), {recursive: true});
            writeFileSync(dest, buf);
            prods[item.target] = {producer: PRODUCER, recipe: item.recipe};
        }
        if (existed) updated++;
        else created++;
        if (sampleHashes.length < 24) {
            sampleHashes.push({target: item.target, sha256: sha256(buf)});
        }
    }

    if (!dryRun) {
        const sorted = {};
        for (const k of Object.keys(prods).sort()) sorted[k] = prods[k];
        writeFileSync(producersPath, JSON.stringify(sorted, null, 2) + '\n');
    }

    const summary = {
        schema: 1,
        producer: PRODUCER,
        dryRun,
        planned: items.length,
        created,
        updated,
        preserved,
        sampleHashes
    };

    if (receiptPath && !dryRun) {
        mkdirSync(dirname(receiptPath), {recursive: true});
        writeFileSync(receiptPath, JSON.stringify(summary, null, 2) + '\n');
    }
    return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const args = process.argv.slice(2);
    const dryRun = args.includes('--dry-run');
    const overwrite = !args.includes('--no-overwrite');
    const rIdx = args.indexOf('--receipt');
    const receiptPath = rIdx >= 0 ? resolve(args[rIdx + 1]) : resolve(repoRoot, 'work/wave-8-20261226/result-core-client-stabilization.json');
    const summary = runCoreClientStabilization({overwrite, dryRun, receiptPath});
    console.log(JSON.stringify(summary, null, 2));
}
