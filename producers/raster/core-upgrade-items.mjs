// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 5 Core Texture Upgrade — Shard 4 ("core-upgrade-items", 180 item sprites).
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {
    DYE_PALETTE,
    makeCanvas,
    makeRng,
    mixRgb,
    shadeRgb
} from './pixel-canvas.mjs';
import {decodePNG, encodePNG} from './png.mjs';
import {loadConfig, repoRoot} from '../../scripts/config.mjs';
import {containedPath, sha256} from '../../scripts/asset-files.mjs';

const SHARD_FILE = 'work/wave-5-20261226/shard-4-items-spawneggs.json';
const RECEIPT_FILE = 'work/wave-5-20261226/result-shard-4.json';

function basenameOf(target) {
    const file = target.split('/').pop() || '';
    return file.replace(/\.png$/i, '');
}

function drawGrid(canvas, rows, palette, ox = 0, oy = 0) {
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === '.' || ch === ' ') continue;
            const col = palette[ch];
            if (!col) continue;
            if (col.length === 4) {
                canvas.put(ox + x, oy + y, [col[0], col[1], col[2]], col[3]);
            } else {
                canvas.put(ox + x, oy + y, col, 255);
            }
        }
    }
}

function addSpriteOutline(canvas, outlineRgb) {
    const {width, height} = canvas;
    const edges = [];
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (canvas.get(x, y)[3] !== 0) continue;
            if (
                canvas.get(x - 1, y)[3] > 0 ||
                canvas.get(x + 1, y)[3] > 0 ||
                canvas.get(x, y - 1)[3] > 0 ||
                canvas.get(x, y + 1)[3] > 0
            ) {
                edges.push([x, y]);
            }
        }
    }
    for (const [x, y] of edges) {
        canvas.put(x, y, outlineRgb, 255);
    }
}

// ---------------------------------------------------------------------------
// 1. 78 Mob Spawn Eggs ("spawn-egg-species-v2")
// ---------------------------------------------------------------------------
// Tall 12x14 ovoid silhouette (y=1..14, x=2..13) with crisp continuous rim
const SPAWN_EGG_MASK = [
    '................',
    '......OOOO......',
    '.....OIIIIO.....',
    '....OIIIIIIO....',
    '....OIIIIIIO....',
    '...OIIIIIIIIO...',
    '...OIIIIIIIIO...',
    '..OIIIIIIIIIIO..',
    '..OIIIIIIIIIIO..',
    '..OIIIIIIIIIIO..',
    '..OIIIIIIIIIIO..',
    '..OIIIIIIIIIIO..',
    '...OIIIIIIIIO...',
    '....OOIIIIOO....',
    '......OOOO......',
    '................'
];

const SPAWN_EGG_SPECIES = {
    allay: [[0, 186, 252], [176, 252, 255], 'swirl'],
    axolotl: [[250, 194, 218], [166, 44, 118], 'spots'],
    bat: [[76, 62, 48], [16, 14, 14], 'spots'],
    bee: [[238, 194, 48], [48, 34, 22], 'stripes'],
    blaze: [[246, 178, 18], [255, 248, 128], 'eyes'],
    breeze: [[174, 154, 212], [148, 228, 246], 'swirl'],
    camel: [[252, 196, 108], [202, 134, 62], 'spots'],
    cat: [[238, 200, 134], [148, 96, 56], 'stripes'],
    cave_spider: [[14, 66, 78], [168, 14, 18], 'eyes'],
    chicken: [[162, 162, 162], [220, 42, 42], 'crown'],
    cod: [[192, 164, 108], [224, 116, 74], 'belly'],
    cow: [[68, 54, 40], [164, 160, 154], 'spots'],
    creeper: [[14, 168, 14], [14, 14, 14], 'spots'],
    dolphin: [[36, 58, 78], [244, 244, 244], 'belly'],
    donkey: [[82, 68, 56], [134, 118, 104], 'belly'],
    drowned: [[142, 240, 212], [58, 114, 68], 'spots'],
    elder_guardian: [[204, 204, 186], [116, 118, 146], 'spots'],
    ender_dragon: [[28, 26, 32], [224, 120, 250], 'eyes'],
    enderman: [[22, 22, 26], [224, 120, 250], 'eyes'],
    endermite: [[24, 24, 30], [110, 110, 114], 'stripes'],
    evoker: [[148, 154, 156], [42, 40, 34], 'crown'],
    fox: [[214, 182, 154], [204, 106, 34], 'belly'],
    frog: [[208, 116, 68], [254, 198, 118], 'belly'],
    ghast: [[246, 246, 246], [186, 186, 186], 'eyes'],
    glow_squid: [[10, 86, 86], [126, 244, 188], 'swirl'],
    goat: [[164, 146, 122], [86, 70, 56], 'spots'],
    guardian: [[90, 130, 114], [240, 124, 52], 'spots'],
    hoglin: [[198, 110, 86], [96, 100, 104], 'spots'],
    horse: [[192, 92, 24], [238, 228, 220], 'spots'],
    husk: [[122, 112, 98], [230, 204, 146], 'spots'],
    iron_golem: [[218, 214, 210], [198, 48, 44], 'belly'],
    llama: [[192, 156, 124], [152, 94, 54], 'spots'],
    magma_cube: [[52, 8, 8], [252, 232, 24], 'stripes'],
    mooshroom: [[160, 16, 18], [220, 218, 212], 'crown'],
    mule: [[44, 20, 12], [96, 62, 36], 'spots'],
    ocelot: [[238, 222, 124], [142, 104, 54], 'spots'],
    panda: [[230, 230, 230], [28, 28, 34], 'belly'],
    parrot: [[14, 170, 14], [244, 28, 28], 'crown'],
    phantom: [[68, 82, 138], [136, 255, 16], 'eyes'],
    pig: [[240, 164, 162], [218, 104, 102], 'belly'],
    piglin: [[154, 94, 64], [248, 212, 142], 'belly'],
    piglin_brute: [[90, 42, 18], [248, 212, 142], 'belly'],
    pillager: [[82, 46, 54], [150, 156, 158], 'crown'],
    polar_bear: [[240, 240, 242], [148, 148, 150], 'spots'],
    pufferfish: [[246, 178, 14], [54, 194, 246], 'spots'],
    rabbit: [[154, 96, 64], [116, 70, 44], 'spots'],
    ravager: [[116, 116, 112], [90, 80, 74], 'spots'],
    salmon: [[160, 16, 18], [14, 132, 116], 'belly'],
    sheep: [[230, 230, 230], [255, 182, 182], 'spots'],
    shulker: [[148, 104, 148], [76, 38, 82], 'crown'],
    silverfish: [[110, 110, 110], [48, 48, 48], 'stripes'],
    skeleton: [[192, 192, 192], [74, 74, 74], 'spots'],
    skeleton_horse: [[104, 104, 78], [228, 228, 216], 'spots'],
    slime: [[82, 160, 62], [136, 206, 116], 'swirl'],
    sniffer: [[136, 32, 26], [88, 174, 104], 'crown'],
    snow_golem: [[236, 244, 248], [234, 128, 36], 'crown'],
    spider: [[52, 46, 40], [168, 14, 16], 'eyes'],
    squid: [[36, 60, 78], [112, 136, 152], 'spots'],
    stray: [[98, 118, 120], [222, 232, 234], 'stripes'],
    strider: [[156, 52, 54], [78, 76, 84], 'spots'],
    tadpole: [[108, 82, 52], [24, 22, 18], 'spots'],
    trader_llama: [[234, 162, 162], [48, 98, 148], 'stripes'],
    tropical_fish: [[238, 106, 28], [255, 248, 234], 'stripes'],
    turtle: [[232, 232, 232], [0, 176, 176], 'spots'],
    vex: [[122, 144, 164], [232, 238, 246], 'swirl'],
    villager: [[86, 60, 52], [190, 124, 114], 'crown'],
    vindicator: [[150, 156, 158], [38, 94, 98], 'crown'],
    wandering_trader: [[68, 98, 152], [234, 174, 54], 'crown'],
    warden: [[14, 70, 72], [58, 214, 220], 'eyes'],
    witch: [[56, 18, 24], [82, 160, 62], 'crown'],
    wither: [[28, 28, 34], [116, 134, 146], 'eyes'],
    wither_skeleton: [[22, 22, 26], [76, 78, 84], 'spots'],
    wolf: [[214, 212, 212], [206, 174, 162], 'belly'],
    zoglin: [[198, 110, 86], [190, 216, 98], 'spots'],
    zombie: [[24, 162, 162], [122, 150, 98], 'spots'],
    zombie_horse: [[50, 82, 38], [152, 194, 134], 'spots'],
    zombie_villager: [[86, 60, 52], [122, 150, 98], 'crown'],
    zombified_piglin: [[234, 148, 146], [76, 114, 56], 'spots']
};

