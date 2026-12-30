// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Core GUI raster producer for shard-4-gui-a:
// advancement backgrounds & window, book, 25 container atlases, hanging signs,
// realms banners, boss bars, advancement/container/gamemode/HUD sprites.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    makeCanvas,
    makeRng,
    shadeRgb,
    mixRgb,
    writeExpansionOutputs
} from './pixel-canvas.mjs';
import { decodePNG } from './png.mjs';
import { repoRoot } from '../../scripts/config.mjs';

const SHARD_FILE = 'work/mega-wave-20261226/shard-4-gui-a.json';
const RECEIPT_DIR = 'work/mega-wave-20261226';

// Classic Minecraft GUI slate & bevel palette
const GUI = Object.freeze({
    outline: [16, 16, 18],
    panel: [198, 198, 198],
    hi: [255, 255, 255],
    shadow: [85, 85, 85],
    slotBg: [139, 139, 139],
    slotShadow: [55, 55, 55],
    slotHi: [255, 255, 255],
    ink: [64, 64, 64],
    darkBox: [20, 20, 24],
    arrowBg: [139, 139, 139]
});

// ---------------------------------------------------------------------------
// Shared GUI Drawing Primitives
// ---------------------------------------------------------------------------

function drawPanel(c, x, y, w, h, fill = GUI.panel, hi = GUI.hi, sh = GUI.shadow, border = GUI.outline) {
    c.rect(x + 1, y + 1, w - 2, h - 2, fill, 255);
    // Top-left 2px highlight bevel inside 1px dark outline
    c.rect(x + 1, y + 1, w - 3, 2, hi, 255);
    c.rect(x + 1, y + 1, 2, h - 3, hi, 255);
    // Bottom-right 2px shadow bevel
    c.rect(x + 2, y + h - 3, w - 3, 2, sh, 255);
    c.rect(x + w - 3, y + 2, 2, h - 3, sh, 255);
    // Diagonal bevel corner transitions
    c.put(x + w - 2, y + 1, fill, 255);
    c.put(x + w - 3, y + 2, fill, 255);
    c.put(x + 1, y + h - 2, fill, 255);
    c.put(x + 2, y + h - 3, fill, 255);
    // Crisp 1px outer frame with 1px chamfered outer corners
    c.rect(x + 2, y, w - 4, 1, border, 255);
    c.rect(x + 2, y + h - 1, w - 4, 1, border, 255);
    c.rect(x, y + 2, 1, h - 4, border, 255);
    c.rect(x + w - 1, y + 2, 1, h - 4, border, 255);
    c.put(x + 1, y + 1, border, 255);
    c.put(x + w - 2, y + 1, border, 255);
    c.put(x + 1, y + h - 2, border, 255);
    c.put(x + w - 2, y + h - 2, border, 255);
    c.put(x, y, [0, 0, 0], 0);
    c.put(x + w - 1, y, [0, 0, 0], 0);
    c.put(x, y + h - 1, [0, 0, 0], 0);
    c.put(x + w - 1, y + h - 1, [0, 0, 0], 0);
}

function drawRecess(c, x, y, w, h, bg = GUI.slotBg, sh = GUI.slotShadow, hi = GUI.slotHi) {
    c.rect(x, y, w, h, bg, 255);
    c.rect(x, y, w - 1, 1, sh, 255);
    c.rect(x, y, 1, h - 1, sh, 255);
    c.rect(x + 1, y + h - 1, w - 1, 1, hi, 255);
    c.rect(x + w - 1, y + 1, 1, h - 1, hi, 255);
    c.put(x + w - 1, y, bg, 255);
    c.put(x, y + h - 1, bg, 255);
}

function drawSlot(c, x, y) {
    drawRecess(c, x, y, 18, 18);
}

function drawLargeSlot(c, x, y) {
    drawRecess(c, x, y, 26, 26);
}

function drawSlotGrid(c, x0, y0, cols, rows, stepX = 18, stepY = 18) {
    for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
            drawSlot(c, x0 + col * stepX, y0 + r * stepY);
        }
    }
}

function drawPlayerInventory(c, x0 = 7, y0 = 83) {
    drawSlotGrid(c, x0, y0, 9, 3);
    drawSlotGrid(c, x0, y0 + 58, 9, 1);
}

function drawArrowRight(c, x, y, col = GUI.arrowBg, sh = GUI.slotShadow) {
    const rows = [
        '........#.....',
        '........##....',
        '########.##...',
        '###########...',
        '###########...',
        '########.##...',
        '........##....',
        '........#.....'
    ];
    for (let dy = 0; dy < rows.length; dy++) {
        for (let dx = 0; dx < rows[dy].length; dx++) {
            if (rows[dy][dx] === '#') {
                c.put(x + dx, y + dy + 4, col, 255);
            }
        }
    }
    // Subtle top shadow inside arrow track
    c.rect(x, y + 6, 8, 1, sh, 255);
}

function drawPlusIcon(c, x, y, col = [120, 120, 120]) {
    c.rect(x + 4, y, 3, 11, col, 255);
    c.rect(x, y + 4, 11, 3, col, 255);
}

function drawFlameOutline(c, x, y, col = GUI.slotShadow) {
    const rows = [
        '......#.......',
        '.....###......',
        '....#####.....',
        '...###.###....',
        '..###...###...',
        '..##..#..##...',
        '.###.###.###..',
        '.###.###.###..',
        '.##.#####.##..',
        '.##.#####.##..',
        '.###########..',
        '..#########...',
        '...#######....',
        '..............'
    ];
    for (let dy = 0; dy < rows.length; dy++) {
        for (let dx = 0; dx < rows[dy].length; dx++) {
            if (rows[dy][dx] === '#') c.put(x + dx, y + dy, col, 255);
        }
    }
}

function drawGlyphPattern(c, x, y, rows, palette) {
    for (let dy = 0; dy < rows.length; dy++) {
        const row = rows[dy];
        for (let dx = 0; dx < row.length; dx++) {
            const ch = row[dx];
            if (ch !== '.' && palette[ch]) {
                c.put(x + dx, y + dy, palette[ch], 255);
            }
        }
    }
}

function drawScrollbarTrack(c, x, y, h) {
    drawRecess(c, x, y, 14, h, [118, 118, 118], GUI.slotShadow, GUI.hi);
}

function drawScrollbarThumb(c, w, h, disabled) {
    const bg = disabled ? [116, 116, 116] : [198, 198, 198];
    const hi = disabled ? [146, 146, 146] : [248, 248, 248];
    const sh = disabled ? [74, 74, 74] : [85, 85, 85];
    c.rect(0, 0, w, h, bg, 255);
    c.rect(0, 0, w - 1, 1, hi, 255);
    c.rect(0, 0, 1, h - 1, hi, 255);
    c.rect(1, h - 1, w - 1, 1, sh, 255);
    c.rect(w - 1, 1, 1, h - 1, sh, 255);
    // Horizontal grip lines
    for (let gy = 3; gy < h - 3; gy += 2) {
        c.rect(2, gy, w - 4, 1, sh, 255);
    }
}

function drawTitleBarHint(c, x, y, w, col = [148, 148, 148]) {
    c.rect(x, y, w, 2, col, 255);
}

// ---------------------------------------------------------------------------
// 1. Advancements Backgrounds (16x16 seamless tiles) & Window (256x256)
// ---------------------------------------------------------------------------

