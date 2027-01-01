// Author textures, 3D block/item models, blockstates, and localization for Forge Utilities.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fitCuboidUV} from '../../../producers/model/cuboid-uv.mjs';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_utilities');
const NS = 'forge_utilities';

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

const IRON_DARK = [92, 98, 108];
const IRON_MID = [158, 166, 178];
const IRON_LIGHT = [218, 226, 236];
const IRON_EDGE = [52, 56, 64];

const GOLD_DARK = [158, 112, 24];
const GOLD_MID = [232, 186, 54];
const GOLD_LIGHT = [252, 232, 126];

const DRAC_DARK = [64, 24, 98];
const DRAC_MID = [128, 46, 192];
const DRAC_LIGHT = [198, 118, 246];

const FIRE_DARK = [188, 62, 16];
const FIRE_MID = [244, 134, 28];
const FIRE_LIGHT = [255, 226, 108];

function allFaces(tex, uv = [0, 0, 16, 16]) {
    return Object.fromEntries(
        ['north', 'south', 'east', 'west', 'up', 'down'].map(face => [face, {uv, texture: tex}])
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

function drawChestTextures(name, dark, mid, light, edge, trim, latchColor) {
    const rng = makeRng(`forge_utilities:${name}_side`);
    const side = makeCanvas(16, 16);
    side.fill(mid);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            side.put(x, y, shadeRgb(mid, Math.round((rng() - 0.5) * 10)));
        }
    }
    side.boxOutline(0, 0, 16, 16, edge);
    side.boxOutline(1, 1, 14, 14, trim);
    // Lid seam line
    side.line(1, 5, 14, 5, edge);
    side.line(1, 6, 14, 6, light);
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) side.put(rx, ry, light);
    writePng(`textures/block/${name}_side.png`, side);

    const front = makeCanvas(16, 16);
    front.data.set(side.data);
    // Recessed chest panel & corner straps
    front.rect(3, 8, 10, 5, dark);
    front.boxOutline(3, 8, 10, 5, edge);
    front.put(7, 5, latchColor);
    front.put(8, 5, latchColor);
    writePng(`textures/block/${name}_front.png`, front);

    const latch = makeCanvas(16, 16);
    latch.fill(latchColor);
    latch.boxOutline(0, 0, 16, 16, shadeRgb(latchColor, -52));
    latch.rect(5, 5, 6, 6, shadeRgb(latchColor, 28));
    writePng(`textures/block/${name}_latch.png`, latch);
}