function isEggSpotPixel(patternKind, x, y, rng) {
    if (patternKind === 'stripes') {
        return y === 5 || y === 6 || y === 9 || y === 10;
    }
    if (patternKind === 'crown') {
        return y <= 5 || (y === 6 && (x % 2 === 0)) || (y >= 9 && y <= 11 && (x === 4 || x === 10));
    }
    if (patternKind === 'eyes') {
        if ((y === 5 || y === 6) && (x === 5 || x === 6 || x === 9 || x === 10)) return true;
        return y >= 9 && y <= 11 && ((x === 4 && y === 10) || (x === 10 && y === 9) || (x === 7 && y === 11));
    }
    if (patternKind === 'belly') {
        const dx = (x - 7.5) / 3.4;
        const dy = (y - 9.8) / 2.6;
        return dx * dx + dy * dy <= 1.0 || (y === 4 && (x === 6 || x === 9));
    }
    if (patternKind === 'swirl') {
        return ((x + y) % 5 === 0) || ((x - y + 16) % 6 === 1 && y >= 5 && y <= 11);
    }
    // Classic asymmetric spawn egg spots
    const clusters = [
        [5, 4], [6, 4], [5, 5],
        [9, 5], [10, 5], [10, 6],
        [4, 8], [5, 8], [4, 9],
        [8, 9], [9, 9], [8, 10],
        [10, 11], [11, 11],
        [6, 12], [7, 12]
    ];
    for (const [cx, cy] of clusters) {
        if (x === cx && y === cy) return true;
    }
    return rng() < 0.04;
}

function renderSpawnEgg(name) {
    const mob = name.replace(/_spawn_egg$/, '');
    const spec = SPAWN_EGG_SPECIES[mob];
    if (!spec) throw new Error(`Missing spawn egg species entry for '${mob}'`);
    const [shellRgb, accentRgb, patternKind] = spec;
    const rng = makeRng(name);
    const c = makeCanvas(16, 16);

    const lum = 0.2126 * shellRgb[0] + 0.7152 * shellRgb[1] + 0.0722 * shellRgb[2];
    const outlineRgb = lum < 55
        ? [10, 10, 14]
        : [Math.max(16, shellRgb[0] - 88), Math.max(16, shellRgb[1] - 88), Math.max(16, shellRgb[2] - 88)];

    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const ch = SPAWN_EGG_MASK[y][x];
            if (ch === '.') continue;
            if (ch === 'O') {
                c.put(x, y, outlineRgb, 255);
                continue;
            }
            const nx = (x - 7.5) / 5.5;
            const ny = (y - 7.8) / 6.5;
            const light = -0.58 * nx - 0.68 * ny;
            const isSpot = isEggSpotPixel(patternKind, x, y, rng);
            const base = isSpot ? accentRgb : shellRgb;
            let col;
            if (light > 0.42) {
                col = mixRgb(base, [255, 255, 255], Math.min(0.42, (light - 0.3) * 0.55));
            } else if (light < -0.25) {
                col = shadeRgb(base, Math.round(light * 48));
            } else {
                col = base;
            }
            c.put(x, y, col, 255);
        }
    }
    // Crisp top-left specular highlight pip
    c.put(5, 4, mixRgb(shellRgb, [255, 255, 255], 0.62), 255);
    c.put(6, 4, mixRgb(shellRgb, [255, 255, 255], 0.48), 255);
    return encodePNG(16, 16, c.data);
}

// ---------------------------------------------------------------------------
// 2. 30 Tiered Tools ("tiered-tool-sprite-v2")
// ---------------------------------------------------------------------------
const TOOL_TIERS = {
    wooden: {H: [186, 140, 84], M: [142, 98, 52], S: [96, 64, 30], O: [46, 28, 14]},
    stone: {H: [176, 180, 186], M: [128, 132, 138], S: [84, 88, 94], O: [40, 42, 46]},
    iron: {H: [246, 248, 252], M: [198, 204, 212], S: [132, 138, 148], O: [52, 56, 64]},
    golden: {H: [255, 242, 128], M: [242, 196, 48], S: [184, 128, 22], O: [82, 52, 12]},
    diamond: {H: [172, 252, 248], M: [66, 222, 214], S: [28, 156, 152], O: [14, 68, 72]},
    netherite: {H: [118, 108, 118], M: [74, 68, 76], S: [44, 40, 48], O: [18, 16, 20]}
};

const HANDLE_COLORS = {
    h: [152, 104, 58],
    w: [114, 74, 38],
    d: [58, 36, 18]
};

const TOOL_GRIDS = {
    pickaxe: [
        '................',
        '.....OOOOOO.....',
        '...OOHMMMMMOO...',
        '..OHMSSSSSSMMO..',
        '..OO......OHMMO.',
        '..........OMSMO.',
        '.........dwhSMO.',
        '........dwhOSMO.',
        '.......dwhO.OMSO',
        '......dwhO...OO.',
        '.....dwhO.......',
        '....dwhO........',
        '...dwhO.........',
        '..dwhO..........',
        '..ddO...........',
        '................'
    ],
    axe: [
        '................',
        '.......OOOO.....',
        '.....OOHMMMO....',
        '....OHMMMMMMO...',
        '....OHMMMMMSO...',
        '....OHMMMSSMO...',
        '.....OSSOdwMO...',
        '........dwhO....',
        '.......dwhO.....',
        '......dwhO......',
        '.....dwhO.......',
        '....dwhO........',
        '...dwhO.........',
        '..dwhO..........',
        '..ddO...........',
        '................'
    ],
    shovel: [
        '................',
        '..........OOOO..',
        '.........OHMMMO.',
        '........OHMMMMMO',
        '........OMMMMMMO',
        '........OMMSSMO.',
        '.......dwhMMOO..',
        '......dwhO.O....',
        '.....dwhO.......',
        '....dwhO........',
        '...dwhO.........',
        '..dwhO..........',
        '.dwhO...........',
        '.ddO............',
        '................',
        '................'
    ],
    hoe: [
        '................',
        '.....OOOOOOO....',
        '....OHMMMMMMO...',
        '...OHMMSSSSSMO..',
        '...OSSO....OMO..',
        '..........dwhO..',
        '.........dwhO...',
        '........dwhO....',
        '.......dwhO.....',
        '......dwhO......',
        '.....dwhO.......',
        '....dwhO........',
        '...dwhO.........',
        '..dwhO..........',
        '..ddO...........',
        '................'
    ],
    sword: [
        '................',
        '............OOO.',
        '...........OHMMO',
        '..........OHMMMO',
        '.........OHMMMO.',
        '........OHMMMO..',
        '.......OHMMMO...',
        '..OO..OHMMMO....',
        '..OMMOHMMMO.....',
        '...OMMMMSO......',
        '...dOMMSO.......',
        '..dwhOMO........',
        '.dwhO.OO........',
        '.dMO............',
        '.OO.............',
        '................'
    ]
};

