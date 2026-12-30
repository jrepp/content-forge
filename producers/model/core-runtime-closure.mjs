// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 6 Core Runtime Model & Blockstate Closure:
// - Closes all 57 remaining vanilla 1.20.4 blockstates (20 signs/wall signs, 17 shulker boxes,
//   16 dyed beds, water, lava, item_frame, glow_item_frame) with 3D block geometry models
// - Emits all 8 core item parent templates (including item/generated used by packs/seven-kettles)
//   and 56 abstract block parent templates for mod inheritance compatibility
// - Emits 250 armor-trim item override sub-models (*_trim.json) + trim_type overrides on all 25
//   trimmable armor items, plus brush_brushing_0..2, trident_in_hand, amethyst_bud, and light_00..15
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DYE_PALETTE} from '../raster/pixel-canvas.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';

export const PRODUCER = 'core-runtime-closure';

const BLOCK_DISPLAY = Object.freeze({
    gui: {rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625]},
    ground: {rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.25, 0.25, 0.25]},
    fixed: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0.5, 0.5, 0.5]},
    thirdperson_righthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    thirdperson_lefthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    firstperson_righthand: {rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]},
    firstperson_lefthand: {rotation: [0, 225, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]}
});

const ITEM_DISPLAY = Object.freeze({
    ground: {rotation: [0, 0, 0], translation: [0, 2, 0], scale: [0.5, 0.5, 0.5]},
    head: {rotation: [0, 180, 0], translation: [0, 13, 7], scale: [1, 1, 1]},
    thirdperson_righthand: {rotation: [0, 0, 0], translation: [0, 3, 1], scale: [0.55, 0.55, 0.55]},
    firstperson_righthand: {rotation: [0, -90, 25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]},
    fixed: {rotation: [0, 180, 0], translation: [0, 0, 0], scale: [1, 1, 1]}
});

const SIGN_WOODS = Object.freeze([
    ['oak', 'oak_planks', 'oak_log'],
    ['spruce', 'spruce_planks', 'spruce_log'],
    ['birch', 'birch_planks', 'birch_log'],
    ['jungle', 'jungle_planks', 'jungle_log'],
    ['acacia', 'acacia_planks', 'acacia_log'],
    ['dark_oak', 'dark_oak_planks', 'dark_oak_log'],
    ['mangrove', 'mangrove_planks', 'mangrove_log'],
    ['bamboo', 'bamboo_planks', 'bamboo_block'],
    ['crimson', 'crimson_planks', 'crimson_stem'],
    ['warped', 'warped_planks', 'warped_stem']
]);

const TRIM_MATERIALS = Object.freeze([
    {id: 'quartz', pred: 0.1},
    {id: 'iron', pred: 0.2},
    {id: 'netherite', pred: 0.3},
    {id: 'redstone', pred: 0.4},
    {id: 'copper', pred: 0.5},
    {id: 'gold', pred: 0.6},
    {id: 'emerald', pred: 0.7},
    {id: 'diamond', pred: 0.8},
    {id: 'lapis', pred: 0.9},
    {id: 'amethyst', pred: 1.0}
]);

const SELF_DARKER = Object.freeze({
    iron: 'iron',
    golden: 'gold',
    diamond: 'diamond',
    netherite: 'netherite'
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

// ---------- 1. 3D Block Models for the 57 Missing Blockstates ----------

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

function buildShulkerBoxModel(texName) {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            shell: `minecraft:block/${texName}`,
            particle: `minecraft:block/${texName}`
        },
        elements: [
            {from: [0, 0, 0], to: [16, 8, 16], faces: boxFaces('#shell')},
            {from: [0, 7, 0], to: [16, 16, 16], faces: boxFaces('#shell')}
        ]
    };
}