function generateBlockTextures() {
    // 1. iron_storage_chest
    drawChestTextures('iron_storage_chest', IRON_DARK, IRON_MID, IRON_LIGHT, IRON_EDGE, IRON_LIGHT, GOLD_MID);

    // 2. diamond_crystal_chest
    drawChestTextures(
        'diamond_crystal_chest',
        [32, 118, 138],
        [72, 214, 232],
        [176, 248, 255],
        [20, 74, 92],
        [214, 250, 255],
        GOLD_LIGHT
    );

    // 3. obsidian_blast_chest
    drawChestTextures(
        'obsidian_blast_chest',
        [24, 16, 38],
        [44, 30, 68],
        [88, 62, 128],
        [14, 10, 22],
        GOLD_MID,
        GOLD_LIGHT
    );

    // 4. angel_block: gilded obsidian core + white-gold wing feather texture
    const angelCore = makeCanvas(16, 16);
    angelCore.fill([32, 24, 48]);
    angelCore.boxOutline(0, 0, 16, 16, [18, 14, 28]);
    angelCore.boxOutline(1, 1, 14, 14, GOLD_MID);
    angelCore.boxOutline(3, 3, 10, 10, GOLD_DARK);
    angelCore.rect(6, 6, 4, 4, [242, 248, 255]);
    writePng('textures/block/angel_block_core.png', angelCore);

    const wing = makeCanvas(16, 16);
    wing.fill([240, 244, 250]);
    for (let y = 0; y < 16; y += 3) {
        wing.line(0, y, 15, y, [196, 206, 222]);
    }
    wing.boxOutline(0, 0, 16, 16, GOLD_MID);
    wing.line(1, 1, 14, 1, GOLD_LIGHT);
    writePng('textures/block/angel_block_wing.png', wing);

    // 5. xp_drain_grate: steel grate & glowing emerald-lime XP basin
    const drainFrame = makeCanvas(16, 16);
    drainFrame.fill(IRON_DARK);
    drainFrame.boxOutline(0, 0, 16, 16, IRON_EDGE);
    drainFrame.boxOutline(1, 1, 14, 14, IRON_MID);
    drainFrame.line(2, 2, 13, 2, IRON_LIGHT);
    writePng('textures/block/xp_drain_frame.png', drainFrame);

    const xpBasin = makeCanvas(16, 16);
    const rngXp = makeRng('forge_utilities:xp_basin');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const glow = ((x + y) % 5 === 0) ? [224, 252, 112] : shadeRgb([86, 212, 54], Math.round((rngXp() - 0.5) * 28));
            xpBasin.put(x, y, glow);
        }
    }
    xpBasin.boxOutline(0, 0, 16, 16, [34, 108, 28]);
    writePng('textures/block/xp_drain_basin.png', xpBasin);

    // 6. trash_void_can: dark-steel disposal bin & fluted lid
    const trashBody = makeCanvas(16, 16);
    trashBody.fill([44, 48, 56]);
    for (const fx of [3, 6, 9, 12]) {
        trashBody.line(fx, 1, fx, 14, [28, 32, 38]);
        trashBody.line(fx + 1, 1, fx + 1, 14, [72, 78, 90]);
    }
    trashBody.boxOutline(0, 0, 16, 16, [22, 24, 30]);
    trashBody.line(1, 1, 14, 1, IRON_MID);
    trashBody.line(1, 14, 14, 14, IRON_DARK);
    writePng('textures/block/trash_void_can.png', trashBody);

    // 7. vector_plate: dark slate pad with glowing cyan chevron arrows pointing north (-Z)
    const vecSide = makeCanvas(16, 16);
    vecSide.fill([32, 36, 44]);
    vecSide.boxOutline(0, 0, 16, 16, [18, 20, 26]);
    vecSide.line(0, 1, 15, 1, [48, 198, 224]);
    writePng('textures/block/vector_plate_side.png', vecSide);

    const vecTop = makeCanvas(16, 16);
    vecTop.fill([28, 32, 40]);
    vecTop.boxOutline(0, 0, 16, 16, [18, 20, 26]);
    vecTop.boxOutline(1, 1, 14, 14, [52, 60, 74]);
    // Dual glowing cyan chevrons pointing up (north)
    for (const cy of [4, 10]) {
        for (let d = 0; d <= 3; d++) {
            vecTop.put(7 - d, cy + d, [56, 228, 248]);
            vecTop.put(8 + d, cy + d, [56, 228, 248]);
            vecTop.put(7 - d, cy + d + 1, [26, 134, 164]);
            vecTop.put(8 + d, cy + d + 1, [26, 134, 164]);
        }
        vecTop.put(7, cy, [220, 252, 255]);
        vecTop.put(8, cy, [220, 252, 255]);
    }
    writePng('textures/block/vector_plate_top.png', vecTop);

    // 8. draconic_energy_core: fiery orange-gold nucleus + wyvern-purple containment bands
    const nucleus = makeCanvas(16, 16);
    const rngN = makeRng('forge_utilities:draconic_nucleus');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            const base = d < 3.5 ? FIRE_LIGHT : d < 6.0 ? FIRE_MID : FIRE_DARK;
            nucleus.put(x, y, shadeRgb(base, Math.round((rngN() - 0.5) * 14)));
        }
    }
    nucleus.boxOutline(0, 0, 16, 16, [148, 36, 12]);
    writePng('textures/block/draconic_nucleus.png', nucleus);

    const stabilizer = makeCanvas(16, 16);
    stabilizer.fill([36, 26, 48]);
    stabilizer.boxOutline(0, 0, 16, 16, [20, 16, 28]);
    stabilizer.boxOutline(1, 1, 14, 14, DRAC_MID);
    stabilizer.line(2, 7, 13, 7, DRAC_LIGHT);
    stabilizer.line(2, 8, 13, 8, GOLD_MID);
    writePng('textures/block/draconic_stabilizer.png', stabilizer);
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