function renderTool(name) {
    const idx = name.indexOf('_');
    const tier = name.slice(0, idx);
    const kind = name.slice(idx + 1);
    const tierPal = TOOL_TIERS[tier];
    const grid = TOOL_GRIDS[kind];
    if (!tierPal || !grid) throw new Error(`Unknown tool '${name}'`);
    const c = makeCanvas(16, 16);
    drawGrid(c, grid, {...tierPal, ...HANDLE_COLORS});
    return encodePNG(16, 16, c.data);
}

// ---------------------------------------------------------------------------
// 3. Wood Signs ("wood-sign-sprite-v2")
// ---------------------------------------------------------------------------
const WOOD_PALETTES = {
    oak: {H: [194, 154, 96], M: [162, 124, 72], S: [118, 86, 46], O: [58, 40, 18]},
    spruce: {H: [138, 102, 62], M: [108, 76, 42], S: [76, 52, 26], O: [38, 24, 12]},
    birch: {H: [226, 212, 166], M: [196, 180, 134], S: [152, 138, 98], O: [78, 68, 46]},
    jungle: {H: [188, 138, 102], M: [156, 108, 74], S: [116, 76, 48], O: [56, 34, 20]},
    acacia: {H: [192, 106, 62], M: [164, 84, 44], S: [118, 56, 28], O: [58, 26, 12]},
    dark_oak: {H: [92, 62, 34], M: [68, 44, 22], S: [48, 30, 14], O: [24, 14, 6]},
    mangrove: {H: [148, 66, 60], M: [118, 48, 44], S: [84, 32, 30], O: [42, 14, 14]},
    crimson: {H: [142, 62, 92], M: [106, 42, 68], S: [76, 28, 48], O: [38, 12, 24]},
    warped: {H: [54, 152, 146], M: [36, 118, 114], S: [24, 82, 80], O: [12, 42, 42]}
};

const SIGN_GRID = [
    '................',
    '..OOOOOOOOOOOO..',
    '.OHHHHHHHHHHHHO.',
    '.OMMMMSMMMMSMMO.',
    '.OHMMMMMMMMMMHO.',
    '.OSSSSMSSSSMSSO.',
    '.OMMMMMMMMMMMMO.',
    '.OHMMMMMSMMMMHO.',
    '.OSSSSSSSSSSSSO.',
    '..OOOOOOOOOOOO..',
    '......OMMO......',
    '......OMSO......',
    '......OMSO......',
    '......OMSO......',
    '......OSSO......',
    '.......OO.......'
];

function renderSign(name) {
    const wood = name.replace(/_sign$/, '');
    const pal = WOOD_PALETTES[wood];
    if (!pal) throw new Error(`Unknown sign wood '${wood}'`);
    const c = makeCanvas(16, 16);
    drawGrid(c, SIGN_GRID, pal);
    return encodePNG(16, 16, c.data);
}

// ---------------------------------------------------------------------------
// 4. Isometric Block/Slab/Stair Icons ("isometric-block-item-v2")
// ---------------------------------------------------------------------------
const ISO_BLOCK_PALETTES = {
    stone: {T: [142, 146, 150], L: [116, 120, 124], R: [88, 92, 96], D: [68, 72, 76], O: [34, 36, 40]},
    bedrock: {T: [98, 98, 102], L: [68, 68, 72], R: [46, 46, 50], D: [26, 26, 30], O: [16, 16, 18]},
    netherrack: {T: [126, 56, 56], L: [104, 42, 42], R: [78, 30, 30], D: [54, 18, 18], O: [32, 10, 10]},
    coarse_dirt: {T: [138, 96, 62], L: [114, 78, 48], R: [88, 58, 36], D: [64, 42, 24], O: [36, 22, 12]},
    crimson_nylium: {T: [168, 42, 46], L: [118, 44, 44], R: [86, 30, 30], D: [134, 28, 34], O: [42, 12, 14]},
    warped_nylium: {T: [36, 158, 142], L: [108, 42, 44], R: [78, 28, 30], D: [24, 114, 104], O: [22, 34, 36]},
    farmland: {T: [102, 64, 34], L: [116, 78, 46], R: [88, 58, 34], D: [66, 42, 22], O: [36, 22, 12]},
    oak_slab: {T: [192, 152, 94], L: [162, 124, 72], R: [126, 94, 52], D: [96, 68, 36], O: [52, 36, 18]},
    note_block: {T: [148, 104, 62], L: [122, 82, 46], R: [92, 60, 32], D: [48, 28, 16], O: [34, 20, 10]},
    stone_brick_stairs: {T: [146, 150, 154], L: [118, 122, 126], R: [88, 92, 96], D: [68, 72, 76], O: [34, 36, 40]}
};

const ISO_CUBE_GRID = [
    '................',
    '......OOOO......',
    '....OOTTTTOO....',
    '..OOTTTTTTTTOO..',
    '.OTTTTTTTTTTTTO.',
    '.OLLTTTTTTTTDRO.',
    '.OLLLDTTTDRRRRO.',
    '.OLLLLLTDRRRRRO.',
    '.OLLDLLLDRDRRRO.',
    '.OLLLLLLDRRRRRO.',
    '.OLLLLLLDRDRRRO.',
    '..OOLLLLDRRROO..',
    '....OOLLDRROO...',
    '......OOOO......',
    '................',
    '................'
];

const ISO_NYLIUM_GRID = [
    '................',
    '......OOOO......',
    '....OOTTTTOO....',
    '..OOTTTTTTTTOO..',
    '.OTTTTTTTTTTTTO.',
    '.ODDDTTTTTTDDDO.',
    '.OLLDDTTTDDDDRO.',
    '.OLLLLLTDRRRRRO.',
    '.OLLDLLLDRDRRRO.',
    '.OLLLLLLDRRRRRO.',
    '.OLLLLLLDRDRRRO.',
    '..OOLLLLDRRROO..',
    '....OOLLDRROO...',
    '......OOOO......',
    '................',
    '................'
];

const ISO_SLAB_GRID = [
    '................',
    '................',
    '................',
    '................',
    '......OOOO......',
    '....OOTTTTOO....',
    '..OOTTTTTTTTOO..',
    '.OTTTTTTTTTTTTO.',
    '.OLLTTTTTTTTDRO.',
    '.OLLLLTTTTDRRRO.',
    '..OOLLLLDRRROO..',
    '....OOLLDRROO...',
    '......OOOO......',
    '................',
    '................',
    '................'
];

