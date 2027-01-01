// Author textures, 3D block/item models, blockstates, and localization for Forge Machinery.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_machinery');
const NS = 'forge_machinery';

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

const STEEL_DARK = [48, 54, 62];
const STEEL_MID = [96, 106, 118];
const STEEL_LIGHT = [156, 168, 182];
const STEEL_EDGE = [32, 36, 42];
const COPPER_DARK = [132, 64, 34];
const COPPER_MID = [198, 106, 56];
const COPPER_LIGHT = [238, 164, 108];

function drawBrushedSteelPlate(targetKey, {rivets = true, panelInset = 2} = {}) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(targetKey);
    c.fill(STEEL_MID);
    for (let y = 0; y < 16; y++) {
        const streak = (y % 3 === 0 ? 6 : y % 2 === 0 ? -4 : 0);
        for (let x = 0; x < 16; x++) {
            const brush = Math.round((rng() - 0.5) * 10) + streak;
            c.put(x, y, shadeRgb(STEEL_MID, brush));
        }
    }
    c.boxOutline(0, 0, 16, 16, STEEL_EDGE);
    c.boxOutline(1, 1, 14, 14, STEEL_LIGHT);
    if (panelInset > 1) {
        c.boxOutline(panelInset, panelInset, 16 - panelInset * 2, 16 - panelInset * 2, STEEL_DARK);
    }
    if (rivets) {
        for (const [rx, ry] of [[2, 2], [13, 2], [2, 13], [13, 13]]) {
            c.put(rx, ry, STEEL_LIGHT);
            c.put(rx + (rx < 8 ? 1 : -1), ry + (ry < 8 ? 1 : -1), STEEL_EDGE);
        }
    }
    return c;
}

function drawMachineChassis(targetKey) {
    const c = drawBrushedSteelPlate(targetKey, {rivets: true, panelInset: 2});
    c.rect(3, 3, 10, 10, mixRgb(STEEL_DARK, STEEL_MID, 0.45));
    c.boxOutline(3, 3, 10, 10, STEEL_EDGE);
    c.line(4, 3, 11, 3, STEEL_LIGHT);
    return c;
}