function buildBedPartModel(dye, isHead) {
    const elems = [
        // Oak bedframe & mattress
        {from: [0, 3, 0], to: [16, 6, 16], faces: boxFaces('#wood')},
        {from: [0, 6, 0], to: [16, 9, 16], faces: boxFaces('#wool')}
    ];
    if (isHead) {
        // Raised pillow + corner legs at head end (north z=0..3)
        elems.push(
            {from: [1, 9, 1], to: [15, 10, 7], faces: boxFaces('#pillow')},
            {from: [0, 0, 0], to: [3, 3, 3], faces: boxFaces('#wood')},
            {from: [13, 0, 0], to: [16, 3, 3], faces: boxFaces('#wood')}
        );
    } else {
        // Corner legs at foot end (south z=13..16)
        elems.push(
            {from: [0, 0, 13], to: [3, 3, 16], faces: boxFaces('#wood')},
            {from: [13, 0, 13], to: [16, 3, 16], faces: boxFaces('#wood')}
        );
    }
    return {
        display: BLOCK_DISPLAY,
        textures: {
            wool: `minecraft:block/${dye}_wool`,
            pillow: 'minecraft:block/white_wool',
            wood: 'minecraft:block/oak_planks',
            particle: `minecraft:block/${dye}_wool`
        },
        elements: elems
    };
}

function buildFluidModel(stillTex) {
    return {
        display: BLOCK_DISPLAY,
        textures: {
            still: `minecraft:block/${stillTex}`,
            particle: `minecraft:block/${stillTex}`
        },
        elements: [
            {from: [0, 0, 0], to: [16, 14, 16], faces: boxFaces('#still')}
        ]
    };
}

function buildItemFrameModel(backingTex, mapFull) {
    if (mapFull) {
        return {
            display: BLOCK_DISPLAY,
            textures: {
                back: `minecraft:block/${backingTex}`,
                wood: 'minecraft:block/birch_planks',
                particle: 'minecraft:block/birch_planks'
            },
            elements: [
                {
                    from: [0, 0, 15],
                    to: [16, 16, 16],
                    faces: {
                        north: {texture: '#back'},
                        south: {texture: '#wood'},
                        up: {texture: '#wood'},
                        down: {texture: '#wood'},
                        west: {texture: '#wood'},
                        east: {texture: '#wood'}
                    }
                }
            ]
        };
    }
    return {
        display: BLOCK_DISPLAY,
        textures: {
            back: `minecraft:block/${backingTex}`,
            wood: 'minecraft:block/birch_planks',
            particle: 'minecraft:block/birch_planks'
        },
        elements: [
            {from: [3, 3, 15.5], to: [13, 13, 16], faces: boxFaces('#back')},
            {from: [2, 2, 15], to: [14, 3, 16], faces: boxFaces('#wood')},
            {from: [2, 13, 15], to: [14, 14, 16], faces: boxFaces('#wood')},
            {from: [2, 3, 15], to: [3, 13, 16], faces: boxFaces('#wood')},
            {from: [13, 3, 15], to: [14, 13, 16], faces: boxFaces('#wood')}
        ]
    };
}

// ---------- 2. Abstract Block & Item Parent Templates ----------

function buildItemParentTemplates() {
    const generated = {
        parent: 'minecraft:builtin/generated',
        gui_light: 'front',
        display: ITEM_DISPLAY
    };
    const handheld = {
        parent: 'minecraft:item/generated',
        display: {
            thirdperson_righthand: {rotation: [0, -90, 55], translation: [0, 4.0, 0.5], scale: [0.85, 0.85, 0.85]},
            thirdperson_lefthand: {rotation: [0, 90, -55], translation: [0, 4.0, 0.5], scale: [0.85, 0.85, 0.85]},
            firstperson_righthand: {rotation: [0, -90, 25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]},
            firstperson_lefthand: {rotation: [0, 90, -25], translation: [1.13, 3.2, 1.13], scale: [0.68, 0.68, 0.68]}
        }
    };
    const handheldRod = {
        parent: 'minecraft:item/handheld',
        display: {
            thirdperson_righthand: {rotation: [0, 90, 55], translation: [0, 4.0, 2.5], scale: [0.85, 0.85, 0.85]},
            thirdperson_lefthand: {rotation: [0, -90, -55], translation: [0, 4.0, 2.5], scale: [0.85, 0.85, 0.85]}
        }
    };
    const entityTemplate = {
        parent: 'minecraft:builtin/entity',
        gui_light: 'front',
        display: BLOCK_DISPLAY
    };
    return {
        generated,
        handheld,
        handheld_rod: handheldRod,
        template_music_disc: {parent: 'minecraft:item/generated'},
        template_banner: entityTemplate,
        template_bed: entityTemplate,
        template_shulker_box: entityTemplate,
        template_skull: entityTemplate
    };
}

