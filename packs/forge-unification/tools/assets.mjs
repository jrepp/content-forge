// Author textures, 3D block/item models, blockstates, and localization for Forge Unification.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fitCuboidUV} from '../../../producers/model/cuboid-uv.mjs';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_unification');
const NS = 'forge_unification';

function writeJson(rel, obj) {
    const dest = join(ASSETS_ROOT, rel);
    mkdirSync(dirname(dest), {recursive: true});
    writeFileSync(dest, JSON.stringify(obj, null, 2) + '\n');
}

function writePng(rel, canvas) {
    const dest = join(ASSETS_ROOT, rel);
    mkdirSync(dirname(dest), {recursive: true});
    writeFileSync(dest, canvas.toPNG());
}

const DISPLAY = {
    gui: {rotation: [30, 225, 0], translation: [0, 0, 0], scale: [0.625, 0.625, 0.625]},
    ground: {rotation: [0, 0, 0], translation: [0, 3, 0], scale: [0.25, 0.25, 0.25]},
    fixed: {rotation: [0, 0, 0], translation: [0, 0, 0], scale: [0.5, 0.5, 0.5]},
    thirdperson_righthand: {rotation: [75, 45, 0], translation: [0, 2.5, 0], scale: [0.375, 0.375, 0.375]},
    firstperson_righthand: {rotation: [0, 45, 0], translation: [0, 0, 0], scale: [0.4, 0.4, 0.4]}
};

const SLATE_DARK = [34, 38, 48];
const SLATE_MID = [58, 64, 78];
const SLATE_LIGHT = [88, 96, 114];
const SLATE_EDGE = [22, 24, 32];

const BRASS_DARK = [138, 102, 34];
const BRASS_MID = [208, 162, 62];
const BRASS_LIGHT = [246, 212, 108];

const OAK_DARK = [74, 48, 28];
const OAK_MID = [112, 74, 44];
const OAK_LIGHT = [152, 104, 64];

const CYAN_GLOW = [72, 232, 248];
const CYAN_DEEP = [24, 134, 164];

function allFaces(tex, uv = [0, 0, 16, 16], cull = false) {
    return Object.fromEntries(
        ['north', 'south', 'east', 'west', 'up', 'down'].map(face => [
            face,
            {uv, texture: tex, ...(cull ? {cullface: face} : {})}
        ])
    );
}

function addCutoutOutline(c, outline = [22, 22, 28]) {
    const snap = new Uint8Array(c.data);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            if (snap[(y * 16 + x) * 4 + 3] > 0) continue;
            const adj = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
                const nx = x + dx, ny = y + dy;
                return nx >= 0 && ny >= 0 && nx < 16 && ny < 16 && snap[(ny * 16 + nx) * 4 + 3] > 0;
            });
            if (adj) c.put(x, y, outline);
        }
    }
}

