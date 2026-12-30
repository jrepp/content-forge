// Author textures, 3D block/item models, blockstates, and localization for Forge Cybernetics.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_cybernetics');
const NS = 'forge_cybernetics';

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

const GUN_EDGE = [22, 24, 29];
const GUN_DEEP = [36, 40, 48];
const GUN_DARK = [54, 60, 70];
const GUN_MID = [82, 90, 104];
const GUN_LIGHT = [122, 132, 148];

const GOLD_DARK = [138, 92, 16];
const GOLD_MID = [208, 152, 32];
const GOLD_LIGHT = [248, 208, 72];

const CYAN_DEEP = [12, 68, 86];
const CYAN_MID = [28, 172, 204];
const CYAN_GLOW = [96, 238, 255];
const CYAN_CORE = [206, 252, 255];

const TURTLE_DARK = [154, 102, 18];
const TURTLE_MID = [226, 168, 34];
const TURTLE_LIGHT = [252, 212, 82];

const BRASS_DARK = [122, 84, 28];
const BRASS_MID = [188, 138, 52];
const BRASS_LIGHT = [236, 192, 94];

const AERO_DARK = [96, 114, 138];
const AERO_MID = [154, 178, 206];
const AERO_LIGHT = [212, 230, 248];
const AERO_SPEC = [242, 250, 255];

function drawBrushedPlate(targetKey, dark, mid, light, edge) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(targetKey);
    c.fill(mid);
    for (let y = 0; y < 16; y++) {
        const streak = y % 3 === 0 ? 5 : y % 2 === 0 ? -4 : 0;
        for (let x = 0; x < 16; x++) {
            const jitter = Math.round((rng() - 0.5) * 8) + streak;
            c.put(x, y, shadeRgb(mid, jitter));
        }
    }
    c.boxOutline(0, 0, 16, 16, edge);
    c.boxOutline(1, 1, 14, 14, light);
    c.boxOutline(2, 2, 12, 12, dark);
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
        c.put(rx, ry, light);
        c.put(rx + (rx < 8 ? 1 : -1), ry + (ry < 8 ? 1 : -1), edge);
    }
    return c;
}

