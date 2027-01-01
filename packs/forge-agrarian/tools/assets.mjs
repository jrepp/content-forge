// Author textures, 3D block/item models, blockstates, and localization for Forge Agrarian.
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fitCuboidUV} from '../../../producers/model/cuboid-uv.mjs';
import {makeCanvas, makeRng, shadeRgb, mixRgb} from '../../../producers/raster/pixel-canvas.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS_ROOT = join(HERE, '..', 'src', 'main', 'resources', 'assets', 'forge_agrarian');
const NS = 'forge_agrarian';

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

// Shared material palettes
const OAK_DARK = [88, 56, 30];
const OAK_MID = [138, 92, 50];
const OAK_LIGHT = [178, 128, 76];

const TREATED_DARK = [58, 34, 16];
const TREATED_MID = [98, 58, 24];
const TREATED_LIGHT = [142, 88, 36];

const BRASS_DARK = [124, 88, 28];
const BRASS_MID = [196, 148, 54];
const BRASS_LIGHT = [242, 202, 98];

const IRON_EDGE = [24, 26, 30];
const IRON_DARK = [46, 50, 56];
const IRON_MID = [78, 84, 92];
const IRON_LIGHT = [126, 134, 144];

const HONEY_DARK = [164, 92, 16];
const HONEY_MID = [226, 152, 32];
const HONEY_LIGHT = [252, 214, 86];

const INFERIUM_DARK = [48, 124, 24];
const INFERIUM_MID = [112, 216, 42];
const INFERIUM_LIGHT = [196, 254, 108];

function addCutoutOutline(c, outline = [24, 22, 20]) {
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

function drawWoodPanel(targetKey, dark, mid, light, {horizontal = true, frame = true, brassCorners = false} = {}) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(targetKey);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const coord = horizontal ? y : x;
            const cross = horizontal ? x : y;
            const seam = coord % 4 === 0;
            const grain = Math.round((rng() - 0.5) * 14) + (((cross + coord * 2) % 5 === 0) ? 8 : 0);
            const base = seam ? dark : coord % 4 === 1 ? mixRgb(mid, light, 0.35) : mid;
            c.put(x, y, shadeRgb(base, grain));
        }
    }
    if (frame) {
        c.boxOutline(0, 0, 16, 16, dark);
        c.boxOutline(1, 1, 14, 14, light);
    }
    if (brassCorners) {
        for (const [bx, by] of [[0, 0], [14, 0], [0, 14], [14, 14]]) {
            c.rect(bx, by, 2, 2, BRASS_MID);
            c.put(bx, by, BRASS_LIGHT);
            c.put(bx + 1, by + 1, BRASS_DARK);
        }
    }
    return c;
}

