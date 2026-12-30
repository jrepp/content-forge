// Author textures, 3D block/item models, blockstates, and localization for Forge Smeltery.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_smeltery');
const NS = 'forge_smeltery';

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

const SEARED_MORTAR = [24, 26, 30];
const SEARED_DEEP = [36, 39, 46];
const SEARED_DARK = [48, 52, 60];
const SEARED_MID = [64, 69, 78];
const SEARED_LIGHT = [84, 90, 102];
const SEARED_ASH = [104, 110, 122];

const LAVA_CRUST = [92, 26, 12];
const LAVA_RED = [184, 48, 16];
const LAVA_ORANGE = [238, 114, 24];
const LAVA_AMBER = [252, 182, 48];
const LAVA_CORE = [255, 234, 128];

const IRON_EDGE = [24, 26, 32];
const IRON_DARK = [44, 48, 56];
const IRON_MID = [76, 82, 92];
const IRON_LIGHT = [118, 126, 140];

function drawSearedMasonry(targetKey) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(targetKey);
    c.fill(SEARED_MORTAR);
    // 4 courses of staggered seared ceramic bricks (rows 0..3, 4..7, 8..11, 12..15)
    const courses = [
        {y: 0, h: 3, splits: [0, 8, 16]},
        {y: 4, h: 3, splits: [0, 4, 12, 16]},
        {y: 8, h: 3, splits: [0, 7, 15, 16]},
        {y: 12, h: 3, splits: [0, 3, 11, 16]}
    ];
    for (const course of courses) {
        for (let i = 0; i < course.splits.length - 1; i++) {
            const x0 = course.splits[i];
            const x1 = course.splits[i + 1] - 1;
            if (x1 <= x0) continue;
            const toneShift = Math.round((rng() - 0.5) * 10);
            for (let y = course.y; y < course.y + course.h; y++) {
                for (let x = x0; x < x1; x++) {
                    const topEdge = y === course.y;
                    const botEdge = y === course.y + course.h - 1;
                    const leftEdge = x === x0;
                    const noise = Math.round((rng() - 0.5) * 8) + toneShift;
                    let base = SEARED_MID;
                    if (topEdge || leftEdge) base = mixRgb(SEARED_MID, SEARED_LIGHT, 0.6);
                    else if (botEdge) base = SEARED_DARK;
                    if (rng() > 0.86) base = mixRgb(base, SEARED_ASH, 0.45);
                    c.put(x, y, shadeRgb(base, noise));
                }
            }
        }
    }
    // Subtle corner/mortar specks
    for (let i = 0; i < 16; i++) {
        if (rng() > 0.5) c.put(i, 3, shadeRgb(SEARED_MORTAR, 4));
        if (rng() > 0.5) c.put(i, 11, shadeRgb(SEARED_DEEP, -4));
    }
    return c;
}

function drawSearedFramePlate(targetKey) {
    const c = drawSearedMasonry(targetKey);
    c.boxOutline(0, 0, 16, 16, SEARED_MORTAR);
    c.boxOutline(1, 1, 14, 14, SEARED_LIGHT);
    c.boxOutline(2, 2, 12, 12, SEARED_DEEP);
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
        c.put(rx, ry, SEARED_ASH);
    }
    return c;
}

