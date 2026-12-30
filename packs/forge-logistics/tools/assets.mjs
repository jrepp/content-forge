// Author textures, 3D block/item models, blockstates, and localization for Forge Logistics.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_logistics');
const NS = 'forge_logistics';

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

const SKY_DARK = [26, 28, 36];
const SKY_MID = [48, 52, 64];
const SKY_LIGHT = [84, 92, 110];
const SKY_EDGE = [18, 20, 26];

const OAK_DARK = [110, 74, 42];
const OAK_MID = [156, 112, 66];
const OAK_LIGHT = [194, 148, 94];
const OAK_EDGE = [78, 50, 26];
const BRASS = [226, 184, 72];

const IRON_DARK = [74, 80, 88];
const IRON_MID = [132, 140, 150];
const IRON_LIGHT = [196, 204, 214];
const IRON_EDGE = [44, 48, 54];

function drawSkyStonePlate(seedKey) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(seedKey);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const grain = Math.round((rng() - 0.5) * 10);
            c.put(x, y, shadeRgb(SKY_MID, grain));
        }
    }
    c.boxOutline(0, 0, 16, 16, SKY_EDGE);
    c.boxOutline(1, 1, 14, 14, SKY_LIGHT);
    c.boxOutline(2, 2, 12, 12, SKY_DARK);
    return c;
}