function writeStaticBlockstate(name) {
    writeJson(`blockstates/${name}.json`, {
        variants: {'': {model: `${NS}:block/${name}`}}
    });
    writeJson(`models/item/${name}.json`, {parent: `${NS}:block/${name}`});
}

function generateBlockModelsAndStates() {
    // 1..3. 3D Chests ([1,0,1]->[15,14,15] body + [7,7,0]->[9,11,1] latch)
    for (const name of ['iron_storage_chest', 'diamond_crystal_chest', 'obsidian_blast_chest']) {
        writeJson(`models/block/${name}.json`, {
            textures: {
                particle: `${NS}:block/${name}_side`,
                side: `${NS}:block/${name}_side`,
                front: `${NS}:block/${name}_front`,
                latch: `${NS}:block/${name}_latch`
            },
            display: DISPLAY,
            elements: [
                {
                    from: [1, 0, 1],
                    to: [15, 14, 15],
                    faces: {
                        north: {uv: [1, 2, 15, 16], texture: '#front'},
                        south: {uv: [1, 2, 15, 16], texture: '#side'},
                        east: {uv: [1, 2, 15, 16], texture: '#side'},
                        west: {uv: [1, 2, 15, 16], texture: '#side'},
                        up: {uv: [1, 1, 15, 15], texture: '#side'},
                        down: {uv: [1, 1, 15, 15], texture: '#side'}
                    }
                },
                fitCuboidUV({
                    from: [7, 7, 0],
                    to: [9, 11, 1],
                    faces: allFaces('#latch', [7, 4, 9, 8])
                })
            ]
        });
        writeFacingBlockstate(name);
    }

    // 4. angel_block (floating gilded-obsidian cube [3,3,3]->[13,13,13] + sculpted white-gold wings)
    writeJson('models/block/angel_block.json', {
        textures: {
            particle: `${NS}:block/angel_block_core`,
            core: `${NS}:block/angel_block_core`,
            wing: `${NS}:block/angel_block_wing`
        },
        display: DISPLAY,
        elements: [
            {from: [3, 3, 3], to: [13, 13, 13], faces: allFaces('#core')},
            // Left wing lower & upper feather plates (22.5 deg flair)
            {
                from: [0, 6, 6],
                to: [3, 11, 10],
                rotation: {origin: [3, 8, 8], axis: 'z', angle: 22.5},
                faces: allFaces('#wing')
            },
            {
                from: [1, 10, 6.5],
                to: [3, 14, 9.5],
                rotation: {origin: [3, 10, 8], axis: 'z', angle: 22.5},
                faces: allFaces('#wing')
            },
            // Right wing lower & upper feather plates (-22.5 deg flair)
            {
                from: [13, 6, 6],
                to: [16, 11, 10],
                rotation: {origin: [13, 8, 8], axis: 'z', angle: -22.5},
                faces: allFaces('#wing')
            },
            {
                from: [13, 10, 6.5],
                to: [15, 14, 9.5],
                rotation: {origin: [13, 10, 8], axis: 'z', angle: -22.5},
                faces: allFaces('#wing')
            }
        ].map(element => fitCuboidUV(element))
    });
    writeStaticBlockstate('angel_block');

    // 5. xp_drain_grate (3px floor drain grate [0,13,0]->[16,16,16] with recessed emerald-lime XP basin)
    writeJson('models/block/xp_drain_grate.json', {
        textures: {
            particle: `${NS}:block/xp_drain_frame`,
            frame: `${NS}:block/xp_drain_frame`,
            basin: `${NS}:block/xp_drain_basin`
        },
        display: DISPLAY,
        elements: [
            // Outer rim frame within [0,13,0]->[16,16,16]
            {from: [0, 13, 0], to: [16, 16, 2], faces: allFaces('#frame')},
            {from: [0, 13, 14], to: [16, 16, 16], faces: allFaces('#frame')},
            {from: [0, 13, 2], to: [2, 16, 14], faces: allFaces('#frame')},
            {from: [14, 13, 2], to: [16, 16, 14], faces: allFaces('#frame')},
            // Recessed glowing XP basin
            {from: [2, 13, 2], to: [14, 14.5, 14], faces: allFaces('#basin')},
            // Grate bars
            {from: [2, 15, 5], to: [14, 16, 6.5], faces: allFaces('#frame')},
            {from: [2, 15, 9.5], to: [14, 16, 11], faces: allFaces('#frame')},
            {from: [5, 15.03, 2], to: [6.5, 15.97, 14], faces: allFaces('#frame')},
            {from: [9.5, 15.03, 2], to: [11, 15.97, 14], faces: allFaces('#frame')}
        ].map(element => fitCuboidUV(element))
    });
    writeStaticBlockstate('xp_drain_grate');

    // 6. trash_void_can (stepped bin [3,0,3]->[13,12,13] + overhanging lid [2,12,2]->[14,14,14] + handle [6,14,7]->[10,15,9])
    writeJson('models/block/trash_void_can.json', {
        textures: {
            particle: `${NS}:block/trash_void_can`,
            can: `${NS}:block/trash_void_can`
        },
        display: DISPLAY,
        elements: [
            {from: [3, 0, 3], to: [13, 12, 13], faces: allFaces('#can')},
            {from: [2, 12, 2], to: [14, 14, 14], faces: allFaces('#can')},
            {from: [6, 14, 7], to: [10, 15, 9], faces: allFaces('#can')}
        ].map(element => fitCuboidUV(element))
    });
    writeStaticBlockstate('trash_void_can');

    // 7. vector_plate (2px low-profile pad [0,0,0]->[16,2,16] with glowing cyan chevrons)
    writeJson('models/block/vector_plate.json', {
        textures: {
            particle: `${NS}:block/vector_plate_top`,
            top: `${NS}:block/vector_plate_top`,
            side: `${NS}:block/vector_plate_side`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 2, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#top'},
                down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'},
                north: {uv: [0, 14, 16, 16], texture: '#side', cullface: 'north'},
                south: {uv: [0, 14, 16, 16], texture: '#side', cullface: 'south'},
                east: {uv: [0, 14, 16, 16], texture: '#side', cullface: 'east'},
                west: {uv: [0, 14, 16, 16], texture: '#side', cullface: 'west'}
            }
        }]
    });
    writeFacingBlockstate('vector_plate');

    // 8. draconic_energy_core (fiery nucleus [4,4,4]->[12,12,12] + orthogonal wyvern-purple containment bands)
    writeJson('models/block/draconic_energy_core.json', {
        textures: {
            particle: `${NS}:block/draconic_nucleus`,
            nucleus: `${NS}:block/draconic_nucleus`,
            band: `${NS}:block/draconic_stabilizer`
        },
        display: DISPLAY,
        elements: [
            // Central fiery draconic nucleus
            {from: [4, 4, 4], to: [12, 12, 12], faces: allFaces('#nucleus')},
            // X-axis vertical stabilizer ring
            {from: [1, 2, 7], to: [3, 14, 9], faces: allFaces('#band')},
            {from: [13, 2, 7], to: [15, 14, 9], faces: allFaces('#band')},
            {from: [2, 1, 7], to: [14, 3, 9], faces: allFaces('#band')},
            {from: [2, 13, 7], to: [14, 15, 9], faces: allFaces('#band')},
            // Z-axis vertical stabilizer ring
            {from: [7, 2, 1], to: [9, 14, 3], faces: allFaces('#band')},
            {from: [7, 2, 13], to: [9, 14, 15], faces: allFaces('#band')},
            {from: [7, 1.03, 2], to: [9, 2.97, 14], faces: allFaces('#band')},
            {from: [7, 13.03, 2], to: [9, 14.97, 14], faces: allFaces('#band')},
            // Y-axis horizontal stabilizer ring
            {from: [1.03, 7.03, 2.03], to: [2.97, 8.97, 13.97], faces: allFaces('#band')},
            {from: [13.03, 7.03, 2.03], to: [14.97, 8.97, 13.97], faces: allFaces('#band')},
            {from: [2.03, 7.03, 1.03], to: [13.97, 8.97, 2.97], faces: allFaces('#band')},
            {from: [2.03, 7.03, 13.03], to: [13.97, 8.97, 14.97], faces: allFaces('#band')}
        ].map(element => fitCuboidUV(element))
    });
    writeStaticBlockstate('draconic_energy_core');
}