function generateBlockTextures() {
    // 1. computer_case_tier3 (charcoal + gold tower)
    const pcSide = drawBrushedPlate('fc:pc_side', GUN_DEEP, GUN_DARK, GUN_MID, GUN_EDGE);
    pcSide.boxOutline(1, 1, 14, 14, GOLD_MID);
    for (const vy of [5, 7, 9, 11]) {
        pcSide.line(4, vy, 11, vy, GUN_EDGE);
        pcSide.line(4, vy + 1, 11, vy + 1, GUN_LIGHT);
    }
    writePng('textures/block/computer_case_tier3_side.png', pcSide);

    const pcTop = drawBrushedPlate('fc:pc_top', GUN_DEEP, GUN_DARK, GOLD_LIGHT, GUN_EDGE);
    pcTop.rect(4, 4, 8, 8, GUN_DEEP);
    pcTop.boxOutline(4, 4, 8, 8, GOLD_MID);
    pcTop.put(5, 5, GOLD_LIGHT);
    writePng('textures/block/computer_case_tier3_top.png', pcTop);

    const pcFront = drawBrushedPlate('fc:pc_front', GUN_DEEP, GUN_DARK, GOLD_MID, GUN_EDGE);
    pcFront.boxOutline(1, 1, 14, 14, GOLD_LIGHT);
    // Green CRT terminal screen
    pcFront.rect(3, 3, 10, 6, [12, 34, 18]);
    pcFront.boxOutline(3, 3, 10, 6, GUN_EDGE);
    pcFront.rect(4, 4, 8, 4, [26, 128, 52]);
    pcFront.line(5, 5, 10, 5, [76, 232, 112]);
    pcFront.line(5, 6, 8, 6, [142, 252, 168]);
    // Floppy disk drive slot + eject button
    pcFront.rect(3, 10, 10, 2, GUN_DEEP);
    pcFront.line(4, 11, 10, 11, [12, 14, 18]);
    pcFront.put(11, 11, GOLD_LIGHT);
    // Activity LEDs (power green, disk amber, network cyan)
    pcFront.put(4, 13, [76, 232, 112]);
    pcFront.put(6, 13, GOLD_LIGHT);
    pcFront.put(8, 13, CYAN_GLOW);
    pcFront.rect(10, 13, 3, 1, GUN_LIGHT);
    writePng('textures/block/computer_case_tier3_front.png', pcFront);

    // 2. hologram_projector (emitter base + cyan lens + holographic voxel)
    const holoBase = drawBrushedPlate('fc:holo_base', GUN_DEEP, GUN_MID, GUN_LIGHT, GUN_EDGE);
    holoBase.line(3, 3, 12, 3, CYAN_MID);
    holoBase.line(3, 12, 12, 12, CYAN_MID);
    writePng('textures/block/hologram_base.png', holoBase);

    const holoLens = makeCanvas(16, 16);
    holoLens.fill(CYAN_DEEP);
    holoLens.boxOutline(0, 0, 16, 16, GUN_EDGE);
    holoLens.rect(2, 2, 12, 12, CYAN_MID);
    holoLens.rect(4, 4, 8, 8, CYAN_GLOW);
    holoLens.rect(6, 6, 4, 4, CYAN_CORE);
    writePng('textures/block/hologram_lens.png', holoLens);

    const holoVoxel = makeCanvas(16, 16);
    holoVoxel.fill(CYAN_MID);
    holoVoxel.boxOutline(0, 0, 16, 16, CYAN_GLOW);
    holoVoxel.boxOutline(2, 2, 12, 12, CYAN_CORE);
    for (let i = 3; i < 13; i += 2) {
        holoVoxel.line(3, i, 12, i, mixRgb(CYAN_MID, CYAN_GLOW, 0.5));
        holoVoxel.line(i, 3, i, 12, mixRgb(CYAN_MID, CYAN_GLOW, 0.5));
    }
    holoVoxel.rect(6, 6, 4, 4, CYAN_CORE);
    writePng('textures/block/hologram_voxel.png', holoVoxel);

    // 3. mining_turtle_unit (CC:Tweaked yellow & slate autonomous robot)
    const turtleBody = drawBrushedPlate('fc:turtle_body', TURTLE_DARK, TURTLE_MID, TURTLE_LIGHT, GUN_EDGE);
    turtleBody.rect(4, 11, 8, 3, GUN_DARK);
    turtleBody.boxOutline(4, 11, 8, 3, GUN_EDGE);
    writePng('textures/block/mining_turtle_side.png', turtleBody);

    const turtleFront = drawBrushedPlate('fc:turtle_front', TURTLE_DARK, TURTLE_MID, TURTLE_LIGHT, GUN_EDGE);
    // Sensor visor + dark chassis grille
    turtleFront.rect(3, 4, 10, 4, GUN_DEEP);
    turtleFront.boxOutline(3, 4, 10, 4, GUN_EDGE);
    turtleFront.rect(4, 5, 3, 2, CYAN_GLOW);
    turtleFront.rect(9, 5, 3, 2, CYAN_GLOW);
    turtleFront.put(5, 5, CYAN_CORE);
    turtleFront.put(10, 5, CYAN_CORE);
    turtleFront.rect(4, 10, 8, 3, GUN_DARK);
    turtleFront.line(5, 11, 10, 11, GUN_LIGHT);
    writePng('textures/block/mining_turtle_front.png', turtleFront);

    const turtleBack = drawBrushedPlate('fc:turtle_back', TURTLE_DARK, TURTLE_MID, TURTLE_LIGHT, GUN_EDGE);
    turtleBack.rect(3, 3, 10, 10, GUN_DARK);
    turtleBack.boxOutline(3, 3, 10, 10, GUN_EDGE);
    turtleBack.line(4, 4, 11, 4, GUN_LIGHT);
    turtleBack.rect(7, 7, 2, 2, GOLD_LIGHT);
    writePng('textures/block/mining_turtle_back.png', turtleBack);

    const turtleTread = makeCanvas(16, 16);
    turtleTread.fill([28, 30, 36]);
    for (let y = 0; y < 16; y += 2) {
        turtleTread.line(1, y, 14, y, [52, 56, 64]);
        turtleTread.line(1, y + 1, 14, y + 1, [18, 20, 24]);
    }
    turtleTread.boxOutline(0, 0, 16, 16, [14, 16, 20]);
    writePng('textures/block/mining_turtle_tread.png', turtleTread);

    const turtlePick = makeCanvas(16, 16);
    turtlePick.fill(CYAN_MID);
    turtlePick.boxOutline(0, 0, 16, 16, CYAN_DEEP);
    turtlePick.line(2, 2, 13, 2, CYAN_CORE);
    turtlePick.line(2, 3, 12, 3, CYAN_GLOW);
    writePng('textures/block/mining_turtle_pick.png', turtlePick);

    // 4. pressure_chamber_wall (riveted compressed iron + pressure rating stamp)
    const pcWall = drawBrushedPlate('fc:pressure_wall', GUN_DEEP, GUN_DARK, GUN_MID, GUN_EDGE);
    // Cross-bracing seam
    for (let i = 3; i <= 12; i++) {
        pcWall.put(i, i, GUN_LIGHT);
        pcWall.put(15 - i, i, GUN_LIGHT);
    }
    // Pressure rating stamp badge
    pcWall.rect(5, 6, 6, 4, [186, 142, 32]);
    pcWall.boxOutline(5, 6, 6, 4, GUN_EDGE);
    pcWall.line(6, 7, 9, 7, [248, 214, 72]);
    pcWall.line(6, 8, 8, 8, [22, 24, 28]);
    writePng('textures/block/pressure_chamber_wall.png', pcWall);

    // 5. air_compressor (finned iron + brass cap + pressure gauge dial)
    const compSide = drawBrushedPlate('fc:comp_side', GUN_DEEP, GUN_DARK, GUN_MID, GUN_EDGE);
    for (const fy of [4, 7, 10, 13]) {
        compSide.line(1, fy, 14, fy, GUN_LIGHT);
        compSide.line(1, fy + 1, 14, fy + 1, GUN_EDGE);
    }
    writePng('textures/block/air_compressor_side.png', compSide);

    const compGauge = drawBrushedPlate('fc:comp_gauge', GUN_DEEP, GUN_MID, GUN_LIGHT, GUN_EDGE);
    compGauge.rect(3, 3, 10, 10, BRASS_MID);
    compGauge.boxOutline(3, 3, 10, 10, BRASS_DARK);
    // Circular dial face
    for (let y = 4; y <= 11; y++) {
        for (let x = 4; x <= 11; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d <= 3.6) {
                compGauge.put(x, y, [236, 240, 244]);
            }
        }
    }
    // Green safe arc & red danger arc + red pointer needle
    compGauge.put(5, 6, [44, 178, 68]);
    compGauge.put(6, 5, [44, 178, 68]);
    compGauge.put(9, 5, [224, 168, 36]);
    compGauge.put(10, 6, [212, 46, 38]);
    compGauge.line(7, 8, 10, 6, [212, 46, 38]);
    compGauge.put(7, 8, GUN_EDGE);
    writePng('textures/block/air_compressor_front.png', compGauge);

    // 6. pneumatic_pressure_tube (iron pipe + brass pressure collar)
    const tube = makeCanvas(16, 16);
    tube.fill(GUN_MID);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const edge = x <= 1 || x >= 14 || y <= 1 || y >= 14;
            const highlight = x === 5 || y === 5;
            tube.put(x, y, edge ? GUN_EDGE : highlight ? GUN_LIGHT : GUN_MID);
        }
    }
    tube.boxOutline(3, 3, 10, 10, BRASS_MID);
    tube.line(4, 4, 11, 4, BRASS_LIGHT);
    writePng('textures/block/pneumatic_pressure_tube.png', tube);

    const brassCollar = makeCanvas(16, 16);
    brassCollar.fill(BRASS_MID);
    brassCollar.boxOutline(0, 0, 16, 16, BRASS_DARK);
    brassCollar.line(1, 1, 14, 1, BRASS_LIGHT);
    brassCollar.line(1, 1, 1, 14, BRASS_LIGHT);
    writePng('textures/block/brass_collar.png', brassCollar);

    // 7. orbital_guidance_computer (aerospace telemetry CRT console)
    const orbSide = drawBrushedPlate('fc:orb_side', AERO_DARK, AERO_MID, AERO_LIGHT, GUN_EDGE);
    orbSide.line(3, 12, 12, 12, CYAN_MID);
    writePng('textures/block/orbital_guidance_side.png', orbSide);

    const orbFront = drawBrushedPlate('fc:orb_front', AERO_DARK, AERO_MID, AERO_LIGHT, GUN_EDGE);
    // Blue orbital CRT screen
    orbFront.rect(2, 2, 12, 8, [12, 24, 52]);
    orbFront.boxOutline(2, 2, 12, 8, GUN_EDGE);
    // Planet sphere & orbital trajectory ellipse
    for (const [px, py] of [[6, 5], [7, 5], [6, 6], [7, 6]]) {
        orbFront.put(px, py, [68, 158, 242]);
    }
    for (const [ox, oy] of [[3, 7], [4, 6], [5, 4], [8, 3], [10, 4], [11, 5], [12, 7]]) {
        orbFront.put(ox, oy, CYAN_GLOW);
    }
    orbFront.put(11, 4, GOLD_LIGHT); // satellite blip
    // Keyboard & telemetry buttons
    orbFront.rect(3, 11, 10, 3, GUN_DEEP);
    for (const kx of [4, 6, 8, 10]) {
        orbFront.put(kx, 12, AERO_LIGHT);
    }
    orbFront.put(11, 12, [44, 212, 92]);
    writePng('textures/block/orbital_guidance_front.png', orbFront);

    // 8. rocket_launch_pad (scorched hazard-striped yellow/black & dark-steel exhaust grate)
    const padTop = makeCanvas(16, 16);
    padTop.fill(GUN_DARK);
    // Diagonal hazard stripe outer border (2px wide)
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const border = x < 2 || x >= 14 || y < 2 || y >= 14;
            if (border) {
                const yellow = ((x + y) % 4) < 2;
                padTop.put(x, y, yellow ? TURTLE_MID : [24, 24, 28]);
            }
        }
    }
    padTop.boxOutline(2, 2, 12, 12, GUN_EDGE);
    // Scorched dark-steel inner plate & recessed exhaust vents
    padTop.rect(3, 3, 10, 10, GUN_MID);
    padTop.boxOutline(4, 4, 8, 8, GUN_DEEP);
    for (let y = 5; y <= 10; y += 2) {
        padTop.line(5, y, 10, y, [18, 20, 24]);
        padTop.line(5, y + 1, 10, y + 1, [68, 72, 80]);
    }
    // Scorched burn tint in center
    padTop.rect(7, 7, 2, 2, [34, 30, 28]);
    writePng('textures/block/rocket_launch_pad_top.png', padTop);

    const padSide = makeCanvas(16, 16);
    padSide.fill(GUN_DARK);
    for (let x = 0; x < 16; x++) {
        const yellow = (x % 4) < 2;
        padSide.line(x, 0, x, 5, yellow ? TURTLE_MID : [24, 24, 28]);
    }
    padSide.boxOutline(0, 0, 16, 16, GUN_EDGE);
    padSide.line(1, 7, 14, 7, GUN_LIGHT);
    writePng('textures/block/rocket_launch_pad_side.png', padSide);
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
        faces[dir] = {uv: uv.map(v => Math.max(0, Math.min(16, v))), texture: tex};
    }
    return faces;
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
}