function generateBlockTextures() {
    // 1. sky_stone_top & sky_stone_side
    const skyTop = drawSkyStonePlate('forge_logistics:sky_stone_top');
    skyTop.rect(4, 4, 8, 8, SKY_DARK);
    skyTop.boxOutline(4, 4, 8, 8, SKY_EDGE);
    skyTop.rect(6, 6, 4, 4, [72, 156, 204]);
    skyTop.boxOutline(6, 6, 4, 4, [38, 96, 134]);
    writePng('textures/block/sky_stone_top.png', skyTop);

    const skySide = drawSkyStonePlate('forge_logistics:sky_stone_side');
    skySide.line(3, 5, 12, 5, SKY_LIGHT);
    skySide.line(3, 10, 12, 10, SKY_DARK);
    for (const px of [4, 7, 10]) skySide.put(px, 7, [78, 178, 224]);
    writePng('textures/block/sky_stone_side.png', skySide);

    // 2. me_controller: dark sky-stone frame with pulsing cyan-magenta rainbow crystal core
    const ctrl = drawSkyStonePlate('forge_logistics:me_controller');
    ctrl.rect(3, 3, 10, 10, SKY_EDGE);
    const rainbow = [
        [62, 228, 244],  // cyan
        [98, 148, 248],  // azure
        [172, 84, 244],  // violet
        [236, 78, 196],  // magenta
        [108, 244, 194]  // mint-cyan
    ];
    for (let y = 4; y <= 11; y++) {
        for (let x = 4; x <= 11; x++) {
            const dx = Math.abs(x - 7.5), dy = Math.abs(y - 7.5);
            const ring = Math.floor(dx + dy);
            const color = rainbow[ring % rainbow.length];
            const bright = (dx <= 1 && dy <= 1) ? mixRgb(color, [255, 255, 255], 0.55) : color;
            ctrl.put(x, y, bright);
        }
    }
    // Corner sky-stone brackets encroaching on crystal
    for (const [bx, by] of [[3, 3], [11, 3], [3, 11], [11, 11]]) {
        ctrl.rect(bx, by, 2, 2, SKY_MID);
        ctrl.put(bx + (bx < 8 ? 0 : 1), by + (by < 8 ? 0 : 1), SKY_LIGHT);
    }
    writePng('textures/block/me_controller.png', ctrl);

    // 3. me_drive_front: 10-bay drive LED rack (2 cols x 5 rows)
    const drive = drawSkyStonePlate('forge_logistics:me_drive_front');
    drive.rect(3, 2, 10, 12, SKY_EDGE);
    const leds = [
        [64, 232, 128], [64, 232, 128],
        [48, 208, 244], [244, 186, 48],
        [64, 232, 128], [48, 208, 244],
        [64, 232, 128], [64, 232, 128],
        [48, 208, 244], [38, 64, 72]
    ];
    for (let row = 0; row < 5; row++) {
        const y = 3 + row * 2;
        for (let col = 0; col < 2; col++) {
            const x = 4 + col * 5;
            drive.rect(x, y, 3, 1, [74, 82, 98]);
            drive.put(x + 2, y, leds[row * 2 + col]);
        }
    }
    writePng('textures/block/me_drive_front.png', drive);

    // 4. crafting_terminal_front: glowing blue crafting grid monitor
    const term = drawSkyStonePlate('forge_logistics:crafting_terminal_front');
    term.rect(2, 2, 12, 12, [14, 34, 58]);
    term.boxOutline(2, 2, 12, 12, [44, 148, 224]);
    // 3x3 crafting grid on left
    for (let gy = 0; gy < 3; gy++) {
        for (let gx = 0; gx < 3; gx++) {
            term.rect(3 + gx * 2, 4 + gy * 2, 1, 1, [128, 226, 255]);
        }
    }
    // Grid divider glow + arrow + output slot on right
    term.line(9, 7, 10, 7, [238, 250, 255]);
    term.rect(11, 6, 2, 3, [64, 212, 255]);
    term.put(11, 7, [232, 252, 255]);
    // Bottom terminal status bar
    term.line(3, 12, 12, 12, [46, 178, 232]);
    writePng('textures/block/crafting_terminal_front.png', term);

    // 5. item_drawer_oak_side & item_drawer_oak_front (2x2 drawer compartments with brass handles)
    const oakSide = makeCanvas(16, 16);
    const rngOak = makeRng('forge_logistics:item_drawer_oak_side');
    oakSide.fill(OAK_MID);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const grain = ((y % 4 === 0) ? -12 : 0) + Math.round((rngOak() - 0.5) * 10);
            oakSide.put(x, y, shadeRgb(OAK_MID, grain));
        }
    }
    oakSide.boxOutline(0, 0, 16, 16, OAK_EDGE);
    oakSide.boxOutline(1, 1, 14, 14, OAK_LIGHT);
    writePng('textures/block/item_drawer_oak_side.png', oakSide);

    const oakFront = makeCanvas(16, 16);
    oakFront.fill(OAK_DARK);
    oakFront.boxOutline(0, 0, 16, 16, OAK_EDGE);
    oakFront.boxOutline(1, 1, 14, 14, OAK_LIGHT);
    // 2x2 drawer compartments inside [2..13, 2..13]
    for (const [dx, dy] of [[2, 2], [8, 2], [2, 8], [8, 8]]) {
        oakFront.rect(dx, dy, 6, 6, OAK_MID);
        oakFront.boxOutline(dx, dy, 6, 6, OAK_EDGE);
        oakFront.line(dx + 1, dy + 1, dx + 4, dy + 1, OAK_LIGHT);
        // Brass handle
        oakFront.line(dx + 2, dy + 3, dx + 3, dy + 3, BRASS);
    }
    writePng('textures/block/item_drawer_oak_front.png', oakFront);

    // 6. compacting_drawer_side & compacting_drawer_front (iron hydraulic trim)
    const compSide = makeCanvas(16, 16);
    const rngComp = makeRng('forge_logistics:compacting_drawer_side');
    compSide.fill(IRON_MID);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            compSide.put(x, y, shadeRgb(IRON_MID, Math.round((rngComp() - 0.5) * 8)));
        }
    }
    compSide.boxOutline(0, 0, 16, 16, IRON_EDGE);
    compSide.boxOutline(1, 1, 14, 14, IRON_LIGHT);
    compSide.boxOutline(3, 3, 10, 10, IRON_DARK);
    writePng('textures/block/compacting_drawer_side.png', compSide);

    const compFront = makeCanvas(16, 16);
    compFront.fill(IRON_DARK);
    compFront.boxOutline(0, 0, 16, 16, IRON_EDGE);
    compFront.boxOutline(1, 1, 14, 14, IRON_LIGHT);
    // Top wide drawer (blocks) + bottom twin drawers (ingots/nuggets)
    compFront.rect(2, 2, 12, 6, IRON_MID);
    compFront.boxOutline(2, 2, 12, 6, IRON_EDGE);
    compFront.line(6, 5, 9, 5, BRASS);
    for (const dx of [2, 8]) {
        compFront.rect(dx, 8, 6, 6, IRON_MID);
        compFront.boxOutline(dx, 8, 6, 6, IRON_EDGE);
        compFront.line(dx + 2, 11, dx + 3, 11, BRASS);
    }
    // Hydraulic corner pins
    for (const [rx, ry] of [[1, 1], [14, 1], [1, 14], [14, 14]]) compFront.put(rx, ry, BRASS);
    writePng('textures/block/compacting_drawer_front.png', compFront);

    // 7. fluix_glass_cable: pale glass sheath + glowing violet fluix fiber core
    const cable = makeCanvas(16, 16);
    cable.fill([126, 148, 176]);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const core = (x >= 6 && x <= 9) || (y >= 6 && y <= 9);
            if (core) {
                const center = (x >= 7 && x <= 8) && (y >= 7 && y <= 8);
                cable.put(x, y, center ? [232, 178, 255] : [148, 66, 214]);
            } else if (x === 5 || x === 10 || y === 5 || y === 10) {
                cable.put(x, y, [78, 62, 118]);
            } else if ((x + y) % 4 === 0) {
                cable.put(x, y, [188, 212, 236]);
            }
        }
    }
    cable.boxOutline(4, 4, 8, 8, [56, 48, 84]);
    writePng('textures/block/fluix_glass_cable.png', cable);
}