function drawIngot(dark, mid, light, shine) {
    const c = makeCanvas(16, 16);
    const body = [
        [5, 3, 7], [4, 4, 8], [3, 5, 9], [2, 6, 9], [2, 7, 9],
        [2, 8, 9], [2, 9, 8], [3, 10, 7], [4, 11, 5]
    ];
    for (const [x0, y, w] of body) {
        for (let x = x0; x < x0 + w; x++) {
            const topBevel = y <= 6 && x < x0 + w - 2;
            const sideShadow = y >= 9 || x >= x0 + w - 2;
            c.put(x, y, topBevel ? light : sideShadow ? dark : mid);
        }
    }
    c.line(5, 4, 10, 4, shine);
    c.line(4, 6, 9, 6, mixRgb(light, shine, 0.5));
    addCutoutOutline(c);
    return c;
}

function generateItems() {
    // 1. builders_wand: gilded architect wand
    const wand = makeCanvas(16, 16);
    for (let i = 3; i <= 10; i++) {
        const x = i, y = 15 - i;
        wand.put(x, y, [118, 66, 36]);
        wand.put(x + 1, y, [78, 42, 22]);
    }
    wand.rect(10, 2, 4, 4, GOLD_MID);
    wand.put(10, 2, GOLD_LIGHT);
    wand.put(11, 3, [86, 236, 248]);
    wand.put(12, 3, [232, 252, 255]);
    addCutoutOutline(wand);
    writePng('textures/item/builders_wand.png', wand);

    // 2. angel_wing_ring: golden ring with feathered white wings
    const ring = makeCanvas(16, 16);
    ring.boxOutline(5, 7, 6, 6, GOLD_MID);
    ring.line(6, 7, 9, 7, GOLD_LIGHT);
    ring.put(7, 6, [84, 232, 252]);
    // Left & right feathered wings
    ring.rect(2, 4, 3, 5, [242, 246, 252]);
    ring.put(1, 3, [242, 246, 252]);
    ring.put(2, 3, [202, 212, 228]);
    ring.rect(11, 4, 3, 5, [242, 246, 252]);
    ring.put(14, 3, [242, 246, 252]);
    ring.put(13, 3, [202, 212, 228]);
    addCutoutOutline(ring);
    writePng('textures/item/angel_wing_ring.png', ring);

    // 3. golden_lasso: braided enchanted gold rope loop
    const lasso = makeCanvas(16, 16);
    for (const [x, y] of [
        [5, 2], [6, 2], [7, 2], [8, 2], [9, 3], [10, 4], [11, 5], [11, 6], [10, 7],
        [9, 8], [8, 8], [7, 8], [6, 8], [5, 7], [4, 6], [4, 4], [4, 3],
        [8, 9], [9, 10], [10, 11], [11, 12], [12, 13]
    ]) {
        lasso.put(x, y, (x + y) % 2 === 0 ? GOLD_LIGHT : GOLD_MID);
    }
    lasso.put(11, 7, GOLD_DARK);
    lasso.put(7, 9, GOLD_DARK);
    addCutoutOutline(lasso);
    writePng('textures/item/golden_lasso.png', lasso);

    // 4. ender_pouch: dark-teal velvet drawstring pouch with ender eye clasp
    const pouch = makeCanvas(16, 16);
    pouch.rect(5, 3, 6, 2, [26, 78, 82]);
    pouch.line(5, 5, 10, 5, GOLD_MID);
    pouch.rect(4, 6, 8, 7, [20, 62, 66]);
    pouch.rect(3, 7, 10, 5, [32, 96, 102]);
    pouch.rect(7, 8, 2, 3, [146, 248, 122]);
    pouch.put(7, 9, [18, 28, 24]);
    addCutoutOutline(pouch);
    writePng('textures/item/ender_pouch.png', pouch);

    // 5. xp_tome: lime-emerald glowing experience tome
    const xpTome = makeCanvas(16, 16);
    xpTome.rect(3, 2, 10, 12, [34, 112, 42]);
    xpTome.line(3, 2, 3, 13, [20, 72, 26]);
    xpTome.line(12, 3, 12, 12, [236, 228, 198]);
    xpTome.rect(4, 3, 8, 10, [56, 164, 58]);
    xpTome.boxOutline(4, 3, 8, 10, GOLD_MID);
    xpTome.rect(6, 6, 4, 4, [186, 252, 86]);
    xpTome.put(7, 7, [242, 255, 186]);
    addCutoutOutline(xpTome);
    writePng('textures/item/xp_tome.png', xpTome);

    // 6. draconium_ingot
    writePng('textures/item/draconium_ingot.png', drawIngot(DRAC_DARK, DRAC_MID, DRAC_LIGHT, [244, 204, 255]));

    // 7. awakened_draconium_ingot
    writePng('textures/item/awakened_draconium_ingot.png', drawIngot(FIRE_DARK, FIRE_MID, FIRE_LIGHT, [255, 250, 212]));

    // 8. wyvern_flux_capacitor
    const cap = makeCanvas(16, 16);
    cap.rect(4, 2, 8, 12, DRAC_MID);
    cap.rect(3, 3, 10, 10, DRAC_DARK);
    cap.boxOutline(4, 2, 8, 12, DRAC_LIGHT);
    cap.rect(5, 4, 6, 8, [26, 18, 34]);
    cap.rect(6, 5, 4, 6, FIRE_MID);
    cap.rect(7, 6, 2, 4, FIRE_LIGHT);
    cap.line(6, 2, 9, 2, GOLD_LIGHT);
    cap.line(6, 13, 9, 13, GOLD_MID);
    addCutoutOutline(cap);
    writePng('textures/item/wyvern_flux_capacitor.png', cap);

}