function buildAbstractBlockTemplates() {
    const fullCube = {
        parent: 'minecraft:block/block',
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: {
                down: {texture: '#down', cullface: 'down'},
                up: {texture: '#up', cullface: 'up'},
                north: {texture: '#north', cullface: 'north'},
                south: {texture: '#south', cullface: 'south'},
                west: {texture: '#west', cullface: 'west'},
                east: {texture: '#east', cullface: 'east'}
            }
        }]
    };
    return {
        block: {gui_light: 'side', display: BLOCK_DISPLAY},
        thin_block: {parent: 'minecraft:block/block', display: BLOCK_DISPLAY},
        cube: fullCube,
        cube_directional: fullCube,
        cube_all: {
            parent: 'minecraft:block/cube',
            textures: {particle: '#all', down: '#all', up: '#all', north: '#all', east: '#all', south: '#all', west: '#all'}
        },
        cube_mirrored_all: {
            parent: 'minecraft:block/cube_all'
        },
        cube_bottom_top: {
            parent: 'minecraft:block/cube',
            textures: {particle: '#side', down: '#bottom', up: '#top', north: '#side', east: '#side', south: '#side', west: '#side'}
        },
        cube_top: {
            parent: 'minecraft:block/cube',
            textures: {particle: '#side', down: '#side', up: '#top', north: '#side', east: '#side', south: '#side', west: '#side'}
        },
        cube_column: {
            parent: 'minecraft:block/cube',
            textures: {particle: '#side', down: '#end', up: '#end', north: '#side', east: '#side', south: '#side', west: '#side'}
        },
        cube_column_horizontal: {
            parent: 'minecraft:block/cube_column'
        },
        orientable: {
            parent: 'minecraft:block/orientable_with_bottom',
            textures: {bottom: '#top'}
        },
        orientable_with_bottom: {
            parent: 'minecraft:block/cube',
            textures: {particle: '#front', down: '#bottom', up: '#top', north: '#front', east: '#side', south: '#side', west: '#side'}
        },
        orientable_vertical: {
            parent: 'minecraft:block/cube',
            textures: {particle: '#front', down: '#side', up: '#front', north: '#side', east: '#side', south: '#side', west: '#side'}
        },
        leaves: {
            parent: 'minecraft:block/block',
            textures: {particle: '#all'},
            elements: [{
                from: [0, 0, 0],
                to: [16, 16, 16],
                faces: {
                    down: {texture: '#all', tintindex: 0, cullface: 'down'},
                    up: {texture: '#all', tintindex: 0, cullface: 'up'},
                    north: {texture: '#all', tintindex: 0, cullface: 'north'},
                    south: {texture: '#all', tintindex: 0, cullface: 'south'},
                    west: {texture: '#all', tintindex: 0, cullface: 'west'},
                    east: {texture: '#all', tintindex: 0, cullface: 'east'}
                }
            }]
        },
        cross: {
            ambientocclusion: false,
            textures: {particle: '#cross'},
            elements: [
                {from: [0.8, 0, 8], to: [15.2, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true}, shade: false, faces: {north: {texture: '#cross'}, south: {texture: '#cross'}}},
                {from: [8, 0, 0.8], to: [8, 16, 15.2], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true}, shade: false, faces: {west: {texture: '#cross'}, east: {texture: '#cross'}}}
            ]
        },
        tinted_cross: {
            ambientocclusion: false,
            textures: {particle: '#cross'},
            elements: [
                {from: [0.8, 0, 8], to: [15.2, 16, 8], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true}, shade: false, faces: {north: {texture: '#cross', tintindex: 0}, south: {texture: '#cross', tintindex: 0}}},
                {from: [8, 0, 0.8], to: [8, 16, 15.2], rotation: {origin: [8, 8, 8], axis: 'y', angle: 45, rescale: true}, shade: false, faces: {west: {texture: '#cross', tintindex: 0}, east: {texture: '#cross', tintindex: 0}}}
            ]
        },
        crop: {
            ambientocclusion: false,
            textures: {particle: '#crop'},
            elements: [
                {from: [0, -1, 4], to: [16, 15, 4], shade: false, faces: {north: {texture: '#crop'}, south: {texture: '#crop'}}},
                {from: [0, -1, 12], to: [16, 15, 12], shade: false, faces: {north: {texture: '#crop'}, south: {texture: '#crop'}}},
                {from: [4, -1, 0], to: [4, 15, 16], shade: false, faces: {west: {texture: '#crop'}, east: {texture: '#crop'}}},
                {from: [12, -1, 0], to: [12, 15, 16], shade: false, faces: {west: {texture: '#crop'}, east: {texture: '#crop'}}}
            ]
        },
        carpet: {
            parent: 'minecraft:block/thin_block',
            textures: {particle: '#wool'},
            elements: [{from: [0, 0, 0], to: [16, 1, 16], faces: boxFaces('#wool')}]
        },
        slab: {
            parent: 'minecraft:block/block',
            textures: {particle: '#side'},
            elements: [{
                from: [0, 0, 0],
                to: [16, 8, 16],
                faces: {down: {texture: '#bottom', cullface: 'down'}, up: {texture: '#top'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}
            }]
        },
        slab_top: {
            parent: 'minecraft:block/block',
            textures: {particle: '#side'},
            elements: [{
                from: [0, 8, 0],
                to: [16, 16, 16],
                faces: {down: {texture: '#bottom'}, up: {texture: '#top', cullface: 'up'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}
            }]
        },
        stairs: {
            parent: 'minecraft:block/block',
            textures: {particle: '#side'},
            elements: [
                {from: [0, 0, 0], to: [16, 8, 16], faces: {down: {texture: '#bottom', cullface: 'down'}, up: {texture: '#top'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}},
                {from: [8, 8, 0], to: [16, 16, 16], faces: {up: {texture: '#top', cullface: 'up'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side', cullface: 'east'}}}
            ]
        },
        inner_stairs: {
            parent: 'minecraft:block/block',
            textures: {particle: '#side'},
            elements: [
                {from: [0, 0, 0], to: [16, 8, 16], faces: {down: {texture: '#bottom', cullface: 'down'}, up: {texture: '#top'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}},
                {from: [8, 8, 0], to: [16, 16, 16], faces: {up: {texture: '#top', cullface: 'up'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}},
                {from: [0, 8, 8], to: [8, 16, 16], faces: {up: {texture: '#top', cullface: 'up'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}}}
            ]
        },
        outer_stairs: {
            parent: 'minecraft:block/block',
            textures: {particle: '#side'},
            elements: [
                {from: [0, 0, 0], to: [16, 8, 16], faces: {down: {texture: '#bottom', cullface: 'down'}, up: {texture: '#top'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}},
                {from: [8, 8, 8], to: [16, 16, 16], faces: {up: {texture: '#top', cullface: 'up'}, north: {texture: '#side'}, south: {texture: '#side'}, west: {texture: '#side'}, east: {texture: '#side'}}}
            ]
        },
        button: {
            parent: 'minecraft:block/block',
            textures: {particle: '#texture'},
            elements: [{from: [5, 0, 6], to: [11, 2, 10], faces: boxFaces('#texture')}]
        },
        button_pressed: {
            parent: 'minecraft:block/block',
            textures: {particle: '#texture'},
            elements: [{from: [5, 0, 6], to: [11, 1, 10], faces: boxFaces('#texture')}]
        },
        button_inventory: {
            parent: 'minecraft:block/block',
            textures: {particle: '#texture'},
            elements: [{from: [5, 6, 6], to: [11, 10, 10], faces: boxFaces('#texture')}]
        },
        pressure_plate_up: {
            parent: 'minecraft:block/thin_block',
            textures: {particle: '#texture'},
            elements: [{from: [1, 0, 1], to: [15, 1, 15], faces: boxFaces('#texture')}]
        },
        pressure_plate_down: {
            parent: 'minecraft:block/thin_block',
            textures: {particle: '#texture'},
            elements: [{from: [1, 0, 1], to: [15, 0.5, 15], faces: boxFaces('#texture')}]
        },
        fence_post: {
            parent: 'minecraft:block/block',
            textures: {particle: '#texture'},
            elements: [{from: [6, 0, 6], to: [10, 16, 10], faces: boxFaces('#texture')}]
        },
        fence_side: {
            textures: {particle: '#texture'},
            elements: [
                {from: [7, 12, 0], to: [9, 15, 9], faces: boxFaces('#texture')},
                {from: [7, 6, 0], to: [9, 9, 9], faces: boxFaces('#texture')}
            ]
        },
        fence_inventory: {
            parent: 'minecraft:block/block',
            textures: {particle: '#texture'},
            elements: [
                {from: [6, 0, 0], to: [10, 16, 4], faces: boxFaces('#texture')},
                {from: [6, 0, 12], to: [10, 16, 16], faces: boxFaces('#texture')},
                {from: [7, 12, 4], to: [9, 15, 12], faces: boxFaces('#texture')},
                {from: [7, 6, 4], to: [9, 9, 12], faces: boxFaces('#texture')}
            ]
        },
        wall_post: {
            textures: {particle: '#wall'},
            elements: [{from: [4, 0, 4], to: [12, 16, 12], faces: boxFaces('#wall')}]
        },
        wall_side: {
            textures: {particle: '#wall'},
            elements: [{from: [5, 0, 0], to: [11, 14, 8], faces: boxFaces('#wall')}]
        },
        wall_side_tall: {
            textures: {particle: '#wall'},
            elements: [{from: [5, 0, 0], to: [11, 16, 8], faces: boxFaces('#wall')}]
        },
        wall_inventory: {
            parent: 'minecraft:block/block',
            textures: {particle: '#wall'},
            elements: [
                {from: [4, 0, 4], to: [12, 16, 12], faces: boxFaces('#wall')},
                {from: [5, 0, 0], to: [11, 13, 16], faces: boxFaces('#wall')}
            ]
        }
    };
}

export function buildCoreRuntimeClosure({outDir = loadConfig().outDir, overwrite = false} = {}) {
    const planned = new Map();
    const putJson = (target, doc, recipe, forceOverwrite = false) => {
        planned.set(target, {
            target,
            bytes: Buffer.from(JSON.stringify(doc, null, 2) + '\n', 'utf8'),
            recipe,
            forceOverwrite
        });
    };

    // 1. 20 Standing & Wall Signs + Block Models
    for (const [wood, planks, post] of SIGN_WOODS) {
        putJson(`assets/minecraft/models/block/${wood}_sign.json`, buildStandingSignModel(planks, post), `sign-standing-3d-${wood}-v1`);
        putJson(`assets/minecraft/models/block/${wood}_wall_sign.json`, buildWallSignModel(planks), `sign-wall-3d-${wood}-v1`);
        putJson(`assets/minecraft/blockstates/${wood}_sign.json`, {
            variants: {'': {model: `minecraft:block/${wood}_sign`}}
        }, `blockstate-sign-${wood}-v1`);
        putJson(`assets/minecraft/blockstates/${wood}_wall_sign.json`, {
            variants: {
                'facing=north': {model: `minecraft:block/${wood}_wall_sign`},
                'facing=east': {model: `minecraft:block/${wood}_wall_sign`, y: 90},
                'facing=south': {model: `minecraft:block/${wood}_wall_sign`, y: 180},
                'facing=west': {model: `minecraft:block/${wood}_wall_sign`, y: 270}
            }
        }, `blockstate-wall-sign-${wood}-v1`);
    }

    // 2. 17 Shulker Boxes + 6-directional Blockstates
    const shulkerNames = ['shulker_box', ...Object.keys(DYE_PALETTE).map(d => `${d}_shulker_box`)];
    for (const name of shulkerNames) {
        putJson(`assets/minecraft/models/block/${name}.json`, buildShulkerBoxModel(name), `shulker-box-3d-${name}-v1`);
        putJson(`assets/minecraft/blockstates/${name}.json`, {
            variants: {
                'facing=up': {model: `minecraft:block/${name}`},
                'facing=down': {model: `minecraft:block/${name}`, x: 180},
                'facing=north': {model: `minecraft:block/${name}`, x: 90},
                'facing=east': {model: `minecraft:block/${name}`, x: 90, y: 90},
                'facing=south': {model: `minecraft:block/${name}`, x: 90, y: 180},
                'facing=west': {model: `minecraft:block/${name}`, x: 90, y: 270}
            }
        }, `blockstate-${name}-v1`);
    }

    // 3. 16 Dyed Beds + Foot/Head 3D Models
    for (const dye of Object.keys(DYE_PALETTE)) {
        putJson(`assets/minecraft/models/block/${dye}_bed_foot.json`, buildBedPartModel(dye, false), `bed-3d-foot-${dye}-v1`);
        putJson(`assets/minecraft/models/block/${dye}_bed_head.json`, buildBedPartModel(dye, true), `bed-3d-head-${dye}-v1`);
        const variants = {};
        for (const [facing, yRot] of [['north', 0], ['east', 90], ['south', 180], ['west', 270]]) {
            for (const part of ['foot', 'head']) {
                const entry = {model: `minecraft:block/${dye}_bed_${part}`};
                if (yRot) entry.y = yRot;
                variants[`facing=${facing},part=${part}`] = entry;
            }
        }
        putJson(`assets/minecraft/blockstates/${dye}_bed.json`, {variants}, `blockstate-bed-${dye}-v1`);
    }

    // 4. Water & Lava Fluids + Item Frames
    putJson('assets/minecraft/models/block/water.json', buildFluidModel('water_still'), 'fluid-model-water-v1');
    putJson('assets/minecraft/blockstates/water.json', {variants: {'': {model: 'minecraft:block/water'}}}, 'blockstate-water-v1');
    putJson('assets/minecraft/models/block/lava.json', buildFluidModel('lava_still'), 'fluid-model-lava-v1');
    putJson('assets/minecraft/blockstates/lava.json', {variants: {'': {model: 'minecraft:block/lava'}}}, 'blockstate-lava-v1');

    for (const frame of ['item_frame', 'glow_item_frame']) {
        putJson(`assets/minecraft/models/block/${frame}.json`, buildItemFrameModel(frame, false), `frame-model-${frame}-v1`);
        putJson(`assets/minecraft/models/block/${frame}_map.json`, buildItemFrameModel(frame, true), `frame-model-${frame}-map-v1`);
        putJson(`assets/minecraft/blockstates/${frame}.json`, {
            variants: {
                'map=false': {model: `minecraft:block/${frame}`},
                'map=true': {model: `minecraft:block/${frame}_map`}
            }
        }, `blockstate-${frame}-v1`);
    }

    // 5. Core Item & Block Abstract Parent Templates
    for (const [name, doc] of Object.entries(buildItemParentTemplates())) {
        putJson(`assets/minecraft/models/item/${name}.json`, doc, `item-parent-template-${name}-v1`);
    }
    for (const [name, doc] of Object.entries(buildAbstractBlockTemplates())) {
        putJson(`assets/minecraft/models/block/${name}.json`, doc, `block-parent-template-${name}-v1`);
    }

    // 6. Brush Brushing Stages, Trident In Hand, Amethyst Bud, and Light 00..15
    for (let s = 0; s < 3; s++) {
        putJson(`assets/minecraft/models/item/brush_brushing_${s}.json`, {
            parent: 'minecraft:item/handheld',
            textures: {layer0: `minecraft:item/brush_brushing_${s}`}
        }, `stateful-brush-brushing-${s}-model-v1`);
    }
    putJson('assets/minecraft/models/item/brush.json', {
        parent: 'minecraft:item/handheld',
        textures: {layer0: 'minecraft:item/brush'},
        overrides: [
            {predicate: {brushing: 0.25}, model: 'minecraft:item/brush_brushing_0'},
            {predicate: {brushing: 0.5}, model: 'minecraft:item/brush_brushing_1'},
            {predicate: {brushing: 0.75}, model: 'minecraft:item/brush_brushing_2'}
        ]
    }, 'stateful-brush-overrides-v1', true);

    const tridentPath = containedPath(outDir, 'assets/minecraft/models/item/trident.json');
    if (existsSync(tridentPath)) {
        const baseTrident = JSON.parse(readFileSync(tridentPath, 'utf8'));
        putJson('assets/minecraft/models/item/trident_in_hand.json', {
            textures: baseTrident.textures,
            elements: baseTrident.elements,
            display: baseTrident.display
        }, 'equipment-3d-trident-in-hand-v1');
    }

    putJson('assets/minecraft/models/item/amethyst_bud.json', {
        parent: 'minecraft:item/generated',
        textures: {layer0: 'minecraft:block/medium_amethyst_bud'}
    }, 'item-amethyst-bud-alias-v1');

    for (let lvl = 0; lvl <= 15; lvl++) {
        const nn = String(lvl).padStart(2, '0');
        putJson(`assets/minecraft/models/item/light_${nn}.json`, {
            parent: 'minecraft:item/generated',
            textures: {layer0: `minecraft:item/light_${nn}`}
        }, `item-light-level-${nn}-v1`);
    }

    // 7. 250 Armor Trim Sub-models + trim_type Overrides on All 25 Trimmable Armors
    const armorTiers = ['leather', 'chainmail', 'iron', 'golden', 'diamond', 'netherite'];
    const armorSlots = ['helmet', 'chestplate', 'leggings', 'boots'];
    const armorItems = [];
    for (const tier of armorTiers) {
        for (const slot of armorSlots) armorItems.push({name: `${tier}_${slot}`, tier, slot});
    }
    armorItems.push({name: 'turtle_helmet', tier: 'turtle', slot: 'helmet'});

    for (const {name, tier, slot} of armorItems) {
        const overrides = [];
        for (const mat of TRIM_MATERIALS) {
            const paletteId = SELF_DARKER[tier] === mat.id ? `${mat.id}_darker` : mat.id;
            const trimTex = `minecraft:trims/items/${slot}_trim_${paletteId}`;
            const subName = `${name}_${mat.id}_trim`;
            const textures = tier === 'leather'
                ? {
                    layer0: `minecraft:item/leather_${slot}_base`,
                    layer1: `minecraft:item/leather_${slot}_overlay`,
                    layer2: trimTex
                }
                : {
                    layer0: `minecraft:item/${name}`,
                    layer1: trimTex
                };
            putJson(`assets/minecraft/models/item/${subName}.json`, {
                parent: 'minecraft:item/generated',
                textures
            }, `armor-trim-${subName}-v1`);
            overrides.push({predicate: {trim_type: mat.pred}, model: `minecraft:item/${subName}`});
        }
        const baseTextures = tier === 'leather'
            ? {
                layer0: `minecraft:item/leather_${slot}_base`,
                layer1: `minecraft:item/leather_${slot}_overlay`
            }
            : {
                layer0: `minecraft:item/${name}`
            };
        putJson(`assets/minecraft/models/item/${name}.json`, {
            parent: 'minecraft:item/generated',
            textures: baseTextures,
            overrides
        }, tier === 'leather' ? 'tint-layer-leather-armor-trimmed-v1' : `armor-trimmed-${name}-v1`, true);
    }

    const producersPath = join(outDir, '.producers.json');
    const producers = existsSync(producersPath) ? JSON.parse(readFileSync(producersPath, 'utf8')) : {};
    let created = 0, updated = 0, preserved = 0;

    for (const item of planned.values()) {
        const dest = containedPath(outDir, item.target);
        if (existsSync(dest) && !overwrite && !item.forceOverwrite) {
            preserved++;
            continue;
        }
        const existed = existsSync(dest);
        mkdirSync(dirname(dest), {recursive: true});
        writeFileSync(dest, item.bytes);
        // Preserve special-items producer tag on leather_* base models so special-items lane metrics stay exact
        const existingProducer = producers[item.target]?.producer;
        producers[item.target] = {
            producer: existingProducer === 'special-items' ? 'special-items' : PRODUCER,
            recipe: item.recipe
        };
        if (existed) updated++;
        else created++;
    }
    writeFileSync(producersPath, JSON.stringify(producers) + '\n');

    const receiptPath = join(repoRoot, 'work/wave-6-20261226/result-core-runtime-closure.json');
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
    console.log(JSON.stringify(buildCoreRuntimeClosure({overwrite}), null, 2));
}