function generateBlockTextures() {
    // 1. guild_stone_bricks: dressed dark slate masonry + brass inlay
    const bricks = makeCanvas(16, 16);
    const rngB = makeRng('forge_unification:guild_stone_bricks');
    bricks.fill(SLATE_MID);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            bricks.put(x, y, shadeRgb(SLATE_MID, Math.round((rngB() - 0.5) * 10)));
        }
    }
    for (const my of [0, 8]) {
        bricks.line(0, my, 15, my, SLATE_EDGE);
        bricks.line(0, my + 1, 15, my + 1, SLATE_LIGHT);
    }
    bricks.line(7, 1, 7, 7, SLATE_EDGE);
    bricks.line(8, 1, 8, 7, SLATE_LIGHT);
    bricks.line(15, 9, 15, 15, SLATE_EDGE);
    bricks.line(0, 9, 0, 15, SLATE_LIGHT);
    // Subtle brass guild corner rivets
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
        bricks.put(rx, ry, BRASS_MID);
    }
    writePng('textures/block/guild_stone_bricks.png', bricks);

    // 2. quest_lectern_wood & quest_lectern_top
    const lecWood = makeCanvas(16, 16);
    const rngW = makeRng('forge_unification:quest_lectern_wood');
    lecWood.fill(OAK_MID);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            lecWood.put(x, y, shadeRgb(OAK_MID, Math.round((rngW() - 0.5) * 10) + (y % 4 === 0 ? -8 : 0)));
        }
    }
    lecWood.boxOutline(0, 0, 16, 16, OAK_DARK);
    lecWood.boxOutline(1, 1, 14, 14, BRASS_MID);
    lecWood.put(1, 1, BRASS_LIGHT);
    lecWood.put(14, 14, BRASS_DARK);
    writePng('textures/block/quest_lectern_wood.png', lecWood);

    const lecTop = makeCanvas(16, 16);
    lecTop.fill(OAK_DARK);
    lecTop.boxOutline(0, 0, 16, 16, BRASS_MID);
    // Leather book cover + parchment pages
    lecTop.rect(2, 2, 12, 12, [118, 34, 38]);
    lecTop.rect(3, 3, 4, 10, [238, 228, 198]);
    lecTop.rect(9, 3, 4, 10, [226, 214, 182]);
    lecTop.line(7, 3, 7, 12, [186, 168, 134]);
    lecTop.line(8, 3, 8, 12, [156, 136, 104]);
    // Illuminated gold initial + ink lines
    lecTop.rect(4, 4, 2, 2, BRASS_MID);
    for (const ly of [7, 9, 11]) lecTop.line(4, ly, 6, ly, [92, 76, 62]);
    for (const ly of [4, 6, 8, 10]) lecTop.line(10, ly, 12, ly, [92, 76, 62]);
    // Crimson ribbon bookmark
    lecTop.line(8, 11, 8, 14, [196, 44, 52]);
    writePng('textures/block/quest_lectern_top.png', lecTop);

    // 3. unification_pedestal_top
    const pedTop = makeCanvas(16, 16);
    pedTop.fill(SLATE_DARK);
    pedTop.boxOutline(0, 0, 16, 16, BRASS_MID);
    pedTop.boxOutline(1, 1, 14, 14, BRASS_DARK);
    pedTop.boxOutline(3, 3, 10, 10, CYAN_DEEP);
    pedTop.rect(5, 5, 6, 6, [24, 58, 78]);
    pedTop.rect(6, 6, 4, 4, CYAN_GLOW);
    pedTop.rect(7, 7, 2, 2, [234, 252, 255]);
    for (const [bx, by] of [[4, 4], [11, 4], [4, 11], [11, 11]]) pedTop.put(bx, by, BRASS_LIGHT);
    writePng('textures/block/unification_pedestal_top.png', pedTop);

    // 4. trophy_bronze & trophy_gold & obsidian_guild
    const tBronze = makeCanvas(16, 16);
    const rngBr = makeRng('forge_unification:trophy_bronze');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const band = (x + y) < 12 ? 18 : (x + y) > 20 ? -18 : 0;
            tBronze.put(x, y, shadeRgb([186, 118, 52], band + Math.round((rngBr() - 0.5) * 10)));
        }
    }
    tBronze.boxOutline(0, 0, 16, 16, [112, 64, 24]);
    tBronze.boxOutline(2, 2, 12, 12, [234, 174, 96]);
    writePng('textures/block/trophy_bronze.png', tBronze);

    const tGold = makeCanvas(16, 16);
    const rngGo = makeRng('forge_unification:trophy_gold');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const band = (x + y) < 12 ? 22 : (x + y) > 20 ? -20 : 0;
            tGold.put(x, y, shadeRgb(BRASS_MID, band + Math.round((rngGo() - 0.5) * 10)));
        }
    }
    tGold.boxOutline(0, 0, 16, 16, BRASS_DARK);
    tGold.rect(6, 6, 4, 4, CYAN_GLOW);
    tGold.boxOutline(6, 6, 4, 4, CYAN_DEEP);
    writePng('textures/block/trophy_gold.png', tGold);

    const obs = makeCanvas(16, 16);
    const rngObs = makeRng('forge_unification:obsidian_guild');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            obs.put(x, y, shadeRgb([28, 22, 42], Math.round((rngObs() - 0.5) * 12)));
        }
    }
    obs.boxOutline(0, 0, 16, 16, [16, 12, 26]);
    obs.boxOutline(1, 1, 14, 14, BRASS_MID);
    writePng('textures/block/obsidian_guild.png', obs);

    // 5. wayfinder_rune
    const rune = makeCanvas(16, 16);
    rune.fill(SLATE_DARK);
    rune.boxOutline(0, 0, 16, 16, SLATE_EDGE);
    rune.boxOutline(2, 2, 12, 12, CYAN_DEEP);
    // Compass star rune
    rune.line(7, 3, 7, 12, CYAN_GLOW);
    rune.line(8, 3, 8, 12, CYAN_GLOW);
    rune.line(3, 7, 12, 7, CYAN_GLOW);
    rune.line(3, 8, 12, 8, CYAN_GLOW);
    rune.rect(6, 6, 4, 4, [224, 252, 255]);
    writePng('textures/block/wayfinder_rune.png', rune);

    // 6. loot_crate_common_side & loot_crate_common_front (spruce + iron straps + wax seal)
    const crateCommonSide = makeCanvas(16, 16);
    crateCommonSide.fill([132, 94, 54]);
    for (const py of [3, 7, 11]) crateCommonSide.line(1, py, 14, py, [92, 62, 34]);
    crateCommonSide.boxOutline(0, 0, 16, 16, [64, 68, 76]);
    crateCommonSide.boxOutline(1, 1, 14, 14, [118, 126, 138]);
    // Diagonal brace
    for (let i = 2; i < 14; i++) crateCommonSide.put(i, i, [104, 72, 40]);
    writePng('textures/block/loot_crate_common_side.png', crateCommonSide);

    const crateCommonFront = makeCanvas(16, 16);
    crateCommonFront.data.set(crateCommonSide.data);
    // Crimson wax seal at center
    crateCommonFront.disc(7.5, 7.5, 3.0, [176, 36, 42]);
    crateCommonFront.disc(7.5, 7.5, 1.5, [228, 74, 78]);
    crateCommonFront.put(7, 7, [248, 168, 142]);
    writePng('textures/block/loot_crate_common_front.png', crateCommonFront);

    // 7. loot_crate_rare_side & loot_crate_rare_front (dark prismarine + brass vault + ender seal)
    const crateRareSide = makeCanvas(16, 16);
    crateRareSide.fill([32, 74, 78]);
    for (const py of [4, 8, 12]) crateRareSide.line(2, py, 13, py, [22, 52, 56]);
    crateRareSide.boxOutline(0, 0, 16, 16, BRASS_DARK);
    crateRareSide.boxOutline(1, 1, 14, 14, BRASS_MID);
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) crateRareSide.put(rx, ry, BRASS_LIGHT);
    writePng('textures/block/loot_crate_rare_side.png', crateRareSide);

    const crateRareFront = makeCanvas(16, 16);
    crateRareFront.data.set(crateRareSide.data);
    crateRareFront.rect(5, 5, 6, 6, [28, 20, 44]);
    crateRareFront.boxOutline(5, 5, 6, 6, BRASS_LIGHT);
    crateRareFront.rect(6, 6, 4, 4, [156, 68, 232]);
    crateRareFront.rect(7, 7, 2, 2, [104, 246, 244]);
    writePng('textures/block/loot_crate_rare_front.png', crateRareFront);
}