function generateBlockTextures() {
    // 1. treated_wood_planks: warm creosote/seed-oil impregnated dark amber timber planks
    const planks = drawWoodPanel('forge_agrarian:treated_wood_planks', TREATED_DARK, TREATED_MID, TREATED_LIGHT, {
        horizontal: true,
        frame: false
    });
    for (const sy of [0, 4, 8, 12]) {
        planks.line(0, sy, 15, sy, TREATED_DARK);
        planks.line(0, sy + 1, 15, sy + 1, mixRgb(TREATED_MID, TREATED_LIGHT, 0.45));
    }
    // Staggered vertical plank joints and amber nail pegs
    for (const [jx, jy] of [[5, 1], [11, 5], [3, 9], [13, 13]]) {
        planks.line(jx, jy, jx, jy + 2, TREATED_DARK);
        planks.put(jx - 1, jy + 1, [42, 24, 12]);
        planks.put(jx + 1, jy + 1, TREATED_LIGHT);
    }
    writePng('textures/block/treated_wood_planks.png', planks);

    // 2. essence_farmland_top & essence_farmland_side
    const farmTop = makeCanvas(16, 16);
    const farmRng = makeRng('forge_agrarian:essence_farmland_top');
    const SOIL_DARK = [38, 24, 16];
    const SOIL_MID = [64, 42, 28];
    const SOIL_LIGHT = [86, 58, 38];
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const furrow = y % 4 === 0;
            const ridge = y % 4 === 2;
            const base = furrow ? SOIL_DARK : ridge ? SOIL_LIGHT : SOIL_MID;
            farmTop.put(x, y, shadeRgb(base, Math.round((farmRng() - 0.5) * 14)));
        }
    }
    // Glowing lime-green inferium soil veins threading across furrows
    const veinCoords = [
        [2, 1], [3, 1], [4, 2], [5, 2], [5, 3], [6, 4], [7, 4],
        [10, 2], [11, 2], [12, 3], [12, 4], [13, 5],
        [2, 7], [3, 8], [4, 8], [5, 9], [6, 9], [6, 10],
        [9, 8], [10, 9], [11, 9], [12, 10], [13, 10],
        [3, 13], [4, 13], [5, 14], [9, 13], [10, 14], [11, 14]
    ];
    for (const [vx, vy] of veinCoords) {
        farmTop.put(vx, vy, INFERIUM_MID);
        if ((vx + vy) % 3 === 0) farmTop.put(vx, vy, INFERIUM_LIGHT);
    }
    // Central irrigation shimmer
    farmTop.put(7, 7, INFERIUM_LIGHT);
    farmTop.put(8, 7, INFERIUM_MID);
    farmTop.put(8, 8, INFERIUM_LIGHT);
    writePng('textures/block/essence_farmland_top.png', farmTop);

    const farmSide = makeCanvas(16, 16);
    const sideRng = makeRng('forge_agrarian:essence_farmland_side');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const topBand = y <= 2;
            const base = topBand ? SOIL_MID : y >= 12 ? SOIL_DARK : mixRgb(SOIL_DARK, SOIL_MID, 0.55);
            farmSide.put(x, y, shadeRgb(base, Math.round((sideRng() - 0.5) * 16)));
        }
    }
    // Downward glowing inferium root veins
    for (const [vx, vy] of [
        [3, 2], [3, 3], [4, 4], [4, 5], [5, 6], [5, 7], [6, 8],
        [11, 1], [11, 2], [10, 3], [10, 4], [9, 5], [9, 6], [10, 7], [10, 8],
        [7, 10], [8, 11], [8, 12], [13, 9], [13, 10], [12, 11]
    ]) {
        farmSide.put(vx, vy, (vy % 2 === 0) ? INFERIUM_LIGHT : INFERIUM_MID);
    }
    writePng('textures/block/essence_farmland_side.png', farmSide);

    // 3. apiary_hive textures (front, side, roof, bottom)
    const HIVE_PAINT_DARK = [174, 126, 44];
    const HIVE_PAINT_MID = [224, 178, 74];
    const HIVE_PAINT_LIGHT = [246, 214, 122];

    const hiveSide = drawWoodPanel('forge_agrarian:apiary_hive_side', HIVE_PAINT_DARK, HIVE_PAINT_MID, HIVE_PAINT_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    // Natural oak trim rail and handle slot
    hiveSide.rect(4, 6, 8, 2, OAK_DARK);
    hiveSide.line(5, 6, 10, 6, OAK_MID);
    writePng('textures/block/apiary_hive_side.png', hiveSide);

    const hiveFront = drawWoodPanel('forge_agrarian:apiary_hive_front', HIVE_PAINT_DARK, HIVE_PAINT_MID, HIVE_PAINT_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    // Honeycomb inspection frame window
    hiveFront.rect(4, 3, 8, 6, OAK_DARK);
    hiveFront.boxOutline(4, 3, 8, 6, BRASS_MID);
    for (let y = 4; y < 8; y++) {
        for (let x = 5; x < 11; x++) {
            const cell = (x + y) % 2 === 0;
            hiveFront.put(x, y, cell ? HONEY_LIGHT : HONEY_MID);
        }
    }
    // Dark bee entrance slit above landing board
    hiveFront.rect(4, 11, 8, 2, [24, 16, 10]);
    hiveFront.line(4, 10, 11, 10, OAK_DARK);
    // Brass latch
    hiveFront.rect(7, 8, 2, 2, BRASS_LIGHT);
    writePng('textures/block/apiary_hive_front.png', hiveFront);

    const hiveRoof = drawWoodPanel('forge_agrarian:apiary_hive_roof', [96, 52, 22], [148, 86, 38], [192, 124, 62], {
        horizontal: false,
        frame: true
    });
    // Shingle lap lines
    for (const sy of [3, 7, 11]) {
        hiveRoof.line(1, sy, 14, sy, [84, 44, 18]);
        hiveRoof.line(1, sy + 1, 14, sy + 1, [204, 138, 72]);
    }
    writePng('textures/block/apiary_hive_roof.png', hiveRoof);

    const hiveBottom = drawWoodPanel('forge_agrarian:apiary_hive_bottom', OAK_DARK, OAK_MID, OAK_LIGHT, {
        horizontal: true,
        frame: true
    });
    writePng('textures/block/apiary_hive_bottom.png', hiveBottom);

    // 4. carpenter_bench textures (front, side, top)
    const carpSide = drawWoodPanel('forge_agrarian:carpenter_bench_side', OAK_DARK, OAK_MID, OAK_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    carpSide.rect(4, 5, 8, 6, TREATED_DARK);
    carpSide.boxOutline(4, 5, 8, 6, BRASS_MID);
    carpSide.rect(6, 7, 4, 2, IRON_MID);
    writePng('textures/block/carpenter_bench_side.png', carpSide);

    const carpFront = drawWoodPanel('forge_agrarian:carpenter_bench_front', OAK_DARK, OAK_MID, OAK_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    // Left: brass-framed glowing golden seed-oil sight gauge
    carpFront.rect(3, 3, 4, 10, [34, 40, 48]);
    carpFront.boxOutline(3, 3, 4, 10, BRASS_MID);
    carpFront.rect(4, 5, 2, 7, HONEY_MID);
    carpFront.line(4, 5, 5, 5, HONEY_LIGHT);
    carpFront.line(4, 6, 4, 10, HONEY_LIGHT);
    for (const ty of [5, 8, 11]) carpFront.put(3, ty, BRASS_LIGHT);
    // Right: blueprint & tool drawer with brass pull
    carpFront.rect(8, 4, 5, 4, TREATED_MID);
    carpFront.boxOutline(8, 4, 5, 4, OAK_DARK);
    carpFront.line(10, 6, 11, 6, BRASS_LIGHT);
    carpFront.rect(8, 9, 5, 4, TREATED_DARK);
    carpFront.boxOutline(8, 9, 5, 4, OAK_DARK);
    carpFront.line(10, 11, 11, 11, BRASS_LIGHT);
    writePng('textures/block/carpenter_bench_front.png', carpFront);

    const carpTop = drawWoodPanel('forge_agrarian:carpenter_bench_top', OAK_DARK, OAK_MID, OAK_LIGHT, {
        horizontal: false,
        frame: true,
        brassCorners: true
    });
    // Carpentry 3x3 inlay grid & seed-oil channel
    carpTop.rect(3, 3, 10, 10, mixRgb(OAK_MID, OAK_LIGHT, 0.35));
    carpTop.boxOutline(3, 3, 10, 10, BRASS_DARK);
    for (const g of [6, 9]) {
        carpTop.line(4, g, 11, g, OAK_DARK);
        carpTop.line(g, 4, g, 11, OAK_DARK);
    }
    carpTop.rect(4, 10, 2, 2, HONEY_MID);
    writePng('textures/block/carpenter_bench_top.png', carpTop);

    // 5. thermionic_fabricator textures (front, side, top, tube)
    const MAHOG_DARK = [66, 26, 20];
    const MAHOG_MID = [112, 46, 34];
    const MAHOG_LIGHT = [156, 74, 54];

    const thermSide = drawWoodPanel('forge_agrarian:thermionic_fabricator_side', MAHOG_DARK, MAHOG_MID, MAHOG_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    for (const vy of [5, 7, 9, 11]) {
        thermSide.line(4, vy, 11, vy, IRON_EDGE);
        thermSide.line(4, vy + 1, 11, vy + 1, BRASS_DARK);
    }
    writePng('textures/block/thermionic_fabricator_side.png', thermSide);

    const thermFront = drawWoodPanel('forge_agrarian:thermionic_fabricator_front', MAHOG_DARK, MAHOG_MID, MAHOG_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    // Recessed vacuum-tube chamber window
    thermFront.rect(3, 3, 10, 7, [28, 20, 18]);
    thermFront.boxOutline(3, 3, 10, 7, BRASS_MID);
    // Two glowing amber vacuum tubes inside window
    for (const tx of [5, 9]) {
        thermFront.rect(tx, 4, 2, 5, [238, 126, 28]);
        thermFront.put(tx, 5, [255, 224, 120]);
        thermFront.put(tx + 1, 6, [255, 188, 64]);
        thermFront.line(tx, 9, tx + 1, 9, BRASS_LIGHT);
    }
    // Molten glass crucible slot at bottom
    thermFront.rect(4, 11, 8, 3, [46, 18, 10]);
    thermFront.rect(5, 12, 6, 1, [252, 168, 42]);
    thermFront.put(7, 12, [255, 238, 164]);
    writePng('textures/block/thermionic_fabricator_front.png', thermFront);

    const thermTop = makeCanvas(16, 16);
    thermTop.fill(IRON_DARK);
    thermTop.boxOutline(0, 0, 16, 16, IRON_EDGE);
    thermTop.boxOutline(1, 1, 14, 14, BRASS_MID);
    thermTop.rect(4, 4, 8, 8, MAHOG_DARK);
    thermTop.boxOutline(5, 5, 6, 6, BRASS_LIGHT);
    thermTop.rect(6, 6, 4, 4, [242, 132, 32]);
    thermTop.rect(7, 7, 2, 2, [255, 230, 128]);
    writePng('textures/block/thermionic_fabricator_top.png', thermTop);

    const thermTube = makeCanvas(16, 16);
    thermTube.fill([244, 142, 34]);
    thermTube.boxOutline(0, 0, 16, 16, [186, 86, 20]);
    thermTube.rect(4, 3, 8, 9, [255, 204, 78]);
    thermTube.rect(6, 4, 4, 7, [255, 244, 178]);
    thermTube.rect(0, 12, 16, 4, BRASS_MID);
    thermTube.line(0, 12, 15, 12, BRASS_LIGHT);
    thermTube.line(0, 15, 15, 15, BRASS_DARK);
    writePng('textures/block/thermionic_tube.png', thermTube);

    // 6. seed_reprocessor textures (front, side, top)
    const REPROC_DARK = [34, 52, 38];
    const REPROC_MID = [56, 84, 62];
    const REPROC_LIGHT = [88, 128, 94];

    const seedSide = drawWoodPanel('forge_agrarian:seed_reprocessor_side', REPROC_DARK, REPROC_MID, REPROC_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    seedSide.rect(4, 4, 8, 8, IRON_DARK);
    seedSide.boxOutline(4, 4, 8, 8, IRON_EDGE);
    seedSide.line(5, 7, 10, 7, INFERIUM_MID);
    seedSide.line(5, 8, 10, 8, INFERIUM_DARK);
    writePng('textures/block/seed_reprocessor_side.png', seedSide);

    const seedFront = drawWoodPanel('forge_agrarian:seed_reprocessor_front', REPROC_DARK, REPROC_MID, REPROC_LIGHT, {
        horizontal: true,
        frame: true,
        brassCorners: true
    });
    // Seed & essence infusion glass cylinder
    seedFront.rect(4, 3, 8, 9, [20, 32, 24]);
    seedFront.boxOutline(4, 3, 8, 9, IRON_LIGHT);
    seedFront.rect(5, 5, 6, 6, INFERIUM_DARK);
    seedFront.rect(6, 6, 4, 4, INFERIUM_MID);
    // Suspended golden seeds inside green essence stream
    seedFront.put(6, 5, HONEY_LIGHT);
    seedFront.put(9, 7, HONEY_LIGHT);
    seedFront.put(7, 9, HONEY_MID);
    seedFront.put(8, 7, INFERIUM_LIGHT);
    seedFront.put(12, 2, INFERIUM_LIGHT);
    writePng('textures/block/seed_reprocessor_front.png', seedFront);

    const seedTop = makeCanvas(16, 16);
    seedTop.fill(IRON_MID);
    seedTop.boxOutline(0, 0, 16, 16, IRON_EDGE);
    seedTop.boxOutline(1, 1, 14, 14, REPROC_LIGHT);
    seedTop.rect(3, 3, 10, 10, [22, 30, 24]);
    seedTop.boxOutline(3, 3, 10, 10, BRASS_MID);
    seedTop.boxOutline(5, 5, 6, 6, INFERIUM_MID);
    seedTop.rect(6, 6, 4, 4, INFERIUM_LIGHT);
    writePng('textures/block/seed_reprocessor_top.png', seedTop);

    // 7. cooking_pot textures (iron, broth)
    const potIron = makeCanvas(16, 16);
    const potRng = makeRng('forge_agrarian:cooking_pot_iron');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const rim = y <= 1;
            const soot = y >= 12;
            const base = rim ? IRON_LIGHT : soot ? IRON_EDGE : IRON_DARK;
            potIron.put(x, y, shadeRgb(base, Math.round((potRng() - 0.5) * 14)));
        }
    }
    potIron.line(0, 2, 15, 2, IRON_MID);
    potIron.boxOutline(0, 0, 16, 16, IRON_EDGE);
    writePng('textures/block/cooking_pot_iron.png', potIron);

    const potBroth = makeCanvas(16, 16);
    const brothRng = makeRng('forge_agrarian:cooking_pot_broth');
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            const base = d < 4.5 ? [232, 164, 46] : [188, 114, 28];
            potBroth.put(x, y, shadeRgb(base, Math.round((brothRng() - 0.5) * 18)));
        }
    }
    // Floating carrot, herb, and potato stew chunks
    potBroth.rect(4, 5, 2, 2, [238, 112, 32]);
    potBroth.rect(10, 4, 2, 2, [82, 164, 44]);
    potBroth.rect(6, 10, 2, 2, [238, 224, 164]);
    potBroth.rect(10, 9, 2, 2, [212, 54, 42]);
    potBroth.put(7, 7, [255, 238, 162]);
    potBroth.put(8, 6, [255, 238, 162]);
    writePng('textures/block/cooking_pot_broth.png', potBroth);

    // 8. presser_vat textures (oak barrel with iron hoops, pulp, iron gantry)
    const vatOak = drawWoodPanel('forge_agrarian:presser_vat_oak', OAK_DARK, OAK_MID, OAK_LIGHT, {
        horizontal: false,
        frame: true
    });
    // Horizontal iron barrel hoop bands
    for (const hy of [3, 11]) {
        vatOak.rect(0, hy, 16, 2, IRON_DARK);
        vatOak.line(0, hy, 15, hy, IRON_LIGHT);
        vatOak.line(0, hy + 1, 15, hy + 1, IRON_EDGE);
        for (const rx of [2, 7, 13]) vatOak.put(rx, hy, BRASS_LIGHT);
    }
    writePng('textures/block/presser_vat_oak.png', vatOak);

    const vatPulp = makeCanvas(16, 16);
    const pulpRng = makeRng('forge_agrarian:presser_vat_pulp');
    // Smooth warm amber-gold juice pool with soft recessed inner rim shading
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            const rimDist = Math.min(x, y, 15 - x, 15 - y);
            const base = rimDist <= 2
                ? mixRgb(HONEY_DARK, HONEY_MID, 0.25)
                : d < 4.5
                    ? mixRgb(HONEY_MID, HONEY_LIGHT, 0.35)
                    : HONEY_MID;
            vatPulp.put(x, y, shadeRgb(base, Math.round((pulpRng() - 0.5) * 10)));
        }
    }
    // Soft recessed oak-and-shadow inner vat border
    vatPulp.boxOutline(0, 0, 16, 16, OAK_DARK);
    vatPulp.boxOutline(1, 1, 14, 14, TREATED_DARK);
    vatPulp.boxOutline(2, 2, 12, 12, [132, 74, 18]);

    // Cohesive 2-4px crushed honeycomb & orchard-fruit pulp clusters
    // Upper-left crushed honeycomb comb cluster (3x3)
    vatPulp.rect(4, 4, 3, 2, HONEY_LIGHT);
    vatPulp.rect(5, 5, 2, 2, [254, 232, 142]);
    vatPulp.put(4, 6, HONEY_DARK);

    // Upper-right orchard apple/fruit mash cluster (3x2)
    vatPulp.rect(9, 4, 3, 2, [218, 86, 42]);
    vatPulp.put(10, 4, [242, 134, 66]);
    vatPulp.put(11, 5, [176, 58, 28]);

    // Lower-left pressed orchard fruit & wax cluster (3x2)
    vatPulp.rect(4, 10, 3, 2, [224, 102, 46]);
    vatPulp.put(5, 10, [246, 156, 78]);
    vatPulp.put(4, 11, [176, 66, 28]);

    // Lower-right golden honeycomb wax cluster (3x3)
    vatPulp.rect(9, 9, 3, 3, HONEY_LIGHT);
    vatPulp.rect(10, 10, 2, 2, [254, 232, 142]);
    vatPulp.put(9, 11, HONEY_DARK);

    // Central honey-juice gleam beside press shaft
    vatPulp.rect(7, 7, 2, 2, [252, 224, 114]);
    vatPulp.put(7, 7, [255, 246, 198]);
    writePng('textures/block/presser_vat_pulp.png', vatPulp);

    const vatIron = makeCanvas(16, 16);
    vatIron.fill(IRON_MID);
    vatIron.boxOutline(0, 0, 16, 16, IRON_EDGE);
    vatIron.line(1, 1, 14, 1, IRON_LIGHT);
    for (let y = 2; y < 14; y += 2) {
        vatIron.line(2, y, 13, y, IRON_DARK);
        vatIron.line(2, y + 1, 13, y + 1, IRON_LIGHT);
    }
    writePng('textures/block/presser_vat_iron.png', vatIron);
}