function generateBlockModelsAndStates() {
    // 1. computer_case_tier3 ([1,0,1]->[15,16,15] tower)
    writeJson('models/block/computer_case_tier3.json', {
        textures: {
            particle: `${NS}:block/computer_case_tier3_front`,
            front: `${NS}:block/computer_case_tier3_front`,
            side: `${NS}:block/computer_case_tier3_side`,
            top: `${NS}:block/computer_case_tier3_top`
        },
        display: DISPLAY,
        elements: [
            {
                from: [1, 0, 1],
                to: [15, 16, 15],
                faces: autoBoxFaces([1, 0, 1], [15, 16, 15], {
                    north: '#front',
                    south: '#side',
                    east: '#side',
                    west: '#side',
                    up: '#top',
                    down: '#top'
                })
            }
        ]
    });
    writeFacingBlockstate('computer_case_tier3');
    writeJson('models/item/computer_case_tier3.json', {parent: `${NS}:block/computer_case_tier3`});

    // 2. hologram_projector (stepped base + cyan lens ring + glowing voxel terrain projection)
    const holoBoxes = [
        {from: [1, 0, 1], to: [15, 4, 15], tex: {all: '#base'}},
        {from: [2, 4, 2], to: [14, 6, 14], tex: {all: '#base'}},
        {from: [4, 6, 4], to: [12, 8, 12], tex: {all: '#lens'}},
        // Holographic terrain/voxel cluster [5,9,5]->[11,15,11]
        {from: [5, 9, 5], to: [11, 10, 11], tex: {all: '#voxel'}},
        {from: [6, 10, 6], to: [10, 13, 10], tex: {all: '#voxel'}},
        {from: [7, 13, 7], to: [9, 15, 9], tex: {all: '#voxel'}},
        {from: [5, 10, 9], to: [7, 12, 11], tex: {all: '#voxel'}},
        {from: [9, 10, 5], to: [11, 12, 7], tex: {all: '#voxel'}}
    ];
    writeJson('models/block/hologram_projector.json', {
        textures: {
            particle: `${NS}:block/hologram_lens`,
            base: `${NS}:block/hologram_base`,
            lens: `${NS}:block/hologram_lens`,
            voxel: `${NS}:block/hologram_voxel`
        },
        display: DISPLAY,
        elements: holoBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/hologram_projector.json', {variants: {'': {model: `${NS}:block/hologram_projector`}}});
    writeJson('models/item/hologram_projector.json', {parent: `${NS}:block/hologram_projector`});

    // 3. mining_turtle_unit (cube robot [2,1,2]->[14,13,14] + treads + diamond pickaxe arm)
    const turtleBoxes = [
        {
            from: [2, 1, 2],
            to: [14, 13, 14],
            tex: {
                north: '#front',
                south: '#back',
                east: '#side',
                west: '#side',
                up: '#side',
                down: '#tread'
            }
        },
        // Left and right caterpillar treads
        {from: [1, 0, 1], to: [2, 4, 15], tex: {all: '#tread'}},
        {from: [14, 0, 1], to: [15, 4, 15], tex: {all: '#tread'}},
        // Side-mounted diamond pickaxe tool head
        {from: [14, 5, 5], to: [15.5, 9, 8], tex: {all: '#tread'}},
        {from: [14.25, 4, 1], to: [15.25, 11, 5], tex: {all: '#pick'}}
    ];
    writeJson('models/block/mining_turtle_unit.json', {
        textures: {
            particle: `${NS}:block/mining_turtle_front`,
            front: `${NS}:block/mining_turtle_front`,
            back: `${NS}:block/mining_turtle_back`,
            side: `${NS}:block/mining_turtle_side`,
            tread: `${NS}:block/mining_turtle_tread`,
            pick: `${NS}:block/mining_turtle_pick`
        },
        display: DISPLAY,
        elements: turtleBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeFacingBlockstate('mining_turtle_unit');
    writeJson('models/item/mining_turtle_unit.json', {parent: `${NS}:block/mining_turtle_unit`});

    // 4. pressure_chamber_wall
    writeJson('models/block/pressure_chamber_wall.json', {
        textures: {
            particle: `${NS}:block/pressure_chamber_wall`,
            all: `${NS}:block/pressure_chamber_wall`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/pressure_chamber_wall.json', {variants: {'': {model: `${NS}:block/pressure_chamber_wall`}}});
    writeJson('models/item/pressure_chamber_wall.json', {parent: `${NS}:block/pressure_chamber_wall`});

    // 5. air_compressor (finned body + cooling collars + brass intake + front gauge)
    const compBoxes = [
        {from: [0, 0, 0], to: [16, 4, 16], tex: {all: '#side'}},
        {from: [1, 4, 1], to: [15, 14, 15], tex: {all: '#side', north: '#front'}},
        {from: [0.5, 5, 0.5], to: [15.5, 6.5, 15.5], tex: {all: '#side'}},
        {from: [0.5, 8, 0.5], to: [15.5, 9.5, 15.5], tex: {all: '#side'}},
        {from: [0.5, 11, 0.5], to: [15.5, 12.5, 15.5], tex: {all: '#side'}},
        {from: [4, 14, 4], to: [12, 16, 12], tex: {all: '#brass'}},
        {from: [4, 5, 0], to: [12, 13, 1], tex: {all: '#side', north: '#front'}}
    ];
    writeJson('models/block/air_compressor.json', {
        textures: {
            particle: `${NS}:block/air_compressor_front`,
            front: `${NS}:block/air_compressor_front`,
            side: `${NS}:block/air_compressor_side`,
            brass: `${NS}:block/brass_collar`
        },
        display: DISPLAY,
        elements: compBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeFacingBlockstate('air_compressor');
    writeJson('models/item/air_compressor.json', {parent: `${NS}:block/air_compressor`});

    // 6. pneumatic_pressure_tube (hub + vertical/horizontal pipe [5,0,5]->[11,16,11] + brass collars)
    const tubeBoxes = [
        {from: [5, 0, 5], to: [11, 16, 11], tex: {all: '#tube'}},
        {from: [0, 5, 5], to: [16, 11, 11], tex: {all: '#tube'}},
        {from: [4, 4, 4], to: [12, 12, 12], tex: {all: '#tube'}},
        {from: [4.5, 1, 4.5], to: [11.5, 3, 11.5], tex: {all: '#brass'}},
        {from: [4.5, 13, 4.5], to: [11.5, 15, 11.5], tex: {all: '#brass'}},
        {from: [1, 4.5, 4.5], to: [3, 11.5, 11.5], tex: {all: '#brass'}},
        {from: [13, 4.5, 4.5], to: [15, 11.5, 11.5], tex: {all: '#brass'}}
    ];
    writeJson('models/block/pneumatic_pressure_tube.json', {
        textures: {
            particle: `${NS}:block/pneumatic_pressure_tube`,
            tube: `${NS}:block/pneumatic_pressure_tube`,
            brass: `${NS}:block/brass_collar`
        },
        display: DISPLAY,
        elements: tubeBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/pneumatic_pressure_tube.json', {variants: {'': {model: `${NS}:block/pneumatic_pressure_tube`}}});
    writeJson('models/item/pneumatic_pressure_tube.json', {parent: `${NS}:block/pneumatic_pressure_tube`});

    // 7. orbital_guidance_computer (stepped aerospace flight telemetry console)
    const orbBoxes = [
        {from: [0, 0, 0], to: [16, 8, 16], tex: {all: '#side'}},
        {from: [0, 8, 3], to: [16, 16, 16], tex: {all: '#side', north: '#front'}}
    ];
    writeJson('models/block/orbital_guidance_computer.json', {
        textures: {
            particle: `${NS}:block/orbital_guidance_front`,
            front: `${NS}:block/orbital_guidance_front`,
            side: `${NS}:block/orbital_guidance_side`
        },
        display: DISPLAY,
        elements: orbBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeFacingBlockstate('orbital_guidance_computer');
    writeJson('models/item/orbital_guidance_computer.json', {parent: `${NS}:block/orbital_guidance_computer`});

    // 8. rocket_launch_pad (5px scorched hazard-striped launch pad [0,0,0]->[16,5,16])
    const padBoxes = [
        {from: [0, 0, 0], to: [16, 3, 16], tex: {all: '#side', up: '#top', down: '#side'}},
        {from: [0, 3, 0], to: [4, 5, 4], tex: {all: '#side', up: '#top'}},
        {from: [12, 3, 0], to: [16, 5, 4], tex: {all: '#side', up: '#top'}},
        {from: [0, 3, 12], to: [4, 5, 16], tex: {all: '#side', up: '#top'}},
        {from: [12, 3, 12], to: [16, 5, 16], tex: {all: '#side', up: '#top'}},
        {from: [4, 3, 4], to: [12, 4.5, 12], tex: {all: '#side', up: '#top'}}
    ];
    writeJson('models/block/rocket_launch_pad.json', {
        textures: {
            particle: `${NS}:block/rocket_launch_pad_top`,
            top: `${NS}:block/rocket_launch_pad_top`,
            side: `${NS}:block/rocket_launch_pad_side`
        },
        display: DISPLAY,
        elements: padBoxes.map(b => ({from: b.from, to: b.to, faces: autoBoxFaces(b.from, b.to, b.tex)}))
    });
    writeJson('blockstates/rocket_launch_pad.json', {variants: {'': {model: `${NS}:block/rocket_launch_pad`}}});
    writeJson('models/item/rocket_launch_pad.json', {parent: `${NS}:block/rocket_launch_pad`});
}

function addCutoutOutline(c, outline = [20, 22, 26]) {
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
    addCutoutOutline(c);
    return c;
}

function generateItems() {
    // 1. lua_floppy_disk (blue 3.5-inch floppy with metal shutter)
    const floppy = makeCanvas(16, 16);
    floppy.rect(2, 2, 12, 12, [34, 92, 188]);
    floppy.put(13, 2, [0, 0, 0], 0); // notched corner
    floppy.line(2, 2, 12, 2, [82, 148, 242]);
    floppy.line(2, 13, 13, 13, [20, 56, 124]);
    // Metal sliding shutter (top)
    floppy.rect(4, 2, 7, 4, [186, 194, 206]);
    floppy.rect(8, 3, 2, 2, [44, 52, 66]);
    // White label (bottom)
    floppy.rect(4, 8, 8, 5, [238, 242, 246]);
    floppy.line(5, 9, 10, 9, [48, 126, 224]);
    floppy.line(5, 11, 9, 11, [120, 144, 178]);
    addCutoutOutline(floppy);
    writePng('textures/item/lua_floppy_disk.png', floppy);

    // 2. microchip_tier3 (gold-pinned black IC processor)
    const chip = makeCanvas(16, 16);
    for (const p of [4, 6, 8, 10]) {
        chip.put(p, 2, GOLD_LIGHT);
        chip.put(p, 13, GOLD_MID);
        chip.put(2, p, GOLD_LIGHT);
        chip.put(13, p, GOLD_MID);
    }
    chip.rect(3, 3, 10, 10, [32, 36, 44]);
    chip.boxOutline(3, 3, 10, 10, [18, 20, 24]);
    chip.rect(5, 5, 6, 6, [48, 54, 64]);
    chip.rect(6, 6, 4, 4, GOLD_MID);
    chip.put(7, 7, GOLD_LIGHT);
    addCutoutOutline(chip);
    writePng('textures/item/microchip_tier3.png', chip);

    // 3. printed_circuit_board (etched teal-green PCB with copper traces)
    const pcb = makeCanvas(16, 16);
    pcb.rect(2, 3, 12, 10, [24, 118, 86]);
    pcb.boxOutline(2, 3, 12, 10, [14, 72, 52]);
    pcb.line(4, 5, 11, 5, [224, 152, 54]);
    pcb.line(4, 10, 11, 10, [224, 152, 54]);
    pcb.line(6, 5, 6, 10, [224, 152, 54]);
    pcb.rect(8, 6, 3, 3, [26, 30, 36]);
    for (const px of [4, 7, 10, 12]) {
        pcb.put(px, 12, GOLD_LIGHT);
    }
    addCutoutOutline(pcb);
    writePng('textures/item/printed_circuit_board.png', pcb);

    // 4. pressure_gauge (brass round dial manometer with red needle)
    const gauge = makeCanvas(16, 16);
    for (let y = 2; y <= 13; y++) {
        for (let x = 2; x <= 13; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d <= 3.7) gauge.put(x, y, [240, 242, 246]);
            else if (d <= 5.4) gauge.put(x, y, x + y < 14 ? BRASS_LIGHT : d > 4.8 ? BRASS_DARK : BRASS_MID);
        }
    }
    gauge.put(5, 6, [44, 178, 68]);
    gauge.put(10, 6, [216, 48, 38]);
    gauge.line(7, 8, 10, 5, [216, 48, 38]);
    gauge.put(7, 8, GUN_EDGE);
    gauge.rect(7, 12, 2, 2, BRASS_DARK);
    addCutoutOutline(gauge);
    writePng('textures/item/pressure_gauge.png', gauge);

    // 5. compressed_iron_ingot (dark gunmetal compressed alloy ingot)
    writePng('textures/item/compressed_iron_ingot.png', drawIngot(GUN_DEEP, GUN_DARK, GUN_MID, GUN_LIGHT));

    // 6. pneumatic_wrench (orange-and-gunmetal air wrench)
    const wrench = makeCanvas(16, 16);
    for (let i = 3; i <= 10; i++) {
        const x = i, y = 15 - i;
        const grip = i <= 6;
        wrench.put(x, y, grip ? [236, 118, 28] : GUN_MID);
        wrench.put(x + 1, y, grip ? [174, 74, 16] : GUN_DARK);
        wrench.put(x, y - 1, grip ? [252, 168, 74] : GUN_LIGHT);
    }
    wrench.put(2, 13, BRASS_LIGHT); // air hose fitting
    wrench.rect(9, 2, 4, 3, GUN_MID);
    wrench.rect(11, 3, 3, 4, GUN_MID);
    wrench.put(12, 3, [0, 0, 0], 0);
    wrench.put(13, 2, [0, 0, 0], 0);
    wrench.put(10, 2, GUN_LIGHT);
    addCutoutOutline(wrench);
    writePng('textures/item/pneumatic_wrench.png', wrench);

    // 7. titanium_aluminide_ingot (bright aerospace silver-blue ingot)
    writePng('textures/item/titanium_aluminide_ingot.png', drawIngot(AERO_DARK, AERO_MID, AERO_LIGHT, AERO_SPEC));

    // 8. orbital_tracking_chip (white-and-gold satellite guidance module)
    const orbChip = makeCanvas(16, 16);
    orbChip.rect(3, 3, 10, 10, [232, 238, 246]);
    orbChip.boxOutline(3, 3, 10, 10, [148, 162, 182]);
    orbChip.boxOutline(4, 4, 8, 8, GOLD_MID);
    orbChip.rect(6, 6, 4, 4, CYAN_MID);
    orbChip.put(7, 7, CYAN_CORE);
    for (const p of [5, 7, 9, 11]) {
        orbChip.put(p, 2, GOLD_LIGHT);
        orbChip.put(p, 13, GOLD_DARK);
    }
    addCutoutOutline(orbChip);
    writePng('textures/item/orbital_tracking_chip.png', orbChip);

    const items = [
        'lua_floppy_disk',
        'microchip_tier3',
        'printed_circuit_board',
        'pressure_gauge',
        'compressed_iron_ingot',
        'pneumatic_wrench',
        'titanium_aluminide_ingot',
        'orbital_tracking_chip'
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
        [`block.${NS}.computer_case_tier3`]: 'Computer Case (Tier 3)',
        [`block.${NS}.hologram_projector`]: 'Hologram Projector',
        [`block.${NS}.mining_turtle_unit`]: 'Mining Turtle Unit',
        [`block.${NS}.pressure_chamber_wall`]: 'Pressure Chamber Wall',
        [`block.${NS}.air_compressor`]: 'Air Compressor',
        [`block.${NS}.pneumatic_pressure_tube`]: 'Pneumatic Pressure Tube',
        [`block.${NS}.orbital_guidance_computer`]: 'Orbital Guidance Computer',
        [`block.${NS}.rocket_launch_pad`]: 'Rocket Launch Pad',
        [`item.${NS}.lua_floppy_disk`]: 'Lua Floppy Disk',
        [`item.${NS}.microchip_tier3`]: 'Microchip (Tier 3)',
        [`item.${NS}.printed_circuit_board`]: 'Printed Circuit Board',
        [`item.${NS}.pressure_gauge`]: 'Pressure Gauge',
        [`item.${NS}.compressed_iron_ingot`]: 'Compressed Iron Ingot',
        [`item.${NS}.pneumatic_wrench`]: 'Pneumatic Wrench',
        [`item.${NS}.titanium_aluminide_ingot`]: 'Titanium Aluminide Ingot',
        [`item.${NS}.orbital_tracking_chip`]: 'Orbital Tracking Chip'
    });
}

generateBlockTextures();
generateBlockModelsAndStates();
generateItems();
generateLang();
console.log('Generated Forge Cybernetics assets into', ASSETS_ROOT);
