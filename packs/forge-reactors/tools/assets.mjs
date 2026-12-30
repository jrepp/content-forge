// Author textures, 3D block/item models, blockstates, and localization for Forge Reactors.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_reactors');
const NS = 'forge_reactors';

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

const LEAD_EDGE = [24, 27, 33];
const LEAD_DARK = [42, 47, 56];
const LEAD_MID = [72, 80, 94];
const LEAD_LIGHT = [118, 128, 144];
const HAZARD_YELLOW = [232, 184, 34];
const HAZARD_DARK = [34, 32, 28];
const COPPER_DARK = [138, 62, 32];
const COPPER_MID = [204, 108, 54];
const COPPER_LIGHT = [242, 166, 104];

function addCutoutOutline(c, outline = [22, 24, 28]) {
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

function drawShieldedPlate(targetKey, {hazardCorners = false, panelInset = 2} = {}) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(targetKey);
    c.fill(LEAD_MID);
    for (let y = 0; y < 16; y++) {
        const band = y % 4 === 0 ? 5 : y % 2 === 0 ? -3 : 0;
        for (let x = 0; x < 16; x++) {
            const grain = Math.round((rng() - 0.5) * 10) + band;
            c.put(x, y, shadeRgb(LEAD_MID, grain));
        }
    }
    c.boxOutline(0, 0, 16, 16, LEAD_EDGE);
    c.boxOutline(1, 1, 14, 14, LEAD_LIGHT);
    if (panelInset > 1) {
        c.boxOutline(panelInset, panelInset, 16 - panelInset * 2, 16 - panelInset * 2, LEAD_DARK);
    }
    for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
        c.put(rx, ry, hazardCorners ? HAZARD_YELLOW : LEAD_LIGHT);
        c.put(rx + (rx < 8 ? 1 : -1), ry + (ry < 8 ? 1 : -1), hazardCorners ? HAZARD_DARK : LEAD_EDGE);
    }
    return c;
}

function drawReactorChassis(targetKey) {
    const c = drawShieldedPlate(targetKey, {hazardCorners: true, panelInset: 2});
    c.rect(3, 3, 10, 10, mixRgb(LEAD_DARK, LEAD_MID, 0.35));
    c.boxOutline(3, 3, 10, 10, LEAD_EDGE);
    c.line(4, 3, 11, 3, LEAD_LIGHT);
    return c;
}