function cubeFaces(texturesByFace, cull = true) {
    return Object.fromEntries(
        Object.entries(texturesByFace).map(([face, tex]) => [
            face,
            cull ? {uv: [0, 0, 16, 16], texture: tex, cullface: face} : {uv: [0, 0, 16, 16], texture: tex}
        ])
    );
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
    // 1. apiary_hive (3D painted timber box [1,0,1]->[15,14,15], pitched roof [0,14,0]->[16,16,16], landing board)
    writeJson('models/block/apiary_hive.json', {
        textures: {
            particle: `${NS}:block/apiary_hive_side`,
            front: `${NS}:block/apiary_hive_front`,
            side: `${NS}:block/apiary_hive_side`,
            roof: `${NS}:block/apiary_hive_roof`,
            bottom: `${NS}:block/apiary_hive_bottom`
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
                    down: {uv: [1, 1, 15, 15], texture: '#bottom', cullface: 'down'}
                }
            },
            {
                from: [0, 14, 0],
                to: [16, 15, 16],
                faces: {
                    north: {uv: [0, 14, 16, 15], texture: '#roof', cullface: 'north'},
                    south: {uv: [0, 14, 16, 15], texture: '#roof', cullface: 'south'},
                    east: {uv: [0, 14, 16, 15], texture: '#roof', cullface: 'east'},
                    west: {uv: [0, 14, 16, 15], texture: '#roof', cullface: 'west'},
                    up: {uv: [0, 0, 16, 16], texture: '#roof'},
                    down: {uv: [0, 0, 16, 16], texture: '#bottom'}
                }
            },
            {
                from: [2, 15, 0],
                to: [14, 16, 16],
                faces: {
                    north: {uv: [2, 13, 14, 14], texture: '#roof', cullface: 'north'},
                    south: {uv: [2, 13, 14, 14], texture: '#roof', cullface: 'south'},
                    east: {uv: [0, 13, 16, 14], texture: '#roof'},
                    west: {uv: [0, 13, 16, 14], texture: '#roof'},
                    up: {uv: [2, 0, 14, 16], texture: '#roof', cullface: 'up'}
                }
            },
            {
                from: [4, 2, 0],
                to: [12, 3, 1],
                faces: {
                    north: {uv: [4, 13, 12, 14], texture: '#bottom', cullface: 'north'},
                    east: {uv: [0, 13, 1, 14], texture: '#bottom'},
                    west: {uv: [0, 13, 1, 14], texture: '#bottom'},
                    up: {uv: [4, 0, 12, 1], texture: '#bottom'},
                    down: {uv: [4, 0, 12, 1], texture: '#bottom'}
                }
            }
        ]
    });
    writeFacingBlockstate('apiary_hive');
    writeJson('models/item/apiary_hive.json', {parent: `${NS}:block/apiary_hive`});

    // 2. carpenter_bench (brass-and-oak fluid carpentry machine with seed-oil sight gauge)
    writeJson('models/block/carpenter_bench.json', {
        textures: {
            particle: `${NS}:block/carpenter_bench_side`,
            front: `${NS}:block/carpenter_bench_front`,
            side: `${NS}:block/carpenter_bench_side`,
            top: `${NS}:block/carpenter_bench_top`
        },
        display: DISPLAY,
        elements: [
            {
                from: [0, 0, 0],
                to: [16, 14, 16],
                faces: {
                    north: {uv: [0, 2, 16, 16], texture: '#front', cullface: 'north'},
                    south: {uv: [0, 2, 16, 16], texture: '#side', cullface: 'south'},
                    east: {uv: [0, 2, 16, 16], texture: '#side', cullface: 'east'},
                    west: {uv: [0, 2, 16, 16], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'}
                }
            },
            {
                from: [1, 14, 11],
                to: [15, 16, 15],
                faces: {
                    north: {uv: [1, 0, 15, 2], texture: '#side'},
                    south: {uv: [1, 0, 15, 2], texture: '#side'},
                    east: {uv: [11, 0, 15, 2], texture: '#side'},
                    west: {uv: [1, 0, 5, 2], texture: '#side'},
                    up: {uv: [1, 11, 15, 15], texture: '#top', cullface: 'up'}
                }
            },
            {
                from: [5, 14, 1],
                to: [11, 15, 3],
                faces: {
                    north: {uv: [5, 1, 11, 2], texture: '#front'},
                    south: {uv: [5, 1, 11, 2], texture: '#front'},
                    east: {uv: [1, 1, 3, 2], texture: '#side'},
                    west: {uv: [1, 1, 3, 2], texture: '#side'},
                    up: {uv: [5, 1, 11, 3], texture: '#top'}
                }
            }
        ]
    });
    writeFacingBlockstate('carpenter_bench');
    writeJson('models/item/carpenter_bench.json', {parent: `${NS}:block/carpenter_bench`});

    // 3. thermionic_fabricator (vacuum-tube glassworks fabricator with glowing amber tubes)
    writeJson('models/block/thermionic_fabricator.json', {
        textures: {
            particle: `${NS}:block/thermionic_fabricator_side`,
            front: `${NS}:block/thermionic_fabricator_front`,
            side: `${NS}:block/thermionic_fabricator_side`,
            top: `${NS}:block/thermionic_fabricator_top`,
            tube: `${NS}:block/thermionic_tube`
        },
        display: DISPLAY,
        elements: [
            {
                from: [0, 0, 0],
                to: [16, 13, 16],
                faces: {
                    north: {uv: [0, 3, 16, 16], texture: '#front', cullface: 'north'},
                    south: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'south'},
                    east: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'east'},
                    west: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'}
                }
            },
            {
                from: [3, 13, 4],
                to: [6, 16, 7],
                faces: {
                    north: {uv: [2, 0, 14, 16], texture: '#tube'},
                    south: {uv: [2, 0, 14, 16], texture: '#tube'},
                    east: {uv: [2, 0, 14, 16], texture: '#tube'},
                    west: {uv: [2, 0, 14, 16], texture: '#tube'},
                    up: {uv: [4, 4, 12, 12], texture: '#tube', cullface: 'up'}
                }
            },
            {
                from: [10, 13, 4],
                to: [13, 16, 7],
                faces: {
                    north: {uv: [2, 0, 14, 16], texture: '#tube'},
                    south: {uv: [2, 0, 14, 16], texture: '#tube'},
                    east: {uv: [2, 0, 14, 16], texture: '#tube'},
                    west: {uv: [2, 0, 14, 16], texture: '#tube'},
                    up: {uv: [4, 4, 12, 12], texture: '#tube', cullface: 'up'}
                }
            },
            {
                from: [6, 13, 9],
                to: [10, 15, 13],
                faces: {
                    north: {uv: [4, 0, 12, 8], texture: '#top'},
                    south: {uv: [4, 0, 12, 8], texture: '#top'},
                    east: {uv: [4, 0, 12, 8], texture: '#top'},
                    west: {uv: [4, 0, 12, 8], texture: '#top'},
                    up: {uv: [4, 4, 12, 12], texture: '#top'}
                }
            }
        ].map(element => fitCuboidUV(element))
    });
    writeFacingBlockstate('thermionic_fabricator');
    writeJson('models/item/thermionic_fabricator.json', {parent: `${NS}:block/thermionic_fabricator`});

    // 4. seed_reprocessor (agricultural seed extractor & essence infuser)
    writeJson('models/block/seed_reprocessor.json', {
        textures: {
            particle: `${NS}:block/seed_reprocessor_side`,
            front: `${NS}:block/seed_reprocessor_front`,
            side: `${NS}:block/seed_reprocessor_side`,
            top: `${NS}:block/seed_reprocessor_top`
        },
        display: DISPLAY,
        elements: [
            {
                from: [0, 0, 0],
                to: [16, 13, 16],
                faces: {
                    north: {uv: [0, 3, 16, 16], texture: '#front', cullface: 'north'},
                    south: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'south'},
                    east: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'east'},
                    west: {uv: [0, 3, 16, 16], texture: '#side', cullface: 'west'},
                    up: {uv: [0, 0, 16, 16], texture: '#top'},
                    down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'}
                }
            },
            {
                from: [3, 13, 3],
                to: [13, 16, 13],
                faces: {
                    north: {uv: [3, 0, 13, 3], texture: '#side'},
                    south: {uv: [3, 0, 13, 3], texture: '#side'},
                    east: {uv: [3, 0, 13, 3], texture: '#side'},
                    west: {uv: [3, 0, 13, 3], texture: '#side'},
                    up: {uv: [3, 3, 13, 13], texture: '#top', cullface: 'up'}
                }
            }
        ]
    });
    writeFacingBlockstate('seed_reprocessor');
    writeJson('models/item/seed_reprocessor.json', {parent: `${NS}:block/seed_reprocessor`});

    // 5. cooking_pot (3D recessed cast-iron stockpot [2,0,2]->[14,11,14], 4 rim walls, broth, side handles)
    writeJson('models/block/cooking_pot.json', {
        textures: {
            particle: `${NS}:block/cooking_pot_iron`,
            iron: `${NS}:block/cooking_pot_iron`,
            broth: `${NS}:block/cooking_pot_broth`
        },
        display: DISPLAY,
        elements: [
            {
                from: [2, 0, 2],
                to: [14, 11, 14],
                faces: {
                    north: {uv: [2, 5, 14, 16], texture: '#iron'},
                    south: {uv: [2, 5, 14, 16], texture: '#iron'},
                    east: {uv: [2, 5, 14, 16], texture: '#iron'},
                    west: {uv: [2, 5, 14, 16], texture: '#iron'},
                    up: {uv: [2, 2, 14, 14], texture: '#iron'},
                    down: {uv: [2, 2, 14, 14], texture: '#iron', cullface: 'down'}
                }
            },
            {
                from: [4, 11, 4],
                to: [12, 12, 12],
                faces: {
                    up: {uv: [2, 2, 14, 14], texture: '#broth'}
                }
            },
            {
                from: [2, 11, 2],
                to: [14, 14, 4],
                faces: {
                    north: {uv: [2, 0, 14, 3], texture: '#iron'},
                    south: {uv: [2, 0, 14, 3], texture: '#iron'},
                    east: {uv: [2, 0, 4, 3], texture: '#iron'},
                    west: {uv: [2, 0, 4, 3], texture: '#iron'},
                    up: {uv: [2, 0, 14, 2], texture: '#iron'}
                }
            },
            {
                from: [2, 11, 12],
                to: [14, 14, 14],
                faces: {
                    north: {uv: [2, 0, 14, 3], texture: '#iron'},
                    south: {uv: [2, 0, 14, 3], texture: '#iron'},
                    east: {uv: [12, 0, 14, 3], texture: '#iron'},
                    west: {uv: [12, 0, 14, 3], texture: '#iron'},
                    up: {uv: [2, 14, 14, 16], texture: '#iron'}
                }
            },
            {
                from: [2, 11, 4],
                to: [4, 14, 12],
                faces: {
                    east: {uv: [4, 0, 12, 3], texture: '#iron'},
                    west: {uv: [4, 0, 12, 3], texture: '#iron'},
                    up: {uv: [0, 4, 2, 12], texture: '#iron'}
                }
            },
            {
                from: [12, 11, 4],
                to: [14, 14, 12],
                faces: {
                    east: {uv: [4, 0, 12, 3], texture: '#iron'},
                    west: {uv: [4, 0, 12, 3], texture: '#iron'},
                    up: {uv: [14, 4, 16, 12], texture: '#iron'}
                }
            },
            {
                from: [0, 7, 6],
                to: [2, 9, 10],
                faces: {
                    north: {uv: [0, 7, 2, 9], texture: '#iron'},
                    south: {uv: [0, 7, 2, 9], texture: '#iron'},
                    west: {uv: [6, 7, 10, 9], texture: '#iron', cullface: 'west'},
                    up: {uv: [0, 6, 2, 10], texture: '#iron'},
                    down: {uv: [0, 6, 2, 10], texture: '#iron'}
                }
            },
            {
                from: [14, 7, 6],
                to: [16, 9, 10],
                faces: {
                    north: {uv: [14, 7, 16, 9], texture: '#iron'},
                    south: {uv: [14, 7, 16, 9], texture: '#iron'},
                    east: {uv: [6, 7, 10, 9], texture: '#iron', cullface: 'east'},
                    up: {uv: [14, 6, 16, 10], texture: '#iron'},
                    down: {uv: [14, 6, 16, 10], texture: '#iron'}
                }
            }
        ]
    });
    writeJson('blockstates/cooking_pot.json', {
        variants: {'': {model: `${NS}:block/cooking_pot`}}
    });
    writeJson('models/item/cooking_pot.json', {parent: `${NS}:block/cooking_pot`});

    // 6. presser_vat (3D oak-and-iron fruit/honeycomb screw press vat)
    writeJson('models/block/presser_vat.json', {
        textures: {
            particle: `${NS}:block/presser_vat_oak`,
            oak: `${NS}:block/presser_vat_oak`,
            pulp: `${NS}:block/presser_vat_pulp`,
            iron: `${NS}:block/presser_vat_iron`
        },
        display: DISPLAY,
        elements: [
            // Base plinth
            {
                from: [1, 0, 1],
                to: [15, 3, 15],
                faces: {
                    north: {uv: [1, 13, 15, 16], texture: '#oak'},
                    south: {uv: [1, 13, 15, 16], texture: '#oak'},
                    east: {uv: [1, 13, 15, 16], texture: '#oak'},
                    west: {uv: [1, 13, 15, 16], texture: '#oak'},
                    up: {uv: [1, 1, 15, 15], texture: '#oak'},
                    down: {uv: [1, 1, 15, 15], texture: '#oak', cullface: 'down'}
                }
            },
            // Front brass/iron juice spout
            {
                from: [7, 1, 0],
                to: [9, 3, 1],
                faces: {
                    north: {uv: [7, 13, 9, 15], texture: '#iron', cullface: 'north'},
                    east: {uv: [0, 13, 1, 15], texture: '#iron'},
                    west: {uv: [0, 13, 1, 15], texture: '#iron'},
                    up: {uv: [7, 0, 9, 1], texture: '#iron'},
                    down: {uv: [7, 0, 9, 1], texture: '#iron'}
                }
            },
            // Oak stave vat drum
            {
                from: [2, 3, 2],
                to: [14, 11, 14],
                faces: {
                    north: {uv: [2, 2, 14, 14], texture: '#oak'},
                    south: {uv: [2, 2, 14, 14], texture: '#oak'},
                    east: {uv: [2, 2, 14, 14], texture: '#oak'},
                    west: {uv: [2, 2, 14, 14], texture: '#oak'},
                    up: {uv: [2, 2, 14, 14], texture: '#pulp'}
                }
            },
            // Left and right iron gantry uprights
            {
                from: [1, 3, 7],
                to: [3, 14, 9],
                faces: {
                    north: {uv: [1, 2, 3, 13], texture: '#iron'},
                    south: {uv: [1, 2, 3, 13], texture: '#iron'},
                    east: {uv: [7, 2, 9, 13], texture: '#iron'},
                    west: {uv: [7, 2, 9, 13], texture: '#iron'}
                }
            },
            {
                from: [13, 3, 7],
                to: [15, 14, 9],
                faces: {
                    north: {uv: [13, 2, 15, 13], texture: '#iron'},
                    south: {uv: [13, 2, 15, 13], texture: '#iron'},
                    east: {uv: [7, 2, 9, 13], texture: '#iron'},
                    west: {uv: [7, 2, 9, 13], texture: '#iron'}
                }
            },
            // Top iron crossbar
            {
                from: [1, 14, 6],
                to: [15, 16, 10],
                faces: {
                    north: {uv: [1, 0, 15, 2], texture: '#iron'},
                    south: {uv: [1, 0, 15, 2], texture: '#iron'},
                    east: {uv: [6, 0, 10, 2], texture: '#iron'},
                    west: {uv: [6, 0, 10, 2], texture: '#iron'},
                    up: {uv: [1, 6, 15, 10], texture: '#iron', cullface: 'up'},
                    down: {uv: [1, 6, 15, 10], texture: '#iron'}
                }
            },
            // Central press screw shaft & disc
            {
                from: [7, 11, 7],
                to: [9, 16, 9],
                faces: {
                    north: {uv: [7, 0, 9, 5], texture: '#iron'},
                    south: {uv: [7, 0, 9, 5], texture: '#iron'},
                    east: {uv: [7, 0, 9, 5], texture: '#iron'},
                    west: {uv: [7, 0, 9, 5], texture: '#iron'},
                    up: {uv: [7, 7, 9, 9], texture: '#iron', cullface: 'up'}
                }
            },
            {
                from: [5, 15, 7],
                to: [11, 16, 9],
                faces: {
                    north: {uv: [5, 0, 11, 1], texture: '#iron'},
                    south: {uv: [5, 0, 11, 1], texture: '#iron'},
                    east: {uv: [7, 0, 9, 1], texture: '#iron'},
                    west: {uv: [7, 0, 9, 1], texture: '#iron'},
                    up: {uv: [5, 7, 11, 9], texture: '#iron', cullface: 'up'}
                }
            }
        ]
    });
    writeFacingBlockstate('presser_vat');
    writeJson('models/item/presser_vat.json', {parent: `${NS}:block/presser_vat`});

    // 7. treated_wood_planks (full cube)
    writeJson('models/block/treated_wood_planks.json', {
        textures: {
            particle: `${NS}:block/treated_wood_planks`,
            all: `${NS}:block/treated_wood_planks`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: cubeFaces({up: '#all', down: '#all', north: '#all', south: '#all', east: '#all', west: '#all'})
        }]
    });
    writeJson('blockstates/treated_wood_planks.json', {
        variants: {'': {model: `${NS}:block/treated_wood_planks`}}
    });
    writeJson('models/item/treated_wood_planks.json', {parent: `${NS}:block/treated_wood_planks`});

    // 8. essence_farmland (15px irrigated inferium-veined farmland cube)
    writeJson('models/block/essence_farmland.json', {
        textures: {
            particle: `${NS}:block/essence_farmland_side`,
            top: `${NS}:block/essence_farmland_top`,
            side: `${NS}:block/essence_farmland_side`
        },
        display: DISPLAY,
        elements: [{
            from: [0, 0, 0],
            to: [16, 15, 16],
            faces: {
                up: {uv: [0, 0, 16, 16], texture: '#top'},
                down: {uv: [0, 0, 16, 16], texture: '#side', cullface: 'down'},
                north: {uv: [0, 1, 16, 16], texture: '#side', cullface: 'north'},
                south: {uv: [0, 1, 16, 16], texture: '#side', cullface: 'south'},
                east: {uv: [0, 1, 16, 16], texture: '#side', cullface: 'east'},
                west: {uv: [0, 1, 16, 16], texture: '#side', cullface: 'west'}
            }
        }]
    });
    writeJson('blockstates/essence_farmland.json', {
        variants: {'': {model: `${NS}:block/essence_farmland`}}
    });
    writeJson('models/item/essence_farmland.json', {parent: `${NS}:block/essence_farmland`});
}