const ISO_STAIRS_GRID = [
    '................',
    '.......OOO......',
    '.....OOTTTTOO...',
    '....OTTTTTTTTO..',
    '....OLLTTTTDRO..',
    '...OOLLLTTDRRRO.',
    '..OOTTTTLDRRRRO.',
    '.OTTTTTTLDRDRRO.',
    '.OLLTTTTLDRRRRO.',
    '.OLLDLLLLDRRRRO.',
    '..OOLLLLDRRROO..',
    '....OOLLDRROO...',
    '......OOOO......',
    '................',
    '................',
    '................'
];

const ISO_NOTE_BLOCK_GRID = [
    '................',
    '......OOOO......',
    '....OOTTTTOO....',
    '..OOTTDTTTDDTO..',
    '.OTTTTDDTTTTTTO.',
    '.OLLTTTTTTTTDRO.',
    '.OLLLDTTTDRRRRO.',
    '.OLLLLDTDRRRRRO.',
    '.OLLLLLLDRDRRRO.',
    '.OLLLLDLDRRRRRO.',
    '.OLLLLDLDRDRRRO.',
    '..OOLLLLDRRROO..',
    '....OOLLDRROO...',
    '......OOOO......',
    '................',
    '................'
];

function renderIsometricBlock(name) {
    const pal = ISO_BLOCK_PALETTES[name];
    let grid = ISO_CUBE_GRID;
    if (name === 'oak_slab') grid = ISO_SLAB_GRID;
    else if (name === 'stone_brick_stairs') grid = ISO_STAIRS_GRID;
    else if (name === 'note_block') grid = ISO_NOTE_BLOCK_GRID;
    else if (name === 'crimson_nylium' || name === 'warped_nylium') grid = ISO_NYLIUM_GRID;
    const c = makeCanvas(16, 16);
    drawGrid(c, grid, pal);
    return encodePNG(16, 16, c.data);
}