function writeFacingBlockstate(name) {
    writeJson(`blockstates/${name}.json`, {
        variants: {
            'facing=north': {model: `${NS}:block/${name}`},
            'facing=east': {model: `${NS}:block/${name}`, y: 90},
            'facing=south': {model: `${NS}:block/${name}`, y: 180},
            'facing=west': {model: `${NS}:block/${name}`, y: 270}
        }
    });
    writeJson(`models/item/${name}.json`, {parent: `${NS}:block/${name}`});
}

function generateBlockModelsAndStates() {
    // 1. quest_lectern (5-element 3D dark-oak & brass lectern with 22.5 deg angled tome stand)
    writeJson('models/block/quest_lectern.json', {
        textures: {
            particle: `${NS}:block/quest_lectern_wood`,
            wood: `${NS}:block/quest_lectern_wood`,
            top: `${NS}:block/quest_lectern_top`
        },
        display: DISPLAY,
        elements: [
            {from: [2, 0, 2], to: [14, 2, 14], faces: allFaces('#wood')},
            {from: [4, 2, 4], to: [12, 4, 12], faces: allFaces('#wood')},
            {from: [5, 4, 5], to: [11, 11, 11], faces: allFaces('#wood')},
            {from: [2, 10, 3], to: [14, 12, 13], faces: allFaces('#wood')},
            {
                from: [1, 12, 3],
                to: [15, 14, 13],
                rotation: {origin: [8, 12, 8], axis: 'x', angle: 22.5},
                faces: {
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    down: {uv: [0, 0, 16, 16], texture: '#wood'},
                    north: {uv: [0, 12, 16, 14], texture: '#wood'},
                    south: {uv: [0, 12, 16, 14], texture: '#wood'},
                    east: {uv: [0, 12, 16, 14], texture: '#wood'},
                    west: {uv: [0, 12, 16, 14], texture: '#wood'}
                }
            }
        ].map(element => fitCuboidUV(element, ['#top']))
    });
    writeFacingBlockstate('quest_lectern');

    // 2. unification_pedestal (4-element 3D stepped stone/brass pedestal with recessed top inlay)
    writeJson('models/block/unification_pedestal.json', {
        textures: {
            particle: `${NS}:block/guild_stone_bricks`,
            stone: `${NS}:block/guild_stone_bricks`,
            top: `${NS}:block/unification_pedestal_top`
        },
        display: DISPLAY,
        elements: [
            {from: [1, 0, 1], to: [15, 3, 15], faces: allFaces('#stone')},
            {from: [3, 3, 3], to: [13, 11, 13], faces: allFaces('#stone')},
            {from: [1, 11, 1], to: [15, 14, 15], faces: allFaces('#stone')},
            {from: [3, 14, 3], to: [13, 15, 13], faces: allFaces('#top')}
        ]
    });
    writeJson('blockstates/unification_pedestal.json', {
        variants: {'': {model: `${NS}:block/unification_pedestal`}}
    });
    writeJson('models/item/unification_pedestal.json', {parent: `${NS}:block/unification_pedestal`});

    // 3. trophy_plinth_bronze (5-element 3D plinth + bronze chalice/gear trophy)
    writeJson('models/block/trophy_plinth_bronze.json', {
        textures: {
            particle: `${NS}:block/guild_stone_bricks`,
            stone: `${NS}:block/guild_stone_bricks`,
            bronze: `${NS}:block/trophy_bronze`
        },
        display: DISPLAY,
        elements: [
            {from: [2, 0, 2], to: [14, 3, 14], faces: allFaces('#stone')},
            {from: [4, 3, 4], to: [12, 7, 12], faces: allFaces('#stone')},
            {from: [3, 7, 3], to: [13, 9, 13], faces: allFaces('#stone')},
            {from: [6, 9, 6], to: [10, 12, 10], faces: allFaces('#bronze')},
            {from: [4, 12, 4], to: [12, 16, 12], faces: allFaces('#bronze')}
        ].map(element => fitCuboidUV(element, element.from[1] === 12 ? ['#bronze'] : []))
    });
    writeFacingBlockstate('trophy_plinth_bronze');

    // 4. trophy_plinth_gold (6-element 3D obsidian plinth + golden star emblem)
    writeJson('models/block/trophy_plinth_gold.json', {
        textures: {
            particle: `${NS}:block/obsidian_guild`,
            obsidian: `${NS}:block/obsidian_guild`,
            gold: `${NS}:block/trophy_gold`
        },
        display: DISPLAY,
        elements: [
            {from: [2, 0, 2], to: [14, 3, 14], faces: allFaces('#obsidian')},
            {from: [4, 3, 4], to: [12, 7, 12], faces: allFaces('#obsidian')},
            {from: [3, 7, 3], to: [13, 9, 13], faces: allFaces('#gold')},
            {from: [6, 9, 6], to: [10, 11, 10], faces: allFaces('#gold')},
            {from: [3, 12, 7], to: [13, 14, 9], faces: allFaces('#gold')},
            {from: [6, 11, 6], to: [10, 16, 10], faces: allFaces('#gold')}
        ].map(element => fitCuboidUV(element))
    });
    writeFacingBlockstate('trophy_plinth_gold');

    // 5. wayfinder_obelisk (5-element 3D tapered runic monolith + glowing cyan compass core)
    writeJson('models/block/wayfinder_obelisk.json', {
        textures: {
            particle: `${NS}:block/guild_stone_bricks`,
            stone: `${NS}:block/guild_stone_bricks`,
            rune: `${NS}:block/wayfinder_rune`
        },
        display: DISPLAY,
        elements: [
            {from: [2, 0, 2], to: [14, 3, 14], faces: allFaces('#stone')},
            {from: [3, 3, 3], to: [13, 8, 13], faces: allFaces('#stone')},
            {from: [4, 8, 4], to: [12, 12, 12], faces: allFaces('#rune')},
            {from: [5, 12, 5], to: [11, 15, 11], faces: allFaces('#stone')},
            {from: [6, 15, 6], to: [10, 16, 10], faces: allFaces('#rune')}
        ].map(element => fitCuboidUV(element, element.from[1] === 8 ? ['#rune'] : []))
    });
    writeFacingBlockstate('wayfinder_obelisk');

    // 6 & 7. loot_crate_common & loot_crate_rare
    for (const name of ['loot_crate_common', 'loot_crate_rare']) {
        writeJson(`models/block/${name}.json`, {
            textures: {
                particle: `${NS}:block/${name}_side`,
                side: `${NS}:block/${name}_side`,
                front: `${NS}:block/${name}_front`
            },
            display: DISPLAY,
            elements: [{
                from: [0, 0, 0],
                to: [16, 16, 16],
                faces: {
                    north: {uv: [0, 0, 16, 16], texture: '#front', cullface: 'north'},
                    south: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'south'},
                    east: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'east'},
                    west: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'up'},
                    down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'}
                }
            }]
        });
        writeFacingBlockstate(name);
    }

    // 8. guild_stone_bricks
    writeJson('models/block/guild_stone_bricks.json', {
        textures: {particle: `${NS}:block/guild_stone_bricks`, all: `${NS}:block/guild_stone_bricks`},
        display: DISPLAY,
        elements: [{from: [0, 0, 0], to: [16, 16, 16], faces: allFaces('#all', [0, 0, 16, 16], true)}]
    });
    writeJson('blockstates/guild_stone_bricks.json', {
        variants: {'': {model: `${NS}:block/guild_stone_bricks`}}
    });
    writeJson('models/item/guild_stone_bricks.json', {parent: `${NS}:block/guild_stone_bricks`});
}