function buildAdvancementBackground(kind) {
    const c = makeCanvas(16, 16);
    const rng = makeRng(`adv-bg-${kind}`);

    if (kind === 'stone') {
        c.fill([126, 126, 126]);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const band = ((x + y * 2) % 7 === 0) ? -10 : ((x * 3 + y) % 5 === 0 ? 8 : 0);
                const d = Math.round((rng() - 0.5) * 16) + band;
                c.put(x, y, shadeRgb([124, 124, 124], d), 255);
            }
        }
        return c.toPNG();
    }

    if (kind === 'nether') {
        c.fill([44, 21, 26]);
        for (let y = 0; y < 16; y++) {
            const isMortarRow = y % 4 === 0;
            const offset = ((y >> 2) % 2) * 4;
            for (let x = 0; x < 16; x++) {
                const isMortarCol = (x + offset) % 8 === 0;
                if (isMortarRow || isMortarCol) {
                    c.put(x, y, shadeRgb([24, 11, 14], Math.round((rng() - 0.5) * 6)), 255);
                } else {
                    const topLip = y % 4 === 1;
                    const base = topLip ? [56, 26, 32] : [44, 20, 25];
                    c.put(x, y, shadeRgb(base, Math.round((rng() - 0.5) * 10)), 255);
                }
            }
        }
        return c.toPNG();
    }

    if (kind === 'end') {
        c.fill([220, 224, 162]);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const d = Math.round((rng() - 0.5) * 16);
                c.put(x, y, shadeRgb([216, 220, 158], d), 255);
            }
        }
        // Subtle porous end-stone craters wrapping seamlessly
        for (const [cx, cy] of [[3, 3], [11, 5], [6, 11], [13, 13]]) {
            c.rect(cx, cy, 3, 2, [190, 194, 132], 255);
            c.put(cx + 1, cy + 1, [166, 170, 112], 255);
            c.put(cx, cy, [236, 238, 184], 255);
        }
        return c.toPNG();
    }

    if (kind === 'adventure') {
        // Mossy cobble
        c.fill([112, 114, 110]);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const seam = (y % 4 === 0) || ((x + ((y >> 2) % 2) * 3) % 6 === 0);
                const base = seam ? [76, 80, 74] : [120, 122, 118];
                c.put(x, y, shadeRgb(base, Math.round((rng() - 0.5) * 14)), 255);
            }
        }
        for (const [mx, my] of [[1, 1], [2, 2], [9, 3], [10, 4], [4, 9], [5, 10], [12, 11], [13, 12], [0, 13]]) {
            c.rect(mx, my, 2, 2, shadeRgb([86, 126, 56], Math.round((rng() - 0.5) * 18)), 255);
        }
        return c.toPNG();
    }

    // Husbandry: warm hay & oak planks
    c.fill([176, 138, 72]);
    for (let y = 0; y < 16; y++) {
        const plankSeam = y % 4 === 0;
        for (let x = 0; x < 16; x++) {
            if (plankSeam) {
                c.put(x, y, [122, 88, 42], 255);
            } else {
                const strawStreak = (x + y * 3) % 5 === 0 ? 14 : -6;
                const d = Math.round((rng() - 0.5) * 12) + strawStreak;
                c.put(x, y, shadeRgb([184, 146, 78], d), 255);
            }
        }
    }
    return c.toPNG();
}