function generateBlockTextures() {
    // 1. seared_bricks
    const bricks = drawSearedMasonry('forge_smeltery:seared_bricks');
    writePng('textures/block/seared_bricks.png', bricks);

    // 2. seared_cap (clean top/bottom ceramic slab with border)
    const cap = drawSearedFramePlate('forge_smeltery:seared_cap');
    cap.rect(4, 4, 8, 8, SEARED_DARK);
    cap.boxOutline(4, 4, 8, 8, SEARED_MORTAR);
    cap.line(5, 5, 10, 5, SEARED_LIGHT);
    writePng('textures/block/seared_cap.png', cap);

    // 3. smeltery_controller_front: seared frame with glowing molten orange hearth slits
    const ctrl = drawSearedFramePlate('forge_smeltery:smeltery_controller_front');
    ctrl.rect(3, 3, 10, 10, SEARED_DEEP);
    ctrl.boxOutline(3, 3, 10, 10, SEARED_MORTAR);
    // Glowing hearth furnace arched chamber
    ctrl.rect(4, 5, 8, 7, [38, 16, 10]);
    ctrl.rect(5, 5, 6, 6, LAVA_RED);
    ctrl.rect(5, 6, 6, 5, LAVA_ORANGE);
    ctrl.rect(6, 7, 4, 3, LAVA_AMBER);
    ctrl.rect(7, 8, 2, 2, LAVA_CORE);
    // Hearth masonry bars / slits
    ctrl.rect(4, 7, 8, 1, SEARED_DARK);
    ctrl.rect(7, 5, 2, 7, SEARED_MORTAR);
    // Heat indicator glowing eyes above hearth
    ctrl.put(5, 3, LAVA_ORANGE);
    ctrl.put(10, 3, LAVA_ORANGE);
    ctrl.put(7, 3, LAVA_AMBER);
    ctrl.put(8, 3, LAVA_AMBER);
    writePng('textures/block/smeltery_controller_front.png', ctrl);

    // 4. seared_drain_front: seared block with dark circular molten metal drain port
    const drain = drawSearedFramePlate('forge_smeltery:seared_drain_front');
    drain.rect(3, 3, 10, 10, SEARED_DARK);
    drain.boxOutline(3, 3, 10, 10, SEARED_MORTAR);
    // Circular iron collar & deep dark molten drain bore
    for (let y = 4; y <= 11; y++) {
        for (let x = 4; x <= 11; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d <= 2.7) {
                drain.put(x, y, d <= 1.6 ? [12, 13, 16] : [20, 22, 26]);
            } else if (d <= 4.1) {
                const topLeft = (x - 7.5) + (y - 7.5) < 0;
                drain.put(x, y, topLeft ? IRON_LIGHT : IRON_DARK);
            }
        }
    }
    // Subtle molten slag highlight on lower inner bore lip
    drain.put(7, 10, LAVA_RED);
    drain.put(8, 10, LAVA_ORANGE);
    writePng('textures/block/seared_drain_front.png', drain);

    // 5. seared_faucet: cast seared spout ceramic texture
    const faucet = drawSearedMasonry('forge_smeltery:seared_faucet');
    faucet.boxOutline(0, 0, 16, 16, SEARED_MORTAR);
    faucet.rect(5, 5, 6, 6, SEARED_DEEP);
    faucet.line(5, 5, 10, 5, IRON_LIGHT);
    faucet.line(6, 10, 9, 10, SEARED_LIGHT);
    writePng('textures/block/seared_faucet.png', faucet);

    // 6. casting_table_top: recessed dark cast-iron/seared mold plate
    const tableTop = drawSearedFramePlate('forge_smeltery:casting_table_top');
    tableTop.rect(2, 2, 12, 12, SEARED_DARK);
    tableTop.boxOutline(2, 2, 12, 12, SEARED_MORTAR);
    // Mold bed alignment crosshairs & platen sheen
    for (let y = 3; y < 13; y++) {
        for (let x = 3; x < 13; x++) {
            const onGrid = x === 7 || x === 8 || y === 7 || y === 8;
            tableTop.put(x, y, onGrid ? SEARED_DEEP : mixRgb(SEARED_DARK, SEARED_MID, 0.5));
        }
    }
    tableTop.boxOutline(4, 4, 8, 8, IRON_DARK);
    tableTop.put(5, 5, IRON_LIGHT);
    tableTop.put(10, 10, SEARED_MORTAR);
    writePng('textures/block/casting_table_top.png', tableTop);

    // 7. casting_basin_inner: deep soot-darkened casting vat floor & walls
    const basinInner = drawSearedMasonry('forge_smeltery:casting_basin_inner');
    basinInner.rect(2, 2, 12, 12, SEARED_DEEP);
    basinInner.boxOutline(2, 2, 12, 12, SEARED_MORTAR);
    basinInner.rect(4, 4, 8, 8, [26, 28, 34]);
    basinInner.put(5, 5, SEARED_MID);
    basinInner.put(10, 10, [18, 20, 24]);
    writePng('textures/block/casting_basin_inner.png', basinInner);

    // 8. seared_fuel_tank_lava: bubbling molten lava inside sight-glass
    const tankLava = makeCanvas(16, 16);
    const lavaRng = makeRng('forge_smeltery:seared_fuel_tank_lava');
    tankLava.fill(LAVA_ORANGE);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const r = lavaRng();
            const cell = (x % 4 === 0 && y % 3 === 0) || r > 0.82;
            if (cell) tankLava.put(x, y, LAVA_CORE);
            else if (r > 0.56) tankLava.put(x, y, LAVA_AMBER);
            else if (r < 0.22) tankLava.put(x, y, LAVA_RED);
            else if (r < 0.08) tankLava.put(x, y, LAVA_CRUST);
        }
    }
    // Sight-glass bevel & specular reflection streak
    tankLava.boxOutline(0, 0, 16, 16, SEARED_MORTAR);
    tankLava.line(2, 2, 5, 2, [255, 248, 210]);
    tankLava.line(2, 2, 2, 6, [255, 248, 210]);
    tankLava.line(13, 10, 13, 13, LAVA_RED);
    writePng('textures/block/seared_fuel_tank_lava.png', tankLava);

    // 9. seared_fuel_tank_top: seared masonry cap with bronze/iron intake port
    const tankTop = drawSearedFramePlate('forge_smeltery:seared_fuel_tank_top');
    tankTop.rect(5, 5, 6, 6, IRON_DARK);
    tankTop.boxOutline(5, 5, 6, 6, IRON_EDGE);
    tankTop.rect(6, 6, 4, 4, LAVA_RED);
    tankTop.rect(7, 7, 2, 2, LAVA_AMBER);
    writePng('textures/block/seared_fuel_tank_top.png', tankTop);

    // 10. tool_forge_top: dark wrought-iron anvil deck with recessed modular tool slots
    const forgeTop = makeCanvas(16, 16);
    const forgeRng = makeRng('forge_smeltery:tool_forge_top');
    forgeTop.fill(IRON_MID);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const brush = Math.round((forgeRng() - 0.5) * 10);
            forgeTop.put(x, y, shadeRgb(IRON_MID, brush));
        }
    }
    forgeTop.boxOutline(0, 0, 16, 16, IRON_EDGE);
    forgeTop.boxOutline(1, 1, 14, 14, IRON_LIGHT);
    // Corner seared reinforcement brackets
    for (const [bx, by] of [[0, 0], [13, 0], [0, 13], [13, 13]]) {
        forgeTop.rect(bx, by, 3, 3, SEARED_DARK);
        forgeTop.put(bx + 1, by + 1, SEARED_ASH);
    }
    // Modular tool crafting pad & anvil striking block
    forgeTop.rect(4, 4, 8, 8, IRON_DARK);
    forgeTop.boxOutline(4, 4, 8, 8, IRON_EDGE);
    forgeTop.rect(5, 5, 6, 6, IRON_MID);
    forgeTop.line(5, 5, 10, 5, IRON_LIGHT);
    forgeTop.rect(6, 6, 4, 4, SEARED_MID);
    forgeTop.put(7, 7, IRON_LIGHT);
    writePng('textures/block/tool_forge_top.png', forgeTop);

    // 11. tool_forge_side: heavy dark iron anvil trim over seared pillar masonry
    const forgeSide = drawSearedFramePlate('forge_smeltery:tool_forge_side');
    forgeSide.rect(0, 0, 16, 4, IRON_MID);
    forgeSide.line(0, 0, 15, 0, IRON_LIGHT);
    forgeSide.line(0, 3, 15, 3, IRON_EDGE);
    for (const rx of [2, 6, 9, 13]) {
        forgeSide.put(rx, 1, IRON_LIGHT);
        forgeSide.put(rx, 2, IRON_DARK);
    }
    writePng('textures/block/tool_forge_side.png', forgeSide);
}