function drawChapterSeal(rimDark, rimMid, rimLight, coreColor, accentColor) {
    const c = makeCanvas(16, 16);
    for (let y = 2; y <= 13; y++) {
        for (let x = 2; x <= 13; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d <= 5.6) {
                if (d >= 4.2) c.put(x, y, (x + y < 14) ? rimLight : d > 5.0 ? rimDark : rimMid);
                else if (d <= 2.3) c.put(x, y, accentColor);
                else c.put(x, y, coreColor);
            }
        }
    }
    c.put(6, 6, [248, 252, 255]);
    addCutoutOutline(c);
    return c;
}

function generateItems() {
    // 1. quest_tome
    const tome = makeCanvas(16, 16);
    tome.rect(3, 2, 10, 12, [118, 36, 40]);
    tome.line(3, 2, 3, 13, [76, 22, 26]);
    tome.line(12, 3, 12, 12, [236, 226, 196]);
    tome.rect(4, 3, 8, 10, [142, 46, 52]);
    tome.boxOutline(4, 3, 8, 10, BRASS_MID);
    tome.rect(6, 6, 4, 4, CYAN_GLOW);
    tome.put(12, 7, BRASS_LIGHT);
    tome.put(12, 8, BRASS_LIGHT);
    addCutoutOutline(tome);
    writePng('textures/item/quest_tome.png', tome);

    // 2..6. 5 Chapter Seals
    writePng('textures/item/chapter_seal_core.png', drawChapterSeal([82, 88, 98], [148, 156, 168], [208, 218, 232], [116, 78, 44], [228, 188, 86]));
    writePng('textures/item/chapter_seal_tech.png', drawChapterSeal([132, 64, 34], [198, 106, 56], [238, 164, 108], [62, 72, 86], [246, 168, 38]));
    writePng('textures/item/chapter_seal_logistics.png', drawChapterSeal([74, 38, 118], [142, 66, 204], [208, 132, 246], [34, 46, 68], [72, 232, 248]));
    writePng('textures/item/chapter_seal_magic.png', drawChapterSeal([38, 86, 48], [68, 148, 82], [134, 216, 138], [32, 24, 52], [236, 196, 255]));
    writePng('textures/item/chapter_seal_endgame.png', drawChapterSeal([28, 32, 54], [64, 96, 152], [156, 212, 248], [24, 20, 36], [196, 244, 255]));

    // 7. universal_alloy_blend
    const blend = makeCanvas(16, 16);
    const strata = [
        [5, 3, 6, [172, 182, 196]],
        [4, 4, 8, [234, 178, 92]],
        [3, 5, 10, [198, 106, 56]],
        [3, 6, 10, [72, 224, 242]],
        [2, 7, 12, [164, 82, 224]],
        [2, 8, 12, [96, 138, 184]],
        [3, 9, 10, [68, 76, 88]],
        [4, 10, 8, [148, 156, 168]],
        [5, 11, 6, [208, 162, 62]]
    ];
    for (const [x0, y, w, rgb] of strata) {
        for (let x = x0; x < x0 + w; x++) blend.put(x, y, x < x0 + 2 ? mixRgb(rgb, [255, 255, 255], 0.35) : rgb);
    }
    addCutoutOutline(blend);
    writePng('textures/item/universal_alloy_blend.png', blend);

    // 8. unification_tuning_fork
    const fork = makeCanvas(16, 16);
    // Diagonal handle & two-pronged U head
    fork.line(3, 12, 7, 8, BRASS_MID);
    fork.line(4, 12, 7, 9, BRASS_DARK);
    fork.rect(6, 7, 3, 3, BRASS_LIGHT);
    // Left tine
    fork.line(7, 6, 10, 3, BRASS_LIGHT);
    fork.line(7, 7, 11, 3, CYAN_GLOW);
    // Right tine
    fork.line(9, 8, 12, 5, BRASS_MID);
    fork.line(9, 9, 13, 5, CYAN_GLOW);
    addCutoutOutline(fork);
    writePng('textures/item/unification_tuning_fork.png', fork);

    const items = [
        'quest_tome',
        'chapter_seal_core',
        'chapter_seal_tech',
        'chapter_seal_logistics',
        'chapter_seal_magic',
        'chapter_seal_endgame',
        'universal_alloy_blend',
        'unification_tuning_fork'
    ];
    for (const item of items) {
        writeJson(`models/item/${item}.json`, {
            parent: 'minecraft:builtin/generated',
            textures: {layer0: `${NS}:item/${item}`}
        });
    }
}