function generateBlockTextures() {
    // 1. steel_top: brushed steel cap with recessed center port ring
    const top = drawBrushedSteelPlate('forge_machinery:steel_top', {rivets: true, panelInset: 2});
    top.rect(5, 5, 6, 6, STEEL_DARK);
    top.boxOutline(5, 5, 6, 6, STEEL_EDGE);
    top.rect(6, 6, 4, 4, mixRgb(STEEL_MID, STEEL_LIGHT, 0.35));
    top.put(6, 6, STEEL_LIGHT);
    top.put(9, 9, STEEL_DARK);
    writePng('textures/block/steel_top.png', top);

    // 2. steel_side: brushed steel side plate with intake vents
    const side = drawBrushedSteelPlate('forge_machinery:steel_side', {rivets: true, panelInset: 2});
    for (const vy of [5, 7, 9, 11]) {
        side.line(4, vy, 11, vy, STEEL_EDGE);
        side.line(4, vy + 1, 11, vy + 1, shadeRgb(STEEL_MID, 14));
    }
    writePng('textures/block/steel_side.png', side);

    // 3. steel_casing: structural cross-braced steel frame
    const casing = drawBrushedSteelPlate('forge_machinery:steel_casing', {rivets: true, panelInset: 2});
    casing.rect(3, 3, 10, 10, STEEL_DARK);
    for (let i = 3; i < 13; i++) {
        casing.put(i, i, STEEL_MID);
        casing.put(15 - i, i, STEEL_MID);
        casing.put(i, i + 1, STEEL_EDGE);
    }
    casing.rect(6, 6, 4, 4, STEEL_LIGHT);
    casing.boxOutline(6, 6, 4, 4, STEEL_EDGE);
    writePng('textures/block/steel_casing.png', casing);

    // 4. crusher_front: heavy steel jaws with interlocking iron teeth
    const crusher = drawMachineChassis('forge_machinery:crusher_front');
    crusher.rect(4, 4, 8, 8, [22, 24, 28]);
    // Upper and lower crusher jaw teeth
    for (const tx of [4, 6, 8, 10]) {
        crusher.rect(tx, 4, 1, 3, STEEL_LIGHT);
        crusher.put(tx, 7, [208, 216, 224]);
        crusher.rect(tx + 1, 9, 1, 3, STEEL_LIGHT);
        crusher.put(tx + 1, 8, [208, 216, 224]);
    }
    // Status LED & hopper slot
    crusher.put(12, 2, [244, 168, 36]);
    crusher.line(5, 13, 10, 13, COPPER_MID);
    writePng('textures/block/crusher_front.png', crusher);

    // 5. alloy_smelter_front: glowing amber furnace viewport
    const smelter = drawMachineChassis('forge_machinery:alloy_smelter_front');
    smelter.rect(4, 4, 8, 8, [40, 18, 10]);
    smelter.rect(5, 5, 6, 6, [218, 86, 18]);
    smelter.rect(5, 7, 6, 4, [246, 158, 36]);
    smelter.rect(6, 8, 4, 2, [255, 224, 112]);
    // Furnace grate bars
    smelter.line(6, 5, 6, 10, STEEL_EDGE);
    smelter.line(9, 5, 9, 10, STEEL_EDGE);
    smelter.put(3, 2, [246, 158, 36]);
    smelter.put(12, 2, [246, 158, 36]);
    writePng('textures/block/alloy_smelter_front.png', smelter);

    // 6. enrichment_chamber_front: twin teal centrifuge windows
    const enrich = drawMachineChassis('forge_machinery:enrichment_chamber_front');
    for (const wx of [4, 9]) {
        enrich.rect(wx, 4, 3, 8, [16, 68, 76]);
        enrich.rect(wx + 1, 5, 1, 6, [48, 216, 212]);
        enrich.put(wx + 1, 6, [180, 250, 248]);
        enrich.put(wx + 1, 9, [180, 250, 248]);
    }
    enrich.line(7, 4, 8, 4, COPPER_MID);
    enrich.line(7, 11, 8, 11, COPPER_MID);
    enrich.put(12, 2, [48, 216, 212]);
    writePng('textures/block/enrichment_chamber_front.png', enrich);

    // 7. electrolytic_separator_front: hydrogen/oxygen dual tank gauges + copper bridge
    const sep = drawMachineChassis('forge_machinery:electrolytic_separator_front');
    // Left tank (hydrogen - crimson/amber)
    sep.rect(4, 4, 3, 8, [46, 20, 24]);
    sep.rect(5, 6, 1, 5, [224, 68, 62]);
    sep.put(5, 6, [252, 168, 138]);
    // Right tank (oxygen - sky blue)
    sep.rect(9, 4, 3, 8, [18, 34, 58]);
    sep.rect(10, 5, 1, 6, [64, 178, 242]);
    sep.put(10, 5, [184, 232, 255]);
    // Central copper electrode bridge
    sep.rect(7, 5, 2, 6, COPPER_MID);
    sep.put(7, 6, COPPER_LIGHT);
    sep.put(8, 9, COPPER_DARK);
    writePng('textures/block/electrolytic_separator_front.png', sep);

    // 8. metallurgic_infuser_front: violet infusion core
    const infuser = drawMachineChassis('forge_machinery:metallurgic_infuser_front');
    infuser.rect(4, 4, 8, 8, [34, 18, 48]);
    infuser.rect(5, 5, 6, 6, [118, 42, 168]);
    infuser.rect(6, 6, 4, 4, [184, 72, 236]);
    infuser.rect(7, 7, 2, 2, [244, 186, 255]);
    infuser.put(4, 4, STEEL_LIGHT);
    infuser.put(11, 4, STEEL_LIGHT);
    infuser.put(4, 11, STEEL_LIGHT);
    infuser.put(11, 11, STEEL_LIGHT);
    infuser.put(12, 2, [184, 72, 236]);
    writePng('textures/block/metallurgic_infuser_front.png', infuser);

    // 9. flux_cell_front: cyan energy meter bar with copper/gold terminals
    const cell = drawMachineChassis('forge_machinery:flux_cell_front');
    cell.rect(5, 3, 6, 10, [18, 24, 32]);
    cell.boxOutline(5, 3, 6, 10, STEEL_EDGE);
    cell.rect(6, 4, 4, 8, [16, 146, 178]);
    cell.rect(7, 4, 2, 8, [74, 238, 252]);
    // Charge ticks
    for (const ty of [5, 7, 9, 11]) {
        cell.put(6, ty, [26, 72, 90]);
        cell.put(9, ty, [26, 72, 90]);
    }
    // Copper/gold terminals
    cell.rect(3, 4, 1, 8, COPPER_MID);
    cell.rect(12, 4, 1, 8, COPPER_MID);
    cell.put(3, 4, [244, 198, 46]);
    cell.put(12, 4, [244, 198, 46]);
    writePng('textures/block/flux_cell_front.png', cell);

    // 10. copper_flux_cable: dark rubber sleeve + gleaming copper conductor core
    const cable = makeCanvas(16, 16);
    cable.fill([34, 34, 40]);
    // Copper conductor core bands & sheathing
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const band = (x >= 5 && x <= 10) || (y >= 5 && y <= 10);
            if (band) {
                const highlight = (x === 7 || y === 7);
                const shadow = (x === 5 || x === 10 || y === 5 || y === 10);
                cable.put(x, y, shadow ? COPPER_DARK : highlight ? COPPER_LIGHT : COPPER_MID);
            } else if ((x + y) % 3 === 0) {
                cable.put(x, y, [46, 48, 56]);
            }
        }
    }
    // Dark rubber clamping collars
    cable.boxOutline(4, 4, 8, 8, [24, 26, 30]);
    cable.put(6, 6, [252, 206, 154]);
    cable.put(9, 9, COPPER_DARK);
    writePng('textures/block/copper_flux_cable.png', cable);
}