function cubeFaces(texturesByFace) {
    return Object.fromEntries(
        Object.entries(texturesByFace).map(([face, tex]) => [face, {uv: [0, 0, 16, 16], texture: tex, cullface: face}])
    );
}

function writeRecessedDrawerModel(name, frontTex, sideTex) {
    writeJson(`models/block/${name}.json`, {
        textures: {
            particle: sideTex,
            front: frontTex,
            side: sideTex
        },
        display: DISPLAY,
        elements: [
            // Recessed main drawer cabinet [0,0,1]->[16,16,16]
            {
                from: [0, 0, 1],
                to: [16, 16, 16],
                faces: {
                    north: {uv: [0, 0, 16, 16], texture: '#front'},
                    south: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'south'},
                    east: {uv: [1, 0, 16, 16], texture: '#side', cullface: 'east'},
                    west: {uv: [0, 0, 15, 16], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 1, 16, 16], texture: '#side', cullface: 'up'},
                    down: {uv: [0, 0, 16, 15], texture: '#side', cullface: 'down'}
                }
            },
            // Protruding bottom frame trim
            {
                from: [0, 0, 0],
                to: [16, 2, 1],
                faces: {
                    north: {uv: [0, 14, 16, 16], texture: '#front', cullface: 'north'},
                    east: {uv: [0, 14, 1, 16], texture: '#side', cullface: 'east'},
                    west: {uv: [15, 14, 16, 16], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 1], texture: '#side'},
                    down: {uv: [0, 15, 16, 16], texture: '#side', cullface: 'down'}
                }
            },
            // Protruding top frame trim
            {
                from: [0, 14, 0],
                to: [16, 16, 1],
                faces: {
                    north: {uv: [0, 0, 16, 2], texture: '#front', cullface: 'north'},
                    east: {uv: [0, 0, 1, 2], texture: '#side', cullface: 'east'},
                    west: {uv: [15, 0, 16, 2], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 1], texture: '#side', cullface: 'up'},
                    down: {uv: [0, 0, 16, 1], texture: '#side'}
                }
            },
            // Protruding left frame trim
            {
                from: [0, 2, 0],
                to: [2, 14, 1],
                faces: {
                    north: {uv: [0, 2, 2, 14], texture: '#front', cullface: 'north'},
                    east: {uv: [0, 2, 1, 14], texture: '#side'},
                    west: {uv: [15, 2, 16, 14], texture: '#side', cullface: 'west'}
                }
            },
            // Protruding right frame trim
            {
                from: [14, 2, 0],
                to: [16, 14, 1],
                faces: {
                    north: {uv: [14, 2, 16, 14], texture: '#front', cullface: 'north'},
                    east: {uv: [0, 2, 1, 14], texture: '#side', cullface: 'east'},
                    west: {uv: [15, 2, 16, 14], texture: '#side'}
                }
            }
        ]
    });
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
    // 1. me_controller
    writeJson('models/block/me_controller.json', {
        textures: {particle: `${NS}:block/me_controller`, all: `${NS}:block/me_controller`},
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/me_controller.json', {
        variants: {'': {model: `${NS}:block/me_controller`}}
    });
    writeJson('models/item/me_controller.json', {parent: `${NS}:block/me_controller`});

    // 2 & 3. me_drive and crafting_terminal
    for (const name of ['me_drive', 'crafting_terminal']) {
        writeJson(`models/block/${name}.json`, {
            textures: {
                particle: `${NS}:block/sky_stone_side`,
                top: `${NS}:block/sky_stone_top`,
                side: `${NS}:block/sky_stone_side`,
                front: `${NS}:block/${name}_front`
            },
            display: DISPLAY,
            elements: [{
                from: [0, 0, 0],
                to: [16, 16, 16],
                faces: cubeFaces({up: '#top', down: '#top', north: '#front', south: '#side', east: '#side', west: '#side'})
            }]
        });
        writeFacingBlockstate(name);
    }

    // 4 & 5. item_drawer_oak and compacting_drawer (recessed 3D box + outer frame trim)
    writeRecessedDrawerModel('item_drawer_oak', `${NS}:block/item_drawer_oak_front`, `${NS}:block/item_drawer_oak_side`);
    writeFacingBlockstate('item_drawer_oak');

    writeRecessedDrawerModel('compacting_drawer', `${NS}:block/compacting_drawer_front`, `${NS}:block/compacting_drawer_side`);
    writeFacingBlockstate('compacting_drawer');

    // 6. fluix_glass_cable (3D 6..10 core + north/east/south/west arms + connected multipart)
    const cableTex = `${NS}:block/fluix_glass_cable`;
    writeJson('models/block/fluix_glass_cable_core.json', {
        textures: {particle: cableTex, cable: cableTex},
        display: DISPLAY,
        elements: [{
            from: [6, 6, 6],
            to: [10, 10, 10],
            faces: {
                north: {uv: [6, 6, 10, 10], texture: '#cable'},
                south: {uv: [6, 6, 10, 10], texture: '#cable'},
                east: {uv: [6, 6, 10, 10], texture: '#cable'},
                west: {uv: [6, 6, 10, 10], texture: '#cable'},
                up: {uv: [6, 6, 10, 10], texture: '#cable'},
                down: {uv: [6, 6, 10, 10], texture: '#cable'}
            }
        }]
    });
    writeJson('models/block/fluix_glass_cable_arm.json', {
        textures: {particle: cableTex, cable: cableTex},
        elements: [{
            from: [6, 6, 0],
            to: [10, 10, 6],
            faces: {
                north: {uv: [6, 6, 10, 10], texture: '#cable', cullface: 'north'},
                east: {uv: [0, 6, 6, 10], texture: '#cable'},
                west: {uv: [0, 6, 6, 10], texture: '#cable'},
                up: {uv: [6, 0, 10, 6], texture: '#cable'},
                down: {uv: [6, 0, 10, 6], texture: '#cable'}
            }
        }]
    });
    writeJson('models/block/fluix_glass_cable.json', {
        textures: {particle: cableTex, cable: cableTex},
        display: DISPLAY,
        elements: [
            {
                from: [6, 6, 0],
                to: [10, 10, 16],
                faces: {
                    north: {uv: [6, 6, 10, 10], texture: '#cable'},
                    south: {uv: [6, 6, 10, 10], texture: '#cable'},
                    east: {uv: [0, 6, 16, 10], texture: '#cable'},
                    west: {uv: [0, 6, 16, 10], texture: '#cable'},
                    up: {uv: [6, 0, 10, 16], texture: '#cable'},
                    down: {uv: [6, 0, 10, 16], texture: '#cable'}
                }
            },
            {
                from: [5, 5, 5],
                to: [11, 11, 11],
                faces: {
                    north: {uv: [5, 5, 11, 11], texture: '#cable'},
                    south: {uv: [5, 5, 11, 11], texture: '#cable'},
                    east: {uv: [5, 5, 11, 11], texture: '#cable'},
                    west: {uv: [5, 5, 11, 11], texture: '#cable'},
                    up: {uv: [5, 5, 11, 11], texture: '#cable'},
                    down: {uv: [5, 5, 11, 11], texture: '#cable'}
                }
            }
        ]
    });
    writeJson('blockstates/fluix_glass_cable.json', {
        multipart: [
            {apply: {model: `${NS}:block/fluix_glass_cable_core`}},
            {when: {north: 'true'}, apply: {model: `${NS}:block/fluix_glass_cable_arm`}},
            {when: {east: 'true'}, apply: {model: `${NS}:block/fluix_glass_cable_arm`, y: 90}},
            {when: {south: 'true'}, apply: {model: `${NS}:block/fluix_glass_cable_arm`, y: 180}},
            {when: {west: 'true'}, apply: {model: `${NS}:block/fluix_glass_cable_arm`, y: 270}}
        ]
    });
    writeJson('models/item/fluix_glass_cable.json', {parent: `${NS}:block/fluix_glass_cable`});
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