// ---------------------------------------------------------------------------
// 5. Gems, Shards, Flora, Seeds, Dusts, Rods, Minerals, Ingots, Nuggets
// ---------------------------------------------------------------------------
const BESPOKE_GRIDS = {
    // --- Gems & Crystals ---
    diamond: {
        grid: [
            '................',
            '................',
            '.....OOOOOO.....',
            '...OOHHCCCCOO...',
            '..OHHHCCCCCCSO..',
            '..OHHCCCCCCSSO..',
            '..OCCWCCCCCCSO..',
            '..OCCCCCCCCSSO..',
            '..OCCSSSSSSSSO..',
            '...OSSSSSSSSO...',
            '....OSSSSSSO....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [18, 72, 82],
            H: [186, 255, 252],
            W: [242, 255, 255],
            C: [68, 224, 218],
            S: [32, 162, 164]
        }
    },
    emerald: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '....OHGGGGGO....',
            '...OHGHHHHGSO...',
            '...OGHGGGGSSO...',
            '...OGGWWWWGSO...',
            '...OGGWWWWGSO...',
            '...OGGGGGGGSO...',
            '...OGGSSSSGSO...',
            '...OSSSSSSSSO...',
            '....OSSSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [12, 68, 28],
            H: [132, 246, 148],
            W: [186, 255, 198],
            G: [38, 198, 78],
            S: [20, 128, 48]
        }
    },
    amethyst_shard: {
        grid: [
            '................',
            '...........OOO..',
            '..........OHPPO.',
            '.........OHPPPO.',
            '........OHPPPPO.',
            '....OO..OPPPPSO.',
            '...OHPO.OPPPPO..',
            '...OPPPOOPPPSO..',
            '..OOHPPPPPPPO...',
            '..OHPPPPPPPO....',
            '..OPPPPPPSO.....',
            '..OPPPPPPO......',
            '..OSSSSSO.......',
            '...OOOOO........',
            '................',
            '................'
        ],
        palette: {
            O: [48, 22, 74],
            H: [224, 178, 255],
            P: [172, 98, 232],
            S: [112, 54, 168]
        }
    },
    small_amethyst_bud: {
        grid: [
            '................',
            '................',
            '................',
            '................',
            '................',
            '......OOO.......',
            '.....OHPPO......',
            '.....OPPSO......',
            '....OHPPPSO.....',
            '....OPPPPSO.....',
            '...OODDDDDOO....',
            '..ODDDDDDDDDO...',
            '...OOOOOOOOO....',
            '................',
            '................',
            '................'
        ],
        palette: {O: [48, 22, 74], H: [224, 178, 255], P: [172, 98, 232], S: [112, 54, 168], D: [74, 58, 92]}
    },
    medium_amethyst_bud: {
        grid: [
            '................',
            '................',
            '................',
            '.......OOO......',
            '......OHPPO.....',
            '......OPPPO.....',
            '..OO..OPPSO.....',
            '.OHPOOHPPPSO....',
            '.OPPPOOPPPPO....',
            '.OPPSOOPPPSO....',
            '..ODDDDDDDDO....',
            '.ODDDDDDDDDDO...',
            '..OOOOOOOOOO....',
            '................',
            '................',
            '................'
        ],
        palette: {O: [48, 22, 74], H: [224, 178, 255], P: [172, 98, 232], S: [112, 54, 168], D: [74, 58, 92]}
    },
    large_amethyst_bud: {
        grid: [
            '................',
            '.......OOO......',
            '......OHPPO.....',
            '......OPPPO.....',
            '...OO.OPPPO.OO..',
            '..OHPOOPPPOOHPO.',
            '..OPPOOPPPOOPPO.',
            '..OPPSOPPPOOPSO.',
            '..ODDDDDDDDDDDO.',
            '.ODDDDDDDDDDDDDO',
            '..OOOOOOOOOOOOO.',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [48, 22, 74], H: [224, 178, 255], P: [172, 98, 232], S: [112, 54, 168], D: [74, 58, 92]}
    },
    amethyst_cluster: {
        grid: [
            '................',
            '.......OOO......',
            '......OHPPO.....',
            '..OO..OPPPO..OO.',
            '.OHPO.OPPPO.OHPO',
            '.OPPOOHPPPO.OPPO',
            '.OPPSOPPPPSOOHPO',
            '..OPPOPPPPOOOPPO',
            '..OPPSOPPPOOPPSO',
            '..ODDDDDDDDDDDDO',
            '.ODDDDDDDDDDDDDO',
            '.ODDDDDDDDDDDDDO',
            '..OOOOOOOOOOOOO.',
            '................',
            '................',
            '................'
        ],
        palette: {O: [48, 22, 74], H: [224, 178, 255], P: [172, 98, 232], S: [112, 54, 168], D: [74, 58, 92]}
    },
    echo_shard: {
        grid: [
            '................',
            '...........OOO..',
            '..........OHCCO.',
            '.........OHCCDO.',
            '........ODCCDO..',
            '.......ODHCCD...',
            '......ODCCDD....',
            '.....ODCCCD.....',
            '....ODCCCD......',
            '...ODCCDD.......',
            '..ODCCDD........',
            '..ODDDD.........',
            '...OOO..........',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [12, 16, 22],
            D: [24, 38, 48],
            C: [48, 186, 198],
            H: [132, 248, 252]
        }
    },
    prismarine_shard: {
        grid: [
            '................',
            '.......OO.......',
            '......OHCO......',
            '.....OHCCCO.....',
            '....OHCCCCO.....',
            '....OCCCCCCO....',
            '...OCCCCCCSO....',
            '...OHCCCCSSO....',
            '..OCCCCCCSSO....',
            '..OCCCSSSSSO....',
            '...OCSSSSO......',
            '....OOOOO.......',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [22, 58, 56],
            H: [162, 234, 212],
            C: [98, 182, 164],
            S: [56, 118, 108]
        }
    },
    prismarine_crystals: {
        grid: [
            '................',
            '......OO........',
            '.....OHCO...OO..',
            '....OHCCCO.OHCO.',
            '....OCCCCO.OCCO.',
            '..OO.OSSO..OSSO.',
            '.OHCO....OO.....',
            '.OCCO...OHCO....',
            '.OSSO..OHCCCO...',
            '..OO...OCCCCO...',
            '.......OSSSSO...',
            '........OOOO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [42, 86, 84],
            H: [228, 255, 246],
            C: [164, 236, 218],
            S: [98, 184, 172]
        }
    },
    quartz: {
        grid: [
            '................',
            '.......OOO......',
            '......OHWWO.....',
            '.....OHWWWWO....',
            '....OWWWWWWO....',
            '...OOWWWWSSOO...',
            '..OHWWOSSSSWWO..',
            '..OWWWOWWWWWWO..',
            '..OWSSOWWSSSSO..',
            '...OSSOSSSSSO...',
            '....OSSSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [108, 96, 88],
            H: [255, 252, 248],
            W: [236, 226, 214],
            S: [188, 174, 162]
        }
    },
    lapis_lazuli: {
        grid: [
            '................',
            '................',
            '.....OOOOO......',
            '...OOHBBBBOO....',
            '..OHBBBBBBBBO...',
            '.OHBBBBHBBBBSO..',
            '.OBBBBBBBBBBSO..',
            '.OBBHHBBBBBBSSO.',
            '.OBBBBBBBBBSSSO.',
            '..OBBBBBSSSSSO..',
            '...OSSSSSSSSO...',
            '....OOOOOOOO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [14, 28, 86],
            H: [86, 146, 248],
            B: [34, 72, 184],
            S: [22, 46, 134]
        }
    },
    flint: {
        grid: [
            '................',
            '.......OO.......',
            '......OHFO......',
            '.....OHFFFO.....',
            '....OHFFFFO.....',
            '....OFFFFFFO....',
            '...OHFFFFFSO....',
            '...OFFFFFFSO....',
            '..OFFFFFFFSSO...',
            '..OFFFFSSSSSO...',
            '...OFSSSSSSO....',
            '....OOOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [18, 20, 24],
            H: [118, 124, 136],
            F: [64, 68, 76],
            S: [38, 40, 46]
        }
    },
    clay_ball: {
        grid: [
            '................',
            '................',
            '.....OOOOOO.....',
            '...OOHCCCCOO....',
            '..OHCCCCCCCCO...',
            '..OHHHCCCCCCSO..',
            '.OCCCCCCCCCCSSO.',
            '.OCCCCCCCCCCSSO.',
            '.OCCCCCCCCSSSO..',
            '..OCCCCCCSSSO...',
            '...OOSSSSSOO....',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [64, 70, 82],
            H: [192, 202, 218],
            C: [152, 162, 180],
            S: [112, 120, 136]
        }
    },
    nether_star: {
        grid: [
            '................',
            '.......OO.......',
            '......OHHO......',
            '......OHHO......',
            '....OOHWWHOO....',
            '..OOHWWWWWWHOO..',
            '.OHHWWWWWWWWHHO.',
            '.OHWWWWCCWWWWHHO',
            '.OHHWWWWWWWWHHO.',
            '..OOHWWWWWWHOO..',
            '....OOHWWHOO....',
            '......OHHO......',
            '......OHHO......',
            '.......OO.......',
            '................',
            '................'
        ],
        palette: {
            O: [138, 128, 168],
            H: [244, 232, 255],
            W: [255, 252, 232],
            C: [255, 242, 148]
        }
    },
    // --- Flora & Fungi ---
    allium: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '...OOHPPPPPOO...',
            '..OHPPHPPPPHPO..',
            '..OPPPPPPPPPSO..',
            '..OPPHPPPPSPSO..',
            '...OOPPPPPSOO...',
            '.....OOOOOO.....',
            '.......OG.......',
            '.......OG.......',
            '......OGG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OO.......',
            '................'
        ],
        palette: {
            O: [72, 26, 98],
            H: [236, 178, 255],
            P: [188, 96, 224],
            S: [134, 58, 172],
            G: [72, 146, 46]
        }
    },
    azure_bluet: {
        grid: [
            '................',
            '....OO....OO....',
            '...OWWO..OWWO...',
            '..OWYYWOOOWYYWO.',
            '...OWWO..OWWO...',
            '....OO.OO.OO....',
            '......OWWO......',
            '.....OWYYWO.....',
            '......OWWO......',
            '.......OG.......',
            '......OGGO......',
            '.......OG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OO.......',
            '................'
        ],
        palette: {
            O: [54, 88, 42],
            W: [244, 248, 255],
            Y: [246, 206, 58],
            G: [76, 152, 48]
        }
    },
    blue_orchid: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '...OOBBBBBBOO...',
            '..OBBWWBBBBBSO..',
            '..OBBBBBBBBBSO..',
            '...OOBBWWBBOO...',
            '.....OOBBOO.....',
            '...OOBBBBBOO....',
            '..OBBBBBBSO.....',
            '...OOBBBOO......',
            '.......OG.......',
            '......OGGO......',
            '.......OG.......',
            '.......OG.......',
            '.......OO.......',
            '................'
        ],
        palette: {
            O: [22, 68, 98],
            B: [56, 186, 242],
            W: [222, 248, 255],
            S: [34, 126, 184],
            G: [72, 148, 48]
        }
    },
    dandelion: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '...OOHYYYYYOO...',
            '..OHYYYYYYYYYO..',
            '..OYYYGYYYYYYO..',
            '..OYYYYYYYYSSO..',
            '...OOYYYYYSOO...',
            '.....OOOOOO.....',
            '.......OG.......',
            '......OGGO......',
            '.......OG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OO.......',
            '................'
        ],
        palette: {
            O: [108, 82, 14],
            H: [255, 246, 134],
            Y: [246, 212, 44],
            S: [198, 154, 22],
            G: [74, 152, 48]
        }
    },
    poppy: {
        grid: [
            '................',
            '....OOOOOOOO....',
            '..OOHRRRRRRROO..',
            '..ORRRRRRRRRRSO.',
            '..ORRRRDDDRRRSO.',
            '..ORRRRDDDRRRSO.',
            '...ORRRRRRRRSO..',
            '....OORRRROO....',
            '.......OG.......',
            '......OGGO......',
            '.......OG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OG.......',
            '.......OO.......',
            '................'
        ],
        palette: {
            O: [68, 16, 16],
            H: [248, 84, 72],
            R: [212, 34, 34],
            D: [34, 28, 28],
            S: [148, 22, 22],
            G: [74, 152, 48]
        }
    },
    lily_of_the_valley: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '....OGGGGGGO....',
            '...OG.OOWWO.O...',
            '...OG.OWWWO.....',
            '...OG..OOO......',
            '..OGGO.OOWWO....',
            '.OGGGO.OWWWO....',
            '.OGGGO..OOO.....',
            '..OGGO..........',
            '...OGGO.........',
            '....OGG.........',
            '.....OG.........',
            '.....OG.........',
            '.....OO.........',
            '................'
        ],
        palette: {
            O: [38, 86, 32],
            G: [78, 162, 54],
            W: [248, 250, 255]
        }
    },
    lily_pad: {
        grid: [
            '................',
            '................',
            '................',
            '.....OOOOOO.....',
            '...OOHGGGGGOO...',
            '..OHGGGGGGGGGO..',
            '.OHGGGGGGGGGGSO.',
            '.OGGGGGGGGG....O',
            '.OGGGGGG........',
            '.OGGGGGGGGGGGSO.',
            '..OGGGGGGGGGSO..',
            '...OOGGGGGSOO...',
            '.....OOOOOO.....',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [22, 58, 22],
            H: [104, 186, 68],
            G: [66, 134, 44],
            S: [42, 92, 28]
        }
    },
    brown_mushroom: {
        grid: [
            '................',
            '................',
            '....OOOOOOOO....',
            '..OOHBBBBBBBOO..',
            '.OHBBBBBBBBBBBO.',
            '.OBBBBBBBBBBBBS.',
            '.OBBBBBBBBBBBBS.',
            '..OSSSSSSSSSSO..',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................'
        ],
        palette: {
            O: [54, 34, 22],
            H: [184, 134, 92],
            B: [148, 102, 64],
            S: [108, 72, 44],
            W: [218, 204, 186]
        }
    },
    red_mushroom: {
        grid: [
            '................',
            '................',
            '....OOOOOOOO....',
            '..OORRWWRRRWOO..',
            '.ORRRRWWRRRRWRO.',
            '.ORWWRRRRRRRRRO.',
            '.ORWWRRRWWRRRSO.',
            '..OSSSSSSSSSSO..',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................'
        ],
        palette: {
            O: [64, 16, 16],
            R: [204, 38, 38],
            S: [146, 24, 24],
            W: [238, 232, 224]
        }
    },
    crimson_fungus: {
        grid: [
            '................',
            '................',
            '....OOOOOOOO....',
            '..OORROORRRROO..',
            '.ORROORRRROORRO.',
            '.ORRRRRRRRRRRSO.',
            '.ORRYYRRRYYRRSO.',
            '..OSSSSSSSSSSO..',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................'
        ],
        palette: {
            O: [52, 12, 18],
            R: [168, 34, 46],
            Y: [234, 148, 62],
            S: [118, 22, 32],
            W: [204, 184, 164]
        }
    },
    warped_fungus: {
        grid: [
            '................',
            '................',
            '....OOOOOOOO....',
            '..OOCCOOCCCCOO..',
            '.OCCOOCGGCCOOCO.',
            '.OCCCCCCCCCCCSO.',
            '.OCCGGCCCCGGCSO.',
            '..OSSSSSSSSSSO..',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OWWWWO.....',
            '.....OSSSSO.....',
            '......OOOO......',
            '................',
            '................'
        ],
        palette: {
            O: [14, 52, 52],
            C: [34, 168, 162],
            G: [236, 138, 42],
            S: [22, 118, 114],
            W: [202, 186, 158]
        }
    },
    short_grass: {
        grid: [
            '................',
            '................',
            '................',
            '....OO....OO....',
            '...OHGO..OHGO...',
            '..OOOGGO.OGGOOO.',
            '.OHGOGGOOHGOGHO.',
            '..OGOGGOOGGOOG..',
            '..OGOGSOOGGOOG..',
            '..OGOGSOOGSOOG..',
            '..OSSOSSOOSSOO..',
            '...OOOOOOOOOO...',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [28, 64, 22],
            H: [132, 206, 74],
            G: [86, 158, 48],
            S: [56, 112, 32]
        }
    },
    tall_grass: {
        grid: [
            '................',
            '......OO....OO..',
            '..OO.OHGO..OHGO.',
            '.OHGOOGGO..OGGO.',
            '..OGGOGGO.OHGGO.',
            '..OGGOGGSOOGGO..',
            '..OGGOGGSOOGGO..',
            '..OGGOGGO.OGGO..',
            '.OHGGOGGOOHGGO..',
            '..OGGOGGSOOGGO..',
            '..OGGOGGSOOGSO..',
            '..OGGOGGO.OGSO..',
            '..OSSOSSO.OSSO..',
            '...OOOOOOOOOO...',
            '................',
            '................'
        ],
        palette: {
            O: [28, 64, 22],
            H: [132, 206, 74],
            G: [86, 158, 48],
            S: [56, 112, 32]
        }
    },
    nether_sprouts: {
        grid: [
            '................',
            '................',
            '....OO....OO....',
            '...OHCO..OHCO...',
            '..OOCGO..OCCOOO.',
            '.OHCOCGOOHCOCGO.',
            '..OCOCGOOCOCGO..',
            '..OCOCSOOCOCSO..',
            '...OCSSOOCSSOO..',
            '....OOOOOOOOO...',
            '................',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [12, 48, 48],
            H: [116, 236, 222],
            C: [38, 178, 168],
            G: [26, 134, 128],
            S: [18, 92, 90]
        }
    },
    warped_roots: {
        grid: [
            '................',
            '................',
            '..OO........OO..',
            '.OHCO..OO..OHCO.',
            '..OCCOOHCOOCCO..',
            '...OCCOCCOOCCO..',
            '..OOCSSCCSSCOO..',
            '.OHCOCCCCCCOHCO.',
            '..OCOCCSSCCOCO..',
            '...OCCCCCCCCO...',
            '....OSSSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [12, 48, 48],
            H: [116, 236, 222],
            C: [38, 178, 168],
            S: [22, 114, 110]
        }
    },
    // --- Seeds ---
    wheat_seeds: {
        grid: [
            '................',
            '................',
            '......OOO.......',
            '.....OHGGO......',
            '.....OGGSO......',
            '......OOO..OOO..',
            '..OOO.....OHGGO.',
            '.OHGGO....OGGSO.',
            '.OGGSO.....OOO..',
            '..OOO..OOO......',
            '......OHGGO.....',
            '......OGGSO.....',
            '.......OOO......',
            '................',
            '................',
            '................'
        ],
        palette: {O: [48, 68, 22], H: [176, 212, 94], G: [132, 174, 62], S: [92, 126, 42]}
    },
    pumpkin_seeds: {
        grid: [
            '................',
            '................',
            '.....OOO........',
            '....OHCCO.......',
            '....OCCSO..OOO..',
            '.....OOO..OHCCO.',
            '..OOO.....OCCSO.',
            '.OHCCO.....OOO..',
            '.OCCSO..OOO.....',
            '..OOO..OHCCO....',
            '.......OCCSO....',
            '........OOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [112, 98, 68], H: [248, 236, 198], C: [222, 206, 164], S: [176, 158, 122]}
    },
    melon_seeds: {
        grid: [
            '................',
            '................',
            '.....OOO........',
            '....OHBBO.......',
            '....OBBSO..OOO..',
            '.....OOO..OHBBO.',
            '..OOO.....OBBSO.',
            '.OHBBO.....OOO..',
            '.OBBSO..OOO.....',
            '..OOO..OHBBO....',
            '.......OBBSO....',
            '........OOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [28, 22, 18], H: [98, 84, 72], B: [68, 56, 48], S: [44, 36, 32]}
    },
    beetroot_seeds: {
        grid: [
            '................',
            '................',
            '.....OOOO.......',
            '....OHRRRO......',
            '....ORRRSO.OOO..',
            '.....OOOO.OHRRO.',
            '..OOO.....ORRSO.',
            '.OHRRO.....OOO..',
            '.ORRSO..OOOO....',
            '..OOO..OHRRRO...',
            '.......ORRRSO...',
            '........OOOO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [68, 38, 28], H: [176, 124, 96], R: [142, 88, 64], S: [104, 62, 44]}
    },
    torchflower_seeds: {
        grid: [
            '................',
            '................',
            '......OOO.......',
            '.....OYYBO......',
            '.....OBBSO......',
            '......OOO..OOO..',
            '..OOO.....OYYBO.',
            '.OYYBO....OBBSO.',
            '.OBBSO.....OOO..',
            '..OOO..OOO......',
            '......OYYBO.....',
            '......OBBSO.....',
            '.......OOO......',
            '................',
            '................',
            '................'
        ],
        palette: {O: [64, 36, 18], Y: [246, 168, 42], B: [146, 86, 42], S: [98, 56, 26]}
    },
    pitcher_pod: {
        grid: [
            '................',
            '......OOO.......',
            '.....OHCCO......',
            '....OHCCCSO.....',
            '....OCCCGGO.....',
            '...OCCCGGGSO....',
            '...OCCGGGGSO....',
            '...OGGGGGGSO....',
            '....OGGGGSO.....',
            '....OGGGSO......',
            '.....OSSO.......',
            '......OO........',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {
            O: [24, 52, 58],
            H: [118, 224, 228],
            C: [54, 174, 186],
            G: [116, 158, 54],
            S: [68, 104, 36]
        }
    },
    // --- Dusts ---
    redstone: {
        grid: [
            '................',
            '................',
            '................',
            '.......OO.......',
            '......OHRO......',
            '....OORRRROO....',
            '...OHRRRRRRRO...',
            '..OHRRRRHRRRSO..',
            '..ORRRRRRRRRSO..',
            '..OSSSSRRSSSSO..',
            '...OOSSSSSSOO...',
            '....OO....OO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [64, 10, 10], H: [255, 112, 98], R: [216, 32, 28], S: [138, 18, 18]}
    },
    glowstone_dust: {
        grid: [
            '................',
            '................',
            '................',
            '.......OO.......',
            '......OHYO......',
            '....OOYYYYOO....',
            '...OHYYYYYYYO...',
            '..OHYYYYHYYYSO..',
            '..OYYYYYYYYYSO..',
            '..OSSSSYYSSSSO..',
            '...OOSSSSSSOO...',
            '....OO....OO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [116, 78, 14], H: [255, 252, 186], Y: [248, 214, 72], S: [186, 138, 32]}
    },
    gunpowder: {
        grid: [
            '................',
            '................',
            '................',
            '.......OO.......',
            '......OHGO......',
            '....OOGGGGOO....',
            '...OHGGGGGGGO...',
            '..OHGGGGHGGGSO..',
            '..OGGGGGGGGGSO..',
            '..OSSSSGGSSSSO..',
            '...OOSSSSSSOO...',
            '....OO....OO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [26, 28, 32], H: [148, 152, 160], G: [98, 102, 108], S: [62, 64, 70]}
    },
    sugar: {
        grid: [
            '................',
            '................',
            '................',
            '.......OO.......',
            '......OHWO......',
            '....OOWWWWOO....',
            '...OHWWWWWWWO...',
            '..OHWWWWHWWWSO..',
            '..OWWWWWWWWWSO..',
            '..OSSSSWWSSSSO..',
            '...OOSSSSSSOO...',
            '....OO....OO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [148, 156, 168], H: [255, 255, 255], W: [238, 242, 248], S: [198, 206, 218]}
    },
    blaze_powder: {
        grid: [
            '................',
            '................',
            '.......OO.......',
            '......OYYO......',
            '....OOYFFYOO....',
            '...OYYFFFFYYO...',
            '..OYFFWWWWFFSO..',
            '..OFFFFFFFFFFO..',
            '..OSSSSFFSSSSO..',
            '...OOSSSSSSOO...',
            '....OO....OO....',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [118, 36, 10], Y: [252, 186, 42], F: [238, 104, 24], W: [255, 244, 156], S: [176, 58, 14]}
    },
    bone_meal: {
        grid: [
            '................',
            '................',
            '................',
            '.......OO.......',
            '......OHCO......',
            '....OOCCCCOO....',
            '...OHCCCCCCCO...',
            '..OHCCCCHCCCSO..',
            '..OCCCCCCCCCSO..',
            '..OSSSSCCSSSSO..',
            '...OOSSSSSSOO...',
            '....OO....OO....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [118, 114, 104], H: [252, 250, 242], C: [228, 224, 210], S: [178, 174, 162]}
    },
    // --- Rods ---
    stick: {
        grid: [
            '................',
            '............OOO.',
            '...........OHWWO',
            '..........OHWWO.',
            '.........OHWWO..',
            '........OHWWO...',
            '.......OHWWO....',
            '......OHWWO.....',
            '.....OHWWO......',
            '....OHWWO.......',
            '...OHWWO........',
            '..OHWWO.........',
            '.OHWWO..........',
            '.OWSO...........',
            '..OO............',
            '................'
        ],
        palette: {O: [54, 34, 16], H: [156, 108, 58], W: [118, 78, 38], S: [84, 54, 26]}
    },
    blaze_rod: {
        grid: [
            '................',
            '............OOO.',
            '...........OWYYO',
            '..........OWYYO.',
            '.........OYFFO..',
            '........OYFFO...',
            '.......OWYYO....',
            '......OWYYO.....',
            '.....OYFFO......',
            '....OYFFO.......',
            '...OWYYO........',
            '..OWYYO.........',
            '.OYFFO..........',
            '.OSSO...........',
            '..OO............',
            '................'
        ],
        palette: {O: [118, 42, 12], W: [255, 248, 168], Y: [248, 194, 42], F: [232, 112, 24], S: [178, 68, 16]}
    },
    // --- Minerals ---
    coal: {
        grid: [
            '................',
            '................',
            '.....OOOOOO.....',
            '...OOHCCCCOO....',
            '..OHCCCCCCCCO...',
            '..OCCCCCCCCSSO..',
            '.OHCCCCCHCCCSSO.',
            '.OCCCCCCCCCCSSO.',
            '.OCCCCCCCCSSSSO.',
            '..OCCCCCCSSSSO..',
            '...OOSSSSSSOO...',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [12, 14, 16], H: [72, 76, 84], C: [38, 40, 46], S: [22, 24, 28]}
    },
    charcoal: {
        grid: [
            '................',
            '................',
            '....OOOOOOO.....',
            '...OHBBBBBOO....',
            '..OHBBBBBBBBO...',
            '..OBBBBBBSSSO...',
            '..OHBBBBBBBSSO..',
            '..OBBBBBBBBSSO..',
            '...OBBBBSSSSO...',
            '...OSSSSSSSO....',
            '....OOOOOOO.....',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [18, 14, 12], H: [84, 72, 62], B: [52, 44, 38], S: [32, 26, 22]}
    },
    raw_iron: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '...OOHPPPPOO....',
            '..OHPPPPPSSPO...',
            '..OPPPSSPPPPPPO.',
            '.OHPPSSSSPPPPPO.',
            '.OPPPSSPPPPPSSO.',
            '.OSSPPPPPPSSSSO.',
            '..OSSSSPPSSSSO..',
            '...OOSSSSSSOO...',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [64, 48, 42], H: [236, 204, 182], P: [204, 162, 134], S: [132, 114, 108]}
    },
    raw_gold: {
        grid: [
            '................',
            '.....OOOOOO.....',
            '...OOHGGGGGOO...',
            '..OHGGGGGSSBGO..',
            '..OGGGSSGGGGGBO.',
            '.OHGGSSSSGGGGBO.',
            '.OGGGSSGGGGSSBO.',
            '.OSSGGGGGGSSSSO.',
            '..OSSSSGGSSSSO..',
            '...OOSSSSSSOO...',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [78, 48, 16], H: [255, 236, 118], G: [238, 182, 42], B: [158, 98, 36], S: [138, 86, 22]}
    },
    // --- Ingots & Nuggets ---
    iron_ingot: {
        grid: [
            '................',
            '................',
            '................',
            '......OOOOOO....',
            '....OOHHHHHHOO..',
            '..OOHHHHHHHHHHO.',
            '.OHHHMMMMMMMMMO.',
            '.OMMMSSSSSSMMMO.',
            '.OMMMMMMMMMSSO..',
            '..OMMMMMMMSSO...',
            '...OSSSSSSSO....',
            '....OOOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [54, 58, 64], H: [244, 246, 250], M: [198, 204, 212], S: [132, 138, 148]}
    },
    gold_ingot: {
        grid: [
            '................',
            '................',
            '................',
            '......OOOOOO....',
            '....OOHHHHHHOO..',
            '..OOHHHHHHHHHHO.',
            '.OHHHMMMMMMMMMO.',
            '.OMMMSSSSSSMMMO.',
            '.OMMMMMMMMMSSO..',
            '..OMMMMMMMSSO...',
            '...OSSSSSSSO....',
            '....OOOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [86, 54, 12], H: [255, 242, 128], M: [242, 196, 48], S: [184, 128, 22]}
    },
    netherite_ingot: {
        grid: [
            '................',
            '................',
            '................',
            '......OOOOOO....',
            '....OOHHHHHHOO..',
            '..OOHHHHHHHHHHO.',
            '.OHHHMMMMMMMMMO.',
            '.OMMMSSSSSSMMMO.',
            '.OMMMMMMMMMSSO..',
            '..OMMMMMMMSSO...',
            '...OSSSSSSSO....',
            '....OOOOOOO.....',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [18, 16, 20], H: [118, 108, 118], M: [74, 68, 76], S: [44, 40, 48]}
    },
    iron_nugget: {
        grid: [
            '................',
            '................',
            '................',
            '......OOOO......',
            '....OOHMMMO.....',
            '...OHMMMMMSO....',
            '...OMMMMMMMSO...',
            '...OMMMMMSSSO...',
            '....OMMSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [54, 58, 64], H: [244, 246, 250], M: [198, 204, 212], S: [132, 138, 148]}
    },
    gold_nugget: {
        grid: [
            '................',
            '................',
            '................',
            '......OOOO......',
            '....OOHMMMO.....',
            '...OHMMMMMSO....',
            '...OMMMMMMMSO...',
            '...OMMMMMSSSO...',
            '....OMMSSSSO....',
            '.....OOOOOO.....',
            '................',
            '................',
            '................',
            '................',
            '................',
            '................'
        ],
        palette: {O: [86, 54, 12], H: [255, 242, 128], M: [242, 196, 48], S: [184, 128, 22]}
    }
};

function recipeForItem(name, oldRecipe) {
    if (oldRecipe === 'spawn_egg') return 'spawn-egg-species-v2';
    if (oldRecipe === 'tool') return 'tiered-tool-sprite-v2';
    if (name.endsWith('_sign')) return 'wood-sign-sprite-v2';
    if (ISO_BLOCK_PALETTES[name]) return 'isometric-block-item-v2';
    if (oldRecipe === 'plant') return 'flora-item-sprite-v2';
    if (oldRecipe === 'gem') return 'faceted-gem-sprite-v2';
    if (oldRecipe === 'seeds') return 'seed-item-sprite-v2';
    if (oldRecipe === 'dust') return 'dust-pile-sprite-v2';
    if (oldRecipe === 'rod') return 'rod-item-sprite-v2';
    if (oldRecipe === 'mineral') return 'mineral-ore-sprite-v2';
    if (oldRecipe === 'ingot' || oldRecipe === 'nugget') return 'ingot-nugget-sprite-v2';
    return 'core-item-sprite-v2';
}

function renderItemEntry(name, oldRecipe) {
    if (oldRecipe === 'spawn_egg') return renderSpawnEgg(name);
    if (oldRecipe === 'tool') return renderTool(name);
    if (name.endsWith('_sign')) return renderSign(name);
    if (ISO_BLOCK_PALETTES[name]) return renderIsometricBlock(name);

    const spec = BESPOKE_GRIDS[name];
    if (!spec) {
        throw new Error(`No renderer defined for shard-4 item '${name}' (oldRecipe=${oldRecipe})`);
    }
    const c = makeCanvas(16, 16);
    drawGrid(c, spec.grid, spec.palette);
    return encodePNG(16, 16, c.data);
}

// ---------------------------------------------------------------------------
// 6. Main Shard Builder
// ---------------------------------------------------------------------------
export function buildCoreUpgradeItems({outDir = loadConfig().outDir} = {}) {
    const shardData = JSON.parse(readFileSync(join(repoRoot, SHARD_FILE), 'utf8'));
    const protectedSet = new Set(shardData.protectedTargets || []);
    const entries = shardData.entries || [];

    const lineage = {};
    const summary = [];

    for (const item of entries) {
        const {target, oldRecipe, width, height} = item;
        if (protectedSet.has(target)) {
            throw new Error(`Refusing to overwrite protectedTarget '${target}'`);
        }
        const name = basenameOf(target);
        const bytes = renderItemEntry(name, oldRecipe);
        const decoded = decodePNG(bytes);
        if (decoded.width !== (width || 16) || decoded.height !== (height || 16)) {
            throw new Error(`Invalid dimensions on ${target}: ${decoded.width}x${decoded.height}`);
        }
        const recipe = recipeForItem(name, oldRecipe);
        if (/generic_|placeholder/i.test(recipe)) {
            throw new Error(`Recipe '${recipe}' must not match placeholder pattern`);
        }

        const dest = containedPath(outDir, target);
        mkdirSync(dirname(dest), {recursive: true});
        writeFileSync(dest, bytes);

        lineage[target] = {producer: 'core-upgrade-items', recipe};
        summary.push({
            target,
            producer: 'core-upgrade-items',
            recipe,
            width: decoded.width,
            height: decoded.height,
            sha256: sha256(bytes)
        });
    }

    const receiptPath = join(repoRoot, RECEIPT_FILE);
    mkdirSync(dirname(receiptPath), {recursive: true});
    const receipt = {
        schema: 1,
        shard: 'core-upgrade-items',
        producer: 'core-upgrade-items',
        count: summary.length,
        lineage,
        entries: summary
    };
    writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
    return {shard: 'core-upgrade-items', count: summary.length, receiptPath};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const result = buildCoreUpgradeItems();
    console.log(JSON.stringify(result, null, 2));
}