function cubeFaces(texturesByFace) {
    return Object.fromEntries(
        Object.entries(texturesByFace).map(([face, tex]) => [face, {uv: [0, 0, 16, 16], texture: tex, cullface: face}])
    );
}

function generateBlockModelsAndStates() {
    // 1. steel_casing (non-directional full cube)
    writeJson('models/block/steel_casing.json', {
        textures: {
            particle: `${NS}:block/steel_casing`,
            top: `${NS}:block/steel_top`,
            side: `${NS}:block/steel_casing`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#top', down: '#top', north: '#side', south: '#side', east: '#side', west: '#side'})
        }]
    });
    writeJson('blockstates/steel_casing.json', {
        variants: {'': {model: `${NS}:block/steel_casing`}}
    });
    writeJson('models/item/steel_casing.json', {parent: `${NS}:block/steel_casing`});

    // 2..7. 6 orientable machine blocks
    const machines = [
        'crusher',
        'alloy_smelter',
        'enrichment_chamber',
        'electrolytic_separator',
        'metallurgic_infuser',
        'flux_cell'
    ];
    for (const name of machines) {
        writeJson(`models/block/${name}.json`, {
            textures: {
                particle: `${NS}:block/steel_side`,
                top: `${NS}:block/steel_top`,
                side: `${NS}:block/steel_side`,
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

    // 8. copper_flux_cable (3D 6..10 core, six arms, multipart blockstate, 3D item model)
    const cableTex = `${NS}:block/copper_flux_cable`;
    writeJson('models/block/copper_flux_cable_core.json', {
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
    writeJson('models/block/copper_flux_cable_arm.json', {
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
    writeJson('models/block/copper_flux_cable.json', {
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
    conduitStates('copper_flux_cable');
    writeJson('models/item/copper_flux_cable.json', {parent: `${NS}:block/copper_flux_cable`});
}

function drawIngot(dark, mid, light, outline = [24, 24, 28]) {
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
    // Crisp specular ridge
    c.line(5, 4, 10, 4, shadeRgb(light, 26));
    c.line(4, 6, 9, 6, shadeRgb(light, 16));
    // Outline around alpha border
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
    return c;
}

function addCutoutOutline(c, outline = [24, 24, 28]) {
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

function drawDustPile(baseDark, baseMid, baseLight, fleckColor, seedKey) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(seedKey);
    const rows = [
        [7, 4, 2], [6, 5, 4], [5, 6, 6], [4, 7, 8],
        [3, 8, 10], [3, 9, 10], [2, 10, 12], [2, 11, 12], [4, 12, 8]
    ];
    for (const [x0, y, w] of rows) {
        for (let x = x0; x < x0 + w; x++) {
            const r = rng();
            const rgb = y <= 6 ? baseLight : y >= 11 ? baseDark : r > 0.78 ? fleckColor : r > 0.45 ? baseLight : baseMid;
            c.put(x, y, rgb);
        }
    }
    addCutoutOutline(c);
    return c;
}

function generateItems() {
    // 1. steel_ingot
    writePng('textures/item/steel_ingot.png', drawIngot(STEEL_DARK, STEEL_MID, STEEL_LIGHT));
    // 2. osmium_ingot
    writePng('textures/item/osmium_ingot.png', drawIngot([54, 78, 112], [102, 138, 182], [168, 206, 238]));
    // 3. bronze_ingot
    writePng('textures/item/bronze_ingot.png', drawIngot([126, 74, 28], [192, 126, 52], [236, 178, 92]));

    // 4. bronze_gear
    const gear = makeCanvas(16, 16);
    const bDark = [122, 72, 26], bMid = [194, 130, 54], bLight = [238, 182, 94];
    for (let y = 2; y <= 13; y++) {
        for (let x = 2; x <= 13; x++) {
            const dx = x - 7.5, dy = y - 7.5;
            const d = Math.hypot(dx, dy);
            if (d >= 2.1 && d <= 5.1) {
                gear.put(x, y, dx + dy < 0 ? bLight : d > 4.2 ? bDark : bMid);
            }
        }
    }
    for (const [tx, ty] of [[7, 2], [8, 2], [7, 13], [8, 13], [2, 7], [2, 8], [13, 7], [13, 8], [3, 3], [12, 3], [3, 12], [12, 12]]) {
        gear.put(tx, ty, tx + ty < 15 ? bLight : bDark);
    }
    addCutoutOutline(gear);
    writePng('textures/item/bronze_gear.png', gear);

    // 5. crushed_iron_dust
    writePng('textures/item/crushed_iron_dust.png', drawDustPile([92, 96, 104], [148, 154, 164], [204, 212, 222], [238, 244, 250], 'iron_dust'));

    // 6. crushed_copper_dust
    writePng('textures/item/crushed_copper_dust.png', drawDustPile([128, 60, 30], [198, 104, 52], [238, 158, 98], [72, 186, 168], 'copper_dust'));

    // 7. basic_control_circuit
    const circuit = makeCanvas(16, 16);
    circuit.rect(3, 3, 10, 10, [34, 128, 62]);
    circuit.boxOutline(3, 3, 10, 10, [22, 82, 40]);
    // Copper traces
    circuit.line(4, 5, 11, 5, [228, 178, 56]);
    circuit.line(4, 10, 11, 10, [228, 178, 56]);
    circuit.line(6, 4, 6, 11, [228, 178, 56]);
    circuit.line(9, 4, 9, 11, [228, 178, 56]);
    // Central IC chip
    circuit.rect(6, 6, 4, 4, [28, 32, 38]);
    circuit.put(7, 7, [76, 86, 98]);
    // Gold edge contacts
    for (const px of [5, 7, 9, 11]) {
        circuit.put(px, 2, [244, 198, 46]);
        circuit.put(px, 13, [244, 198, 46]);
    }
    addCutoutOutline(circuit);
    writePng('textures/item/basic_control_circuit.png', circuit);

    // 8. configurator_wrench
    const wrench = makeCanvas(16, 16);
    // Diagonal shaft
    for (let i = 3; i <= 11; i++) {
        const x = i, y = 15 - i;
        const grip = i <= 6;
        wrench.put(x, y, grip ? [28, 158, 174] : STEEL_MID);
        wrench.put(x + 1, y, grip ? [20, 112, 128] : STEEL_DARK);
        wrench.put(x, y - 1, grip ? [84, 224, 238] : STEEL_LIGHT);
    }
    // Wrench head jaws at top-right
    wrench.rect(9, 2, 4, 3, STEEL_MID);
    wrench.rect(11, 3, 3, 4, STEEL_MID);
    wrench.put(12, 3, [0, 0, 0], 0); // open jaw gap
    wrench.put(13, 2, [0, 0, 0], 0);
    wrench.put(10, 2, STEEL_LIGHT);
    wrench.put(13, 5, STEEL_DARK);
    addCutoutOutline(wrench);
    writePng('textures/item/configurator_wrench.png', wrench);

    const items = [
        'steel_ingot',
        'osmium_ingot',
        'bronze_ingot',
        'bronze_gear',
        'crushed_iron_dust',
        'crushed_copper_dust',
        'basic_control_circuit',
        'configurator_wrench'
    ];
    for (const item of items) {
        writeJson(`models/item/${item}.json`, {
            parent: 'minecraft:builtin/generated',
            textures: {layer0: `${NS}:item/${item}`}
        });
    }
}

// A north-facing arm is rotated to each of the six physical ports.
function conduitStates(name) {
    const root=NS+':block/'+name;
    const rotations={north:{},east:{y:90},south:{y:180},west:{y:270},up:{x:270},down:{x:90}};
    writeJson('blockstates/'+name+'.json',{multipart:[
        {apply:{model:root+'_core'}},
        ...Object.entries(rotations).map(([side,rotation])=>({
            when:{[side]:'true'},apply:{model:root+'_arm',...rotation}
        }))
    ]});
}

function fluidLine(name) {
    const root=NS+':block/'+name;
    const textures={particle:root,line:root};
    const face=uv=>({uv,texture:'#line'});
    const hub=face([4,4,12,12]);
    const core={from:[4,4,4],to:[12,12,12],faces:{
        north:hub,south:hub,east:hub,west:hub,up:hub,down:hub
    }};
    const side=face([0,5,4,11]),top=face([5,0,11,4]);
    const arm={from:[5,5,0],to:[11,11,4],faces:{east:side,west:side,up:top,down:top}};
    writeJson('models/block/'+name+'_core.json',{textures,elements:[core]});
    writeJson('models/block/'+name+'_arm.json',{textures,elements:[arm]});
    // Show the complete segment in the hand and inventory. Keep the exposed ends capped.
    const end=face([5,5,11,11]);
    writeJson('models/block/'+name+'.json',{textures,display:DISPLAY,elements:[
        core,{...arm,faces:{...arm.faces,north:end}},
        {from:[5,5,12],to:[11,11,16],faces:{...arm.faces,south:end}}
    ]});
    writeJson('models/item/'+name+'.json',{parent:root});
    conduitStates(name);
}

function generateFluidBlocks() {
    for (const [name,gas,tank] of [
        ['hydrogen_generator',true,false], ['liquid_tank',false,true], ['gas_tank',true,true],
        ['mechanical_pipe',false,false], ['pressurized_tube',true,false]
    ]) {
        const base=gas?[105,65,30]:[16,64,83];
        const stripe=gas?[235,144,48]:[17,163,196];
        const light=gas?[255,227,138]:[143,239,247];
        const c=makeCanvas(16,16);
        c.rect(0,0,16,16,STEEL_EDGE);
        c.rect(1,1,14,14,STEEL_DARK);
        c.rect(1,1,14,1,STEEL_LIGHT);
        c.rect(1,2,1,12,STEEL_MID);
        if(name==='hydrogen_generator'){
            // Paired pressure rails around a copper induction coil.
            for(const x of [2,11]){
                c.rect(x,3,3,10,STEEL_EDGE);
                c.rect(x+1,4,1,8,stripe);
                c.rect(x+1,4,1,2,light);
            }
            c.rect(5,2,6,12,STEEL_EDGE);
            for(const y of [3,6,9,12]){
                c.rect(5,y,6,2,COPPER_DARK);
                c.rect(5,y,5,1,COPPER_MID);
                c.rect(6,y,2,1,COPPER_LIGHT);
            }
            c.rect(6,5,4,6,STEEL_EDGE);
            for(const [x,y] of [[8,5],[7,6],[6,7],[7,7],[8,7],[8,8],[7,9]])
                c.put(x,y,[106,240,246]);
        }else if(tank){
            c.rect(3,2,10,12,STEEL_EDGE);
            c.rect(4,3,8,10,base);
            c.rect(4,3,1,9,stripe);
            c.rect(5,4,1,3,light);
            if(gas){
                // Raised chevrons distinguish pressure vessels without relying on hue.
                for(const y of [5,9])for(let i=-2;i<=2;i++)
                    c.rect(8+i,y+Math.abs(i),1,2,i===0?light:stripe);
            }else{
                c.rect(5,9,7,4,stripe);
                c.rect(5,9,4,1,light);
                c.rect(9,8,3,1,light);
            }
            for(const y of [3,6,9,12])c.rect(12,y,2,1,STEEL_LIGHT);
            for(const y of [1,14])c.rect(4,y,8,1,stripe);
        }else{
            for(const x of [0,11]){
                c.rect(x,5,5,6,STEEL_MID);
                c.rect(x,6,5,1,STEEL_LIGHT);
                c.rect(x,9,5,1,base);
                c.rect(5,x,6,5,STEEL_MID);
                c.rect(6,x,1,5,STEEL_LIGHT);
                c.rect(9,x,1,5,base);
            }
            c.rect(3,3,10,10,STEEL_EDGE);
            c.rect(4,4,8,8,stripe);
            c.rect(4,4,8,1,light);
            c.rect(5,5,6,6,base);
            c.rect(6,6,4,4,STEEL_EDGE);
            if(gas)for(const x of [6,9])c.rect(x,6,1,4,light);
            else c.rect(6,8,4,1,light);
        }
        for(const x of [2,13])for(const y of [2,13])c.put(x,y,STEEL_LIGHT);
        writePng('textures/block/'+name+'.png',c);
        if(!tank && name!=='hydrogen_generator'){
            fluidLine(name);
            continue;
        }
        const model=NS+':block/'+name;
        writeJson('models/block/'+name+'.json',{
            textures:{particle:model,side:model,top:tank?NS+':block/steel_top':model},
            display:DISPLAY,
            elements:[{from:[0,0,0],to:[16,16,16],faces:cubeFaces({
                up:'#top',down:'#top',north:'#side',south:'#side',east:'#side',west:'#side'
            })}]
        });
        writeJson('models/item/'+name+'.json',{parent:model});
        writeJson('blockstates/'+name+'.json',{variants:{'':{model}}});
    }
}

function generateLang() {
    writeJson('lang/en_us.json', {
        [`block.${NS}.hydrogen_generator`]: 'Hydrogen Generator',
        [`block.${NS}.liquid_tank`]: 'Liquid Tank',
        [`block.${NS}.gas_tank`]: 'Gas Tank',
        [`block.${NS}.mechanical_pipe`]: 'Mechanical Pipe',
        [`block.${NS}.pressurized_tube`]: 'Pressurized Tube',
        [`block.${NS}.steel_casing`]: 'Steel Casing',
        [`block.${NS}.crusher`]: 'Crusher',
        [`block.${NS}.alloy_smelter`]: 'Alloy Smelter',
        [`block.${NS}.enrichment_chamber`]: 'Enrichment Chamber',
        [`block.${NS}.electrolytic_separator`]: 'Electrolytic Separator',
        [`block.${NS}.metallurgic_infuser`]: 'Metallurgic Infuser',
        [`block.${NS}.flux_cell`]: 'Flux Cell',
        [`block.${NS}.copper_flux_cable`]: 'Copper Flux Cable',
        [`item.${NS}.steel_ingot`]: 'Steel Ingot',
        [`item.${NS}.osmium_ingot`]: 'Osmium Ingot',
        [`item.${NS}.bronze_ingot`]: 'Bronze Ingot',
        [`item.${NS}.bronze_gear`]: 'Bronze Gear',
        [`item.${NS}.crushed_iron_dust`]: 'Crushed Iron Dust',
        [`item.${NS}.crushed_copper_dust`]: 'Crushed Copper Dust',
        [`item.${NS}.basic_control_circuit`]: 'Basic Control Circuit',
        [`item.${NS}.configurator_wrench`]: 'Configurator Wrench',
        [`block.${NS}.steel_casing_slab`]: 'Steel Casing Slab',
        [`block.${NS}.steel_casing_stairs`]: 'Steel Casing Stairs',
        [`itemGroup.${NS}.main`]: 'Forge Machinery'
    });
}

if (!process.argv.includes('--fluids')) {
    generateBlockTextures();
    generateBlockModelsAndStates();
    generateItems();
}
generateFluidBlocks();
generateLang();
console.log('Generated Forge Machinery assets into', ASSETS_ROOT);