function drawCrystal(dark, mid, light, shine) {
    const c = makeCanvas(16, 16);
    const spans = [
        [7, 2, 2], [6, 3, 4], [5, 4, 6], [4, 5, 8], [4, 6, 8],
        [4, 7, 8], [4, 8, 8], [4, 9, 8], [5, 10, 6], [5, 11, 6],
        [6, 12, 4], [7, 13, 2]
    ];
    for (const [x0, y, w] of spans) {
        for (let x = x0; x < x0 + w; x++) {
            const leftFacet = x < 7 && y < 10;
            const rightFacet = x >= 9 || y >= 11;
            c.put(x, y, leftFacet ? light : rightFacet ? dark : mid);
        }
    }
    c.line(7, 3, 7, 9, shine);
    c.put(6, 5, shine);
    addCutoutOutline(c);
    return c;
}

function drawProcessor(rimDark, rimMid, rimLight, coreColor) {
    const c = makeCanvas(16, 16);
    // Diamond/octagonal silicon carrier
    c.rect(4, 3, 8, 10, rimMid);
    c.rect(3, 4, 10, 8, rimMid);
    c.line(4, 3, 11, 3, rimLight);
    c.line(3, 4, 3, 11, rimLight);
    c.line(4, 12, 11, 12, rimDark);
    c.line(12, 4, 12, 11, rimDark);
    // Dark silicon inner bed & central die
    c.rect(5, 5, 6, 6, [30, 34, 42]);
    c.rect(6, 6, 4, 4, [52, 58, 72]);
    c.rect(7, 7, 2, 2, coreColor);
    // Edge contact pins
    for (const p of [5, 7, 9]) {
        c.put(p, 4, coreColor);
        c.put(p, 11, coreColor);
    }
    addCutoutOutline(c);
    return c;
}