function generateBlockTextures() {
    // 1. reactor_casing: lead-graphite radiation-shielded heavy steel casing with hazard corner bolts
    const casing = drawShieldedPlate('forge_reactors:reactor_casing', {hazardCorners: true, panelInset: 2});
    casing.rect(3, 3, 10, 10, LEAD_DARK);
    casing.boxOutline(3, 3, 10, 10, LEAD_EDGE);
    for (let y = 4; y < 12; y++) {
        for (let x = 4; x < 12; x++) {
            const rib = (x + y) % 4 === 0;
            casing.put(x, y, rib ? mixRgb(LEAD_MID, LEAD_DARK, 0.4) : shadeRgb(LEAD_DARK, ((x ^ y) & 1) * 5));
        }
    }
    casing.rect(6, 6, 4, 4, LEAD_MID);
    casing.boxOutline(6, 6, 4, 4, LEAD_EDGE);
    casing.put(7, 7, HAZARD_YELLOW);
    casing.put(8, 8, LEAD_LIGHT);
    writePng('textures/block/reactor_casing.png', casing);

    // 2. reactor_panel_top & reactor_panel_side for controller & power tap
    const panelTop = drawShieldedPlate('forge_reactors:reactor_panel_top', {hazardCorners: false, panelInset: 2});
    panelTop.rect(4, 4, 8, 8, LEAD_DARK);
    panelTop.boxOutline(4, 4, 8, 8, LEAD_EDGE);
    panelTop.rect(6, 6, 4, 4, LEAD_MID);
    panelTop.put(6, 6, LEAD_LIGHT);
    panelTop.put(9, 9, LEAD_EDGE);
    writePng('textures/block/reactor_panel_top.png', panelTop);

    const panelSide = drawShieldedPlate('forge_reactors:reactor_panel_side', {hazardCorners: false, panelInset: 2});
    for (const vy of [5, 7, 9, 11]) {
        panelSide.line(4, vy, 11, vy, LEAD_EDGE);
        panelSide.line(4, vy + 1, 11, vy + 1, LEAD_LIGHT);
    }
    writePng('textures/block/reactor_panel_side.png', panelSide);

    // 3. reactor_controller_front: telemetry display (green/amber) + scram switch
    const ctrl = drawReactorChassis('forge_reactors:reactor_controller_front');
    // Telemetry screen on left/upper bay
    ctrl.rect(4, 4, 6, 6, [14, 28, 22]);
    ctrl.boxOutline(4, 4, 6, 6, LEAD_EDGE);
    // Green & amber core telemetry graph
    ctrl.put(5, 8, [56, 220, 110]);
    ctrl.put(6, 7, [56, 220, 110]);
    ctrl.put(7, 6, [142, 248, 120]);
    ctrl.put(8, 5, [246, 186, 44]);
    ctrl.line(5, 5, 6, 5, [42, 160, 82]);
    // Lower telemetry bar & status lights
    ctrl.line(4, 11, 8, 11, [56, 220, 110]);
    ctrl.put(9, 11, [246, 186, 44]);
    // Right side SCRAM switch housing + crimson button
    ctrl.rect(10, 4, 2, 8, [30, 34, 40]);
    ctrl.rect(10, 5, 2, 2, [224, 44, 44]);
    ctrl.put(10, 5, [255, 134, 120]);
    ctrl.put(11, 9, HAZARD_YELLOW);
    ctrl.put(11, 10, HAZARD_DARK);
    writePng('textures/block/reactor_controller_front.png', ctrl);

    // 4. reactor_glass: reinforced dark-steel containment frame around clear viewing pane
    const glass = makeCanvas(16, 16);
    glass.fill([0, 0, 0], 0);
    // 2px reinforced frame
    glass.boxOutline(0, 0, 16, 16, LEAD_EDGE);
    glass.boxOutline(1, 1, 14, 14, LEAD_DARK);
    // Riveted corner brackets
    for (const [bx, by] of [[1, 1], [13, 1], [1, 13], [13, 13]]) {
        glass.rect(bx, by, 2, 2, LEAD_MID);
        glass.put(bx, by, LEAD_LIGHT);
    }
    // Subtle translucent glass pane highlights
    for (const [gx, gy] of [[3, 4], [4, 3], [4, 4], [5, 3], [10, 11], [11, 10], [11, 11], [12, 10]]) {
        glass.put(gx, gy, [178, 236, 248], 136);
    }
    writePng('textures/block/reactor_glass.png', glass);

    // 5. fission_fuel_rod textures (endplate, glowing lime-emerald core, zircaloy strut)
    const endplate = makeCanvas(16, 16);
    endplate.fill([82, 92, 106]);
    endplate.boxOutline(0, 0, 16, 16, LEAD_EDGE);
    endplate.boxOutline(1, 1, 14, 14, [142, 156, 172]);
    endplate.rect(4, 4, 8, 8, [44, 52, 62]);
    endplate.rect(6, 6, 4, 4, [118, 236, 72]);
    endplate.put(7, 7, [212, 255, 164]);
    writePng('textures/block/fission_fuel_rod_endplate.png', endplate);

    const fuelCore = makeCanvas(16, 16);
    fuelCore.fill([72, 194, 56]);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const centerGlow = Math.abs(x - 7.5) <= 2.5;
            const spacer = y === 0 || y === 7 || y === 8 || y === 15;
            if (spacer) {
                fuelCore.put(x, y, y === 7 ? [42, 52, 58] : [58, 72, 78]);
            } else if (centerGlow) {
                fuelCore.put(x, y, (x === 7 || x === 8) ? [208, 255, 136] : [132, 242, 78]);
            } else {
                fuelCore.put(x, y, (x <= 1 || x >= 14) ? [42, 128, 38] : [78, 202, 58]);
            }
        }
    }
    writePng('textures/block/fission_fuel_rod_core.png', fuelCore);

    const strut = makeCanvas(16, 16);
    strut.fill([126, 138, 154]);
    for (let y = 0; y < 16; y++) {
        strut.line(0, y, 2, y, [78, 88, 102]);
        strut.line(6, y, 9, y, [184, 198, 214]);
        strut.line(13, y, 15, y, [62, 70, 82]);
    }
    writePng('textures/block/fission_fuel_rod_strut.png', strut);

    // 6. graphite_moderator: dark cross-hatched machined nuclear graphite block
    const graphite = makeCanvas(16, 16);
    const gRng = makeRng('forge_reactors:graphite_moderator');
    const gBase = [42, 46, 54];
    graphite.fill(gBase);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const hatchA = (x + y) % 4 === 0;
            const hatchB = (x - y + 16) % 4 === 0;
            const noise = Math.round((gRng() - 0.5) * 6);
            if (hatchA && hatchB) {
                graphite.put(x, y, [82, 90, 104]);
            } else if (hatchA || hatchB) {
                graphite.put(x, y, [24, 27, 32]);
            } else {
                graphite.put(x, y, shadeRgb(gBase, noise));
            }
        }
    }
    graphite.boxOutline(0, 0, 16, 16, [20, 22, 26]);
    graphite.boxOutline(1, 1, 14, 14, [66, 74, 86]);
    writePng('textures/block/graphite_moderator.png', graphite);

    // 7. cryotheum_cooler: frosted icy-cyan coolant core + dark cryo manifold frame
    const cryoFrame = drawShieldedPlate('forge_reactors:cryotheum_cooler_frame', {hazardCorners: false, panelInset: 2});
    cryoFrame.rect(4, 4, 8, 8, [22, 74, 96]);
    cryoFrame.boxOutline(4, 4, 8, 8, [16, 46, 62]);
    cryoFrame.rect(5, 5, 6, 6, [74, 212, 242]);
    cryoFrame.put(6, 6, [212, 250, 255]);
    cryoFrame.put(9, 9, [42, 166, 208]);
    writePng('textures/block/cryotheum_cooler_frame.png', cryoFrame);

    const cryoCore = makeCanvas(16, 16);
    const cRng = makeRng('forge_reactors:cryotheum_cooler_core');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const frost = (x + y * 2) % 5 === 0 || (x * 2 - y + 16) % 7 === 0;
            const d = Math.hypot(x - 7.5, y - 7.5);
            if (d < 3.2) {
                cryoCore.put(x, y, [210, 252, 255]);
            } else if (frost) {
                cryoCore.put(x, y, [142, 238, 252]);
            } else {
                cryoCore.put(x, y, shadeRgb([46, 182, 224], Math.round((cRng() - 0.5) * 18)));
            }
        }
    }
    cryoCore.boxOutline(0, 0, 16, 16, [26, 114, 152]);
    writePng('textures/block/cryotheum_cooler_core.png', cryoCore);

    // 8. rf_power_tap_front: high-voltage redstone-flux output bus with copper/crimson coils
    const tap = drawReactorChassis('forge_reactors:rf_power_tap_front');
    // Outer copper HV bus ring
    tap.boxOutline(4, 4, 8, 8, COPPER_MID);
    tap.line(5, 4, 10, 4, COPPER_LIGHT);
    tap.line(5, 11, 10, 11, COPPER_DARK);
    // Copper coil lugs
    for (const [cx, cy] of [[3, 5], [3, 9], [12, 5], [12, 9]]) {
        tap.rect(cx, cy, 1, 2, COPPER_MID);
        tap.put(cx, cy, COPPER_LIGHT);
    }
    // Glowing crimson RF core
    tap.rect(5, 5, 6, 6, [72, 16, 20]);
    tap.rect(6, 6, 4, 4, [216, 38, 46]);
    tap.rect(7, 7, 2, 2, [255, 168, 124]);
    // HV warning pin
    tap.put(3, 2, HAZARD_YELLOW);
    tap.put(12, 2, [216, 38, 46]);
    writePng('textures/block/rf_power_tap_front.png', tap);

    // 9. solar_array_top & solar_array_side: deep-blue gridded photovoltaic deck & metallic frame
    const solarTop = makeCanvas(16, 16);
    solarTop.fill([18, 46, 112]);
    for (let y = 1; y < 15; y++) {
        for (let x = 1; x < 15; x++) {
            const busbar = x === 5 || x === 10 || y === 5 || y === 10;
            if (busbar) {
                solarTop.put(x, y, [142, 184, 224]);
            } else if ((x + y) % 4 === 0) {
                solarTop.put(x, y, [32, 78, 162]);
            } else {
                solarTop.put(x, y, [20, 52, 124]);
            }
        }
    }
    solarTop.boxOutline(0, 0, 16, 16, LEAD_EDGE);
    solarTop.boxOutline(1, 1, 14, 14, [96, 114, 134]);
    writePng('textures/block/solar_array_top.png', solarTop);

    const solarSide = drawShieldedPlate('forge_reactors:solar_array_side', {hazardCorners: false, panelInset: 2});
    solarSide.line(2, 6, 13, 6, [52, 118, 198]);
    solarSide.line(2, 9, 13, 9, LEAD_EDGE);
    writePng('textures/block/solar_array_side.png', solarSide);
}