function cubeFaces(texturesByFace, cull = true) {
    return Object.fromEntries(
        Object.entries(texturesByFace).map(([face, tex]) => [
            face,
            {uv: [0, 0, 16, 16], texture: tex, ...(cull ? {cullface: face} : {})}
        ])
    );
}

function autoBoxFaces(from, to, texMap) {
    const [x1, y1, z1] = from;
    const [x2, y2, z2] = to;
    const uvs = {
        north: [16 - x2, 16 - y2, 16 - x1, 16 - y1],
        south: [x1, 16 - y2, x2, 16 - y1],
        west: [z1, 16 - y2, z2, 16 - y1],
        east: [16 - z2, 16 - y2, 16 - z1, 16 - y1],
        up: [x1, z1, x2, z2],
        down: [x1, 16 - z2, x2, 16 - z1]
    };
    const faces = {};
    for (const [dir, uv] of Object.entries(uvs)) {
        const tex = texMap[dir] ?? texMap.all;
        if (!tex) continue;
        faces[dir] = {uv, texture: tex};
    }
    return faces;
}

function generateBlockModelsAndStates() {
    const bricksTex = `${NS}:block/seared_bricks`;
    const capTex = `${NS}:block/seared_cap`;

    // 1. seared_bricks
    writeJson('models/block/seared_bricks.json', {
        textures: {particle: bricksTex, all: bricksTex},
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/seared_bricks.json', {
        variants: {'': {model: `${NS}:block/seared_bricks`}}
    });
    writeJson('models/item/seared_bricks.json', {parent: `${NS}:block/seared_bricks`});

    // 2. smeltery_controller (facing=north|east|south|west)
    writeJson('models/block/smeltery_controller.json', {
        textures: {
            particle: `${NS}:block/smeltery_controller_front`,
            top: capTex,
            side: bricksTex,
            front: `${NS}:block/smeltery_controller_front`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#top', down: '#top', north: '#front', south: '#side', east: '#side', west: '#side'})
        }]
    });
    writeJson('blockstates/smeltery_controller.json', {
        variants: {
            'facing=north': {model: `${NS}:block/smeltery_controller`},
            'facing=east': {model: `${NS}:block/smeltery_controller`, y: 90},
            'facing=south': {model: `${NS}:block/smeltery_controller`, y: 180},
            'facing=west': {model: `${NS}:block/smeltery_controller`, y: 270}
        }
    });
    writeJson('models/item/smeltery_controller.json', {parent: `${NS}:block/smeltery_controller`});

    // 3. seared_drain (facing=north|east|south|west)
    writeJson('models/block/seared_drain.json', {
        textures: {
            particle: `${NS}:block/seared_drain_front`,
            top: capTex,
            side: bricksTex,
            front: `${NS}:block/seared_drain_front`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#top', down: '#top', north: '#front', south: '#side', east: '#side', west: '#side'})
        }]
    });
    writeJson('blockstates/seared_drain.json', {
        variants: {
            'facing=north': {model: `${NS}:block/seared_drain`},
            'facing=east': {model: `${NS}:block/seared_drain`, y: 90},
            'facing=south': {model: `${NS}:block/seared_drain`, y: 180},
            'facing=west': {model: `${NS}:block/seared_drain`, y: 270}
        }
    });
    writeJson('models/item/seared_drain.json', {parent: `${NS}:block/seared_drain`});

    // 4. seared_faucet (facing=north|east|south|west, compact wall-mounted pouring channel & spout [5,4,10]->[11,10,16] + lip)
    const faucetElements = [
        // Channel floor [5,4,10]->[11,6,16]
        {from: [5, 4, 10], to: [11, 6, 16], faces: autoBoxFaces([5, 4, 10], [11, 6, 16], {all: '#faucet'})},
        // Left trough wall [5,6,10]->[6.5,10,16]
        {from: [5, 6, 10], to: [6.5, 10, 16], faces: autoBoxFaces([5, 6, 10], [6.5, 10, 16], {all: '#faucet'})},
        // Right trough wall [9.5,6,10]->[11,10,16]
        {from: [9.5, 6, 10], to: [11, 10, 16], faces: autoBoxFaces([9.5, 6, 10], [11, 10, 16], {all: '#faucet'})},
        // Wall mounting collar flange [4,3,15]->[12,11,16]
        {from: [4, 3, 15], to: [12, 11, 16], faces: autoBoxFaces([4, 3, 15], [12, 11, 16], {all: '#bricks'})},
        // Lower pouring spout lip [6,2,9]->[10,4,11]
        {from: [6, 2, 9], to: [10, 4, 11], faces: autoBoxFaces([6, 2, 9], [10, 4, 11], {all: '#faucet'})},
        // Front spout tip lip [6,4,8]->[10,6,10]
        {from: [6, 4, 8], to: [10, 6, 10], faces: autoBoxFaces([6, 4, 8], [10, 6, 10], {all: '#faucet'})}
    ];
    writeJson('models/block/seared_faucet.json', {
        textures: {
            particle: `${NS}:block/seared_faucet`,
            faucet: `${NS}:block/seared_faucet`,
            bricks: bricksTex
        },
        display: DISPLAY,
        elements: faucetElements
    });
    writeJson('blockstates/seared_faucet.json', {
        variants: {
            'facing=north': {model: `${NS}:block/seared_faucet`},
            'facing=east': {model: `${NS}:block/seared_faucet`, y: 90},
            'facing=south': {model: `${NS}:block/seared_faucet`, y: 180},
            'facing=west': {model: `${NS}:block/seared_faucet`, y: 270}
        }
    });
    writeJson('models/item/seared_faucet.json', {parent: `${NS}:block/seared_faucet`});

    // 5. casting_table (4-legged table + top platen [0,12,0]->[16,15,16] + raised outer rim leaving 12x12 well)
    const tableBoxes = [
        // Top platen
        {from: [0, 12, 0], to: [16, 15, 16], tex: {all: '#side', up: '#top', down: '#side'}},
        // Raised outer casting rim [0,15,0] walls -> recessed 12x12 top mold well [2..14, 2..14]
        {from: [0, 15, 0], to: [16, 16, 2], tex: {all: '#side', up: '#top'}},
        {from: [0, 15, 14], to: [16, 16, 16], tex: {all: '#side', up: '#top'}},
        {from: [0, 15, 2], to: [2, 16, 14], tex: {all: '#side', up: '#top'}},
        {from: [14, 15, 2], to: [16, 16, 14], tex: {all: '#side', up: '#top'}},
        // 4 corner legs
        {from: [1, 0, 1], to: [4, 12, 4], tex: {all: '#side'}},
        {from: [12, 0, 1], to: [15, 12, 4], tex: {all: '#side'}},
        {from: [1, 0, 12], to: [4, 12, 15], tex: {all: '#side'}},
        {from: [12, 0, 12], to: [15, 12, 15], tex: {all: '#side'}}
    ];
    writeJson('models/block/casting_table.json', {
        textures: {
            particle: bricksTex,
            side: bricksTex,
            top: `${NS}:block/casting_table_top`
        },
        display: DISPLAY,
        elements: tableBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/casting_table.json', {
        variants: {'': {model: `${NS}:block/casting_table`}}
    });
    writeJson('models/item/casting_table.json', {parent: `${NS}:block/casting_table`});

    // 6. casting_basin (hollow 3D vat: base + 4 thick outer walls [0,0,0]->[16,16,2] etc.)
    const basinBoxes = [
        // Recessed vat base [2,0,2]->[14,4,14] (sits cleanly inside 2px walls)
        {from: [2, 0, 2], to: [14, 4, 14], tex: {all: '#inner', down: '#cap'}},
        // 4 thick outer walls
        {from: [0, 0, 0], to: [16, 16, 2], tex: {all: '#side', up: '#cap', south: '#inner'}},
        {from: [0, 0, 14], to: [16, 16, 16], tex: {all: '#side', up: '#cap', north: '#inner'}},
        {from: [0, 0, 2], to: [2, 16, 14], tex: {all: '#side', up: '#cap', east: '#inner'}},
        {from: [14, 0, 2], to: [16, 16, 14], tex: {all: '#side', up: '#cap', west: '#inner'}}
    ];
    writeJson('models/block/casting_basin.json', {
        textures: {
            particle: bricksTex,
            side: bricksTex,
            cap: capTex,
            inner: `${NS}:block/casting_basin_inner`
        },
        display: DISPLAY,
        elements: basinBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/casting_basin.json', {
        variants: {'': {model: `${NS}:block/casting_basin`}}
    });
    writeJson('models/item/casting_basin.json', {parent: `${NS}:block/casting_basin`});

    // 7. seared_fuel_tank (3D seared frame with glowing molten lava sight-glass window panels on all 4 sides)
    const tankBoxes = [
        // Inner glowing molten lava sight-glass core
        {from: [1, 2, 1], to: [15, 14, 15], tex: {all: '#lava'}},
        // Bottom & top seared frame caps
        {from: [0, 0, 0], to: [16, 2, 16], tex: {all: '#side', up: '#top', down: '#top'}},
        {from: [0, 14, 0], to: [16, 16, 16], tex: {all: '#side', up: '#top', down: '#top'}},
        // 4 vertical corner seared frame pillars
        {from: [0, 2, 0], to: [3, 14, 3], tex: {all: '#side'}},
        {from: [13, 2, 0], to: [16, 14, 3], tex: {all: '#side'}},
        {from: [0, 2, 13], to: [3, 14, 16], tex: {all: '#side'}},
        {from: [13, 2, 13], to: [16, 14, 16], tex: {all: '#side'}}
    ];
    writeJson('models/block/seared_fuel_tank.json', {
        textures: {
            particle: `${NS}:block/seared_fuel_tank_lava`,
            lava: `${NS}:block/seared_fuel_tank_lava`,
            side: bricksTex,
            top: `${NS}:block/seared_fuel_tank_top`
        },
        display: DISPLAY,
        elements: tankBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/seared_fuel_tank.json', {
        variants: {'': {model: `${NS}:block/seared_fuel_tank`}}
    });
    writeJson('models/item/seared_fuel_tank.json', {parent: `${NS}:block/seared_fuel_tank`});

    // 8. tool_forge (heavy dark-iron & seared brick modular tool anvil table)
    const forgeBoxes = [
        // Seared brick base plinth
        {from: [1, 0, 1], to: [15, 4, 15], tex: {all: '#bricks', up: '#cap'}},
        // 4 corner seared pillars
        {from: [1, 4, 1], to: [4, 12, 4], tex: {all: '#bricks'}},
        {from: [12, 4, 1], to: [15, 12, 4], tex: {all: '#bricks'}},
        {from: [1, 4, 12], to: [4, 12, 15], tex: {all: '#bricks'}},
        {from: [12, 4, 12], to: [15, 12, 15], tex: {all: '#bricks'}},
        // Central dark-iron forging pedestal
        {from: [4, 4, 4], to: [12, 12, 12], tex: {all: '#side'}},
        // Heavy dark-iron modular anvil tabletop
        {from: [0, 12, 0], to: [16, 16, 16], tex: {all: '#side', up: '#top', down: '#cap'}}
    ];
    writeJson('models/block/tool_forge.json', {
        textures: {
            particle: `${NS}:block/tool_forge_top`,
            top: `${NS}:block/tool_forge_top`,
            side: `${NS}:block/tool_forge_side`,
            bricks: bricksTex,
            cap: capTex
        },
        display: DISPLAY,
        elements: forgeBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/tool_forge.json', {
        variants: {'': {model: `${NS}:block/tool_forge`}}
    });
    writeJson('models/item/tool_forge.json', {parent: `${NS}:block/tool_forge`});
}