function generateItems() {
    // 1. beeswax_comb: hexagonal golden honeycomb
    const comb = makeCanvas(16, 16);
    const hexCenters = [[6, 5], [10, 5], [4, 8], [8, 8], [12, 8], [6, 11], [10, 11]];
    for (const [cx, cy] of hexCenters) {
        comb.rect(cx - 1, cy - 1, 3, 3, HONEY_MID);
        comb.put(cx, cy, HONEY_LIGHT);
        comb.put(cx + 1, cy + 1, HONEY_DARK);
    }
    // Warm beeswax ridge lines
    comb.line(6, 3, 10, 3, HONEY_LIGHT);
    comb.line(4, 6, 12, 6, HONEY_DARK);
    comb.line(4, 10, 12, 10, HONEY_DARK);
    addCutoutOutline(comb, [64, 34, 8]);
    writePng('textures/item/beeswax_comb.png', comb);

    // 2. royal_jelly: amber-gold glowing jelly globule
    const jelly = makeCanvas(16, 16);
    const jellyRows = [
        [7, 3, 2], [6, 4, 4], [5, 5, 6], [4, 6, 8],
        [4, 7, 8], [3, 8, 10], [3, 9, 10], [4, 10, 8],
        [5, 11, 6], [6, 12, 4]
    ];
    for (const [x0, y, w] of jellyRows) {
        for (let x = x0; x < x0 + w; x++) {
            const d = Math.hypot(x - 7.5, y - 7.8);
            const col = d < 2.2 ? [255, 246, 186] : d < 3.6 ? HONEY_LIGHT : y >= 10 ? HONEY_DARK : HONEY_MID;
            jelly.put(x, y, col);
        }
    }
    jelly.put(6, 6, [255, 255, 232]);
    jelly.put(7, 5, [255, 255, 232]);
    addCutoutOutline(jelly, [74, 40, 8]);
    writePng('textures/item/royal_jelly.png', jelly);

    // 3. propolis_drop: resinous brown-violet bee propolis
    const propolis = makeCanvas(16, 16);
    const PROP_DARK = [58, 28, 48];
    const PROP_MID = [112, 52, 74];
    const PROP_LIGHT = [166, 86, 116];
    const propRows = [
        [7, 2, 2], [7, 3, 2], [6, 4, 4], [5, 5, 6], [5, 6, 6],
        [4, 7, 8], [4, 8, 8], [4, 9, 8], [5, 10, 6], [6, 11, 4], [7, 12, 2]
    ];
    for (const [x0, y, w] of propRows) {
        for (let x = x0; x < x0 + w; x++) {
            const col = x < 7 && y <= 8 ? PROP_LIGHT : y >= 10 || x >= x0 + w - 2 ? PROP_DARK : PROP_MID;
            propolis.put(x, y, col);
        }
    }
    propolis.put(6, 6, [224, 156, 178]);
    propolis.put(6, 7, [202, 124, 152]);
    addCutoutOutline(propolis, [32, 16, 26]);
    writePng('textures/item/propolis_drop.png', propolis);

    // 4. seed_oil_bottle: glass flask filled with pale golden seed oil
    const bottle = makeCanvas(16, 16);
    const GLASS_EDGE = [144, 184, 206];
    const GLASS_LIGHT = [212, 238, 250];
    const OIL_LIGHT = [250, 234, 132];
    const OIL_MID = [232, 198, 66];
    const OIL_DARK = [184, 142, 34];
    // Cork
    bottle.rect(7, 2, 2, 2, OAK_MID);
    bottle.put(7, 2, OAK_LIGHT);
    // Neck
    bottle.rect(6, 4, 4, 2, GLASS_LIGHT);
    bottle.put(6, 4, GLASS_EDGE);
    bottle.put(9, 4, GLASS_EDGE);
    // Flask body
    const flaskRows = [
        [5, 6, 6], [4, 7, 8], [4, 8, 8], [4, 9, 8],
        [4, 10, 8], [4, 11, 8], [5, 12, 6], [6, 13, 4]
    ];
    for (const [x0, y, w] of flaskRows) {
        for (let x = x0; x < x0 + w; x++) {
            if (y <= 7) bottle.put(x, y, x === x0 ? GLASS_LIGHT : GLASS_EDGE);
            else if (y === 8) bottle.put(x, y, OIL_LIGHT);
            else if (y >= 12 || x >= x0 + w - 2) bottle.put(x, y, OIL_DARK);
            else bottle.put(x, y, OIL_MID);
        }
    }
    bottle.line(5, 8, 5, 11, [255, 248, 198]);
    addCutoutOutline(bottle, [36, 48, 58]);
    writePng('textures/item/seed_oil_bottle.png', bottle);

    // 5. impregnated_stick: polished amber-oiled hardwood rod
    const stick = makeCanvas(16, 16);
    for (let i = 2; i <= 13; i++) {
        const x = i, y = 15 - i;
        stick.put(x, y, TREATED_MID);
        stick.put(x - 1, y, TREATED_LIGHT);
        stick.put(x, y + 1, TREATED_DARK);
        if (i % 3 === 0) stick.put(x - 1, y, [218, 154, 66]);
    }
    addCutoutOutline(stick, [34, 20, 10]);
    writePng('textures/item/impregnated_stick.png', stick);

    // 6. inferium_essence: radiant lime-green mystical dust flame
    const inferium = makeCanvas(16, 16);
    const infRng = makeRng('forge_agrarian:inferium_essence');
    const flameRows = [
        [7, 2, 2], [7, 3, 2], [6, 4, 4], [5, 5, 6],
        [4, 6, 8], [4, 7, 8], [3, 8, 10], [3, 9, 10],
        [4, 10, 8], [4, 11, 8], [5, 12, 6], [6, 13, 4]
    ];
    for (const [x0, y, w] of flameRows) {
        for (let x = x0; x < x0 + w; x++) {
            const d = Math.hypot(x - 7.5, y - 8.5);
            const col = d < 2.2 ? [242, 255, 186] : d < 4.0 ? INFERIUM_LIGHT : infRng() > 0.3 ? INFERIUM_MID : INFERIUM_DARK;
            inferium.put(x, y, col);
        }
    }
    inferium.put(3, 5, INFERIUM_LIGHT);
    inferium.put(12, 6, INFERIUM_LIGHT);
    addCutoutOutline(inferium, [24, 56, 14]);
    writePng('textures/item/inferium_essence.png', inferium);

    // 7. prudentium_essence: emerald-teal tier-2 mystical crystal dust
    const prudentium = makeCanvas(16, 16);
    const PRUD_DARK = [14, 88, 72];
    const PRUD_MID = [32, 178, 142];
    const PRUD_LIGHT = [112, 246, 206];
    const PRUD_CORE = [214, 255, 242];
    const prudRows = [
        [7, 2, 2], [6, 3, 4], [5, 4, 6], [4, 5, 8],
        [3, 6, 10], [3, 7, 10], [3, 8, 10], [4, 9, 8],
        [4, 10, 8], [5, 11, 6], [6, 12, 4], [7, 13, 2]
    ];
    for (const [x0, y, w] of prudRows) {
        for (let x = x0; x < x0 + w; x++) {
            const d = Math.hypot(x - 7.5, y - 7.5);
            const col = d < 2.0 ? PRUD_CORE : d < 3.6 ? PRUD_LIGHT : (x > 8 && y > 7) ? PRUD_DARK : PRUD_MID;
            prudentium.put(x, y, col);
        }
    }
    prudentium.put(3, 3, PRUD_LIGHT);
    prudentium.put(12, 4, PRUD_LIGHT);
    prudentium.put(12, 11, PRUD_MID);
    addCutoutOutline(prudentium, [12, 48, 42]);
    writePng('textures/item/prudentium_essence.png', prudentium);

    // 8. harvest_feast_stew: wooden bowl brimming with root vegetables & golden broth
    const stew = makeCanvas(16, 16);
    // Broth top ellipse
    const brothRows = [
        [4, 5, 8], [3, 6, 10], [3, 7, 10], [4, 8, 8]
    ];
    for (const [x0, y, w] of brothRows) {
        for (let x = x0; x < x0 + w; x++) {
            stew.put(x, y, y === 5 ? HONEY_LIGHT : HONEY_MID);
        }
    }
    // Root vegetables & herb garnish
    stew.rect(5, 6, 2, 2, [238, 104, 28]); // carrot
    stew.rect(9, 6, 2, 2, [74, 158, 42]);  // herb leaf
    stew.rect(7, 7, 2, 1, [242, 228, 168]); // potato
    stew.put(11, 7, [208, 48, 38]);         // tomato
    // Turned wooden bowl body below rim
    const bowlRows = [
        [2, 7, 1], [13, 7, 1],
        [2, 8, 2], [12, 8, 2],
        [3, 9, 10], [4, 10, 8], [5, 11, 6], [6, 12, 4]
    ];
    for (const [x0, y, w] of bowlRows) {
        for (let x = x0; x < x0 + w; x++) {
            stew.put(x, y, y >= 11 ? OAK_DARK : x < 7 ? OAK_LIGHT : OAK_MID);
        }
    }
    // Bowl front rim arc
    stew.line(4, 8, 11, 8, OAK_LIGHT);
    addCutoutOutline(stew, [46, 28, 14]);
    writePng('textures/item/harvest_feast_stew.png', stew);

    const items = [
        'beeswax_comb',
        'royal_jelly',
        'propolis_drop',
        'seed_oil_bottle',
        'impregnated_stick',
        'inferium_essence',
        'prudentium_essence',
        'harvest_feast_stew'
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
        [`block.${NS}.apiary_hive`]: 'Apiary Hive',
        [`block.${NS}.carpenter_bench`]: 'Carpenter Bench',
        [`block.${NS}.thermionic_fabricator`]: 'Thermionic Fabricator',
        [`block.${NS}.seed_reprocessor`]: 'Seed Reprocessor',
        [`block.${NS}.cooking_pot`]: 'Cooking Pot',
        [`block.${NS}.presser_vat`]: 'Presser Vat',
        [`block.${NS}.treated_wood_planks`]: 'Treated Wood Planks',
        [`block.${NS}.essence_farmland`]: 'Essence Farmland',
        [`item.${NS}.beeswax_comb`]: 'Beeswax Comb',
        [`item.${NS}.royal_jelly`]: 'Royal Jelly',
        [`item.${NS}.propolis_drop`]: 'Propolis Drop',
        [`item.${NS}.seed_oil_bottle`]: 'Seed Oil Bottle',
        [`item.${NS}.impregnated_stick`]: 'Impregnated Stick',
        [`item.${NS}.inferium_essence`]: 'Inferium Essence',
        [`item.${NS}.prudentium_essence`]: 'Prudentium Essence',
        [`item.${NS}.harvest_feast_stew`]: 'Harvest Feast Stew'
    });
}

generateBlockTextures();
generateBlockModelsAndStates();
generateItems();
generateLang();
console.log('Generated Forge Agrarian assets into', ASSETS_ROOT);