function buildAdvancementsWindow() {
    const c = makeCanvas(256, 256);
    drawPanel(c, 0, 0, 252, 140);
    // Recessed dark frame around transparent advancement viewport (x=9..242, y=18..130)
    c.rect(8, 17, 236, 115, GUI.slotShadow, 255);
    c.rect(9, 131, 235, 1, GUI.hi, 255);
    c.rect(243, 18, 1, 114, GUI.hi, 255);
    // Transparent viewport cutout so tiled backgrounds render behind tree nodes
    c.rect(9, 18, 234, 113, [0, 0, 0], 0);
    // Header accent divider
    drawTitleBarHint(c, 10, 8, 64, [130, 130, 130]);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 2. Book Screen (256x256)
// ---------------------------------------------------------------------------

function buildBookScreen() {
    const c = makeCanvas(256, 256);
    const rng = makeRng('gui-book');
    // Leather outer book cover
    drawPanel(c, 16, 0, 154, 186, [118, 72, 42], [156, 102, 64], [68, 38, 20], [28, 14, 8]);
    // Left leather binding spine & stitched ribs
    c.rect(18, 2, 8, 182, [96, 56, 32], 255);
    for (let sy = 14; sy < 176; sy += 28) {
        c.rect(18, sy, 8, 4, [138, 86, 52], 255);
        c.rect(18, sy + 4, 8, 1, [54, 28, 14], 255);
    }
    // Warm cream parchment page (x=20..166, y=2..182)
    c.rect(24, 3, 141, 179, [242, 228, 188], 255);
    c.rect(24, 3, 2, 179, [210, 192, 150], 255); // spine crease shadow
    c.rect(163, 4, 2, 177, [218, 200, 160], 255); // right page stack edge
    c.rect(25, 180, 139, 2, [212, 194, 154], 255); // bottom page edge
    for (let y = 5; y < 179; y++) {
        for (let x = 27; x < 163; x++) {
            const ruled = y > 22 && y < 164 && y % 9 === 0 && x > 32 && x < 156;
            const d = Math.round((rng() - 0.5) * 6);
            const base = ruled ? [226, 210, 170] : [242, 228, 188];
            c.put(x, y, shadeRgb(base, d), 255);
        }
    }
    // Curled page corners (top-right & bottom-right)
    c.rect(158, 3, 7, 7, [224, 206, 164], 255);
    c.rect(161, 3, 4, 4, [118, 72, 42], 255);
    c.line(158, 3, 164, 9, [190, 170, 128], 255);
    c.rect(158, 175, 7, 7, [224, 206, 164], 255);
    c.rect(161, 178, 4, 4, [118, 72, 42], 255);
    c.line(158, 181, 164, 175, [190, 170, 128], 255);

    // Navigation arrow sprites below book (y=192..218): right & left, normal & hover
    const arrowRight = [
        '.....##.......',
        '.....####.....',
        '#########.....',
        '###########...',
        '#############.',
        '###########...',
        '#########.....',
        '.....####.....',
        '.....##.......'
    ];
    const drawBookArrow = (ox, oy, flip, hover) => {
        const pal = hover
            ? { '#': [212, 168, 62] }
            : { '#': [144, 114, 72] };
        const w = arrowRight[0].length;
        for (let r = 0; r < arrowRight.length; r++) {
            for (let col = 0; col < w; col++) {
                const sc = flip ? (w - 1 - col) : col;
                if (arrowRight[r][sc] === '#') {
                    c.put(ox + col, oy + r, pal['#'], 255);
                }
            }
        }
    };
    drawBookArrow(3, 194, false, false);
    drawBookArrow(26, 194, false, true);
    drawBookArrow(3, 207, true, false);
    drawBookArrow(26, 207, true, true);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 3. Container Atlases (256x256)
// ---------------------------------------------------------------------------

function buildContainerAtlas(name) {
    if (name === 'villager') {
        const vc = makeCanvas(512, 256);
        // Wide 276x166 villager trading dialog at (0,0)..(275,165)
        drawPanel(vc, 0, 0, 276, 166);
        drawTitleBarHint(vc, 22, 7, 52);
        // Left panel (x=5..93, y=18..158): recessed dark trade list box + 7 trade rows
        drawRecess(vc, 5, 18, 89, 141, [54, 54, 60], GUI.slotShadow, GUI.hi);
        for (let r = 0; r < 7; r++) {
            const ry = 19 + r * 20;
            drawPanel(vc, 6, ry, 87, 19, [178, 178, 182], [228, 228, 232], [108, 108, 114], [68, 68, 74]);
            // Emerald input & item output preview accents per trade row
            vc.rect(12, ry + 5, 7, 9, [48, 184, 72], 255);
            vc.rect(14, ry + 6, 3, 5, [124, 242, 138], 255);
            drawArrowRight(vc, 42, ry + 2, [132, 132, 138], [92, 92, 98]);
            vc.rect(72, ry + 5, 9, 9, [136, 140, 152], 255);
            vc.rect(74, ry + 7, 5, 5, [186, 192, 206], 255);
        }
        // Vertical scrollbar track at x=94..100, y=18..158
        drawRecess(vc, 94, 18, 7, 141, [112, 112, 118], GUI.slotShadow, GUI.hi);
        // Right panel (x=101..275): title, XP bar header track, top trade slots, player inventory
        drawTitleBarHint(vc, 154, 7, 68);
        drawRecess(vc, 136, 16, 102, 5, [56, 56, 62], [30, 30, 34], [124, 124, 132]);
        drawSlot(vc, 136, 37);
        drawSlot(vc, 162, 37);
        drawArrowRight(vc, 191, 38);
        drawSlot(vc, 220, 37);
        drawTitleBarHint(vc, 108, 73, 46);
        drawPlayerInventory(vc, 108, 84);
        return vc.toPNG();
    }

    const c = makeCanvas(256, 256);

    if (name === 'creative_inventory/tab_inventory') {
        drawPanel(c, 0, 0, 195, 136);
        // Armor slots (top-left) & offhand
        drawSlotGrid(c, 8, 5, 1, 2);
        drawSlot(c, 34, 23);
        // Player preview box
        c.rect(72, 6, 34, 43, GUI.darkBox, 255);
        // Trash / destroy slot with red X hint
        drawSlot(c, 172, 111);
        c.line(176, 115, 185, 124, [186, 54, 48], 255);
        c.line(185, 115, 176, 124, [186, 54, 48], 255);
        // 9x3 inventory + hotbar
        drawSlotGrid(c, 8, 53, 9, 3);
        drawSlotGrid(c, 8, 111, 9, 1);
        return c.toPNG();
    }

    if (name === 'creative_inventory/tab_item_search' || name === 'creative_inventory/tab_items') {
        drawPanel(c, 0, 0, 195, 136);
        if (name.endsWith('tab_item_search')) {
            drawRecess(c, 80, 5, 90, 11, [28, 28, 32], GUI.slotShadow, GUI.hi);
        }
        drawTitleBarHint(c, 8, 7, 48);
        drawSlotGrid(c, 8, 17, 9, 5);
        drawScrollbarTrack(c, 174, 17, 112);
        drawSlotGrid(c, 8, 111, 9, 1);
        return c.toPNG();
    }

    if (name === 'gamemode_switcher') {
        drawPanel(c, 0, 0, 125, 75, [34, 34, 40], [72, 72, 82], [18, 18, 22], [10, 10, 12]);
        drawTitleBarHint(c, 32, 8, 60, [180, 180, 190]);
        // 4 gamemode slot positions inside switcher
        for (let i = 0; i < 4; i++) {
            drawRecess(c, 10 + i * 28, 28, 24, 24, [52, 52, 60], [28, 28, 32], [96, 96, 108]);
        }
        return c.toPNG();
    }

    if (name === 'generic_54') {
        drawPanel(c, 0, 0, 176, 222);
        drawTitleBarHint(c, 8, 7, 56);
        drawSlotGrid(c, 7, 17, 9, 6);
        drawTitleBarHint(c, 8, 129, 44);
        drawPlayerInventory(c, 7, 139);
        return c.toPNG();
    }

    if (name === 'hopper') {
        drawPanel(c, 0, 0, 176, 133);
        drawTitleBarHint(c, 8, 7, 48);
        drawSlotGrid(c, 43, 19, 5, 1);
        drawTitleBarHint(c, 8, 40, 44);
        drawPlayerInventory(c, 7, 50);
        return c.toPNG();
    }

    if (name === 'beacon') {
        drawPanel(c, 0, 0, 230, 219);
        // Primary & Secondary dark recessed power panels
        drawRecess(c, 7, 7, 107, 100, [148, 148, 148], GUI.slotShadow, GUI.hi);
        drawRecess(c, 117, 7, 106, 100, [148, 148, 148], GUI.slotShadow, GUI.hi);
        // Tier pyramid hints (I, II, III, IV)
        for (let row = 0; row < 4; row++) {
            const count = row === 0 ? 2 : row === 1 ? 2 : 1;
            for (let k = 0; k < count; k++) {
                drawRecess(c, 42 + k * 24 - (count - 1) * 12, 18 + row * 22, 20, 20, [168, 168, 168], GUI.hi, GUI.slotShadow);
            }
        }
        drawRecess(c, 158, 42, 20, 20, [168, 168, 168], GUI.hi, GUI.slotShadow);
        drawRecess(c, 158, 74, 20, 20, [168, 168, 168], GUI.hi, GUI.slotShadow);
        // Payment item hints + slot + confirm/cancel buttons
        drawSlot(c, 135, 109);
        drawRecess(c, 163, 107, 22, 22, [168, 168, 168], GUI.hi, GUI.slotShadow);
        drawRecess(c, 189, 107, 22, 22, [168, 168, 168], GUI.hi, GUI.slotShadow);
        // Payment gem icons left of payment slot
        for (let g = 0; g < 4; g++) {
            c.rect(40 + g * 22, 113, 10, 10, [[110, 210, 236], [62, 206, 98], [242, 202, 54], [216, 216, 220]][g], 255);
        }
        drawPlayerInventory(c, 35, 136);
        return c.toPNG();
    }

    // Standard 176x166 dialog panel containers
    drawPanel(c, 0, 0, 176, 166);
    drawPlayerInventory(c, 7, 83);

    switch (name) {
        case 'crafting_table': {
            drawTitleBarHint(c, 29, 7, 46);
            drawSlotGrid(c, 29, 16, 3, 3);
            drawArrowRight(c, 89, 34);
            drawLargeSlot(c, 119, 30);
            break;
        }
        case 'crafter': {
            drawTitleBarHint(c, 25, 7, 46);
            drawSlotGrid(c, 25, 16, 3, 3);
            drawArrowRight(c, 96, 34, [154, 96, 96], [88, 44, 44]);
            c.rect(86, 40, 8, 3, [152, 36, 32], 255); // redstone wire link
            drawLargeSlot(c, 130, 30);
            break;
        }
        case 'dispenser': {
            drawTitleBarHint(c, 61, 7, 54);
            drawSlotGrid(c, 61, 16, 3, 3);
            break;
        }
        case 'shulker_box': {
            drawTitleBarHint(c, 8, 7, 58, [138, 92, 162]);
            drawSlotGrid(c, 7, 17, 9, 3);
            break;
        }
        case 'furnace':
        case 'blast_furnace':
        case 'smoker': {
            drawTitleBarHint(c, 55, 7, 56);
            drawSlot(c, 55, 16);
            drawFlameOutline(c, 56, 36);
            drawSlot(c, 55, 52);
            drawArrowRight(c, 79, 34);
            drawLargeSlot(c, 111, 30);
            // Companion animated flame & burn arrow strips in right margin of 256x256 sheet
            drawGlyphPattern(c, 176, 0, [
                '......OO......',
                '.....OYYO.....',
                '....OYYYYO....',
                '...OYYWWYYO...',
                '..OYYWWWWYYO..',
                '..OYWWWWWWYO..',
                '.OYYWWWWWWYYO.',
                '.OYYWWWWWWYYO.',
                '.OYYYYWWYYYYO.',
                '.OYYYYYYYYYYO.',
                '.OOOOOOOOOOOO.',
                '..OOOOOOOOOO..',
                '...OOOOOOOO...'
            ], { O: [236, 116, 22], Y: [252, 206, 52], W: [255, 248, 184] });
            drawArrowRight(c, 176, 16, [255, 255, 255], [220, 220, 220]);
            break;
        }
        case 'anvil': {
            // Anvil hammer badge
            c.rect(17, 10, 14, 5, [76, 76, 82], 255);
            c.rect(21, 15, 6, 4, [76, 76, 82], 255);
            c.rect(19, 19, 10, 3, [76, 76, 82], 255);
            c.rect(34, 8, 6, 4, [110, 82, 54], 255);
            c.line(28, 14, 36, 10, [130, 86, 48], 255);
            // Name text field
            drawRecess(c, 59, 20, 110, 16, [34, 34, 38], GUI.slotShadow, GUI.hi);
            drawSlot(c, 26, 46);
            drawPlusIcon(c, 52, 49);
            drawSlot(c, 75, 46);
            drawArrowRight(c, 99, 46);
            drawSlot(c, 133, 46);
            break;
        }
        case 'smithing': {
            // Smithing hammer badge
            c.rect(17, 10, 12, 5, [86, 86, 94], 255);
            c.line(22, 15, 22, 24, [122, 82, 48], 255);
            drawTitleBarHint(c, 42, 12, 62);
            drawSlot(c, 7, 47);
            drawSlot(c, 25, 47);
            drawSlot(c, 43, 47);
            drawArrowRight(c, 70, 48);
            drawSlot(c, 97, 47);
            // Armor stand preview box
            c.rect(122, 14, 46, 62, [46, 46, 52], 255);
            c.rect(140, 24, 10, 10, [96, 96, 104], 255);
            c.rect(136, 35, 18, 18, [88, 88, 96], 255);
            c.rect(138, 54, 6, 16, [80, 80, 88], 255);
            c.rect(146, 54, 6, 16, [80, 80, 88], 255);
            break;
        }
        case 'brewing_stand': {
            drawTitleBarHint(c, 48, 6, 78);
            drawSlot(c, 16, 16);
            drawRecess(c, 60, 44, 18, 4, [74, 74, 78], GUI.slotShadow, GUI.hi);
            drawSlot(c, 78, 16);
            // Pipes connecting top reagent slot to 3 bottle slots
            c.rect(86, 34, 2, 14, [96, 96, 100], 255);
            c.rect(64, 47, 46, 2, [96, 96, 100], 255);
            c.rect(64, 47, 2, 6, [96, 96, 100], 255);
            c.rect(86, 47, 2, 11, [96, 96, 100], 255);
            c.rect(108, 47, 2, 6, [96, 96, 100], 255);
            drawSlot(c, 55, 50);
            drawSlot(c, 78, 57);
            drawSlot(c, 101, 50);
            // Bubble & brew arrow silhouettes
            for (let b = 0; b < 5; b++) {
                c.rect(64 + (b % 2) * 5, 16 + b * 5, 3, 3, [156, 156, 162], 255);
            }
            c.rect(99, 16, 3, 24, [152, 152, 156], 255);
            c.rect(97, 36, 7, 3, [152, 152, 156], 255);
            break;
        }
        case 'cartography_table': {
            drawTitleBarHint(c, 8, 6, 72);
            drawSlot(c, 14, 14);
            drawPlusIcon(c, 18, 36);
            drawSlot(c, 14, 51);
            // Map preview frame
            drawRecess(c, 66, 13, 66, 66, [224, 206, 162], GUI.slotShadow, GUI.hi);
            c.rect(74, 22, 24, 18, [106, 158, 76], 255);
            c.rect(94, 34, 28, 22, [74, 126, 188], 255);
            c.rect(80, 52, 18, 16, [122, 166, 86], 255);
            drawArrowRight(c, 132, 39);
            drawSlot(c, 144, 38);
            break;
        }
        case 'enchanting_table': {
            drawTitleBarHint(c, 8, 6, 56);
            drawSlot(c, 14, 46);
            drawSlot(c, 34, 46);
            // Faint lapis icon in second slot
            c.rect(39, 51, 8, 8, [68, 102, 188], 255);
            // Enchanting book miniature at top-left
            c.rect(18, 18, 26, 16, [142, 38, 38], 255);
            c.rect(20, 20, 10, 12, [238, 224, 188], 255);
            c.rect(32, 20, 10, 12, [238, 224, 188], 255);
            // 3 Enchantment choice bars
            for (let i = 0; i < 3; i++) {
                drawRecess(c, 60, 14 + i * 19, 108, 19, [118, 104, 88], [74, 62, 50], [164, 148, 126]);
                c.rect(64, 18 + i * 19, 10, 10, [64, 164, 218], 255);
                c.rect(78, 20 + i * 19, 44 + i * 10, 3, [158, 142, 122], 255);
                c.rect(78, 25 + i * 19, 32, 2, [142, 126, 108], 255);
            }
            break;
        }
        case 'grindstone': {
            drawTitleBarHint(c, 8, 6, 58);
            // Grindstone wheel silhouette
            c.disc(28, 38, 11, [114, 114, 118], 255);
            c.disc(28, 38, 8, [146, 146, 150], 255);
            c.rect(22, 47, 12, 8, [126, 86, 48], 255);
            drawSlot(c, 48, 18);
            drawSlot(c, 48, 39);
            drawArrowRight(c, 92, 33);
            drawSlot(c, 128, 33);
            break;
        }
        case 'horse': {
            drawTitleBarHint(c, 8, 6, 46);
            drawSlot(c, 7, 17);
            drawSlot(c, 7, 35);
            c.rect(25, 17, 54, 54, GUI.darkBox, 255);
            drawRecess(c, 79, 17, 90, 54, [164, 164, 164], GUI.slotShadow, GUI.hi);
            // Extra donkey/mule 5x3 slot overlay below main panel
            drawSlotGrid(c, 0, 166, 5, 3);
            break;
        }
        case 'inventory': {
            // 4 vertical armor slots
            drawSlotGrid(c, 7, 7, 1, 4);
            // Dark player preview box
            c.rect(25, 7, 51, 72, GUI.darkBox, 255);
            // Offhand shield slot
            drawSlot(c, 76, 61);
            // 2x2 crafting grid + arrow + output
            drawTitleBarHint(c, 97, 8, 42);
            drawSlotGrid(c, 97, 17, 2, 2);
            drawArrowRight(c, 134, 27);
            drawSlot(c, 153, 27);
            break;
        }
        case 'loom': {
            drawTitleBarHint(c, 8, 6, 42);
            drawSlot(c, 12, 25);
            drawSlot(c, 32, 25);
            drawSlot(c, 22, 44);
            // Pattern grid & scrollbar
            drawRecess(c, 59, 13, 58, 57, [152, 152, 152], GUI.slotShadow, GUI.hi);
            for (let py = 0; py < 4; py++) {
                for (let px = 0; px < 4; px++) {
                    drawPanel(c, 60 + px * 14, 14 + py * 14, 14, 14, [186, 186, 186], [236, 236, 236], [116, 116, 116], [90, 90, 90]);
                }
            }
            drawScrollbarTrack(c, 119, 13, 56);
            drawRecess(c, 139, 13, 24, 42, [74, 74, 78], GUI.slotShadow, GUI.hi);
            drawSlot(c, 142, 56);
            break;
        }
        case 'stonecutter': {
            drawTitleBarHint(c, 8, 6, 60);
            drawSlot(c, 19, 32);
            drawRecess(c, 51, 13, 66, 56, [152, 152, 152], GUI.slotShadow, GUI.hi);
            for (let r = 0; r < 3; r++) {
                for (let col = 0; col < 4; col++) {
                    drawPanel(c, 52 + col * 16, 14 + r * 18, 16, 18, [186, 186, 186], [236, 236, 236], [116, 116, 116], [90, 90, 90]);
                }
            }
            drawScrollbarTrack(c, 119, 13, 56);
            drawSlot(c, 142, 32);
            break;
        }
        default:
            throw new Error(`Unhandled container atlas: ${name}`);
    }

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 4. Demo Background, Recipe Book, Separators, Dirt Tiles
// ---------------------------------------------------------------------------

function buildDemoBackground() {
    const c = makeCanvas(256, 256);
    drawPanel(c, 0, 0, 248, 166);
    drawRecess(c, 8, 8, 232, 150, [212, 208, 196], GUI.slotShadow, GUI.hi);
    return c.toPNG();
}

function buildRecipeBook() {
    const c = makeCanvas(256, 256);
    drawPanel(c, 0, 0, 147, 166);
    // Search bar + craftable toggle button
    drawRecess(c, 25, 13, 82, 12, [34, 34, 38], GUI.slotShadow, GUI.hi);
    drawPanel(c, 110, 11, 26, 16, [176, 176, 176], GUI.hi, GUI.shadow, GUI.ink);
    // 5x4 recipe card slots
    for (let r = 0; r < 4; r++) {
        for (let col = 0; col < 5; col++) {
            drawPanel(c, 11 + col * 25, 31 + r * 25, 25, 25, [152, 152, 152], [220, 220, 220], [92, 92, 92], [72, 72, 72]);
        }
    }
    // Page arrow buttons
    drawPanel(c, 38, 137, 14, 17, [186, 186, 186], GUI.hi, GUI.shadow, GUI.ink);
    drawPanel(c, 93, 137, 14, 17, [186, 186, 186], GUI.hi, GUI.shadow, GUI.ink);
    return c.toPNG();
}

function buildSeparator(isHeader) {
    const c = makeCanvas(32, 2);
    const top = isHeader ? [108, 108, 112] : [28, 28, 32];
    const bot = isHeader ? [28, 28, 32] : [108, 108, 112];
    c.rect(0, 0, 32, 1, top, 255);
    c.rect(0, 1, 32, 1, bot, 255);
    return c.toPNG();
}

function buildDirtTile(isLight) {
    const c = makeCanvas(8, 8);
    const rng = makeRng(`dirt-tile-${isLight ? 'light' : 'dark'}`);
    const base = isLight ? [122, 88, 62] : [42, 31, 24];
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const pebble = ((x * 5 + y * 3) % 11 === 0) ? 10 : ((x + y * 2) % 7 === 0 ? -8 : 0);
            c.put(x, y, shadeRgb(base, Math.round((rng() - 0.5) * 14) + pebble), 255);
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 5. Hanging Signs (11 wood species, 16x16)
// ---------------------------------------------------------------------------

const SIGN_WOOD_PALETTES = Object.freeze({
    acacia: { base: [168, 92, 52], plank: [142, 74, 40], hi: [194, 114, 68], edge: [92, 46, 24] },
    bamboo: { base: [210, 188, 88], plank: [184, 162, 68], hi: [232, 212, 118], edge: [128, 108, 42] },
    birch: { base: [214, 198, 148], plank: [190, 174, 126], hi: [234, 222, 178], edge: [138, 122, 86] },
    cherry: { base: [224, 176, 172], plank: [198, 148, 146], hi: [242, 202, 198], edge: [148, 102, 104] },
    crimson: { base: [122, 52, 82], plank: [96, 38, 64], hi: [152, 72, 106], edge: [62, 22, 40] },
    dark_oak: { base: [74, 48, 28], plank: [56, 36, 20], hi: [96, 64, 38], edge: [36, 22, 12] },
    jungle: { base: [164, 118, 84], plank: [138, 96, 66], hi: [188, 142, 106], edge: [94, 62, 40] },
    mangrove: { base: [124, 58, 52], plank: [98, 42, 38], hi: [152, 78, 70], edge: [66, 26, 24] },
    oak: { base: [176, 142, 92], plank: [148, 116, 72], hi: [200, 166, 112], edge: [104, 78, 44] },
    spruce: { base: [122, 86, 52], plank: [98, 68, 38], hi: [146, 106, 66], edge: [64, 42, 22] },
    warped: { base: [44, 118, 114], plank: [32, 92, 88], hi: [62, 152, 146], edge: [20, 58, 56] }
});

function buildHangingSign(species) {
    const pal = SIGN_WOOD_PALETTES[species];
    if (!pal) throw new Error(`Unknown hanging sign wood species: ${species}`);
    const c = makeCanvas(16, 16);
    const rng = makeRng(`hanging-sign-${species}`);
    // Two dark iron chains at top
    for (const cx of [3, 12]) {
        c.put(cx, 0, [68, 72, 78], 255);
        c.put(cx, 1, [118, 124, 132], 255);
        c.put(cx, 2, [58, 62, 68], 255);
        c.put(cx, 3, [108, 114, 122], 255);
        c.put(cx, 4, [72, 76, 82], 255);
    }
    // Sign plank board (x=1..14, y=5..14)
    c.rect(1, 5, 14, 10, pal.base, 255);
    c.boxOutline(1, 5, 14, 10, pal.edge, 255);
    c.rect(2, 6, 12, 1, pal.hi, 255);
    // Horizontal plank seams & subtle grain
    for (let y = 7; y <= 13; y++) {
        const isSeam = y === 9 || y === 12;
        for (let x = 2; x <= 13; x++) {
            if (isSeam) {
                c.put(x, y, pal.plank, 255);
            } else {
                const d = Math.round((rng() - 0.5) * 10);
                c.put(x, y, shadeRgb(pal.base, d), 255);
            }
        }
    }
    // Chain attachment rivets on sign top bar
    c.put(3, 5, [132, 138, 146], 255);
    c.put(12, 5, [132, 138, 146], 255);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 6. Realms GUI Assets
// ---------------------------------------------------------------------------

function buildRealmsAsset(kind) {
    if (kind === 'empty_frame') {
        const c = makeCanvas(16, 16);
        drawPanel(c, 0, 0, 16, 16);
        drawRecess(c, 2, 2, 12, 12, [42, 42, 48], GUI.slotShadow, GUI.hi);
        return c.toPNG();
    }

    const c = makeCanvas(130, 64);
    const rng = makeRng(`realms-${kind}`);
    // Floating pixel island base in middle
    const cx = 65;
    // Soft sky/cloud backdrop pills
    for (const [bx, by, bw] of [[14, 14, 22], [96, 18, 20], [24, 42, 18], [92, 44, 22]]) {
        c.rect(bx, by, bw, 6, [188, 198, 214], 160);
        c.rect(bx + 3, by - 2, bw - 6, 2, [218, 226, 238], 170);
    }
    // Stone island underside
    for (let y = 38; y < 58; y++) {
        const half = Math.max(4, Math.round(24 - (y - 38) * 1.1));
        for (let x = cx - half; x <= cx + half; x++) {
            const d = Math.round((rng() - 0.5) * 18);
            c.put(x, y, shadeRgb([118, 118, 124], d), 255);
        }
    }
    // Dirt & grass top cap
    c.rect(cx - 25, 34, 51, 5, [132, 92, 58], 255);
    c.rect(cx - 26, 30, 53, 5, [86, 158, 56], 255);
    c.rect(cx - 25, 30, 51, 2, [118, 192, 74], 255);

    if (kind === 'no_realms') {
        // Oak tree on island
        c.rect(cx - 2, 16, 4, 14, [114, 78, 44], 255);
        c.disc(cx, 13, 9, [58, 122, 40], 255);
        c.disc(cx - 3, 11, 6, [82, 156, 54], 255);
        // Small wooden cottage
        c.rect(cx + 8, 22, 12, 8, [176, 136, 86], 255);
        c.rect(cx + 7, 19, 14, 3, [128, 72, 42], 255);
        c.rect(cx + 12, 25, 3, 5, [88, 54, 28], 255);
    } else {
        // Snapshot realms: golden spyglass / workbench banner accent
        c.rect(cx - 12, 20, 12, 10, [168, 124, 74], 255);
        c.rect(cx - 13, 18, 14, 3, [124, 74, 42], 255);
        // Golden gear / compass spark
        c.disc(cx + 10, 20, 7, [238, 188, 48], 255);
        c.disc(cx + 10, 20, 4, [255, 232, 122], 255);
        c.disc(cx + 10, 20, 2, [74, 148, 214], 255);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 7. Advancement Sprites
// ---------------------------------------------------------------------------

function buildAdvancementSprite(name, w, h) {
    const c = makeCanvas(w, h);

    if (name === 'box_obtained' || name === 'box_unobtained' || name === 'title_box') {
        const obtained = name === 'box_obtained';
        const isTitle = name === 'title_box';
        const fill = isTitle ? [26, 52, 78] : [34, 34, 38];
        const border = obtained ? [224, 182, 54] : (isTitle ? [96, 162, 216] : [108, 108, 118]);
        drawPanel(c, 0, 0, w, h, fill, border, shadeRgb(border, -28), [16, 16, 20]);
        return c.toPNG();
    }

    if (name.includes('_frame_')) {
        const obtained = name.endsWith('_obtained');
        const fill = name.startsWith('challenge_')
            ? (obtained ? [154, 54, 182] : [68, 66, 78])
            : (obtained ? [216, 166, 36] : [88, 88, 94]);
        const hi = name.startsWith('challenge_')
            ? (obtained ? [226, 134, 248] : [116, 114, 128])
            : (obtained ? [252, 224, 108] : [138, 138, 146]);
        const sh = shadeRgb(fill, -42);

        if (name.startsWith('task_')) {
            drawPanel(c, 0, 0, w, h, fill, hi, sh, [22, 22, 26]);
        } else if (name.startsWith('goal_')) {
            // Rounded chamfered diamond-octagon badge
            c.rect(2, 1, w - 4, h - 2, fill, 255);
            c.rect(1, 2, w - 2, h - 4, fill, 255);
            c.boxOutline(2, 0, w - 4, h, [22, 22, 26], 255);
            c.boxOutline(0, 2, w, h - 4, [22, 22, 26], 255);
            c.rect(3, 1, w - 6, 1, hi, 255);
            c.rect(1, 3, 1, h - 6, hi, 255);
            c.rect(3, h - 2, w - 6, 1, sh, 255);
            c.rect(w - 2, 3, 1, h - 6, sh, 255);
        } else {
            // Spiked crown challenge frame
            drawPanel(c, 1, 1, w - 2, h - 2, fill, hi, sh, [22, 22, 26]);
            for (const [sx, sy] of [[0, 0], [w - 2, 0], [0, h - 2], [w - 2, h - 2], [Math.floor(w / 2), 0], [Math.floor(w / 2), h - 1]]) {
                c.rect(sx, sy, 2, 2, hi, 255);
            }
        }
        return c.toPNG();
    }

    // Advancement tabs: tab_{above,below,left,right}_{pos}[_selected]
    const selected = name.endsWith('_selected');
    const bg = selected ? GUI.panel : [132, 132, 136];
    const hi = selected ? GUI.hi : [172, 172, 178];
    const sh = selected ? GUI.shadow : [84, 84, 88];
    drawPanel(c, 0, 0, w, h, bg, hi, sh, GUI.outline);
    // Flatten attached edge so tab merges into advancements window
    if (name.startsWith('tab_above_')) c.rect(1, h - 2, w - 2, 2, bg, 255);
    else if (name.startsWith('tab_below_')) c.rect(1, 0, w - 2, 2, bg, 255);
    else if (name.startsWith('tab_left_')) c.rect(w - 2, 1, 2, h - 2, bg, 255);
    else if (name.startsWith('tab_right_')) c.rect(0, 1, 2, h - 2, bg, 255);
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 8. Boss Bars (182x5)
// ---------------------------------------------------------------------------

const BOSS_BAR_COLORS = Object.freeze({
    blue: [48, 146, 232],
    green: [62, 198, 56],
    pink: [232, 92, 186],
    purple: [158, 56, 224],
    red: [216, 46, 42],
    white: [236, 238, 242],
    yellow: [238, 196, 42]
});

function buildBossBarSprite(name) {
    const c = makeCanvas(182, 5);
    const isProgress = name.endsWith('_progress');
    const key = name.replace(/_(background|progress)$/, '');

    if (key.startsWith('notched_')) {
        const notches = Number(key.split('_')[1]);
        const tickCol = isProgress ? [28, 28, 34] : [18, 18, 24];
        const tickAlpha = isProgress ? 225 : 190;
        for (let i = 1; i < notches; i++) {
            const tx = Math.round((i / notches) * 182);
            c.rect(tx, 0, 1, 5, tickCol, tickAlpha);
        }
        return c.toPNG();
    }

    const col = BOSS_BAR_COLORS[key];
    if (!col) throw new Error(`Unknown boss bar color: ${name}`);

    if (!isProgress) {
        const dark = mixRgb(col, [20, 20, 26], 0.72);
        c.rect(0, 0, 182, 5, shadeRgb(dark, -14), 255);
        c.rect(1, 1, 180, 3, dark, 255);
    } else {
        c.rect(0, 0, 182, 5, shadeRgb(col, -28), 255);
        c.rect(1, 1, 180, 1, shadeRgb(col, 38), 255);
        c.rect(1, 2, 180, 2, col, 255);
        c.rect(0, 0, 1, 5, shadeRgb(col, -45), 255);
        c.rect(181, 0, 1, 5, shadeRgb(col, -45), 255);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 9. Backup & Container Sprites
// ---------------------------------------------------------------------------

function buildContainerOrBackupSprite(relPath, w, h) {
    const c = makeCanvas(w, h);

    if (relPath === 'backup/restore' || relPath === 'backup/restore_highlighted') {
        const hi = relPath.endsWith('_highlighted');
        const col = hi ? [252, 218, 66] : [224, 224, 228];
        const edge = hi ? [68, 46, 12] : [42, 42, 46];
        drawGlyphPattern(c, 1, 1, [
            '.....OOOOO....',
            '...OOCCCCC0...',
            '..OCCOOOOCC0..',
            '.OOCC.....CC0.',
            'OOCCC0.....CC0',
            '.OOCC......CC0',
            '..OO........0.',
            '..............'
        ].map((r) => r.replace(/0/g, 'O')), { O: edge, C: col });
        return c.toPNG();
    }

    if (relPath.endsWith('/error') || relPath === 'container/villager/out_of_stock') {
        // 28x21 red X over gray arrow (or 13x13 for loom/error)
        if (w === 13 && h === 13) {
            for (let i = 2; i < 11; i++) {
                c.rect(i, i, 2, 2, [214, 48, 44], 255);
                c.rect(11 - i, i, 2, 2, [214, 48, 44], 255);
            }
            return c.toPNG();
        }
        drawArrowRight(c, 3, 5, [132, 132, 136], [78, 78, 82]);
        for (let i = 0; i < 14; i++) {
            c.rect(6 + i, 3 + i, 3, 2, [74, 16, 16], 255);
            c.rect(19 - i, 3 + i, 3, 2, [74, 16, 16], 255);
            c.rect(7 + i, 3 + i, 1, 2, [226, 48, 44], 255);
            c.rect(20 - i, 3 + i, 1, 2, [226, 48, 44], 255);
        }
        return c.toPNG();
    }

    if (relPath === 'container/anvil/text_field' || relPath === 'container/anvil/text_field_disabled') {
        const disabled = relPath.endsWith('_disabled');
        const fill = disabled ? [74, 74, 78] : [26, 26, 30];
        drawRecess(c, 0, 0, w, h, fill, [52, 52, 56], [142, 142, 148]);
        return c.toPNG();
    }

    if (relPath.startsWith('container/beacon/button')) {
        const map = {
            'container/beacon/button': [186, 186, 190],
            'container/beacon/button_disabled': [108, 108, 112],
            'container/beacon/button_highlighted': [144, 178, 224],
            'container/beacon/button_selected': [188, 214, 146]
        };
        const bg = map[relPath];
        drawPanel(c, 0, 0, w, h, bg, shadeRgb(bg, 46), shadeRgb(bg, -62), [42, 42, 48]);
        return c.toPNG();
    }

    if (relPath === 'container/beacon/cancel' || relPath === 'container/beacon/confirm') {
        const isConfirm = relPath.endsWith('confirm');
        if (isConfirm) {
            c.line(1, 5, 3, 7, [48, 168, 48], 255);
            c.line(3, 7, 7, 2, [74, 214, 74], 255);
            c.line(3, 6, 7, 1, [142, 246, 142], 255);
        } else {
            c.line(1, 1, 7, 7, [224, 58, 52], 255);
            c.line(7, 1, 1, 7, [224, 58, 52], 255);
            c.line(1, 2, 6, 7, [148, 28, 24], 255);
        }
        return c.toPNG();
    }

    if (relPath.endsWith('/burn_progress')) {
        // 12x8 crisp bright progress arrow
        c.rect(0, 3, 8, 2, [255, 255, 255], 255);
        c.rect(7, 1, 2, 6, [255, 255, 255], 255);
        c.rect(9, 2, 2, 4, [240, 240, 240], 255);
        c.rect(11, 3, 1, 2, [224, 224, 224], 255);
        return c.toPNG();
    }

    if (relPath.endsWith('/lit_progress')) {
        const isBlast = relPath.includes('blast_furnace');
        const pal = isBlast
            ? { O: [228, 114, 22], Y: [248, 206, 62], W: [216, 246, 255] }
            : { O: [228, 108, 20], Y: [252, 202, 50], W: [255, 248, 184] };
        drawGlyphPattern(c, 1, 0, [
            '.....OO.....',
            '....OYYO....',
            '...OYYYYO...',
            '..OYYWWYYO..',
            '.OYYWWWWYYO.',
            '.OYWWWWWWYO.',
            'OYYWWWWWWYYO',
            'OYYWWWWWWYYO',
            'OYYYYWWYYYYO',
            'OYYYYYYYYYYO',
            '.OOOOOOOOOO.',
            '..OOOOOOOO..',
            '...OOOOOO...'
        ], pal);
        return c.toPNG();
    }

    if (relPath === 'container/brewing_stand/brew_progress') {
        c.rect(3, 0, 3, 22, [246, 248, 252], 255);
        c.rect(1, 21, 7, 2, [246, 248, 252], 255);
        c.rect(2, 23, 5, 2, [232, 238, 246], 255);
        c.rect(3, 25, 3, 2, [214, 224, 238], 255);
        c.put(4, 27, [196, 210, 228], 255);
        return c.toPNG();
    }

    if (relPath === 'container/brewing_stand/bubbles') {
        for (const [bx, by, r] of [[3, 24, 2.1], [8, 20, 1.6], [2, 15, 1.8], [7, 10, 2.0], [3, 5, 1.5], [8, 2, 1.2]]) {
            c.disc(bx, by, r, [232, 244, 255], 245);
            c.put(bx - 1, by - 1, [255, 255, 255], 255);
        }
        return c.toPNG();
    }

    if (relPath === 'container/brewing_stand/fuel_length') {
        c.rect(0, 0, 18, 4, [244, 156, 32], 255);
        c.rect(0, 1, 18, 2, [255, 218, 78], 255);
        return c.toPNG();
    }

    if (relPath === 'container/bundle/background') {
        drawPanel(c, 0, 0, w, h, [26, 20, 38], [88, 62, 146], [54, 34, 96], [14, 10, 22]);
        return c.toPNG();
    }

    if (relPath === 'container/bundle/slot' || relPath === 'container/bundle/blocked_slot') {
        const blocked = relPath.endsWith('blocked_slot');
        const bg = blocked ? [108, 66, 72] : [98, 98, 108];
        drawRecess(c, 0, 0, w, h, bg, [52, 52, 58], [156, 156, 166]);
        if (blocked) {
            c.line(3, 4, w - 4, h - 5, [196, 62, 62], 255);
            c.line(w - 4, 4, 3, h - 5, [196, 62, 62], 255);
        }
        return c.toPNG();
    }

    if (relPath === 'container/cartography_table/map' || relPath === 'container/cartography_table/scaled_map') {
        const scaled = relPath.endsWith('scaled_map');
        drawPanel(c, 0, 0, w, h, [224, 204, 156], [242, 228, 188], [164, 140, 96], [92, 68, 38]);
        if (scaled) {
            c.boxOutline(9, 9, 15, 15, [126, 104, 68], 255);
            c.rect(11, 11, 6, 5, [96, 154, 68], 255);
            c.rect(16, 15, 6, 6, [68, 124, 186], 255);
        } else {
            c.rect(5, 6, 12, 10, [96, 154, 68], 255);
            c.rect(14, 13, 13, 12, [68, 124, 186], 255);
            c.rect(7, 19, 9, 8, [128, 174, 88], 255);
        }
        return c.toPNG();
    }

    if (relPath === 'container/cartography_table/duplicated_map') {
        drawPanel(c, 0, 0, 18, 22, [224, 204, 156], [242, 228, 188], [164, 140, 96], [92, 68, 38]);
        c.rect(3, 4, 8, 8, [96, 154, 68], 255);
        drawPanel(c, 7, 11, 18, 22, [228, 210, 164], [246, 232, 192], [168, 144, 100], [92, 68, 38]);
        c.rect(11, 16, 8, 8, [68, 124, 186], 255);
        return c.toPNG();
    }

    if (relPath === 'container/cartography_table/locked') {
        c.boxOutline(2, 0, 6, 6, [176, 182, 192], 255);
        c.rect(3, 1, 4, 4, [0, 0, 0], 0);
        drawPanel(c, 0, 5, 10, 9, [224, 180, 52], [248, 218, 108], [156, 112, 22], [72, 46, 10]);
        c.rect(4, 8, 2, 3, [64, 42, 14], 255);
        return c.toPNG();
    }

    if (relPath === 'container/crafter/disabled_slot') {
        drawRecess(c, 0, 0, 18, 18, [88, 88, 92], [44, 44, 48], [136, 136, 142]);
        c.line(3, 3, 14, 14, [58, 58, 62], 255);
        c.line(14, 3, 3, 14, [58, 58, 62], 255);
        return c.toPNG();
    }

    if (relPath === 'container/crafter/powered_redstone' || relPath === 'container/crafter/unpowered_redstone') {
        const powered = relPath.endsWith('powered_redstone');
        const col = powered ? [236, 42, 32] : [94, 24, 24];
        const glow = powered ? [255, 152, 112] : [124, 40, 36];
        c.rect(2, 6, 6, 4, col, 255);
        c.rect(8, 3, 2, 10, col, 255);
        c.rect(10, 5, 2, 6, glow, 255);
        c.rect(12, 7, 2, 2, glow, 255);
        return c.toPNG();
    }

    if (relPath.endsWith('/scroller') || relPath.endsWith('/scroller_disabled')) {
        drawScrollbarThumb(c, w, h, relPath.endsWith('_disabled'));
        return c.toPNG();
    }

    if (relPath.startsWith('container/creative_inventory/tab_')) {
        const selected = relPath.includes('_selected_');
        const isTop = relPath.includes('tab_top_');
        const bg = selected ? GUI.panel : [132, 132, 136];
        const hi = selected ? GUI.hi : [172, 172, 178];
        const sh = selected ? GUI.shadow : [84, 84, 88];
        drawPanel(c, 0, 0, w, h, bg, hi, sh, GUI.outline);
        if (isTop) c.rect(1, h - 2, w - 2, 2, bg, 255);
        else c.rect(1, 0, w - 2, 2, bg, 255);
        return c.toPNG();
    }

    if (relPath.startsWith('container/enchanting_table/enchantment_slot')) {
        const dis = relPath.endsWith('_disabled');
        const hi = relPath.endsWith('_highlighted');
        const bg = dis ? [92, 82, 72] : (hi ? [146, 132, 168] : [122, 108, 92]);
        drawPanel(c, 0, 0, w, h, bg, shadeRgb(bg, 38), shadeRgb(bg, -38), [42, 34, 28]);
        return c.toPNG();
    }

    if (relPath.startsWith('container/enchanting_table/level_')) {
        const dis = relPath.endsWith('_disabled');
        const lvl = Number(relPath.match(/level_(\d)/)[1]);
        const bg = dis ? [72, 72, 78] : [48, 148, 218];
        const fg = dis ? [128, 128, 136] : [188, 246, 255];
        c.disc(3.5, 3.5, 3.4, bg, 255);
        for (let i = 0; i < lvl; i++) {
            const lx = 4 - lvl + i * 2;
            c.rect(lx, 2, 1, 4, fg, 255);
        }
        return c.toPNG();
    }

    if (relPath === 'container/horse/armor_slot' || relPath === 'container/horse/llama_armor_slot' || relPath === 'container/horse/saddle_slot') {
        drawRecess(c, 0, 0, w, h, GUI.slotBg, GUI.slotShadow, GUI.slotHi);
        const iconCol = [106, 106, 110];
        c.rect(2, 2, 5, 4, iconCol, 255);
        c.rect(3, 6, 3, 1, iconCol, 255);
        return c.toPNG();
    }

    if (relPath === 'container/horse/chest_slots') {
        for (let r = 0; r < 3; r++) {
            for (let col = 0; col < 5; col++) {
                drawRecess(c, col * 9, r * 9, 9, 9);
            }
        }
        return c.toPNG();
    }

    if (relPath.startsWith('container/inventory/effect_background_')) {
        drawPanel(c, 0, 0, w, h, [42, 42, 50], [116, 116, 128], [22, 22, 28], [14, 14, 18]);
        return c.toPNG();
    }

    if (relPath === 'container/loom/banner_slot' || relPath === 'container/loom/dye_slot' || relPath === 'container/loom/pattern_slot') {
        drawRecess(c, 0, 0, w, h, GUI.slotBg, GUI.slotShadow, GUI.slotHi);
        const ic = [108, 108, 112];
        if (relPath.endsWith('banner_slot')) c.rect(2, 1, 4, 6, ic, 255);
        else if (relPath.endsWith('dye_slot')) c.disc(3.5, 4, 2.1, ic, 255);
        else { c.rect(2, 2, 4, 4, ic, 255); c.put(3, 3, GUI.slotBg, 255); }
        return c.toPNG();
    }

    if (relPath.startsWith('container/loom/pattern') || relPath.startsWith('container/stonecutter/recipe')) {
        const hi = relPath.endsWith('_highlighted');
        const sel = relPath.endsWith('_selected');
        const bg = sel ? [220, 220, 224] : (hi ? [184, 196, 222] : [164, 164, 168]);
        drawPanel(c, 0, 0, w, h, bg, shadeRgb(bg, 44), shadeRgb(bg, -48), [64, 64, 68]);
        return c.toPNG();
    }

    if (relPath === 'container/slot') {
        drawSlot(c, 0, 0);
        return c.toPNG();
    }

    if (relPath === 'container/villager/discount_strikethrough') {
        c.rect(0, 0, 9, 1, [224, 48, 44], 255);
        c.rect(0, 1, 9, 1, [116, 22, 20], 255);
        return c.toPNG();
    }

    if (relPath.startsWith('container/villager/experience_bar_')) {
        if (relPath.endsWith('_background')) {
            c.rect(0, 0, 102, 5, [48, 48, 52], 255);
            c.rect(1, 1, 100, 3, [26, 26, 30], 255);
        } else if (relPath.endsWith('_current')) {
            c.rect(1, 1, 100, 3, [46, 206, 72], 255);
            c.rect(1, 1, 100, 1, [104, 244, 126], 255);
        } else {
            c.rect(1, 1, 100, 3, [122, 242, 162], 255);
        }
        return c.toPNG();
    }

    if (relPath === 'container/villager/trade_arrow' || relPath === 'container/villager/trade_arrow_out_of_stock') {
        c.rect(0, 3, 6, 3, [220, 220, 224], 255);
        c.rect(5, 1, 2, 7, [220, 220, 224], 255);
        c.rect(7, 2, 2, 5, [196, 196, 202], 255);
        c.put(9, 4, [180, 180, 186], 255);
        if (relPath.endsWith('_out_of_stock')) {
            c.line(1, 1, 8, 8, [224, 48, 44], 255);
            c.line(8, 1, 1, 8, [224, 48, 44], 255);
        }
        return c.toPNG();
    }

    throw new Error(`Unhandled container/backup sprite: ${relPath}`);
}

// ---------------------------------------------------------------------------
// 10. Gamemode Switcher & HUD Sprites
// ---------------------------------------------------------------------------

function buildGamemodeOrHudSprite(relPath, w, h) {
    const c = makeCanvas(w, h);

    if (relPath === 'gamemode_switcher/slot') {
        drawRecess(c, 0, 0, w, h, [56, 56, 64], [28, 28, 32], [104, 104, 114]);
        return c.toPNG();
    }
    if (relPath === 'gamemode_switcher/selection') {
        c.boxOutline(0, 0, w, h, [118, 212, 246], 255);
        c.boxOutline(1, 1, w - 2, h - 2, [238, 248, 255], 255);
        return c.toPNG();
    }

    if (relPath === 'hud/air' || relPath === 'hud/air_bursting') {
        if (relPath === 'hud/air') {
            c.disc(4, 4, 3.6, [66, 152, 218], 255);
            c.disc(4, 4, 2.5, [132, 214, 252], 255);
            c.rect(2, 2, 2, 2, [246, 252, 255], 255);
        } else {
            for (const [px, py] of [[1, 2], [4, 1], [7, 2], [1, 6], [7, 6], [4, 7]]) {
                c.rect(px, py, 2, 2, [142, 222, 255], 235);
            }
        }
        return c.toPNG();
    }

    if (relPath.startsWith('hud/armor_')) {
        const mode = relPath.split('_')[1]; // empty, full, half
        const outline = [24, 24, 28];
        const armorShape = [
            '.OO...OO.',
            'OAAO.OAAO',
            'OAAOOOAAO',
            'OAAAAAAAO',
            '.OAAAAAO.',
            '.OAAAAAO.',
            '.OAAAAAO.',
            '..OAAAO..',
            '...OOO...'
        ];
        for (let y = 0; y < 9; y++) {
            for (let x = 0; x < 9; x++) {
                const ch = armorShape[y][x];
                if (ch === 'O') {
                    c.put(x, y, outline, 255);
                } else if (ch === 'A') {
                    const filled = mode === 'full' || (mode === 'half' && x < 4);
                    const col = filled ? (y <= 3 && x <= 4 ? [226, 232, 238] : [182, 188, 198]) : [64, 66, 72];
                    c.put(x, y, col, 255);
                }
            }
        }
        return c.toPNG();
    }

    if (relPath === 'hud/crosshair') {
        c.rect(7, 2, 1, 11, [245, 245, 245], 235);
        c.rect(2, 7, 11, 1, [245, 245, 245], 235);
        return c.toPNG();
    }

    if (relPath === 'hud/crosshair_attack_indicator_background') {
        c.rect(0, 0, 16, 4, [24, 24, 28], 180);
        c.rect(1, 1, 14, 2, [64, 64, 72], 200);
        return c.toPNG();
    }
    if (relPath === 'hud/crosshair_attack_indicator_progress') {
        c.rect(1, 1, 14, 2, [246, 246, 246], 240);
        return c.toPNG();
    }
    if (relPath === 'hud/crosshair_attack_indicator_full') {
        c.rect(3, 1, 2, 6, [255, 255, 255], 245);
        c.rect(1, 3, 6, 2, [255, 255, 255], 245);
        return c.toPNG();
    }

    if (relPath === 'hud/effect_background' || relPath === 'hud/effect_background_ambient') {
        const ambient = relPath.endsWith('_ambient');
        const hi = ambient ? [96, 214, 224] : [142, 142, 152];
        drawPanel(c, 0, 0, w, h, [38, 38, 44], hi, [22, 22, 26], [12, 12, 14]);
        return c.toPNG();
    }

    if (relPath === 'hud/experience_bar_background') {
        c.rect(0, 0, 182, 5, [18, 22, 16], 220);
        c.rect(1, 1, 180, 3, [44, 54, 40], 220);
        for (let sx = 18; sx < 180; sx += 18) {
            c.rect(sx, 0, 1, 5, [20, 24, 18], 220);
        }
        return c.toPNG();
    }
    if (relPath === 'hud/experience_bar_progress') {
        c.rect(1, 1, 180, 3, [126, 244, 42], 255);
        c.rect(1, 1, 180, 1, [184, 255, 112], 255);
        return c.toPNG();
    }

    if (relPath.startsWith('hud/food_')) {
        const isHunger = relPath.endsWith('_hunger');
        const isEmpty = relPath.includes('_empty');
        const isHalf = relPath.includes('_half');
        const meatCol = isHunger ? [136, 152, 46] : [192, 108, 52];
        const meatHi = isHunger ? [174, 192, 74] : [224, 146, 86];
        const boneCol = [238, 224, 196];
        const shape = [
            '...OOOO..',
            '..OMMMMO.',
            '.OMMMMMMO',
            '.OMMMMMMO',
            '..OMMMBO.',
            '..OOBBBO.',
            '.OBBOO...',
            '.OBO.....',
            '..O......'
        ];
        for (let y = 0; y < 9; y++) {
            for (let x = 0; x < 9; x++) {
                const ch = shape[y][x];
                if (ch === 'O') {
                    c.put(x, y, isHunger ? [44, 52, 18] : [36, 20, 10], 255);
                } else if (ch === 'M' || ch === 'B') {
                    const filled = !isEmpty && (!isHalf || x < 5);
                    if (!filled) {
                        c.put(x, y, [48, 40, 36], 255);
                    } else if (ch === 'B') {
                        c.put(x, y, boneCol, 255);
                    } else {
                        c.put(x, y, y <= 2 && x <= 5 ? meatHi : meatCol, 255);
                    }
                }
            }
        }
        return c.toPNG();
    }

    if (relPath.startsWith('hud/heart/absorbing_full')) {
        const blinking = relPath.endsWith('_blinking');
        const pal = {
            O: blinking ? [255, 248, 192] : [48, 32, 6],
            G: [244, 198, 38],
            H: [255, 244, 148],
            D: [204, 146, 22]
        };
        drawGlyphPattern(c, 0, 0, [
            '.OO...OO.',
            'OGGO.OGGO',
            'OHGGGGGD0',
            'OHGGGGGD0',
            'OGGGGGGD0',
            '.OGGGGDO.',
            '..OGGDO..',
            '...OGO...',
            '....O....'
        ].map((r) => r.replace(/0/g, 'O')), pal);
        return c.toPNG();
    }

    throw new Error(`Unhandled gamemode/HUD sprite: ${relPath}`);
}

// ---------------------------------------------------------------------------
// Target Router & Exported Builder
// ---------------------------------------------------------------------------

function renderTarget(item) {
    const { target, width, height } = item;
    const prefix = 'assets/minecraft/textures/gui/';
    if (!target.startsWith(prefix) || !target.endsWith('.png')) {
        throw new Error(`Unexpected target outside gui/ namespace: ${target}`);
    }
    const rel = target.slice(prefix.length, -4);

    if (rel.startsWith('advancements/backgrounds/')) {
        return { bytes: buildAdvancementBackground(rel.slice('advancements/backgrounds/'.length)), recipe: 'gui-advancement-bg-v1' };
    }
    if (rel === 'advancements/window') {
        return { bytes: buildAdvancementsWindow(), recipe: 'gui-advancement-window-v1' };
    }
    if (rel === 'book') {
        return { bytes: buildBookScreen(), recipe: 'gui-book-screen-v1' };
    }
    if (rel.startsWith('container/')) {
        return { bytes: buildContainerAtlas(rel.slice('container/'.length)), recipe: 'gui-container-atlas-v1' };
    }
    if (rel === 'demo_background') {
        return { bytes: buildDemoBackground(), recipe: 'gui-dialog-screen-v1' };
    }
    if (rel === 'recipe_book') {
        return { bytes: buildRecipeBook(), recipe: 'gui-dialog-screen-v1' };
    }
    if (rel === 'footer_separator' || rel === 'header_separator') {
        return { bytes: buildSeparator(rel === 'header_separator'), recipe: 'gui-separator-bar-v1' };
    }
    if (rel === 'light_dirt_background' || rel === 'options_background') {
        return { bytes: buildDirtTile(rel === 'light_dirt_background'), recipe: 'gui-dirt-tile-v1' };
    }
    if (rel.startsWith('hanging_signs/')) {
        return { bytes: buildHangingSign(rel.slice('hanging_signs/'.length)), recipe: 'gui-hanging-sign-v1' };
    }
    if (rel.startsWith('realms/')) {
        return { bytes: buildRealmsAsset(rel.slice('realms/'.length)), recipe: 'gui-realms-banner-v1' };
    }
    if (rel.startsWith('sprites/advancements/')) {
        return {
            bytes: buildAdvancementSprite(rel.slice('sprites/advancements/'.length), width, height),
            recipe: 'gui-advancement-sprite-v1'
        };
    }
    if (rel.startsWith('sprites/boss_bar/')) {
        return {
            bytes: buildBossBarSprite(rel.slice('sprites/boss_bar/'.length)),
            recipe: 'gui-bossbar-sprite-v1'
        };
    }
    if (rel.startsWith('sprites/backup/') || rel.startsWith('sprites/container/')) {
        return {
            bytes: buildContainerOrBackupSprite(rel.slice('sprites/'.length), width, height),
            recipe: 'gui-container-sprite-v1'
        };
    }
    if (rel.startsWith('sprites/gamemode_switcher/') || rel.startsWith('sprites/hud/')) {
        return {
            bytes: buildGamemodeOrHudSprite(rel.slice('sprites/'.length), width, height),
            recipe: 'gui-hud-sprite-v1'
        };
    }

    throw new Error(`Unhandled GUI shard target: ${target}`);
}

export function buildCoreGuiA({ outDir } = {}) {
    const raw = JSON.parse(readFileSync(join(repoRoot, SHARD_FILE), 'utf8'));
    const targets = raw.targets || [];
    const entries = targets.map((item) => {
        const { bytes, recipe } = renderTarget(item);
        const decoded = decodePNG(bytes);
        if (decoded.width !== item.width || decoded.height !== item.height) {
            throw new Error(
                `Dimension mismatch for ${item.target}: expected ${item.width}x${item.height}, got ${decoded.width}x${decoded.height}`
            );
        }
        return { target: item.target, bytes, recipe };
    });

    const opts = {
        shard: 'core-gui-a',
        producer: 'core-gui-a',
        entries,
        receiptDir: RECEIPT_DIR
    };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeExpansionOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreGuiA();
    console.log(JSON.stringify(result, null, 2));
}