function generateTravel() {
    const jet = makeCanvas(16, 16);
    jet.rect(5, 2, 6, 10, IRON_EDGE);
    jet.rect(6, 3, 4, 7, IRON_DARK);
    jet.rect(7, 4, 2, 4, [60, 212, 222]);
    jet.rect(7, 4, 2, 1, [204, 255, 250]);
    jet.rect(7, 8, 2, 1, GOLD_MID);
    for (const x of [2, 10]) {
        jet.rect(x + 1, 1, 2, 2, IRON_LIGHT);
        jet.rect(x, 3, 4, 8, IRON_DARK);
        jet.rect(x, 3, 3, 7, IRON_MID);
        jet.rect(x + 1, 3, 1, 7, IRON_LIGHT);
        for (const y of [4, 8]) {
            jet.rect(x, y, 4, 2, [167, 64, 31]);
            jet.rect(x, y, 3, 1, [246, 128, 48]);
            jet.put(x + 1, y, GOLD_LIGHT);
        }
        jet.rect(x + 1, 11, 2, 1, IRON_EDGE);
        jet.rect(x, 12, 4, 1, IRON_MID);
        jet.rect(x + 1, 13, 2, 2, [254, 116, 36]);
        jet.put(x + 1, 13, GOLD_LIGHT);
    }
    addCutoutOutline(jet);
    writePng('textures/item/jetpack.png', jet);

    const blink = makeCanvas(16, 16);
    for (let i = 1; i <= 9; i++) {
        blink.put(i, 15 - i, i % 4 === 1 ? GOLD_MID : [121, 76, 167]);
        blink.put(i + 1, 15 - i, [53, 33, 91]);
    }
    for (let y = -3; y <= 3; y++) {
        for (let x = -3; x <= 3; x++) {
            const radius = Math.abs(x) + Math.abs(y);
            if (radius > 3) continue;
            blink.put(11 + x, 4 + y, radius === 3 ? (y < 0 ? GOLD_LIGHT : GOLD_DARK)
                : x === 0 ? [23, 35, 53] : x + y < 0 ? [63, 243, 206] : [12, 141, 136]);
        }
    }
    blink.put(10, 3, [233, 255, 243]);
    addCutoutOutline(blink);
    writePng('textures/item/teleportation_wand.png', blink);

    for (const item of ['jetpack', 'teleportation_wand']) writeItemModel(item);
}