function generateLang() {
    writeJson('lang/en_us.json', {
        [`block.${NS}.quest_lectern`]: 'Quest Lectern',
        [`block.${NS}.unification_pedestal`]: 'Unification Pedestal',
        [`block.${NS}.trophy_plinth_bronze`]: 'Bronze Trophy Plinth',
        [`block.${NS}.trophy_plinth_gold`]: 'Gold Trophy Plinth',
        [`block.${NS}.wayfinder_obelisk`]: 'Wayfinder Obelisk',
        [`block.${NS}.loot_crate_common`]: 'Guild Supply Crate',
        [`block.${NS}.loot_crate_rare`]: 'Gilded Vault Crate',
        [`block.${NS}.guild_stone_bricks`]: 'Guild Stone Bricks',
        [`item.${NS}.quest_tome`]: 'Enigmatica Quest Tome',
        [`item.${NS}.chapter_seal_core`]: 'Core Survival Chapter Seal',
        [`item.${NS}.chapter_seal_tech`]: 'Tech Processing Chapter Seal',
        [`item.${NS}.chapter_seal_logistics`]: 'ME Logistics Chapter Seal',
        [`item.${NS}.chapter_seal_magic`]: 'Coven Magic Chapter Seal',
        [`item.${NS}.chapter_seal_endgame`]: 'Ashen Endgame Chapter Seal',
        [`item.${NS}.universal_alloy_blend`]: 'Universal Alloy Blend',
        [`item.${NS}.unification_tuning_fork`]: 'Unification Tuning Fork'
    });
}

generateBlockTextures();
generateBlockModelsAndStates();
generateItems();
generateLang();
console.log('Generated Forge Unification assets into', ASSETS_ROOT);