function drawStorageCell(bodyDark, bodyMid, bodyLight, stripeColor, ledColor) {
    const c = makeCanvas(16, 16);
    // Cartridge shell
    c.rect(4, 2, 8, 12, bodyMid);
    c.rect(3, 3, 10, 10, bodyMid);
    c.line(4, 2, 11, 2, bodyLight);
    c.line(3, 3, 3, 11, bodyLight);
    c.line(4, 13, 11, 13, bodyDark);
    c.line(12, 4, 12, 12, bodyDark);
    // Recessed core window + capacity stripe
    c.rect(5, 4, 6, 7, [26, 30, 38]);
    c.rect(5, 5, 6, 2, stripeColor);
    c.put(6, 5, mixRgb(stripeColor, [255, 255, 255], 0.45));
    // Status LED + connector pins
    c.put(10, 9, ledColor);
    c.line(5, 12, 10, 12, [226, 184, 72]);
    addCutoutOutline(c);
    return c;
}

function generateItems() {
    // 1. certus_quartz_crystal
    writePng('textures/item/certus_quartz_crystal.png', drawCrystal([88, 154, 198], [148, 214, 244], [202, 242, 255], [244, 252, 255]));
    // 2. fluix_crystal
    writePng('textures/item/fluix_crystal.png', drawCrystal([88, 34, 136], [148, 62, 206], [206, 118, 244], [248, 196, 255]));
    // 3. logic_processor
    writePng('textures/item/logic_processor.png', drawProcessor([138, 92, 24], [218, 166, 46], [250, 218, 102], [62, 224, 242]));
    // 4. engineering_processor
    writePng('textures/item/engineering_processor.png', drawProcessor([28, 118, 138], [62, 198, 224], [156, 242, 252], [236, 122, 244]));
    // 5. storage_cell_1k
    writePng('textures/item/storage_cell_1k.png', drawStorageCell(IRON_DARK, IRON_MID, IRON_LIGHT, [224, 88, 46], [76, 236, 116]));
    // 6. storage_cell_4k
    writePng('textures/item/storage_cell_4k.png', drawStorageCell([126, 94, 34], [198, 158, 64], [242, 208, 108], [48, 196, 236], [76, 242, 232]));

    const items = [
        'certus_quartz_crystal',
        'fluix_crystal',
        'logic_processor',
        'engineering_processor',
        'storage_cell_1k',
        'storage_cell_4k'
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
        [`block.${NS}.me_controller`]: 'ME Controller',
        [`block.${NS}.me_drive`]: 'ME Drive',
        [`block.${NS}.crafting_terminal`]: 'Crafting Terminal',
        [`block.${NS}.item_drawer_oak`]: 'Oak Item Drawer',
        [`block.${NS}.compacting_drawer`]: 'Compacting Drawer',
        [`block.${NS}.fluix_glass_cable`]: 'Fluix Glass Cable',
        [`item.${NS}.certus_quartz_crystal`]: 'Certus Quartz Crystal',
        [`item.${NS}.fluix_crystal`]: 'Fluix Crystal',
        [`item.${NS}.logic_processor`]: 'Logic Processor',
        [`item.${NS}.engineering_processor`]: 'Engineering Processor',
        [`item.${NS}.storage_cell_1k`]: '1k Storage Cell',
        [`item.${NS}.storage_cell_4k`]: '4k Storage Cell'
    });
}

generateBlockTextures();
generateBlockModelsAndStates();
generateItems();
generateLang();
console.log('Generated Forge Logistics assets into', ASSETS_ROOT);