function cubeFaces(texturesByFace) {
    return Object.fromEntries(
        Object.entries(texturesByFace).map(([face, tex]) => [face, {uv: [0, 0, 16, 16], texture: tex, cullface: face}])
    );
}

function allFaces(uv, texture) {
    return {
        north: {uv, texture},
        south: {uv, texture},
        east: {uv, texture},
        west: {uv, texture},
        up: {uv, texture},
        down: {uv, texture}
    };
}

function generateBlockModelsAndStates() {
    // 1. reactor_casing
    writeJson('models/block/reactor_casing.json', {
        textures: {particle: `${NS}:block/reactor_casing`, all: `${NS}:block/reactor_casing`},
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/reactor_casing.json', {variants: {'': {model: `${NS}:block/reactor_casing`}}});
    writeJson('models/item/reactor_casing.json', {parent: `${NS}:block/reactor_casing`});

    // 2. reactor_controller & 7. rf_power_tap (orientable facing=north|east|south|west)
    for (const name of ['reactor_controller', 'rf_power_tap']) {
        writeJson(`models/block/${name}.json`, {
            textures: {
                particle: `${NS}:block/reactor_panel_side`,
                top: `${NS}:block/reactor_panel_top`,
                side: `${NS}:block/reactor_panel_side`,
                front: `${NS}:block/${name}_front`
            },
            display: DISPLAY,
            elements: [{
                from: [0, 0, 0],
                to: [16, 16, 16],
                faces: cubeFaces({up: '#top', down: '#top', north: '#front', south: '#side', east: '#side', west: '#side'})
            }]
        });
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

    // 3. reactor_glass
    writeJson('models/block/reactor_glass.json', {
        textures: {particle: `${NS}:block/reactor_glass`, all: `${NS}:block/reactor_glass`},
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/reactor_glass.json', {variants: {'': {model: `${NS}:block/reactor_glass`}}});
    writeJson('models/item/reactor_glass.json', {parent: `${NS}:block/reactor_glass`});

    // 4. fission_fuel_rod (3D multi-element fuel assembly)
    writeJson('models/block/fission_fuel_rod.json', {
        textures: {
            particle: `${NS}:block/fission_fuel_rod_core`,
            endplate: `${NS}:block/fission_fuel_rod_endplate`,
            fuel: `${NS}:block/fission_fuel_rod_core`,
            strut: `${NS}:block/fission_fuel_rod_strut`
        },
        display: DISPLAY,
        elements: [
            // Bottom endplate [2,0,2] -> [14,2,14]
            {
                from: [2, 0, 2],
                to: [14, 2, 14],
                faces: {
                    north: {uv: [2, 14, 14, 16], texture: '#endplate'},
                    south: {uv: [2, 14, 14, 16], texture: '#endplate'},
                    east: {uv: [2, 14, 14, 16], texture: '#endplate'},
                    west: {uv: [2, 14, 14, 16], texture: '#endplate'},
                    up: {uv: [2, 2, 14, 14], texture: '#endplate'},
                    down: {uv: [2, 2, 14, 14], texture: '#endplate', cullface: 'down'}
                }
            },
            // Top endplate [2,14,2] -> [14,16,14]
            {
                from: [2, 14, 2],
                to: [14, 16, 14],
                faces: {
                    north: {uv: [2, 0, 14, 2], texture: '#endplate'},
                    south: {uv: [2, 0, 14, 2], texture: '#endplate'},
                    east: {uv: [2, 0, 14, 2], texture: '#endplate'},
                    west: {uv: [2, 0, 14, 2], texture: '#endplate'},
                    up: {uv: [2, 2, 14, 14], texture: '#endplate', cullface: 'up'},
                    down: {uv: [2, 2, 14, 14], texture: '#endplate'}
                }
            },
            // Central glowing lime-emerald nuclear fuel column [5,2,5] -> [11,14,11]
            {
                from: [5, 2, 5],
                to: [11, 14, 11],
                faces: {
                    north: {uv: [5, 2, 11, 14], texture: '#fuel'},
                    south: {uv: [5, 2, 11, 14], texture: '#fuel'},
                    east: {uv: [5, 2, 11, 14], texture: '#fuel'},
                    west: {uv: [5, 2, 11, 14], texture: '#fuel'},
                    up: {uv: [5, 5, 11, 11], texture: '#fuel'},
                    down: {uv: [5, 5, 11, 11], texture: '#fuel'}
                }
            },
            // 4 thin corner zircaloy guide struts
            ...[
                [3, 2, 3, 4, 14, 4],
                [12, 2, 3, 13, 14, 4],
                [3, 2, 12, 4, 14, 13],
                [12, 2, 12, 13, 14, 13]
            ].map(([x0, y0, z0, x1, y1, z1]) => ({
                from: [x0, y0, z0],
                to: [x1, y1, z1],
                faces: {
                    north: {uv: [7, 2, 8, 14], texture: '#strut'},
                    south: {uv: [7, 2, 8, 14], texture: '#strut'},
                    east: {uv: [7, 2, 8, 14], texture: '#strut'},
                    west: {uv: [7, 2, 8, 14], texture: '#strut'},
                    up: {uv: [7, 7, 8, 8], texture: '#strut'},
                    down: {uv: [7, 7, 8, 8], texture: '#strut'}
                }
            }))
        ]
    });
    writeJson('blockstates/fission_fuel_rod.json', {variants: {'': {model: `${NS}:block/fission_fuel_rod`}}});
    writeJson('models/item/fission_fuel_rod.json', {parent: `${NS}:block/fission_fuel_rod`});

    // 5. graphite_moderator
    writeJson('models/block/graphite_moderator.json', {
        textures: {particle: `${NS}:block/graphite_moderator`, all: `${NS}:block/graphite_moderator`},
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/graphite_moderator.json', {variants: {'': {model: `${NS}:block/graphite_moderator`}}});
    writeJson('models/item/graphite_moderator.json', {parent: `${NS}:block/graphite_moderator`});

    // 6. cryotheum_cooler (3D frosted icy-cyan active reactor coolant module)
    writeJson('models/block/cryotheum_cooler.json', {
        textures: {
            particle: `${NS}:block/cryotheum_cooler_frame`,
            frame: `${NS}:block/cryotheum_cooler_frame`,
            core: `${NS}:block/cryotheum_cooler_core`
        },
        display: DISPLAY,
        elements: [
            {from: [0, 0, 0], to: [16, 2, 16], faces: allFaces([0, 0, 16, 2], '#frame')},
            {from: [0, 14, 0], to: [16, 16, 16], faces: allFaces([0, 0, 16, 2], '#frame')},
            {from: [1, 2, 1], to: [15, 14, 15], faces: allFaces([1, 2, 15, 14], '#core')},
            ...[
                [0, 2, 0, 3, 14, 3],
                [13, 2, 0, 16, 14, 3],
                [0, 2, 13, 3, 14, 16],
                [13, 2, 13, 16, 14, 16]
            ].map(([x0, y0, z0, x1, y1, z1]) => ({
                from: [x0, y0, z0],
                to: [x1, y1, z1],
                faces: allFaces([0, 2, 3, 14], '#frame')
            }))
        ]
    });
    writeJson('blockstates/cryotheum_cooler.json', {variants: {'': {model: `${NS}:block/cryotheum_cooler`}}});
    writeJson('models/item/cryotheum_cooler.json', {parent: `${NS}:block/cryotheum_cooler`});

    // 8. solar_array_panel (central pedestal [5,0,5]->[11,5,11] + deck [0,5,0]->[16,8,16])
    writeJson('models/block/solar_array_panel.json', {
        textures: {
            particle: `${NS}:block/solar_array_top`,
            top: `${NS}:block/solar_array_top`,
            side: `${NS}:block/solar_array_side`,
            pedestal: `${NS}:block/reactor_panel_side`
        },
        display: DISPLAY,
        elements: [
            {
                from: [5, 0, 5],
                to: [11, 5, 11],
                faces: {
                    north: {uv: [5, 11, 11, 16], texture: '#pedestal'},
                    south: {uv: [5, 11, 11, 16], texture: '#pedestal'},
                    east: {uv: [5, 11, 11, 16], texture: '#pedestal'},
                    west: {uv: [5, 11, 11, 16], texture: '#pedestal'},
                    up: {uv: [5, 5, 11, 11], texture: '#pedestal'},
                    down: {uv: [5, 5, 11, 11], texture: '#pedestal', cullface: 'down'}
                }
            },
            {
                from: [0, 5, 0],
                to: [16, 8, 16],
                faces: {
                    north: {uv: [0, 5, 16, 8], texture: '#side', cullface: 'north'},
                    south: {uv: [0, 5, 16, 8], texture: '#side', cullface: 'south'},
                    east: {uv: [0, 5, 16, 8], texture: '#side', cullface: 'east'},
                    west: {uv: [0, 5, 16, 8], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    down: {uv: [0, 0, 16, 16], texture: '#side'}
                }
            }
        ]
    });
    writeJson('blockstates/solar_array_panel.json', {variants: {'': {model: `${NS}:block/solar_array_panel`}}});
    writeJson('models/item/solar_array_panel.json', {parent: `${NS}:block/solar_array_panel`});
}

function drawIngot(dark, mid, light, outline = [22, 24, 28]) {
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
    c.line(5, 4, 10, 4, shadeRgb(light, 26));
    c.line(4, 6, 9, 6, shadeRgb(light, 16));
    addCutoutOutline(c, outline);
    return c;
}

function generateItems() {
    // 1. uranium_ingot (olive-emerald heavy actinide ingot)
    writePng('textures/item/uranium_ingot.png', drawIngot([42, 78, 34], [76, 138, 52], [128, 198, 78]));

    // 2. thorium_ingot (dark slate-silver ingot)
    writePng('textures/item/thorium_ingot.png', drawIngot([54, 60, 72], [104, 114, 132], [168, 180, 198]));

    // 3. yellorium_fuel_pellet (glowing yellow-lime cylindrical fuel pellet)
    const pellet = makeCanvas(16, 16);
    pellet.rect(5, 3, 6, 10, [154, 178, 30]);
    pellet.rect(6, 3, 4, 10, [224, 236, 48]);
    pellet.rect(7, 4, 2, 8, [246, 255, 148]);
    // Metallic cap rings top/bottom
    pellet.line(5, 3, 10, 3, [186, 198, 210]);
    pellet.line(5, 12, 10, 12, [96, 106, 118]);
    pellet.line(6, 2, 9, 2, [218, 228, 238]);
    pellet.line(6, 13, 9, 13, [76, 84, 96]);
    addCutoutOutline(pellet);
    writePng('textures/item/yellorium_fuel_pellet.png', pellet);

    // 4. cyanite_reprocessed_ingot (cool cyan-blue ingot)
    writePng('textures/item/cyanite_reprocessed_ingot.png', drawIngot([24, 92, 126], [46, 164, 204], [118, 224, 248]));

    // 5. graphite_bar (charcoal machined bar)
    const bar = makeCanvas(16, 16);
    for (let y = 5; y <= 10; y++) {
        for (let x = 2; x <= 13; x++) {
            const top = y <= 6;
            const groove = x === 5 || x === 10;
            bar.put(x, y, groove ? [24, 26, 30] : top ? [92, 100, 114] : y >= 9 ? [36, 40, 48] : [58, 64, 74]);
        }
    }
    bar.line(3, 5, 12, 5, [126, 136, 152]);
    addCutoutOutline(bar);
    writePng('textures/item/graphite_bar.png', bar);

    // 6. dimensional_shard (prismatic pale-cyan crystal shard)
    const shard = makeCanvas(16, 16);
    const poly = [
        [7, 2, 2], [6, 3, 4], [6, 4, 5], [5, 5, 6],
        [4, 6, 8], [4, 7, 8], [5, 8, 7], [5, 9, 6],
        [6, 10, 5], [6, 11, 4], [7, 12, 3], [7, 13, 2]
    ];
    for (const [x0, y, w] of poly) {
        for (let x = x0; x < x0 + w; x++) {
            const leftFacet = x < 7;
            const edge = x === x0 + w - 1 || y >= 11;
            shard.put(x, y, leftFacet ? [196, 250, 255] : edge ? [86, 178, 226] : [132, 234, 248]);
        }
    }
    shard.put(7, 4, [244, 255, 255]);
    shard.put(8, 7, [224, 198, 255]);
    shard.put(6, 9, [244, 255, 255]);
    addCutoutOutline(shard, [28, 54, 74]);
    writePng('textures/item/dimensional_shard.png', shard);

    // 7. radiation_dosimeter (handheld yellow/black Geiger badge)
    const dosi = makeCanvas(16, 16);
    dosi.rect(4, 2, 8, 12, HAZARD_YELLOW);
    dosi.boxOutline(4, 2, 8, 12, [172, 132, 18]);
    // Screen window
    dosi.rect(5, 4, 6, 4, [24, 34, 28]);
    dosi.line(6, 5, 8, 5, [72, 232, 110]);
    dosi.put(9, 6, [246, 186, 44]);
    // Trefoil/hazard bars
    dosi.rect(5, 9, 6, 4, HAZARD_DARK);
    dosi.put(6, 10, HAZARD_YELLOW);
    dosi.put(9, 10, HAZARD_YELLOW);
    dosi.put(7, 12, HAZARD_YELLOW);
    dosi.put(8, 12, HAZARD_YELLOW);
    dosi.put(6, 1, [96, 106, 118]); // clip loop
    dosi.put(9, 1, [96, 106, 118]);
    addCutoutOutline(dosi);
    writePng('textures/item/radiation_dosimeter.png', dosi);

    // 8. reactor_calibrator (insulated diagnostic probe tool)
    const cal = makeCanvas(16, 16);
    // Diagonal insulated handle & shaft
    for (let i = 3; i <= 11; i++) {
        const x = i, y = 15 - i;
        const grip = i <= 7;
        cal.put(x, y, grip ? HAZARD_YELLOW : [104, 116, 132]);
        cal.put(x + 1, y, grip ? [178, 132, 22] : [62, 70, 82]);
        cal.put(x, y - 1, grip ? [252, 218, 86] : [164, 178, 196]);
    }
    // Probe tip at top-right
    cal.rect(11, 2, 2, 2, [64, 228, 246]);
    cal.put(13, 2, [212, 252, 255]);
    cal.put(9, 5, [224, 52, 52]);
    addCutoutOutline(cal);
    writePng('textures/item/reactor_calibrator.png', cal);

    const items = [
        'uranium_ingot',
        'thorium_ingot',
        'yellorium_fuel_pellet',
        'cyanite_reprocessed_ingot',
        'graphite_bar',
        'dimensional_shard',
        'radiation_dosimeter',
        'reactor_calibrator'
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
        [`block.${NS}.reactor_casing`]: 'Reactor Casing',
        [`block.${NS}.reactor_controller`]: 'Reactor Controller',
        [`block.${NS}.reactor_glass`]: 'Reactor Glass',
        [`block.${NS}.fission_fuel_rod`]: 'Fission Fuel Rod',
        [`block.${NS}.graphite_moderator`]: 'Graphite Moderator',
        [`block.${NS}.cryotheum_cooler`]: 'Cryotheum Cooler',
        [`block.${NS}.rf_power_tap`]: 'RF Power Tap',
        [`block.${NS}.solar_array_panel`]: 'Solar Array Panel',
        [`item.${NS}.uranium_ingot`]: 'Uranium Ingot',
        [`item.${NS}.thorium_ingot`]: 'Thorium Ingot',
        [`item.${NS}.yellorium_fuel_pellet`]: 'Yellorium Fuel Pellet',
        [`item.${NS}.cyanite_reprocessed_ingot`]: 'Cyanite Reprocessed Ingot',
        [`item.${NS}.graphite_bar`]: 'Graphite Bar',
        [`item.${NS}.dimensional_shard`]: 'Dimensional Shard',
        [`item.${NS}.radiation_dosimeter`]: 'Radiation Dosimeter',
        [`item.${NS}.reactor_calibrator`]: 'Reactor Calibrator'
    });
}

generateBlockTextures();
generateBlockModelsAndStates();
generateItems();
generateLang();
console.log('Generated Forge Reactors assets into', ASSETS_ROOT);