function generateItemModels() {
    const items = [
        'builders_wand',
        'angel_wing_ring',
        'golden_lasso',
        'ender_pouch',
        'xp_tome',
        'draconium_ingot',
        'awakened_draconium_ingot',
        'wyvern_flux_capacitor'
    ];
    for (const item of items) writeItemModel(item);
}

function writeItemModel(item) {
    writeJson(`models/item/${item}.json`, {
        parent: 'minecraft:builtin/generated',
        textures: {layer0: `${NS}:item/${item}`}
    });
}

function generateLang() {
    writeJson('lang/en_us.json', {
        [`block.${NS}.iron_storage_chest`]: 'Iron Storage Chest',
        [`block.${NS}.diamond_crystal_chest`]: 'Diamond Crystal Chest',
        [`block.${NS}.obsidian_blast_chest`]: 'Obsidian Blast Chest',
        [`block.${NS}.angel_block`]: 'Angel Block',
        [`block.${NS}.xp_drain_grate`]: 'XP Drain Grate',
        [`block.${NS}.trash_void_can`]: 'Trash Void Can',
        [`block.${NS}.vector_plate`]: 'Vector Plate',
        [`block.${NS}.draconic_energy_core`]: 'Draconic Energy Core',
        [`item.${NS}.jetpack`]: 'Jetpack',
        [`item.${NS}.teleportation_wand`]: 'Teleportation Wand',
        [`item.${NS}.builders_wand`]: "Builder's Wand",
        [`item.${NS}.angel_wing_ring`]: 'Angel Wing Ring',
        [`item.${NS}.golden_lasso`]: 'Golden Lasso',
        [`item.${NS}.ender_pouch`]: 'Ender Pouch',
        [`item.${NS}.xp_tome`]: 'XP Tome',
        [`item.${NS}.draconium_ingot`]: 'Draconium Ingot',
        [`item.${NS}.awakened_draconium_ingot`]: 'Awakened Draconium Ingot',
        [`item.${NS}.wyvern_flux_capacitor`]: 'Wyvern Flux Capacitor',
        [`itemGroup.${NS}.main`]: 'Forge Utilities'
    });
}

if (!process.argv.includes('--travel')) {
    generateBlockTextures();
    generateBlockModelsAndStates();
    generateItems();
    generateItemModels();
}
generateTravel();
generateLang();
console.log('Generated Forge Utilities assets into', ASSETS_ROOT);