function addCutoutOutline(c, outline = [22, 22, 26]) {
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

function drawIngot(dark, mid, light, specular) {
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
    c.line(5, 4, 10, 4, specular);
    c.line(4, 6, 9, 6, light);
    c.put(3, 8, mid);
    addCutoutOutline(c);
    return c;
}

function drawCastPlate(cavityDrawer) {
    const c = makeCanvas(16, 16);
    const gDark = [138, 86, 16];
    const gMid = [208, 150, 28];
    const gLight = [248, 206, 68];
    const gSpec = [255, 242, 152];
    const cDeep = [76, 44, 10];
    const cShadow = [110, 68, 14];

    c.rect(2, 2, 12, 12, gMid);
    c.line(2, 2, 13, 2, gLight);
    c.line(2, 2, 2, 13, gLight);
    c.line(2, 13, 13, 13, gDark);
    c.line(13, 2, 13, 13, gDark);
    c.put(3, 3, gSpec);
    c.put(4, 3, gSpec);
    c.put(3, 4, gSpec);
    cavityDrawer(c, cDeep, cShadow, gLight);
    addCutoutOutline(c);
    return c;
}

function generateItems() {
    // 1. seared_brick (angled 3/4 isometric rectangular dark charcoal-ash ceramic brick)
    const brick = makeCanvas(16, 16);
    const bRng = makeRng('forge_smeltery:seared_brick_iso2');
    const topRows = [
        [3, 8, 10],
        [4, 6, 12],
        [5, 4, 13],
        [6, 2, 11],
        [7, 3, 9],
        [8, 5, 7]
    ];
    for (const [y, x0, x1] of topRows) {
        for (let x = x0; x <= x1; x++) {
            const speck = Math.round((bRng() - 0.5) * 8);
            const ridge = (y <= 4) || (y === 5 && x <= 7) || (y === 6 && x <= 4);
            let col = ridge ? [116, 123, 136] : [94, 101, 114];
            if (bRng() > 0.82) col = mixRgb(col, SEARED_MID, 0.45);
            brick.put(x, y, shadeRgb(col, speck));
        }
    }
    // Short shaded end face (bottom-left)
    const endCols = [
        [2, 7, 10],
        [3, 8, 11],
        [4, 8, 11],
        [5, 9, 12],
        [6, 9, 12]
    ];
    for (const [x, y0, y1] of endCols) {
        for (let y = y0; y <= y1; y++) {
            const speck = Math.round((bRng() - 0.5) * 6);
            const bot = y >= y1 - 1;
            let col = bot ? [28, 31, 38] : [38, 41, 49];
            if (bRng() > 0.85) col = shadeRgb(col, 8);
            brick.put(x, y, shadeRgb(col, speck));
        }
    }
    // Darker long front face (bottom-right)
    const frontCols = [
        [7, 9, 12],
        [8, 8, 11],
        [9, 8, 11],
        [10, 7, 10],
        [11, 7, 10],
        [12, 6, 9],
        [13, 6, 9]
    ];
    for (const [x, y0, y1] of frontCols) {
        for (let y = y0; y <= y1; y++) {
            const speck = Math.round((bRng() - 0.5) * 8);
            const topBevel = y === y0;
            const bot = y === y1;
            let col = topBevel ? [70, 76, 87] : bot ? [44, 48, 56] : [56, 61, 70];
            if (bRng() > 0.84) col = shadeRgb(col, 10);
            brick.put(x, y, shadeRgb(col, speck));
        }
    }
    addCutoutOutline(brick, [18, 20, 24]);
    writePng('textures/item/seared_brick.png', brick);

    // 2. grout_blend (speckled clay/gravel/sand wet mortar mound)
    const grout = makeCanvas(16, 16);
    const gRng = makeRng('forge_smeltery:grout_blend');
    const gRows = [
        [6, 4, 4], [5, 5, 6], [4, 6, 8], [3, 7, 10],
        [3, 8, 10], [2, 9, 12], [2, 10, 12], [3, 11, 10], [5, 12, 6]
    ];
    for (const [x0, y, w] of gRows) {
        for (let x = x0; x < x0 + w; x++) {
            const r = gRng();
            let col = [118, 120, 116];
            if (r > 0.78) col = [194, 178, 134]; // sand fleck
            else if (r > 0.54) col = [148, 146, 138]; // gravel pebble
            else if (r < 0.24) col = [86, 84, 88]; // dark clay
            if (y <= 6) col = shadeRgb(col, 16);
            if (y >= 11) col = shadeRgb(col, -20);
            grout.put(x, y, col);
        }
    }
    addCutoutOutline(grout);
    writePng('textures/item/grout_blend.png', grout);

    // 3. blank_wood_pattern (carved wooden stencil board)
    const pattern = makeCanvas(16, 16);
    const wDark = [98, 62, 30];
    const wMid = [154, 104, 52];
    const wLight = [202, 148, 82];
    const wPale = [226, 178, 108];
    pattern.rect(2, 2, 12, 12, wMid);
    pattern.boxOutline(2, 2, 12, 12, wDark);
    pattern.line(3, 3, 12, 3, wLight);
    pattern.line(3, 3, 3, 12, wLight);
    for (let y = 4; y < 12; y += 2) {
        pattern.line(4, y, 11, y, y === 6 ? wPale : wDark);
    }
    pattern.boxOutline(4, 4, 8, 8, wDark);
    // Corner alignment notch
    pattern.put(4, 4, wPale);
    pattern.put(11, 11, wDark);
    addCutoutOutline(pattern);
    writePng('textures/item/blank_wood_pattern.png', pattern);

    // 4. gold_ingot_cast
    const ingotCast = drawCastPlate((c, deep, shadow, rim) => {
        c.rect(5, 5, 6, 6, shadow);
        c.rect(6, 6, 4, 4, deep);
        c.line(5, 11, 10, 11, rim);
        c.line(11, 5, 11, 10, rim);
    });
    writePng('textures/item/gold_ingot_cast.png', ingotCast);

    // 5. gold_pickaxe_cast
    const pickCast = drawCastPlate((c, deep, shadow, rim) => {
        // Curved pickaxe head impression inside gold cast
        for (const [px, py] of [[5, 4], [6, 4], [7, 4], [8, 4], [9, 4], [4, 5], [10, 5], [4, 6], [10, 6], [7, 5], [7, 6], [7, 7], [7, 8], [7, 9], [7, 10]]) {
            c.put(px, py, deep);
        }
        for (const [px, py] of [[5, 5], [6, 5], [8, 5], [9, 5], [8, 7], [8, 8], [8, 9]]) {
            c.put(px, py, shadow);
        }
        c.put(6, 11, rim);
        c.put(8, 11, rim);
    });
    writePng('textures/item/gold_pickaxe_cast.png', pickCast);

    // 6. cobalt_ingot (deep sapphire metallic ingot)
    writePng(
        'textures/item/cobalt_ingot.png',
        drawIngot([18, 48, 126], [36, 94, 198], [84, 164, 242], [176, 226, 255])
    );

    // 7. ardite_ingot (fiery amber-orange metallic ingot)
    writePng(
        'textures/item/ardite_ingot.png',
        drawIngot([126, 44, 14], [208, 92, 22], [246, 154, 42], [255, 222, 116])
    );

    // 8. manyullyn_cleaver (royal violet-purple heavy broadblade cleaver with seared hilt)
    const cleaver = makeCanvas(16, 16);
    const mDark = [62, 24, 102];
    const mMid = [118, 48, 180];
    const mLight = [174, 92, 230];
    const mEdge = [230, 184, 255];
    // Seared charcoal diagonal hilt (bottom-left)
    for (let i = 2; i <= 5; i++) {
        const x = i, y = 15 - i;
        cleaver.put(x, y, SEARED_DARK);
        cleaver.put(x + 1, y, SEARED_DEEP);
        cleaver.put(x, y - 1, SEARED_LIGHT);
    }
    cleaver.put(2, 13, SEARED_ASH); // pommel cap
    // Heavy iron crossguard
    cleaver.put(5, 9, IRON_LIGHT);
    cleaver.put(6, 10, IRON_MID);
    cleaver.put(7, 11, IRON_DARK);
    // Broad Manyullyn cleaver blade (top-right diagonal slab)
    for (let d = 5; d <= 13; d++) {
        for (let w = 0; w <= 3; w++) {
            const x = d - w + 1;
            const y = 13 - d - w + 1;
            if (x < 5 || x > 14 || y < 1 || y > 10) continue;
            const spine = w === 0;
            const edge = w === 3 || d === 13;
            cleaver.put(x, y, edge ? mEdge : spine ? mDark : w === 2 ? mLight : mMid);
        }
    }
    // Cleaver square tip notch & blood groove highlight
    cleaver.put(12, 2, mEdge);
    cleaver.put(13, 2, mEdge);
    cleaver.put(13, 3, mLight);
    cleaver.put(9, 5, mDark);
    cleaver.put(10, 4, mDark);
    addCutoutOutline(cleaver);
    writePng('textures/item/manyullyn_cleaver.png', cleaver);

    const items = [
        'seared_brick',
        'grout_blend',
        'blank_wood_pattern',
        'gold_ingot_cast',
        'gold_pickaxe_cast',
        'cobalt_ingot',
        'ardite_ingot',
        'manyullyn_cleaver'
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
        [`block.${NS}.seared_bricks`]: 'Seared Bricks',
        [`block.${NS}.smeltery_controller`]: 'Smeltery Controller',
        [`block.${NS}.seared_drain`]: 'Seared Drain',
        [`block.${NS}.seared_faucet`]: 'Seared Faucet',
        [`block.${NS}.casting_table`]: 'Casting Table',
        [`block.${NS}.casting_basin`]: 'Casting Basin',
        [`block.${NS}.seared_fuel_tank`]: 'Seared Fuel Tank',
        [`block.${NS}.tool_forge`]: 'Tool Forge',
        [`item.${NS}.seared_brick`]: 'Seared Brick',
        [`item.${NS}.grout_blend`]: 'Grout Blend',
        [`item.${NS}.blank_wood_pattern`]: 'Blank Wood Pattern',
        [`item.${NS}.gold_ingot_cast`]: 'Gold Ingot Cast',
        [`item.${NS}.gold_pickaxe_cast`]: 'Gold Pickaxe Cast',
        [`item.${NS}.cobalt_ingot`]: 'Cobalt Ingot',
        [`item.${NS}.ardite_ingot`]: 'Ardite Ingot',
        [`item.${NS}.manyullyn_cleaver`]: 'Manyullyn Cleaver'
    });
}

generateBlockTextures();
generateBlockModelsAndStates();
generateItems();
generateLang();
console.log('Generated Forge Smeltery assets into', ASSETS_ROOT);
