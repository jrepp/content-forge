// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Mega-wave raster producer for shard-5-gui-b-fonts:
// 5 bitmap font atlases (ascii, ascii_sga, asciillager, accented, nonlatin_european)
// and 231 HUD, icon, widget, recipe-book, list, toast, and title GUI sprites.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG } from './png.mjs';
import {
    makeCanvas,
    makeRng,
    shadeRgb,
    mixRgb,
    loadShardTargets,
    writeExpansionOutputs
} from './pixel-canvas.mjs';

const SHARD_FILE = 'work/mega-wave-20261226/shard-5-gui-b-fonts.json';
const RECEIPT_DIR = 'work/mega-wave-20261226';
const WHITE = [255, 255, 255];

// ---------------------------------------------------------------------------
// Shared Pixel-Art Helpers
// ---------------------------------------------------------------------------

function drawGrid(c, rows, pal, ox = 0, oy = 0) {
    for (let y = 0; y < rows.length; y++) {
        const row = rows[y];
        for (let x = 0; x < row.length; x++) {
            const ch = row[x];
            if (ch === '.' || ch === ' ') continue;
            const col = pal[ch];
            if (!col) continue;
            if (col.length === 4) {
                c.put(ox + x, oy + y, [col[0], col[1], col[2]], col[3]);
            } else {
                c.put(ox + x, oy + y, col, 255);
            }
        }
    }
}

function drawBevelPanel(c, x0, y0, w, h, {
    fill,
    borderOuter,
    hiTopLeft,
    shBottomRight,
    innerAccent = null,
    alpha = 255
}) {
    c.rect(x0, y0, w, h, fill, alpha);
    if (borderOuter) {
        c.boxOutline(x0, y0, w, h, borderOuter, alpha);
    }
    const ix = borderOuter ? x0 + 1 : x0;
    const iy = borderOuter ? y0 + 1 : y0;
    const iw = borderOuter ? w - 2 : w;
    const ih = borderOuter ? h - 2 : h;
    if (iw >= 2 && ih >= 2) {
        if (hiTopLeft) {
            for (let x = ix; x < ix + iw; x++) c.put(x, iy, hiTopLeft, alpha);
            for (let y = iy; y < iy + ih; y++) c.put(ix, y, hiTopLeft, alpha);
        }
        if (shBottomRight) {
            for (let x = ix; x < ix + iw; x++) c.put(x, iy + ih - 1, shBottomRight, alpha);
            for (let y = iy; y < iy + ih; y++) c.put(ix + iw - 1, y, shBottomRight, alpha);
        }
    }
    if (innerAccent && iw >= 4 && ih >= 4) {
        c.boxOutline(ix + 1, iy + 1, iw - 2, ih - 2, innerAccent, alpha);
    }
}

function stampBits5x7(c, ox, oy, rows, rgb = WHITE) {
    for (let y = 0; y < rows.length; y++) {
        const mask = rows[y];
        for (let x = 0; x < 5; x++) {
            if ((mask >> (4 - x)) & 1) {
                c.put(ox + x, oy + y, rgb, 255);
            }
        }
    }
}

function stampRows8x8(c, ox, oy, rows, rgb = WHITE) {
    for (let y = 0; y < rows.length; y++) {
        const mask = rows[y];
        for (let x = 0; x < 8; x++) {
            if ((mask >> (7 - x)) & 1) {
                c.put(ox + x, oy + y, rgb, 255);
            }
        }
    }
}

// ---------------------------------------------------------------------------
// 1. Bitmap Font Atlases (5 files)
// ---------------------------------------------------------------------------

// Complete 5x7 pixel font for printable ASCII 0x20..0x7E
const ASCII_5X7 = {
    0x20: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00], // ' '
    0x21: [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04], // '!'
    0x22: [0x0a, 0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00], // '"'
    0x23: [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a], // '#'
    0x24: [0x04, 0x0f, 0x14, 0x0e, 0x05, 0x1e, 0x04], // '$'
    0x25: [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03], // '%'
    0x26: [0x08, 0x14, 0x14, 0x08, 0x15, 0x12, 0x0d], // '&'
    0x27: [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00], // '\''
    0x28: [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02], // '('
    0x29: [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08], // ')'
    0x2a: [0x00, 0x04, 0x15, 0x0e, 0x15, 0x04, 0x00], // '*'
    0x2b: [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00], // '+'
    0x2c: [0x00, 0x00, 0x00, 0x00, 0x04, 0x04, 0x08], // ','
    0x2d: [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00], // '-'
    0x2e: [0x00, 0x00, 0x00, 0x00, 0x00, 0x06, 0x06], // '.'
    0x2f: [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10], // '/'
    0x30: [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e], // '0'
    0x31: [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e], // '1'
    0x32: [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f], // '2'
    0x33: [0x1f, 0x02, 0x04, 0x06, 0x01, 0x11, 0x0e], // '3'
    0x34: [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02], // '4'
    0x35: [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e], // '5'
    0x36: [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e], // '6'
    0x37: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08], // '7'
    0x38: [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e], // '8'
    0x39: [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c], // '9'
    0x3a: [0x00, 0x06, 0x06, 0x00, 0x06, 0x06, 0x00], // ':'
    0x3b: [0x00, 0x06, 0x06, 0x00, 0x06, 0x02, 0x04], // ';'
    0x3c: [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02], // '<'
    0x3d: [0x00, 0x00, 0x1f, 0x00, 0x1f, 0x00, 0x00], // '='
    0x3e: [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08], // '>'
    0x3f: [0x0e, 0x11, 0x01, 0x06, 0x04, 0x00, 0x04], // '?'
    0x40: [0x0e, 0x11, 0x17, 0x15, 0x17, 0x10, 0x0e], // '@'
    0x41: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], // 'A'
    0x42: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e], // 'B'
    0x43: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], // 'C'
    0x44: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c], // 'D'
    0x45: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], // 'E'
    0x46: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10], // 'F'
    0x47: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], // 'G'
    0x48: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], // 'H'
    0x49: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], // 'I'
    0x4a: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c], // 'J'
    0x4b: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], // 'K'
    0x4c: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f], // 'L'
    0x4d: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], // 'M'
    0x4e: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11], // 'N'
    0x4f: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], // 'O'
    0x50: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10], // 'P'
    0x51: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], // 'Q'
    0x52: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11], // 'R'
    0x53: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], // 'S'
    0x54: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04], // 'T'
    0x55: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], // 'U'
    0x56: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04], // 'V'
    0x57: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11], // 'W'
    0x58: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11], // 'X'
    0x59: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04], // 'Y'
    0x5a: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f], // 'Z'
    0x5b: [0x0e, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0e], // '['
    0x5c: [0x10, 0x10, 0x08, 0x04, 0x02, 0x01, 0x01], // '\\'
    0x5d: [0x0e, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0e], // ']'
    0x5e: [0x04, 0x0a, 0x11, 0x00, 0x00, 0x00, 0x00], // '^'
    0x5f: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f], // '_'
    0x60: [0x08, 0x04, 0x02, 0x00, 0x00, 0x00, 0x00], // '`'
    0x61: [0x00, 0x00, 0x0e, 0x01, 0x0f, 0x11, 0x0f], // 'a'
    0x62: [0x10, 0x10, 0x1e, 0x11, 0x11, 0x11, 0x1e], // 'b'
    0x63: [0x00, 0x00, 0x0e, 0x10, 0x10, 0x10, 0x0e], // 'c'
    0x64: [0x01, 0x01, 0x0f, 0x11, 0x11, 0x11, 0x0f], // 'd'
    0x65: [0x00, 0x00, 0x0e, 0x11, 0x1f, 0x10, 0x0e], // 'e'
    0x66: [0x06, 0x08, 0x1e, 0x08, 0x08, 0x08, 0x08], // 'f'
    0x67: [0x00, 0x0f, 0x11, 0x11, 0x0f, 0x01, 0x0e], // 'g'
    0x68: [0x10, 0x10, 0x1e, 0x11, 0x11, 0x11, 0x11], // 'h'
    0x69: [0x04, 0x00, 0x0c, 0x04, 0x04, 0x04, 0x0e], // 'i'
    0x6a: [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0c], // 'j'
    0x6b: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12], // 'k'
    0x6c: [0x0c, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], // 'l'
    0x6d: [0x00, 0x00, 0x1a, 0x15, 0x15, 0x15, 0x11], // 'm'
    0x6e: [0x00, 0x00, 0x1e, 0x11, 0x11, 0x11, 0x11], // 'n'
    0x6f: [0x00, 0x00, 0x0e, 0x11, 0x11, 0x11, 0x0e], // 'o'
    0x70: [0x00, 0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10], // 'p'
    0x71: [0x00, 0x0f, 0x11, 0x11, 0x0f, 0x01, 0x01], // 'q'
    0x72: [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10], // 'r'
    0x73: [0x00, 0x00, 0x0f, 0x10, 0x0e, 0x01, 0x1e], // 's'
    0x74: [0x08, 0x08, 0x1e, 0x08, 0x08, 0x09, 0x06], // 't'
    0x75: [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0d], // 'u'
    0x76: [0x00, 0x00, 0x11, 0x11, 0x11, 0x0a, 0x04], // 'v'
    0x77: [0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x0a], // 'w'
    0x78: [0x00, 0x00, 0x11, 0x0a, 0x04, 0x0a, 0x11], // 'x'
    0x79: [0x00, 0x11, 0x11, 0x0f, 0x01, 0x01, 0x0e], // 'y'
    0x7a: [0x00, 0x00, 0x1f, 0x02, 0x04, 0x08, 0x1f], // 'z'
    0x7b: [0x06, 0x08, 0x08, 0x10, 0x08, 0x08, 0x06], // '{'
    0x7c: [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04], // '|'
    0x7d: [0x0c, 0x02, 0x02, 0x01, 0x02, 0x02, 0x0c], // '}'
    0x7e: [0x00, 0x08, 0x15, 0x02, 0x00, 0x00, 0x00]  // '~'
};

// CP437 8x8 control symbols (0x01..0x1F)
const CP437_LOW = {
    0x01: [0x7e, 0x81, 0xa5, 0x81, 0xbd, 0x99, 0x81, 0x7e], // smiley
    0x02: [0x7e, 0xff, 0xdb, 0xff, 0xc3, 0xe7, 0xff, 0x7e], // inv smiley
    0x03: [0x00, 0x6c, 0xfe, 0xfe, 0xfe, 0x7c, 0x38, 0x10], // heart
    0x04: [0x10, 0x38, 0x7c, 0xfe, 0x7c, 0x38, 0x10, 0x00], // diamond
    0x05: [0x38, 0x38, 0x10, 0xd6, 0xfe, 0xd6, 0x10, 0x38], // club
    0x06: [0x10, 0x38, 0x7c, 0xfe, 0xfe, 0xd6, 0x10, 0x38], // spade
    0x07: [0x00, 0x00, 0x38, 0x7c, 0x7c, 0x38, 0x00, 0x00], // bullet
    0x08: [0xff, 0xff, 0xc3, 0x81, 0x81, 0xc3, 0xff, 0xff], // inv bullet
    0x09: [0x00, 0x3c, 0x42, 0x42, 0x42, 0x42, 0x3c, 0x00], // circle
    0x0a: [0xff, 0xc3, 0xbd, 0xbd, 0xbd, 0xbd, 0xc3, 0xff], // inv circle
    0x0b: [0x1e, 0x06, 0x0a, 0x38, 0x44, 0x44, 0x38, 0x00], // male
    0x0c: [0x38, 0x44, 0x44, 0x38, 0x10, 0x7c, 0x10, 0x00], // female
    0x0d: [0x30, 0x28, 0x24, 0x20, 0x20, 0x60, 0xe0, 0x60], // eighth note
    0x0e: [0x1f, 0x11, 0x1f, 0x11, 0x11, 0x73, 0x77, 0x00], // beamed notes
    0x0f: [0x10, 0x92, 0x54, 0x28, 0xc6, 0x28, 0x54, 0x92], // sun
    0x10: [0x80, 0xc0, 0xe0, 0xf0, 0xe0, 0xc0, 0x80, 0x00], // right tri
    0x11: [0x02, 0x06, 0x0e, 0x1e, 0x0e, 0x06, 0x02, 0x00], // left tri
    0x12: [0x10, 0x38, 0x54, 0x10, 0x10, 0x54, 0x38, 0x10], // up/down arrow
    0x13: [0x6c, 0x6c, 0x6c, 0x6c, 0x6c, 0x00, 0x6c, 0x6c], // !!
    0x14: [0x7e, 0xd8, 0xd8, 0x78, 0x18, 0x18, 0x18, 0x00], // pilcrow
    0x15: [0x3c, 0x42, 0x60, 0x3c, 0x42, 0x3c, 0x42, 0x3c], // section
    0x16: [0x00, 0x00, 0x00, 0x00, 0x7e, 0x7e, 0x00, 0x00], // black rect
    0x17: [0x10, 0x38, 0x54, 0x10, 0x54, 0x38, 0x10, 0xfe], // up/down base
    0x18: [0x10, 0x38, 0x54, 0x10, 0x10, 0x10, 0x10, 0x00], // up arrow
    0x19: [0x10, 0x10, 0x10, 0x10, 0x54, 0x38, 0x10, 0x00], // down arrow
    0x1a: [0x00, 0x08, 0x04, 0xfe, 0x04, 0x08, 0x00, 0x00], // right arrow
    0x1b: [0x00, 0x20, 0x40, 0xfe, 0x40, 0x20, 0x00, 0x00], // left arrow
    0x1c: [0x00, 0x00, 0x00, 0x80, 0x80, 0x80, 0xfe, 0x00], // right angle
    0x1d: [0x00, 0x24, 0x42, 0xff, 0x42, 0x24, 0x00, 0x00], // left-right arrow
    0x1e: [0x10, 0x38, 0x7c, 0xfe, 0xfe, 0x00, 0x00, 0x00], // up tri
    0x1f: [0x00, 0x00, 0xfe, 0x7c, 0x38, 0x10, 0x00, 0x00]  // down tri
};

function makeBoxGlyph(up, down, left, right, doubleH = false, doubleV = false) {
    const rows = new Array(8).fill(0);
    const vMask = doubleV ? 0x28 : 0x10;
    if (up) { for (let y = 0; y <= 3; y++) rows[y] |= vMask; }
    if (down) { for (let y = 4; y <= 7; y++) rows[y] |= vMask; }
    if (doubleV && (up || down)) rows[3] |= vMask;
    if (left) {
        if (doubleH) { rows[2] |= 0xf0; rows[4] |= 0xf0; }
        else rows[3] |= 0xf0;
    }
    if (right) {
        if (doubleH) { rows[2] |= 0x1f; rows[4] |= 0x1f; }
        else rows[3] |= 0x1f;
    }
    if (up || down || left || right) {
        rows[3] |= doubleV ? 0x28 : 0x10;
    }
    return rows;
}

const CP437_BOX_DEFS = {
    0xb3: [1, 1, 0, 0, 0, 0], 0xb4: [1, 1, 1, 0, 0, 0], 0xb5: [1, 1, 1, 0, 1, 0],
    0xb6: [1, 1, 1, 0, 0, 1], 0xb7: [0, 1, 1, 0, 0, 1], 0xb8: [0, 1, 1, 0, 1, 0],
    0xb9: [1, 1, 1, 0, 1, 1], 0xba: [1, 1, 0, 0, 0, 1], 0xbb: [0, 1, 1, 0, 1, 1],
    0xbc: [1, 0, 1, 0, 1, 1], 0xbd: [1, 0, 1, 0, 0, 1], 0xbe: [1, 0, 1, 0, 1, 0],
    0xbf: [0, 1, 1, 0, 0, 0], 0xc0: [1, 0, 0, 1, 0, 0], 0xc1: [1, 0, 1, 1, 0, 0],
    0xc2: [0, 1, 1, 1, 0, 0], 0xc3: [1, 1, 0, 1, 0, 0], 0xc4: [0, 0, 1, 1, 0, 0],
    0xc5: [1, 1, 1, 1, 0, 0], 0xc6: [1, 1, 0, 1, 1, 0], 0xc7: [1, 1, 0, 1, 0, 1],
    0xc8: [1, 0, 0, 1, 1, 1], 0xc9: [0, 1, 0, 1, 1, 1], 0xca: [1, 0, 1, 1, 1, 1],
    0xcb: [0, 1, 1, 1, 1, 1], 0xcc: [1, 1, 0, 1, 1, 1], 0xcd: [0, 0, 1, 1, 1, 0],
    0xce: [1, 1, 1, 1, 1, 1], 0xcf: [1, 0, 1, 1, 1, 0], 0xd0: [1, 0, 1, 1, 0, 1],
    0xd1: [0, 1, 1, 1, 1, 0], 0xd2: [0, 1, 1, 1, 0, 1], 0xd3: [1, 0, 0, 1, 0, 1],
    0xd4: [1, 0, 0, 1, 1, 0], 0xd5: [0, 1, 0, 1, 1, 0], 0xd6: [0, 1, 0, 1, 0, 1],
    0xd7: [1, 1, 1, 1, 0, 1], 0xd8: [1, 1, 1, 1, 1, 0], 0xd9: [1, 0, 1, 0, 0, 0],
    0xda: [0, 1, 0, 1, 0, 0]
};

const CP437_ACCENT_MAP = {
    0x80: ['C', 'cedilla'], 0x81: ['u', 'umlaut'], 0x82: ['e', 'acute'], 0x83: ['a', 'circ'],
    0x84: ['a', 'umlaut'], 0x85: ['a', 'grave'], 0x86: ['a', 'ring'], 0x87: ['c', 'cedilla'],
    0x88: ['e', 'circ'], 0x89: ['e', 'umlaut'], 0x8a: ['e', 'grave'], 0x8b: ['i', 'umlaut'],
    0x8c: ['i', 'circ'], 0x8d: ['i', 'grave'], 0x8e: ['A', 'umlaut'], 0x8f: ['A', 'ring'],
    0x90: ['E', 'acute'], 0x91: ['a', 'tilde'], 0x92: ['A', 'circ'], 0x93: ['o', 'circ'],
    0x94: ['o', 'umlaut'], 0x95: ['o', 'grave'], 0x96: ['u', 'circ'], 0x97: ['u', 'grave'],
    0x98: ['y', 'umlaut'], 0x99: ['O', 'umlaut'], 0x9a: ['U', 'umlaut'], 0xa0: ['a', 'acute'],
    0xa1: ['i', 'acute'], 0xa2: ['o', 'acute'], 0xa3: ['u', 'acute'], 0xa4: ['n', 'tilde'],
    0xa5: ['N', 'tilde']
};

function drawDiacritic(c, ox, oy, mark) {
    if (mark === 'acute') { c.put(ox + 3, oy, WHITE); c.put(ox + 2, oy + 1, WHITE); }
    else if (mark === 'grave') { c.put(ox + 1, oy, WHITE); c.put(ox + 2, oy + 1, WHITE); }
    else if (mark === 'circ') { c.put(ox + 2, oy, WHITE); c.put(ox + 1, oy + 1, WHITE); c.put(ox + 3, oy + 1, WHITE); }
    else if (mark === 'umlaut') { c.put(ox + 1, oy, WHITE); c.put(ox + 3, oy, WHITE); }
    else if (mark === 'tilde') { c.put(ox + 1, oy + 1, WHITE); c.put(ox + 2, oy, WHITE); c.put(ox + 3, oy + 1, WHITE); c.put(ox + 4, oy, WHITE); }
    else if (mark === 'ring') { c.put(ox + 2, oy, WHITE); c.put(ox + 1, oy + 1, WHITE); c.put(ox + 3, oy + 1, WHITE); }
    else if (mark === 'macron') { for (let x = 1; x <= 3; x++) c.put(ox + x, oy, WHITE); }
    else if (mark === 'breve') { c.put(ox + 1, oy, WHITE); c.put(ox + 2, oy + 1, WHITE); c.put(ox + 3, oy, WHITE); }
    else if (mark === 'caron') { c.put(ox + 1, oy, WHITE); c.put(ox + 2, oy + 1, WHITE); c.put(ox + 3, oy, WHITE); }
    else if (mark === 'dot') { c.put(ox + 2, oy, WHITE); }
    else if (mark === 'dacute') { c.put(ox + 2, oy, WHITE); c.put(ox + 1, oy + 1, WHITE); c.put(ox + 4, oy, WHITE); c.put(ox + 3, oy + 1, WHITE); }
    else if (mark === 'cedilla') { c.put(ox + 2, oy + 10, WHITE); c.put(ox + 3, oy + 11, WHITE); c.put(ox + 2, oy + 11, WHITE); }
    else if (mark === 'ogonek') { c.put(ox + 3, oy + 10, WHITE); c.put(ox + 4, oy + 11, WHITE); }
    else if (mark === 'stroke') { for (let x = 0; x <= 4; x++) c.put(ox + x, oy + 6, WHITE); }
}

const CP437_SYMBOLS = {
    0x7f: [0x10, 0x38, 0x7c, 0xfe, 0x82, 0x82, 0xfe, 0x00], // house
    0x9b: [0x10, 0x38, 0x50, 0x50, 0x50, 0x38, 0x10, 0x00], // cent
    0x9c: [0x1c, 0x22, 0x20, 0x78, 0x20, 0x20, 0x7e, 0x00], // pound
    0x9d: [0x44, 0x28, 0x10, 0x7c, 0x10, 0x7c, 0x10, 0x00], // yen
    0x9e: [0xf0, 0x90, 0xf4, 0x88, 0x9c, 0x08, 0x08, 0x00], // Pt
    0x9f: [0x0e, 0x10, 0x10, 0x3c, 0x10, 0x10, 0x60, 0x00], // florin
    0xa6: [0x3c, 0x04, 0x3c, 0x44, 0x3c, 0x00, 0x7c, 0x00], // ord a
    0xa7: [0x38, 0x44, 0x44, 0x38, 0x00, 0x00, 0x7c, 0x00], // ord o
    0xa8: [0x20, 0x00, 0x20, 0x40, 0x82, 0x82, 0x7c, 0x00], // inv ?
    0xa9: [0x00, 0x00, 0xfc, 0x80, 0x80, 0x00, 0x00, 0x00], // rev not
    0xaa: [0x00, 0x00, 0xfc, 0x04, 0x04, 0x00, 0x00, 0x00], // not
    0xab: [0x84, 0x88, 0x12, 0x26, 0x42, 0x82, 0x07, 0x00], // 1/2
    0xac: [0x84, 0x88, 0x12, 0x26, 0x4a, 0x8f, 0x02, 0x00], // 1/4
    0xad: [0x10, 0x00, 0x10, 0x10, 0x10, 0x10, 0x10, 0x00], // inv !
    0xae: [0x00, 0x24, 0x48, 0x90, 0x48, 0x24, 0x00, 0x00], // <<
    0xaf: [0x00, 0x48, 0x24, 0x12, 0x24, 0x48, 0x00, 0x00], // >>
    0xb0: [0x88, 0x22, 0x88, 0x22, 0x88, 0x22, 0x88, 0x22], // light shade
    0xb1: [0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55, 0xaa, 0x55], // medium shade
    0xb2: [0xee, 0xbb, 0xee, 0xbb, 0xee, 0xbb, 0xee, 0xbb], // dark shade
    0xdb: [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], // full block
    0xdc: [0x00, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff], // lower half
    0xdd: [0xf0, 0xf0, 0xf0, 0xf0, 0xf0, 0xf0, 0xf0, 0xf0], // left half
    0xde: [0x0f, 0x0f, 0x0f, 0x0f, 0x0f, 0x0f, 0x0f, 0x0f], // right half
    0xdf: [0xff, 0xff, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00], // upper half
    0xe0: [0x00, 0x3a, 0x44, 0x44, 0x44, 0x3a, 0x00, 0x00], // alpha
    0xe1: [0x3c, 0x42, 0x42, 0x5c, 0x42, 0x42, 0x5c, 0x40], // eszett
    0xe2: [0x7e, 0x40, 0x40, 0x40, 0x40, 0x40, 0x40, 0x00], // Gamma
    0xe3: [0x00, 0x7e, 0x24, 0x24, 0x24, 0x24, 0x22, 0x00], // pi
    0xe4: [0x7e, 0x20, 0x10, 0x08, 0x10, 0x20, 0x7e, 0x00], // Sigma
    0xe5: [0x00, 0x3e, 0x48, 0x48, 0x48, 0x30, 0x00, 0x00], // sigma
    0xe6: [0x00, 0x44, 0x44, 0x44, 0x78, 0x40, 0x40, 0x00], // mu
    0xe7: [0x00, 0x7c, 0x10, 0x10, 0x10, 0x10, 0x0c, 0x00], // tau
    0xe8: [0x3c, 0x10, 0x7c, 0x54, 0x7c, 0x10, 0x3c, 0x00], // Phi
    0xe9: [0x3c, 0x42, 0x42, 0x5a, 0x42, 0x42, 0x3c, 0x00], // Theta
    0xea: [0x3c, 0x42, 0x42, 0x42, 0x24, 0x24, 0x66, 0x00], // Omega
    0xeb: [0x38, 0x40, 0x3c, 0x42, 0x42, 0x42, 0x3c, 0x00], // delta
    0xec: [0x00, 0x00, 0x66, 0x99, 0x99, 0x66, 0x00, 0x00], // infinity
    0xed: [0x08, 0x3e, 0x49, 0x49, 0x49, 0x3e, 0x08, 0x00], // phi
    0xee: [0x3c, 0x40, 0x40, 0x7c, 0x40, 0x40, 0x3c, 0x00], // epsilon
    0xef: [0x3c, 0x42, 0x42, 0x42, 0x42, 0x42, 0x00, 0x00], // intersect
    0xf0: [0x00, 0x7e, 0x00, 0x7e, 0x00, 0x7e, 0x00, 0x00], // identical
    0xf1: [0x10, 0x10, 0x7c, 0x10, 0x10, 0x00, 0x7c, 0x00], // +-
    0xf2: [0x40, 0x20, 0x10, 0x20, 0x40, 0x00, 0x7c, 0x00], // >=
    0xf3: [0x10, 0x20, 0x40, 0x20, 0x10, 0x00, 0x7c, 0x00], // <=
    0xf4: [0x1c, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20, 0x20], // integral top
    0xf5: [0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x08, 0x70], // integral bot
    0xf6: [0x00, 0x10, 0x00, 0x7c, 0x00, 0x10, 0x00, 0x00], // divide
    0xf7: [0x00, 0x24, 0x52, 0x00, 0x24, 0x52, 0x00, 0x00], // approx
    0xf8: [0x38, 0x44, 0x44, 0x38, 0x00, 0x00, 0x00, 0x00], // degree
    0xf9: [0x00, 0x00, 0x18, 0x18, 0x00, 0x00, 0x00, 0x00], // bullet op
    0xfa: [0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00, 0x00], // middle dot
    0xfb: [0x0f, 0x08, 0x08, 0x08, 0x48, 0x28, 0x18, 0x00], // sqrt
    0xfc: [0x70, 0x48, 0x48, 0x48, 0x00, 0x00, 0x00, 0x00], // sup n
    0xfd: [0x60, 0x10, 0x20, 0x70, 0x00, 0x00, 0x00, 0x00], // sup 2
    0xfe: [0x00, 0x3c, 0x3c, 0x3c, 0x3c, 0x00, 0x00, 0x00]  // black square
};

function buildAsciiFont() {
    const c = makeCanvas(128, 128);
    for (let code = 0; code < 256; code++) {
        if (code === 0x00 || code === 0x20 || code === 0xff) continue; // keep 0x00 & 0x20 transparent
        const col = code % 16;
        const row = Math.floor(code / 16);
        const ox = col * 8;
        const oy = row * 8;
        if (ASCII_5X7[code]) {
            stampBits5x7(c, ox + 1, oy, ASCII_5X7[code], WHITE);
        } else if (CP437_LOW[code]) {
            stampRows8x8(c, ox, oy, CP437_LOW[code], WHITE);
        } else if (CP437_BOX_DEFS[code]) {
            const [u, d, l, r, dh, dv] = CP437_BOX_DEFS[code];
            stampRows8x8(c, ox, oy, makeBoxGlyph(u, d, l, r, dh, dv), WHITE);
        } else if (CP437_ACCENT_MAP[code]) {
            const [ch, mark] = CP437_ACCENT_MAP[code];
            const base = ASCII_5X7[ch.charCodeAt(0)];
            if (mark === 'cedilla') {
                stampBits5x7(c, ox + 1, oy, base, WHITE);
                c.put(ox + 3, oy + 7, WHITE);
                c.put(ox + 2, oy + 7, WHITE);
            } else {
                // Shift base down 1px when possible so diacritic fits in y=0..1
                for (let y = 0; y < 6; y++) {
                    const m = base[y];
                    for (let x = 0; x < 5; x++) if ((m >> (4 - x)) & 1) c.put(ox + 1 + x, oy + 2 + y, WHITE);
                }
                if (mark === 'umlaut') { c.put(ox + 2, oy, WHITE); c.put(ox + 4, oy, WHITE); }
                else if (mark === 'acute') { c.put(ox + 4, oy, WHITE); c.put(ox + 3, oy + 1, WHITE); }
                else if (mark === 'grave') { c.put(ox + 2, oy, WHITE); c.put(ox + 3, oy + 1, WHITE); }
                else if (mark === 'circ') { c.put(ox + 3, oy, WHITE); c.put(ox + 2, oy + 1, WHITE); c.put(ox + 4, oy + 1, WHITE); }
                else if (mark === 'ring') { c.put(ox + 3, oy, WHITE); c.put(ox + 2, oy + 1, WHITE); c.put(ox + 4, oy + 1, WHITE); }
                else if (mark === 'tilde') { c.put(ox + 2, oy + 1, WHITE); c.put(ox + 3, oy, WHITE); c.put(ox + 4, oy + 1, WHITE); }
            }
        } else if (CP437_SYMBOLS[code]) {
            stampRows8x8(c, ox, oy, CP437_SYMBOLS[code], WHITE);
        }
    }
    return c.toPNG();
}

// Standard Galactic Alphabet runes for A..Z (reused for a..z)
const SGA_ALPHA_5X7 = [
    [0x10, 0x10, 0x1f, 0x00, 0x00, 0x04, 0x04], // A: L + dot
    [0x11, 0x11, 0x1f, 0x00, 0x1f, 0x00, 0x00], // B: U + bar
    [0x01, 0x01, 0x01, 0x1f, 0x00, 0x00, 0x00], // C: rev L
    [0x00, 0x1f, 0x00, 0x11, 0x11, 0x1f, 0x00], // D: box bottom
    [0x15, 0x15, 0x1f, 0x00, 0x04, 0x00, 0x04], // E: trident + dots
    [0x1f, 0x10, 0x10, 0x04, 0x04, 0x04, 0x04], // F: corner + vertical
    [0x11, 0x11, 0x15, 0x15, 0x1f, 0x00, 0x00], // G: U with inner post
    [0x11, 0x11, 0x1f, 0x11, 0x11, 0x00, 0x00], // H: H rune
    [0x04, 0x00, 0x04, 0x00, 0x04, 0x00, 0x00], // I: three vertical dots
    [0x00, 0x02, 0x02, 0x00, 0x12, 0x00, 0x00], // J: three corner dots
    [0x11, 0x12, 0x14, 0x10, 0x10, 0x04, 0x00], // K: vertical + tick + dot
    [0x10, 0x10, 0x10, 0x10, 0x1f, 0x00, 0x00], // L: tall L
    [0x1f, 0x01, 0x02, 0x04, 0x04, 0x04, 0x00], // M: 7-hook
    [0x11, 0x11, 0x11, 0x1f, 0x01, 0x01, 0x00], // N: stepped hook
    [0x1f, 0x11, 0x11, 0x00, 0x04, 0x04, 0x00], // O: inverted U + bar
    [0x11, 0x15, 0x15, 0x11, 0x1f, 0x00, 0x00], // P: U with twin dots
    [0x1f, 0x01, 0x01, 0x01, 0x00, 0x10, 0x10], // Q: inverted L + dot
    [0x0a, 0x00, 0x0a, 0x00, 0x1f, 0x00, 0x00], // R: four dots + bar
    [0x04, 0x0a, 0x11, 0x00, 0x1f, 0x00, 0x00], // S: chevron + bar
    [0x1f, 0x04, 0x04, 0x00, 0x00, 0x11, 0x00], // T: T + base dots
    [0x04, 0x00, 0x11, 0x00, 0x04, 0x00, 0x00], // U: diamond four dots
    [0x10, 0x12, 0x14, 0x18, 0x10, 0x00, 0x00], // V: vertical + diagonal
    [0x00, 0x11, 0x00, 0x04, 0x00, 0x11, 0x00], // W: 5-dot quincunx
    [0x01, 0x01, 0x1f, 0x01, 0x01, 0x10, 0x00], // X: cross-T + dot
    [0x11, 0x11, 0x11, 0x11, 0x11, 0x04, 0x00], // Y: twin pillars + dot
    [0x1f, 0x02, 0x04, 0x08, 0x1f, 0x00, 0x04]  // Z: Z + dot
];

function buildAsciiSgaFont() {
    const c = makeCanvas(128, 128);
    for (let code = 0; code < 256; code++) {
        if (code === 0x00 || code === 0x20 || code === 0xff) continue; // keep space transparent
        const col = code % 16;
        const row = Math.floor(code / 16);
        const ox = col * 8 + 1;
        const oy = row * 8;
        if (code >= 0x41 && code <= 0x5a) {
            stampBits5x7(c, ox, oy, SGA_ALPHA_5X7[code - 0x41], WHITE);
        } else if (code >= 0x61 && code <= 0x7a) {
            stampBits5x7(c, ox, oy, SGA_ALPHA_5X7[code - 0x61], WHITE);
        } else if (code >= 0x30 && code <= 0x39) {
            // Distinct SGA numeric glyphs
            const idx = code - 0x30;
            const rows = [
                0x04 | ((idx & 1) ? 0x10 : 0x01),
                0x1f,
                (idx & 2) ? 0x11 : 0x04,
                0x0e,
                (idx & 4) ? 0x15 : 0x0a,
                0x1f,
                (idx & 8) ? 0x11 : 0x04
            ];
            stampBits5x7(c, ox, oy, rows, WHITE);
        } else if (ASCII_5X7[code]) {
            stampBits5x7(c, ox, oy, ASCII_5X7[code], WHITE);
        }
    }
    return c.toPNG();
}

function drawAngularRune(c, ox, oy, idx) {
    // Crisp Nordic/Illager angular geometric rune inside 6x7 box at (ox+1, oy)
    const x0 = ox + 1;
    const xMid = ox + 3;
    const x1 = ox + 5;
    const y0 = oy;
    const yMid = oy + 3;
    const y1 = oy + 6;
    const variant = idx % 8;
    const stem = (idx >> 3) % 4;
    const branch = (idx >> 5) % 4;

    if (stem === 0) c.line(xMid, y0, xMid, y1, WHITE);
    else if (stem === 1) { c.line(x0, y0, x0, y1, WHITE); c.line(x1, y0, x1, y1, WHITE); }
    else if (stem === 2) { c.line(x0, y0, x1, y1, WHITE); c.line(x1, y0, x0, y1, WHITE); }
    else { c.line(x0, y0, x0, y1, WHITE); }

    if (variant === 0) { c.line(xMid, y0, x1, y0 + 2, WHITE); c.line(x1, y0 + 2, xMid, yMid, WHITE); }
    else if (variant === 1) { c.line(x0, y0 + 2, xMid, y0, WHITE); c.line(xMid, y0, x1, y0 + 2, WHITE); }
    else if (variant === 2) { c.line(x0, yMid, x1, y0 + 1, WHITE); c.line(x0, yMid + 1, x1, y1, WHITE); }
    else if (variant === 3) { c.line(xMid, y0 + 1, x1, yMid, WHITE); c.line(x1, yMid, xMid, y1 - 1, WHITE); c.line(xMid, y1 - 1, x0, yMid, WHITE); c.line(x0, yMid, xMid, y0 + 1, WHITE); }
    else if (variant === 4) { c.line(x0, y0, x1, y0 + 2, WHITE); c.line(x0, yMid, x1, yMid + 2, WHITE); }
    else if (variant === 5) { c.line(x0, y1, xMid, yMid, WHITE); c.line(xMid, yMid, x1, y1, WHITE); }
    else if (variant === 6) { c.line(x0, y0 + 1, x1, y0 + 1, WHITE); c.line(x0, y1 - 1, x1, y1 - 1, WHITE); }
    else { c.line(xMid, y0, x0, yMid, WHITE); c.line(x0, yMid, x1, y1, WHITE); }

    if (branch === 1) c.put(x1, y0, WHITE);
    else if (branch === 2) c.line(x0, y1, x1, y1, WHITE);
    else if (branch === 3) { c.put(x0, y0, WHITE); c.put(x1, y1, WHITE); }
}

function buildAsciillagerFont() {
    const c = makeCanvas(128, 40);
    for (let idx = 1; idx < 80; idx++) { // cell 0 space transparent
        const col = idx % 16;
        const row = Math.floor(idx / 16);
        drawAngularRune(c, col * 8, row * 8, idx);
    }
    return c.toPNG();
}

const ACCENT_BASE_LETTERS = [
    'A', 'E', 'I', 'O', 'U', 'C', 'N', 'Y', 'S', 'Z', 'R', 'L', 'D', 'T', 'G', 'H',
    'a', 'e', 'i', 'o', 'u', 'c', 'n', 'y', 's', 'z', 'r', 'l', 'd', 't', 'g', 'h',
    'K', 'W', 'B', 'P', 'M', 'F', 'V', 'k', 'w', 'b', 'p', 'm', 'f', 'v', 'J', 'j'
];
const DIACRITIC_MARKS = [
    'grave', 'acute', 'circ', 'tilde', 'umlaut', 'ring', 'macron', 'breve',
    'caron', 'dot', 'dacute', 'cedilla', 'ogonek', 'stroke'
];

function buildAccentedFont() {
    // 16 cols x 75 rows of 9x12 cells
    const c = makeCanvas(144, 900);
    for (let row = 0; row < 75; row++) {
        for (let col = 0; col < 16; col++) {
            const idx = row * 16 + col;
            const ox = col * 9 + 2;
            const oy = row * 12;
            const letter = ACCENT_BASE_LETTERS[idx % ACCENT_BASE_LETTERS.length];
            const mark = DIACRITIC_MARKS[Math.floor(idx / ACCENT_BASE_LETTERS.length) % DIACRITIC_MARKS.length];
            const subMark = idx >= ACCENT_BASE_LETTERS.length * DIACRITIC_MARKS.length
                ? DIACRITIC_MARKS[(idx >> 2) % DIACRITIC_MARKS.length]
                : null;
            const base = ASCII_5X7[letter.charCodeAt(0)];
            stampBits5x7(c, ox, oy + 3, base, WHITE);
            drawDiacritic(c, ox, oy, mark);
            if (subMark && subMark !== mark) {
                drawDiacritic(c, ox, oy, subMark === 'cedilla' || subMark === 'ogonek' ? subMark : 'dot');
            }
        }
    }
    return c.toPNG();
}

const GREEK_UPPER_5X7 = [
    [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], // Alpha
    [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e], // Beta
    [0x1f, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10], // Gamma
    [0x04, 0x0a, 0x0a, 0x11, 0x11, 0x11, 0x1f], // Delta
    [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], // Epsilon
    [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f], // Zeta
    [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], // Eta
    [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x0e], // Theta
    [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], // Iota
    [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], // Kappa
    [0x04, 0x0a, 0x0a, 0x11, 0x11, 0x11, 0x11], // Lambda
    [0x11, 0x1b, 0x15, 0x11, 0x11, 0x11, 0x11], // Mu
    [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11], // Nu
    [0x1f, 0x00, 0x00, 0x0e, 0x00, 0x00, 0x1f], // Xi
    [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], // Omicron
    [0x1f, 0x11, 0x11, 0x11, 0x11, 0x11, 0x11], // Pi
    [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10], // Rho
    [0x1f, 0x08, 0x04, 0x02, 0x04, 0x08, 0x1f], // Sigma
    [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04], // Tau
    [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04], // Upsilon
    [0x04, 0x0e, 0x15, 0x15, 0x15, 0x0e, 0x04], // Phi
    [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11], // Chi
    [0x15, 0x15, 0x15, 0x0e, 0x04, 0x04, 0x04], // Psi
    [0x0e, 0x11, 0x11, 0x11, 0x0a, 0x0a, 0x1b]  // Omega
];

const CYRILLIC_5X7 = [
    [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], // А
    [0x1f, 0x10, 0x10, 0x1e, 0x11, 0x11, 0x1e], // Б
    [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e], // В
    [0x1f, 0x10, 0x10, 0x10, 0x10, 0x10, 0x10], // Г
    [0x06, 0x0a, 0x0a, 0x0a, 0x0a, 0x1f, 0x11], // Д
    [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], // Е
    [0x15, 0x15, 0x0e, 0x04, 0x0e, 0x15, 0x15], // Ж
    [0x0e, 0x11, 0x01, 0x06, 0x01, 0x11, 0x0e], // З
    [0x11, 0x11, 0x13, 0x15, 0x19, 0x11, 0x11], // И
    [0x15, 0x11, 0x13, 0x15, 0x19, 0x11, 0x11], // Й
    [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], // К
    [0x07, 0x09, 0x09, 0x09, 0x09, 0x09, 0x11], // Л
    [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], // М
    [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], // Н
    [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], // О
    [0x1f, 0x11, 0x11, 0x11, 0x11, 0x11, 0x11], // П
    [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10], // Р
    [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], // С
    [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04], // Т
    [0x11, 0x11, 0x0a, 0x04, 0x04, 0x08, 0x10], // У
    [0x04, 0x0e, 0x15, 0x15, 0x15, 0x0e, 0x04], // Ф
    [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11], // Х
    [0x12, 0x12, 0x12, 0x12, 0x12, 0x1f, 0x01], // Ц
    [0x11, 0x11, 0x11, 0x0f, 0x01, 0x01, 0x01], // Ч
    [0x15, 0x15, 0x15, 0x15, 0x15, 0x15, 0x1f], // Ш
    [0x15, 0x15, 0x15, 0x15, 0x15, 0x1f, 0x01], // Щ
    [0x18, 0x08, 0x08, 0x0e, 0x09, 0x09, 0x0e], // Ъ
    [0x11, 0x11, 0x11, 0x19, 0x15, 0x15, 0x19], // Ы
    [0x10, 0x10, 0x10, 0x1e, 0x11, 0x11, 0x1e], // Ь
    [0x0e, 0x11, 0x01, 0x07, 0x01, 0x11, 0x0e], // Э
    [0x16, 0x19, 0x19, 0x1d, 0x19, 0x19, 0x16], // Ю
    [0x0f, 0x11, 0x11, 0x0f, 0x05, 0x09, 0x11]  // Я
];

function buildNonLatinEuropeanFont() {
    // 16 cols x 67 rows of 8x8 cells
    const c = makeCanvas(128, 536);
    const total = 16 * 67;
    const pool = [
        ...GREEK_UPPER_5X7,
        ...CYRILLIC_5X7,
        ...Object.values(ASCII_5X7).slice(1) // exclude space
    ];
    for (let idx = 0; idx < total; idx++) {
        const col = idx % 16;
        const row = Math.floor(idx / 16);
        const ox = col * 8 + 1;
        const oy = row * 8;
        if (idx < GREEK_UPPER_5X7.length) {
            stampBits5x7(c, ox, oy, GREEK_UPPER_5X7[idx], WHITE);
        } else if (idx < GREEK_UPPER_5X7.length + CYRILLIC_5X7.length) {
            stampBits5x7(c, ox, oy, CYRILLIC_5X7[idx - GREEK_UPPER_5X7.length], WHITE);
        } else {
            const base = pool[idx % pool.length];
            const mod = Math.floor(idx / pool.length);
            stampBits5x7(c, ox, oy + 1, base, WHITE);
            if (mod % 5 === 1) { c.put(ox + 1, oy, WHITE); c.put(ox + 3, oy, WHITE); }
            else if (mod % 5 === 2) { c.put(ox + 3, oy, WHITE); c.put(ox + 2, oy, WHITE); }
            else if (mod % 5 === 3) { c.put(ox + 2, oy, WHITE); }
            else if (mod % 5 === 4) { for (let x = 1; x <= 3; x++) c.put(ox + x, oy, WHITE); }
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 2. HUD Heart Sprites (45 files, 9x9)
// ---------------------------------------------------------------------------

const HEART_SHAPE = [
    '.OO...OO.',
    'OXXO.OXXO',
    'OXSXXXBXO',
    'OXXXXXXBO',
    'OXXXXXBBO',
    '.OXXXXBO.',
    '..OXXBO..',
    '...OXO...',
    '....O....'
];

const HEART_THEMES = {
    normal: { fill: [218, 28, 28], shade: [148, 12, 16], spec: [255, 224, 224] },
    absorbing: { fill: [246, 198, 28], shade: [184, 122, 10], spec: [255, 250, 196] },
    poisoned: { fill: [124, 164, 28], shade: [68, 98, 14], spec: [214, 244, 136] },
    withered: { fill: [56, 54, 58], shade: [28, 26, 30], spec: [112, 108, 118] },
    frozen: { fill: [78, 204, 238], shade: [34, 126, 178], spec: [224, 252, 255] },
    vehicle: { fill: [228, 108, 34], shade: [152, 54, 14], spec: [255, 214, 152] }
};

function buildHeartSprite(name) {
    const c = makeCanvas(9, 9);
    const blinking = name.endsWith('_blinking');
    const hardcore = name.includes('hardcore');
    const isContainer = name.startsWith('container') || name === 'vehicle_container';
    const isHalf = name.includes('half');

    let themeKey = 'normal';
    if (name.startsWith('absorbing')) themeKey = 'absorbing';
    else if (name.startsWith('poisoned')) themeKey = 'poisoned';
    else if (name.startsWith('withered')) themeKey = 'withered';
    else if (name.startsWith('frozen')) themeKey = 'frozen';
    else if (name.startsWith('vehicle')) themeKey = 'vehicle';

    const theme = HEART_THEMES[themeKey];
    const outline = blinking ? [246, 246, 242] : [20, 16, 20];
    const containerFill = blinking ? [78, 66, 70] : [36, 28, 32];

    for (let y = 0; y < 9; y++) {
        const row = HEART_SHAPE[y];
        for (let x = 0; x < 9; x++) {
            const ch = row[x];
            if (ch === '.') continue;
            if (isContainer) {
                c.put(x, y, ch === 'O' ? outline : containerFill, ch === 'O' ? 255 : 210);
            } else {
                if (isHalf && x > 4) continue;
                if (isHalf && x === 4 && ch !== 'O') {
                    c.put(x, y, outline, 255);
                    continue;
                }
                if (ch === 'O') c.put(x, y, outline);
                else if (ch === 'S') c.put(x, y, theme.spec);
                else if (ch === 'B') c.put(x, y, theme.shade);
                else c.put(x, y, theme.fill);
            }
        }
    }

    if (hardcore) {
        // Angry hardcore brow marks on upper lobes
        const brow = isContainer ? [16, 12, 16] : [18, 12, 16];
        c.put(2, 2, brow);
        c.put(3, 3, brow);
        if (!isHalf) {
            c.put(6, 2, brow);
            c.put(5, 3, brow);
        }
    }

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 3. Other HUD Sprites (9 files)
// ---------------------------------------------------------------------------

function buildHudBarSprite(name, width, height) {
    const c = makeCanvas(width, height);
    if (name === 'hotbar') {
        // 182x22 native 1x 9-slot beveled HUD bar (9 x 20x20 slots inside 1px charcoal outer trim)
        c.rect(0, 0, width, height, [22, 24, 28], 185);
        // 1px metallic charcoal outer trim
        for (let x = 0; x < width; x++) {
            c.put(x, 0, [56, 58, 66], 245);
            c.put(x, height - 1, [24, 26, 30], 245);
        }
        for (let y = 0; y < height; y++) {
            c.put(0, y, [56, 58, 66], 245);
            c.put(width - 1, y, [24, 26, 30], 245);
        }
        for (let slot = 0; slot < 9; slot++) {
            const sx = 1 + slot * 20;
            const sy = 1;
            // Outer 20x20 metallic slot frame
            for (let x = sx; x < sx + 20; x++) {
                c.put(x, sy, [96, 100, 110], 235);
                c.put(x, sy + 19, [38, 40, 46], 235);
            }
            for (let y = sy; y < sy + 20; y++) {
                c.put(sx, y, [96, 100, 110], 235);
                c.put(sx + 19, y, [38, 40, 46], 235);
            }
            // Inner 18x18 recessed bevel
            for (let x = sx + 1; x < sx + 19; x++) {
                c.put(x, sy + 1, [22, 24, 28], 225);
                c.put(x, sy + 18, [82, 86, 94], 225);
            }
            for (let y = sy + 1; y < sy + 19; y++) {
                c.put(sx + 1, y, [22, 24, 28], 225);
                c.put(sx + 18, y, [82, 86, 94], 225);
            }
            // Inner 16x16 dark translucent slot well
            for (let y = sy + 2; y < sy + 18; y++) {
                const t = (y - (sy + 2)) / 15;
                const well = mixRgb([18, 20, 24], [30, 32, 38], t);
                const alpha = Math.round(172 + t * 14);
                for (let x = sx + 2; x < sx + 18; x++) {
                    c.put(x, y, well, alpha);
                }
            }
        }
        return c.toPNG();
    }

    if (name === 'hotbar_selection') {
        // 24x23 bright silver-white active slot frame
        c.boxOutline(0, 0, width, height, [30, 32, 36], 255);
        c.boxOutline(1, 1, width - 2, height - 2, [242, 244, 248], 255);
        c.boxOutline(2, 2, width - 4, height - 4, [186, 190, 198], 255);
        c.boxOutline(3, 3, width - 6, height - 6, [44, 46, 52], 220);
        return c.toPNG();
    }

    if (name === 'hotbar_offhand_left' || name === 'hotbar_offhand_right') {
        const isLeft = name.endsWith('left');
        const boxX = isLeft ? 0 : 7;
        drawBevelPanel(c, boxX, 1, 22, 22, {
            fill: [24, 24, 28],
            borderOuter: [14, 14, 18],
            hiTopLeft: [118, 120, 128],
            shBottomRight: [56, 58, 64],
            alpha: 225
        });
        const tabX = isLeft ? 22 : 0;
        drawBevelPanel(c, tabX, 8, 7, 8, {
            fill: [38, 40, 46],
            borderOuter: [14, 14, 18],
            hiTopLeft: [96, 98, 106],
            shBottomRight: [46, 48, 54],
            alpha: 215
        });
        return c.toPNG();
    }

    if (name === 'hotbar_attack_indicator_background' || name === 'hotbar_attack_indicator_progress') {
        const active = name.endsWith('progress');
        const col = active ? [246, 248, 250] : [58, 60, 66];
        const edge = active ? [184, 196, 208] : [26, 28, 32];
        drawGrid(c, [
            '......OO.',
            '.....OXXO',
            '....OXXO.',
            '.O.OXXO..',
            '..OXXO...',
            '..OXO....',
            '.OXXO....',
            'OX.O.....',
            'OO.......'
        ], { O: edge, X: col });
        return c.toPNG();
    }

    if (name.startsWith('jump_bar_')) {
        const isBg = name.endsWith('background');
        const isCool = name.endsWith('cooldown');
        const base = isBg ? [36, 32, 28] : isCool ? [222, 118, 34] : [238, 198, 52];
        const hi = isBg ? [64, 58, 52] : isCool ? [252, 174, 88] : [255, 240, 132];
        const sh = isBg ? [18, 16, 14] : isCool ? [144, 68, 18] : [162, 120, 22];
        c.rect(0, 0, width, height, base, 255);
        for (let x = 0; x < width; x++) {
            c.put(x, 0, hi, 255);
            c.put(x, height - 1, sh, 255);
            if (x % 18 === 0 || x === width - 1) {
                for (let y = 0; y < height; y++) c.put(x, y, [22, 20, 22], 255);
            }
        }
        return c.toPNG();
    }

    throw new Error(`Unhandled HUD bar sprite: ${name}`);
}

// ---------------------------------------------------------------------------
// 4. Icons & Notifications (28 files)
// ---------------------------------------------------------------------------

const ICON_GRIDS = {
    checkmark: {
        rows: [
            '.......OO',
            '......OXO',
            '.....OXO.',
            '.O..OXO..',
            'OXO.OXO..',
            '.OXOXO...',
            '..OXO....',
            '...O.....'
        ],
        pal: { O: [24, 92, 28], X: [98, 226, 92] }
    },
    chat_modified: {
        rows: [
            '..OOOOO..',
            '.OYYYYYO.',
            'OYWWWWYYO',
            'OYYWWYYYO',
            'OYYWWYYYO',
            'OYYYYYYYO',
            'OYYWWYYYO',
            '.OYYYYYO.',
            '..OOOOO..'
        ],
        pal: { O: [98, 54, 12], Y: [244, 186, 38], W: [255, 250, 232] }
    },
    search: {
        rows: [
            '..OOOOO.....',
            '.OGGGGG0....',
            'OGGGWWGG0...',
            'OGGWGGGG0...',
            'OGGGGGGG0...',
            '.OGGGGG0....',
            '..OOOOO0O...',
            '......OSSO..',
            '.......OSSO.',
            '........OSSO',
            '.........OO.',
            '............'
        ],
        pal: { O: [42, 46, 54], '0': [74, 80, 92], G: [128, 214, 242], W: [232, 250, 255], S: [164, 114, 62] }
    },
    unseen_notification: {
        rows: [
            '..OOOOOO..',
            '.ORRRRRRO.',
            'ORRWWWWWRO',
            'ORWWWWWWR0',
            'ORRRRRRR0O',
            'ORRRRRRR0O',
            'ORRRRRR0O.',
            '.ORRRR0O..',
            '..OOOOO...',
            '..........'
        ],
        pal: { O: [112, 20, 18], '0': [164, 34, 28], R: [236, 72, 46], W: [255, 220, 160] }
    },
    accessibility: {
        rows: [
            '....OOOOOOO....',
            '..OOBBBBBBB0O..',
            '.OBBBBWWWBBBB0.',
            '.OBBBWWWWWBBB0.',
            'OBBBBBWWWBBBB0.',
            'OBBWWWWWWWWWBB0',
            'OBBBBBWWWBBBBB0',
            'OBBBBBWWWBBBBB0',
            'OBBBBBWWWBBBBB0',
            'OBBBBWW.WWBBBB0',
            '.OBBWW...WWBB0.',
            '.OBBWW...WWBB0.',
            '..O0BBBBBBB0O..',
            '....OOOOOOO....',
            '...............'
        ],
        pal: { O: [22, 46, 98], '0': [34, 72, 148], B: [54, 126, 228], W: [246, 250, 255] }
    },
    language: {
        rows: [
            '....OOOOOOO....',
            '..OOGGGGGGG0O..',
            '.OGGBBGGGBBGG0.',
            '.OGBBGGGGGBBGG0',
            'OGGGGGGGGGGGGG0',
            'OBBGGWWWWWGGBB0',
            'OGGGGGGGGGGGGG0',
            'OGGBBGGGGGBBGG0',
            'OGGGGGGGGGGGGG0',
            'OBBGGWWWWWGGBB0',
            '.OGGGGGGGGGGG0.',
            '.OGGBBGGGBBGG0.',
            '..O0GGGGGGG0O..',
            '....OOOOOOO....',
            '...............'
        ],
        pal: { O: [24, 58, 92], '0': [38, 88, 138], G: [68, 162, 218], B: [82, 186, 94], W: [224, 246, 255] }
    },
    draft_report: {
        rows: [
            '..OOOOOOOOO....',
            '.OPPPPPPPPPO...',
            '.OPDDDDDDPPO...',
            '.OPPPPPPPPPO...',
            '.OPDDDDDDPPO...',
            '.OPPPPPPPPPO...',
            '.OPDDDDPPO.OQQ.',
            '.OPPPPPPO..QWQ.',
            '.OPDDDPPO.QWQ..',
            '.OPPPPPPOQWQ...',
            '.OPPPPPOQWQ....',
            '.OPPPPQQWQ.....',
            '.OOOOOQQO......',
            '...............',
            '...............'
        ],
        pal: { O: [72, 54, 34], P: [236, 222, 186], D: [128, 108, 78], Q: [198, 152, 58], W: [255, 248, 224] }
    },
    invite: {
        rows: [
            '..............',
            '.OOOOOOOOOOOO.',
            '.OCCCCCCCCCCO.',
            '.OCCWWWWWCCCO.',
            '.OCWCCCCCWCCO.',
            '.OCCWCCCWCCCO.',
            '.OCCCWCWCCCCO.',
            '.OCCCCWCCCCCO.',
            '.OCCCCCCCCCCO.',
            '.OCCCCCCCCCCO.',
            '.OOOOOOOOOOOO.',
            '..............',
            '..............',
            '..............'
        ],
        pal: { O: [46, 54, 72], C: [226, 230, 238], W: [124, 144, 178] }
    },
    news: {
        rows: [
            '..............',
            '.OOOOOOOOOOO..',
            '.OPPPPPPPPPO..',
            '.OPBBBPPDDPO..',
            '.OPBBBPPDDPO..',
            '.OPPPPPPPPPO..',
            '.OPDDDDDDDPO..',
            '.OPPPPPPPPPO..',
            '.OPDDDDDDDPO..',
            '.OPPPPPPPPPOO.',
            '.OPPPPPPPPOPO.',
            '..OOOOOOOOOO..',
            '..............',
            '..............'
        ],
        pal: { O: [58, 56, 54], P: [232, 228, 218], D: [124, 122, 118], B: [74, 134, 214] }
    }
};

function drawPingBars(c, bars, mode = 'green') {
    // 10x8 signal bars
    const activeCol = mode === 'green' ? [74, 224, 62] : mode === 'cyan' ? [74, 214, 248] : [92, 96, 104];
    const activeHi = mode === 'green' ? [156, 248, 142] : mode === 'cyan' ? [184, 246, 255] : [132, 136, 144];
    const inactiveCol = [48, 50, 56];
    for (let i = 0; i < 5; i++) {
        const bx = i * 2;
        const bh = 2 + i;
        const by = 7 - bh;
        const lit = mode === 'cyan' ? (i === bars - 1 || i === bars - 2) : (i < bars);
        const col = lit ? activeCol : inactiveCol;
        const hi = lit ? activeHi : [64, 68, 74];
        c.rect(bx, by, 1, bh, hi);
        c.rect(bx + 1, by + 1, 1, bh - 1, col);
    }
}

function buildIconSprite(name, width, height) {
    const c = makeCanvas(width, height);

    if (ICON_GRIDS[name]) {
        drawGrid(c, ICON_GRIDS[name].rows, ICON_GRIDS[name].pal);
        return c.toPNG();
    }

    const pingMatch = name.match(/^ping_([1-5])$/);
    if (pingMatch) {
        drawPingBars(c, Number(pingMatch[1]), 'green');
        return c.toPNG();
    }
    if (name === 'ping_unknown') {
        drawPingBars(c, 0, 'gray');
        c.line(2, 1, 7, 6, [224, 52, 48]);
        c.line(7, 1, 2, 6, [224, 52, 48]);
        return c.toPNG();
    }

    if (name === 'info') {
        c.disc(9.5, 9.5, 8.5, [24, 54, 108]);
        c.disc(9.5, 9.5, 7.2, [58, 128, 224]);
        c.rect(8, 4, 3, 2, WHITE);
        c.rect(8, 8, 3, 7, WHITE);
        return c.toPNG();
    }

    if (name === 'link' || name === 'link_highlighted') {
        const hi = name.endsWith('highlighted');
        const col = hi ? [255, 236, 128] : [224, 228, 236];
        const edge = hi ? [118, 88, 22] : [48, 54, 68];
        c.boxOutline(2, 4, 9, 9, edge);
        c.boxOutline(3, 5, 7, 7, col);
        c.line(7, 7, 12, 2, edge);
        c.line(7, 6, 12, 1, col);
        c.rect(9, 1, 4, 2, col);
        c.rect(11, 1, 2, 4, col);
        return c.toPNG();
    }

    if (name === 'video_link' || name === 'video_link_highlighted') {
        const hi = name.endsWith('highlighted');
        drawBevelPanel(c, 1, 2, 13, 11, {
            fill: hi ? [196, 48, 48] : [142, 44, 48],
            borderOuter: [38, 16, 18],
            hiTopLeft: hi ? [252, 148, 138] : [196, 92, 92],
            shBottomRight: [88, 20, 24]
        });
        // Play triangle
        c.rect(5, 4, 2, 7, WHITE);
        c.rect(7, 5, 2, 5, WHITE);
        c.rect(9, 6, 2, 3, WHITE);
        return c.toPNG();
    }

    if (name === 'new_realm') {
        drawBevelPanel(c, 1, 2, width - 2, height - 4, {
            fill: [52, 148, 58],
            borderOuter: [20, 62, 24],
            hiTopLeft: [134, 232, 124],
            shBottomRight: [30, 96, 36]
        });
        // Crisp "NEW" lettering centered
        stampBits5x7(c, 8, 6, ASCII_5X7[0x4e], [255, 246, 152]);
        stampBits5x7(c, 16, 6, ASCII_5X7[0x45], [255, 246, 152]);
        stampBits5x7(c, 24, 6, ASCII_5X7[0x57], [255, 246, 152]);
        return c.toPNG();
    }

    if (name === 'trial_available') {
        // 8x48: 6 stacked 8x8 animated cyan/diamond sparkle frames
        for (let f = 0; f < 6; f++) {
            const oy = f * 8;
            const pulse = f % 3;
            const core = pulse === 0 ? [220, 255, 255] : [118, 236, 248];
            const rim = [32, 148, 186];
            c.rect(3, oy + 1, 2, 6, rim);
            c.rect(1, oy + 3, 6, 2, rim);
            c.rect(2, oy + 2, 4, 4, core);
            if (pulse !== 1) {
                c.put(1, oy + 1, WHITE);
                c.put(6, oy + 6, WHITE);
            } else {
                c.put(6, oy + 1, WHITE);
                c.put(1, oy + 6, WHITE);
            }
        }
        return c.toPNG();
    }

    throw new Error(`Unhandled icon sprite: ${name}`);
}

function buildNotificationBadge(name) {
    const c = makeCanvas(8, 8);
    drawBevelPanel(c, 0, 0, 8, 8, {
        fill: [212, 54, 34],
        borderOuter: [88, 18, 14],
        hiTopLeft: [248, 128, 86],
        shBottomRight: [148, 28, 18]
    });
    const glyph = name === 'more'
        ? [0x00, 0x04, 0x0e, 0x04, 0x00]
        : [
            null,
            [0x04, 0x0c, 0x04, 0x04, 0x0e],
            [0x0e, 0x02, 0x0e, 0x08, 0x0e],
            [0x0e, 0x02, 0x06, 0x02, 0x0e],
            [0x0a, 0x0a, 0x0e, 0x02, 0x02],
            [0x0e, 0x08, 0x0e, 0x02, 0x0e]
        ][Number(name)];
    for (let y = 0; y < 5; y++) {
        const m = glyph[y];
        for (let x = 0; x < 4; x++) {
            if ((m >> (3 - x)) & 1) c.put(2 + x, 1 + y, WHITE);
        }
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 5. List & Navigation Icons (45 files)
// ---------------------------------------------------------------------------

function buildPendingInviteSprite(name) {
    const c = makeCanvas(18, 18);
    const accept = name.startsWith('accept');
    const hi = name.endsWith('highlighted');
    drawBevelPanel(c, 1, 1, 16, 16, {
        fill: accept ? (hi ? [58, 168, 62] : [44, 128, 48]) : (hi ? [188, 52, 48] : [142, 42, 40]),
        borderOuter: [26, 26, 30],
        hiTopLeft: hi ? [246, 248, 240] : [164, 174, 168],
        shBottomRight: [24, 24, 28]
    });
    if (accept) {
        c.line(4, 9, 7, 12, WHITE);
        c.line(4, 10, 7, 13, WHITE);
        c.line(7, 12, 13, 5, WHITE);
        c.line(7, 13, 13, 6, WHITE);
    } else {
        c.line(5, 5, 12, 12, WHITE);
        c.line(5, 6, 11, 12, WHITE);
        c.line(12, 5, 5, 12, WHITE);
        c.line(11, 5, 5, 11, WHITE);
    }
    return c.toPNG();
}

function buildPlayerListSprite(name) {
    const c = makeCanvas(16, 14);
    const hi = name.endsWith('highlighted');
    drawBevelPanel(c, 0, 0, 16, 14, {
        fill: hi ? [78, 84, 98] : [54, 58, 68],
        borderOuter: hi ? [244, 246, 250] : [28, 30, 36],
        hiTopLeft: [132, 138, 152],
        shBottomRight: [36, 38, 44]
    });
    if (name.startsWith('make_operator') || name.startsWith('remove_operator')) {
        const gold = [248, 206, 54];
        const shade = [178, 126, 22];
        c.rect(3, 8, 10, 3, gold);
        c.rect(3, 4, 2, 4, gold);
        c.rect(7, 3, 2, 5, gold);
        c.rect(11, 4, 2, 4, gold);
        c.rect(3, 10, 10, 1, shade);
        if (name.startsWith('remove_operator')) {
            c.line(3, 2, 12, 11, [228, 48, 42]);
            c.line(3, 3, 11, 11, [228, 48, 42]);
        }
    } else {
        // remove_player
        c.rect(5, 3, 5, 4, [212, 178, 148]);
        c.rect(4, 7, 7, 5, [86, 132, 198]);
        c.line(9, 3, 13, 7, [232, 54, 48]);
        c.line(13, 3, 9, 7, [232, 54, 48]);
    }
    return c.toPNG();
}

function buildServerListSprite(name, width, height) {
    const c = makeCanvas(width, height);
    const pingMatch = name.match(/^ping_([1-5])$/);
    if (pingMatch) {
        drawPingBars(c, Number(pingMatch[1]), 'green');
        return c.toPNG();
    }
    const pingingMatch = name.match(/^pinging_([1-5])$/);
    if (pingingMatch) {
        drawPingBars(c, Number(pingingMatch[1]), 'cyan');
        return c.toPNG();
    }
    if (name === 'incompatible') {
        drawPingBars(c, 0, 'gray');
        c.rect(4, 1, 2, 4, [232, 62, 52]);
        c.rect(4, 6, 2, 1, [232, 62, 52]);
        return c.toPNG();
    }
    if (name === 'unreachable') {
        drawPingBars(c, 0, 'gray');
        c.line(2, 1, 7, 6, [228, 52, 48]);
        c.line(7, 1, 2, 6, [228, 52, 48]);
        return c.toPNG();
    }
    const hi = name.endsWith('highlighted');
    const col = hi ? [252, 232, 98] : [224, 228, 234];
    const edge = [26, 28, 34];
    if (name.startsWith('join')) {
        for (let i = 0; i < 6; i++) {
            c.rect(4 + i, 3 + Math.floor(i / 2), 1, 10 - i, col);
        }
        c.boxOutline(3, 2, 2, 12, edge);
    } else if (name.startsWith('move_up')) {
        for (let i = 0; i < 5; i++) {
            c.rect(7 - i, 4 + i, 2 + i * 2, 2, col);
        }
    } else if (name.startsWith('move_down')) {
        for (let i = 0; i < 5; i++) {
            c.rect(3 + i, 5 + i, 10 - i * 2, 2, col);
        }
    }
    return c.toPNG();
}

function buildWorldListSprite(name) {
    const c = makeCanvas(16, 16);
    const hi = name.endsWith('highlighted');
    if (name.startsWith('join') || name.startsWith('marked_join')) {
        const col = hi ? [146, 246, 112] : [98, 206, 82];
        for (let i = 0; i < 6; i++) {
            c.rect(4 + i, 3 + Math.floor(i / 2), 1, 10 - i, col);
        }
        if (name.startsWith('marked_join')) {
            c.rect(10, 2, 4, 4, [246, 198, 48]);
            c.put(11, 3, WHITE);
        }
    } else if (name.startsWith('error')) {
        c.disc(7.5, 7.5, 6.5, [136, 24, 24]);
        c.disc(7.5, 7.5, 5.5, hi ? [242, 74, 62] : [206, 48, 42]);
        c.rect(7, 4, 2, 5, WHITE);
        c.rect(7, 10, 2, 2, WHITE);
    } else {
        // warning
        for (let y = 0; y < 12; y++) {
            const half = Math.floor(y / 2) + 1;
            c.rect(8 - half, 2 + y, half * 2, 1, hi ? [252, 208, 62] : [228, 168, 36]);
        }
        c.rect(7, 5, 2, 5, [32, 24, 16]);
        c.rect(7, 11, 2, 2, [32, 24, 16]);
    }
    return c.toPNG();
}

function buildSpectatorSprite(name) {
    const c = makeCanvas(16, 16);
    if (name === 'close') {
        c.line(3, 3, 12, 12, [238, 72, 66]);
        c.line(3, 4, 11, 12, [238, 72, 66]);
        c.line(12, 3, 3, 12, [238, 72, 66]);
        c.line(11, 3, 3, 11, [238, 72, 66]);
    } else if (name === 'scroll_left' || name === 'scroll_right') {
        const left = name === 'scroll_left';
        for (let i = 0; i < 5; i++) {
            const x = left ? 5 + i : 10 - i;
            c.rect(x, 7 - i, 2, 2 + i * 2, [224, 230, 238]);
        }
    } else if (name === 'teleport_to_player') {
        c.disc(7.5, 5.5, 3, [224, 186, 152]);
        c.rect(4, 9, 8, 5, [76, 148, 218]);
    } else {
        // teleport_to_team
        c.rect(3, 2, 1, 12, [196, 164, 112]);
        c.rect(4, 2, 9, 7, [68, 178, 216]);
        c.rect(6, 4, 5, 3, [242, 212, 68]);
    }
    return c.toPNG();
}

function buildTransferableListSprite(name) {
    const c = makeCanvas(16, 16);
    const hi = name.endsWith('highlighted');
    const col = hi ? [252, 234, 108] : [220, 226, 236];
    if (name.startsWith('move_up')) {
        for (let i = 0; i < 5; i++) c.rect(7 - i, 4 + i, 2 + i * 2, 2, col);
    } else if (name.startsWith('move_down')) {
        for (let i = 0; i < 5; i++) c.rect(3 + i, 5 + i, 10 - i * 2, 2, col);
    } else if (name.startsWith('select')) {
        for (let i = 0; i < 5; i++) c.rect(5 + i, 3 + i, 2, 10 - i * 2, col);
    } else {
        // unselect
        for (let i = 0; i < 5; i++) c.rect(10 - i, 3 + i, 2, 10 - i * 2, col);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 6. Recipe Book Sprites (29 files)
// ---------------------------------------------------------------------------

function buildRecipeBookSprite(name, width, height) {
    const c = makeCanvas(width, height);
    const hi = name.endsWith('highlighted');
    const disabled = name.includes('disabled');

    if (name === 'button' || name === 'button_highlighted') {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: hi ? [74, 148, 84] : [56, 118, 66],
            borderOuter: [24, 52, 28],
            hiTopLeft: hi ? [168, 236, 152] : [116, 186, 122],
            shBottomRight: [34, 78, 42]
        });
        c.rect(2, 2, 3, 5, [238, 228, 198]);
        c.rect(5, 2, 3, 5, [218, 206, 174]);
        return c.toPNG();
    }

    if (name.startsWith('crafting_overlay') || name.startsWith('furnace_overlay')) {
        const isFurnace = name.startsWith('furnace');
        const fill = disabled ? [76, 78, 82] : hi ? [126, 144, 168] : [98, 104, 116];
        drawBevelPanel(c, 0, 0, width, height, {
            fill,
            borderOuter: hi ? [246, 248, 252] : [38, 40, 44],
            hiTopLeft: [176, 182, 192],
            shBottomRight: [54, 56, 62]
        });
        if (isFurnace) {
            const flame = disabled ? [132, 134, 138] : [244, 156, 44];
            c.rect(4, 3, 4, 6, flame);
            c.rect(5, 5, 2, 4, disabled ? [164, 166, 170] : [255, 234, 118]);
        } else {
            const wood = disabled ? [128, 130, 134] : [178, 128, 72];
            c.rect(2, 2, 8, 8, wood);
            c.rect(3, 3, 2, 2, [98, 66, 34]);
            c.rect(7, 3, 2, 2, [98, 66, 34]);
            c.rect(3, 7, 2, 2, [98, 66, 34]);
            c.rect(7, 7, 2, 2, [98, 66, 34]);
        }
        return c.toPNG();
    }

    if (name.startsWith('filter_') || name.startsWith('furnace_filter_')) {
        const enabled = name.includes('enabled');
        const isFurnace = name.startsWith('furnace');
        drawBevelPanel(c, 0, 0, width, height, {
            fill: enabled ? [68, 138, 76] : [86, 88, 94],
            borderOuter: hi ? [246, 248, 252] : [34, 36, 40],
            hiTopLeft: enabled ? [146, 218, 142] : [138, 142, 150],
            shBottomRight: [44, 46, 52]
        });
        c.rect(2, 2, 4, 4, isFurnace ? [242, 134, 38] : [188, 138, 78]);
        if (enabled) {
            c.put(8, 4, WHITE); c.put(9, 5, WHITE); c.put(10, 3, WHITE);
        }
        return c.toPNG();
    }

    if (name === 'overlay_recipe') {
        c.rect(0, 0, width, height, [118, 224, 108], 96);
        c.boxOutline(0, 0, width, height, [148, 246, 134], 210);
        return c.toPNG();
    }

    if (name.startsWith('page_backward') || name.startsWith('page_forward')) {
        const back = name.startsWith('page_backward');
        const col = hi ? [252, 232, 114] : [206, 178, 128];
        const edge = [62, 46, 28];
        for (let i = 0; i < 6; i++) {
            const x = back ? 2 + i : 9 - i;
            c.rect(x, 8 - i, 2, 1 + i * 2, col);
        }
        c.boxOutline(back ? 1 : 9, 7, 2, 3, edge);
        return c.toPNG();
    }

    if (name.startsWith('slot_')) {
        const craftable = !name.includes('uncraftable');
        const many = name.includes('many');
        drawBevelPanel(c, 0, 0, width, height, {
            fill: craftable ? [108, 122, 110] : [126, 76, 76],
            borderOuter: [34, 36, 38],
            hiTopLeft: craftable ? [174, 186, 176] : [182, 116, 116],
            shBottomRight: craftable ? [68, 78, 70] : [82, 46, 46]
        });
        if (many) {
            c.rect(2, 2, width - 4, 2, craftable ? [214, 228, 214] : [224, 172, 172]);
        }
        return c.toPNG();
    }

    if (name === 'tab' || name === 'tab_selected') {
        const sel = name === 'tab_selected';
        drawBevelPanel(c, sel ? 0 : 3, 0, sel ? width : width - 3, height, {
            fill: sel ? [176, 168, 152] : [122, 116, 106],
            borderOuter: [44, 40, 36],
            hiTopLeft: sel ? [232, 224, 208] : [162, 156, 144],
            shBottomRight: [74, 70, 64]
        });
        return c.toPNG();
    }

    throw new Error(`Unhandled recipe book sprite: ${name}`);
}

// ---------------------------------------------------------------------------
// 7. Social Interactions, Statistics, Popup, Realm Status (27 files)
// ---------------------------------------------------------------------------

function buildSocialSprite(name, width, height) {
    const c = makeCanvas(width, height);
    const hi = name.endsWith('highlighted');
    const disabled = name.includes('disabled');
    if (name === 'background') {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: [42, 44, 52],
            borderOuter: [18, 18, 22],
            hiTopLeft: [96, 102, 116],
            shBottomRight: [24, 26, 30]
        });
        return c.toPNG();
    }
    if (name.startsWith('mute_button') || name.startsWith('unmute_button')) {
        const col = hi ? [252, 232, 108] : [218, 224, 234];
        c.rect(1, 3, 2, 4, col);
        c.rect(3, 2, 2, 6, col);
        c.rect(5, 1, 1, 8, col);
        if (name.startsWith('mute')) {
            c.line(6, 2, 9, 7, [232, 54, 48]);
            c.line(9, 2, 6, 7, [232, 54, 48]);
        } else {
            c.rect(7, 3, 1, 4, [118, 224, 142]);
            c.rect(9, 2, 1, 6, [118, 224, 142]);
        }
        return c.toPNG();
    }
    // report_button*
    drawBevelPanel(c, 0, 0, width, height, {
        fill: disabled ? [76, 78, 84] : hi ? [196, 62, 56] : [148, 48, 44],
        borderOuter: [30, 20, 22],
        hiTopLeft: disabled ? [116, 118, 124] : [238, 128, 118],
        shBottomRight: [68, 22, 22]
    });
    c.rect(9, 4, 2, 7, disabled ? [156, 158, 164] : WHITE);
    c.rect(9, 13, 2, 2, disabled ? [156, 158, 164] : WHITE);
    return c.toPNG();
}

function buildStatisticsSprite(name) {
    const c = makeCanvas(18, 18);
    drawBevelPanel(c, 1, 1, 16, 16, {
        fill: [132, 134, 138],
        borderOuter: [46, 48, 52],
        hiTopLeft: [198, 200, 204],
        shBottomRight: [82, 84, 88]
    });
    if (name === 'block_mined') {
        c.rect(4, 5, 8, 8, [116, 122, 128]);
        c.rect(5, 6, 6, 2, [156, 162, 168]);
        c.line(8, 3, 13, 8, [88, 208, 218]);
        c.line(7, 11, 11, 7, [142, 98, 52]);
    } else if (name === 'header') {
        c.rect(4, 4, 10, 10, [228, 216, 182]);
        c.rect(5, 6, 8, 1, [112, 96, 72]);
        c.rect(5, 9, 8, 1, [112, 96, 72]);
        c.rect(5, 12, 6, 1, [112, 96, 72]);
    } else if (name === 'item_broken') {
        c.line(4, 13, 9, 8, [142, 98, 52]);
        c.line(6, 5, 13, 5, [196, 202, 212]);
        c.line(9, 4, 11, 9, [228, 62, 52]);
    } else if (name === 'item_crafted') {
        c.rect(4, 4, 10, 10, [168, 118, 64]);
        c.rect(5, 5, 8, 2, [116, 78, 42]);
        c.rect(6, 9, 2, 2, [218, 196, 146]);
        c.rect(10, 9, 2, 2, [218, 196, 146]);
    } else if (name === 'item_dropped') {
        c.rect(8, 3, 2, 6, [238, 196, 54]);
        for (let i = 0; i < 4; i++) c.rect(5 + i, 9 + i, 8 - i * 2, 1, [238, 196, 54]);
    } else if (name === 'item_picked_up') {
        for (let i = 0; i < 4; i++) c.rect(8 - i, 4 + i, 2 + i * 2, 1, [96, 224, 92]);
        c.rect(8, 8, 2, 6, [96, 224, 92]);
    } else if (name === 'item_used') {
        c.line(5, 12, 11, 6, [142, 98, 52]);
        c.rect(10, 4, 4, 4, [112, 226, 236]);
    } else if (name === 'sort_down') {
        for (let i = 0; i < 5; i++) c.rect(4 + i, 6 + i, 10 - i * 2, 1, [38, 42, 48]);
    } else {
        for (let i = 0; i < 5; i++) c.rect(8 - i, 6 + i, 2 + i * 2, 1, [38, 42, 48]);
    }
    return c.toPNG();
}

function buildPopupBackground(width, height) {
    const c = makeCanvas(width, height);
    drawBevelPanel(c, 0, 0, width, height, {
        fill: [38, 40, 48],
        borderOuter: [14, 14, 18],
        hiTopLeft: [132, 136, 148],
        shBottomRight: [24, 26, 30],
        innerAccent: [68, 72, 84]
    });
    return c.toPNG();
}

function buildRealmStatusSprite(name, width, height) {
    const c = makeCanvas(width, height);
    const frames = Math.floor(height / 14);
    const colMap = {
        open: [[56, 212, 64], [148, 248, 142], [28, 118, 34]],
        closed: [[212, 52, 48], [248, 128, 118], [118, 24, 22]],
        expired: [[126, 128, 134], [176, 178, 184], [64, 66, 70]],
        expires_soon: [[242, 182, 42], [255, 236, 128], [146, 94, 16]]
    };
    const [mid, hi, sh] = colMap[name];
    for (let f = 0; f < frames; f++) {
        const oy = f * 14;
        const glow = f % 2 === 1 ? hi : mid;
        c.disc(4.5, oy + 6.5, 4, [24, 24, 28]);
        c.disc(4.5, oy + 6.5, 3, glow);
        c.put(3, oy + 5, WHITE);
        c.put(6, oy + 8, sh);
    }
    return c.toPNG();
}

// ---------------------------------------------------------------------------
// 8. Widgets & Toasts (42 files)
// ---------------------------------------------------------------------------

function buildToastSprite(name, width, height) {
    const c = makeCanvas(width, height);
    if (name === 'advancement' || name === 'recipe' || name === 'system' || name === 'tutorial') {
        const themes = {
            advancement: { fill: [34, 28, 48], border: [18, 14, 28], hi: [228, 182, 58], sh: [94, 72, 116] },
            recipe: { fill: [38, 42, 54], border: [18, 20, 28], hi: [128, 178, 228], sh: [56, 64, 86] },
            system: { fill: [32, 34, 40], border: [14, 16, 20], hi: [148, 156, 168], sh: [52, 54, 64] },
            tutorial: { fill: [224, 212, 176], border: [86, 66, 42], hi: [248, 242, 216], sh: [158, 138, 102] }
        };
        const t = themes[name];
        drawBevelPanel(c, 0, 0, width, height, {
            fill: t.fill,
            borderOuter: t.border,
            hiTopLeft: t.hi,
            shBottomRight: t.sh
        });
        return c.toPNG();
    }

    const toastIcons = {
        mouse: {
            rows: [
                '..OOOOOO..',
                '.OWWRWWWO.',
                '.OWWRWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '..OOOOOO..',
                '..........'
            ],
            pal: { O: [42, 44, 52], W: [232, 236, 242], R: [212, 64, 52] }
        },
        right_click: {
            rows: [
                '..OOOOOO..',
                '.OWWWRRRO.',
                '.OWWWRRRO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '.OWWWWWWO.',
                '..OOOOOO..',
                '..........'
            ],
            pal: { O: [42, 44, 52], W: [232, 236, 242], R: [74, 182, 236] }
        },
        movement_keys: {
            rows: [
                '...OOOO...',
                '...OWWO...',
                '...OOOO...',
                'OOOOOOOOOO',
                'OWWOOWOWWO',
                'OOOOOOOOOO',
                '..........',
                '..OOOOOO..',
                '..OWWWWO..',
                '..OOOOOO..'
            ],
            pal: { O: [46, 48, 56], W: [228, 232, 238] }
        },
        recipe_book: {
            rows: [
                '.OOOOOOOO.',
                '.OGGGGGGO.',
                '.OGWWWWGO.',
                '.OGGGGGGO.',
                '.OGWWWWGO.',
                '.OGGGGGGO.',
                '.OGGGGGGO.',
                '.OSSSSSSO.',
                '..OOOOOO..',
                '..........'
            ],
            pal: { O: [36, 56, 36], G: [82, 168, 76], W: [242, 236, 214], S: [198, 178, 128] }
        },
        social_interactions: {
            rows: [
                '..OOOOOO..',
                '.OBBBBBBO.',
                '.OBBWWBBO.',
                '.OBWWWWBO.',
                '.OBBWWBBO.',
                '.OBBBBBBO.',
                '..OOBBOO..',
                '....OO....',
                '..........',
                '..........'
            ],
            pal: { O: [28, 48, 84], B: [78, 148, 228], W: WHITE }
        },
        tree: {
            rows: [
                '..OOOOOO..',
                '.OGGGGGGO.',
                'OGGGWWGGGO',
                'OGGGGGGGGO',
                '.OGGGGGGO.',
                '..OOBBOO..',
                '...OBBO...',
                '...OBBO...',
                '..OOBBOO..',
                '..........'
            ],
            pal: { O: [28, 52, 24], G: [68, 152, 52], W: [118, 196, 76], B: [128, 84, 46] }
        },
        wooden_planks: {
            rows: [
                'OOOOOOOOOO',
                'OPPPPPPPPO',
                'ODDDDDDDDO',
                'OPPPPPPPPO',
                'OPPPDDPPPO',
                'ODDDDDDDDO',
                'OPPPPPPPPO',
                'OPPPPPPPPO',
                'ODDDDDDDDO',
                'OOOOOOOOOO'
            ],
            pal: { O: [78, 52, 28], P: [188, 142, 86], D: [138, 98, 54] }
        }
    };
    const spec = toastIcons[name];
    drawGrid(c, spec.rows, spec.pal);
    return c.toPNG();
}

function buildWidgetSprite(name, width, height) {
    const c = makeCanvas(width, height);
    const hi = name.endsWith('highlighted');
    const disabled = name.includes('disabled');

    if (name.startsWith('button')) {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: disabled ? [52, 54, 58] : hi ? [108, 118, 142] : [96, 98, 104],
            borderOuter: hi ? [242, 246, 252] : [26, 28, 32],
            hiTopLeft: disabled ? [74, 76, 82] : hi ? [168, 186, 224] : [146, 148, 156],
            shBottomRight: disabled ? [36, 38, 42] : [58, 60, 68]
        });
        return c.toPNG();
    }

    if (name.startsWith('checkbox')) {
        const selected = name.includes('selected');
        drawBevelPanel(c, 0, 0, width, height, {
            fill: [28, 30, 34],
            borderOuter: hi ? [242, 246, 252] : [64, 68, 76],
            hiTopLeft: [16, 18, 22],
            shBottomRight: [96, 100, 110]
        });
        if (selected) {
            const chk = hi ? [144, 248, 128] : [96, 218, 88];
            c.line(4, 10, 8, 14, chk);
            c.line(4, 11, 8, 15, chk);
            c.line(8, 14, 15, 5, chk);
            c.line(8, 15, 15, 6, chk);
        }
        return c.toPNG();
    }

    if (name.startsWith('cross_button')) {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: hi ? [184, 58, 52] : [126, 48, 46],
            borderOuter: hi ? WHITE : [34, 22, 24],
            hiTopLeft: [228, 118, 112],
            shBottomRight: [68, 24, 24]
        });
        c.line(4, 4, 9, 9, WHITE);
        c.line(9, 4, 4, 9, WHITE);
        return c.toPNG();
    }

    if (name.startsWith('locked_button') || name.startsWith('unlocked_button')) {
        const unlocked = name.startsWith('unlocked');
        drawBevelPanel(c, 0, 0, width, height, {
            fill: disabled ? [58, 60, 64] : hi ? [112, 124, 148] : [92, 94, 102],
            borderOuter: hi ? WHITE : [28, 30, 34],
            hiTopLeft: [152, 156, 168],
            shBottomRight: [54, 56, 64]
        });
        const shackle = disabled ? [132, 134, 140] : [224, 228, 236];
        const body = disabled ? [112, 114, 120] : [236, 192, 56];
        c.rect(3, 2, 4, 1, shackle);
        c.rect(3, 3, 1, 2, shackle);
        if (!unlocked) c.rect(6, 3, 1, 2, shackle);
        c.rect(2, 5, 6, 4, body);
        return c.toPNG();
    }

    if (name.startsWith('page_backward') || name.startsWith('page_forward')) {
        const back = name.startsWith('page_backward');
        const col = hi ? [252, 228, 96] : [214, 194, 144];
        const edge = [52, 40, 24];
        c.rect(3, 5, 17, 3, col);
        for (let i = 0; i < 5; i++) {
            const x = back ? 3 + i : 19 - i;
            c.rect(x, 6 - i, 2, 1 + i * 2, col);
        }
        c.boxOutline(back ? 2 : 19, 5, 2, 3, edge);
        return c.toPNG();
    }

    if (name === 'scroller') {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: [128, 132, 140],
            borderOuter: [32, 34, 38],
            hiTopLeft: [204, 208, 216],
            shBottomRight: [74, 76, 84]
        });
        for (let y = 24; y <= 38; y += 4) {
            c.rect(3, y, 6, 1, [74, 76, 84]);
            c.rect(3, y + 1, 6, 1, [178, 182, 190]);
        }
        return c.toPNG();
    }

    if (name.startsWith('slider_handle')) {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: hi ? [134, 146, 172] : [114, 118, 126],
            borderOuter: hi ? WHITE : [28, 30, 34],
            hiTopLeft: hi ? [208, 222, 248] : [178, 182, 192],
            shBottomRight: [66, 68, 76]
        });
        return c.toPNG();
    }

    if (name.startsWith('slider')) {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: hi ? [48, 52, 62] : [36, 38, 44],
            borderOuter: hi ? [224, 232, 248] : [18, 20, 24],
            hiTopLeft: [24, 26, 30],
            shBottomRight: [72, 76, 84]
        });
        return c.toPNG();
    }

    if (name === 'slot_frame') {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: [139, 139, 139],
            borderOuter: [55, 55, 55],
            hiTopLeft: [55, 55, 55],
            shBottomRight: [255, 255, 255]
        });
        c.boxOutline(1, 1, width - 2, height - 2, [96, 96, 96]);
        return c.toPNG();
    }

    if (name.startsWith('tab')) {
        const selected = name.includes('selected');
        drawBevelPanel(c, 0, selected ? 0 : 2, width, selected ? height : height - 2, {
            fill: selected ? [184, 186, 192] : hi ? [126, 134, 152] : [102, 106, 114],
            borderOuter: hi ? WHITE : [34, 36, 42],
            hiTopLeft: selected ? [238, 240, 244] : [156, 162, 174],
            shBottomRight: [64, 66, 74]
        });
        return c.toPNG();
    }

    if (name.startsWith('text_field')) {
        drawBevelPanel(c, 0, 0, width, height, {
            fill: [14, 14, 18],
            borderOuter: hi ? WHITE : [156, 160, 168],
            hiTopLeft: [34, 36, 42],
            shBottomRight: [34, 36, 42]
        });
        return c.toPNG();
    }

    throw new Error(`Unhandled widget sprite: ${name}`);
}

// ---------------------------------------------------------------------------
// 9. Title Panorama Cubemap (6 x 512x512) & Mojang Studios Splash (512x512)
// ---------------------------------------------------------------------------

function hash2d(ix, iy) {
    let n = (ix * 374761393 + iy * 668265263) ^ 0x5bf03635;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2d(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2d(ix, iy);
    const b = hash2d(ix + 1, iy);
    const c = hash2d(ix, iy + 1);
    const d = hash2d(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function buildPanoramaFace(faceIdx, width, height) {
    const c = makeCanvas(width, height);
    const data = c.data;
    // Sun vector in upper-east sky
    const sunX = 0.56, sunY = 0.44, sunZ = 0.70;
    const sunLen = Math.hypot(sunX, sunY, sunZ);
    const sx = sunX / sunLen, sy = sunY / sunLen, sz = sunZ / sunLen;

    for (let py = 0; py < height; py++) {
        const v = 1 - ((py + 0.5) / height) * 2; // +1 top to -1 bottom
        for (let px = 0; px < width; px++) {
            const u = ((px + 0.5) / width) * 2 - 1; // -1 left to +1 right
            let dx, dy, dz;
            if (faceIdx === 0) { dx = u; dy = v; dz = 1; }       // Front (+Z)
            else if (faceIdx === 1) { dx = 1; dy = v; dz = -u; } // Right (+X)
            else if (faceIdx === 2) { dx = -u; dy = v; dz = -1; }// Back (-Z)
            else if (faceIdx === 3) { dx = -1; dy = v; dz = u; } // Left (-X)
            else if (faceIdx === 4) { dx = u; dy = 1; dz = -v; } // Up (+Y)
            else { dx = u; dy = -1; dz = v; }                    // Down (-Y)

            const invLen = 1 / Math.hypot(dx, dy, dz);
            const nx = dx * invLen;
            const ny = dy * invLen;
            const nz = dz * invLen;

            const az = Math.atan2(nz, nx); // [-pi, pi]
            const horizonRidge =
                0.045
                + 0.055 * Math.sin(az * 3.0 + 0.7)
                + 0.032 * Math.cos(az * 7.0 - 1.2)
                + 0.018 * Math.sin(az * 13.0 + 2.1);

            let r, g, b;
            if (ny > horizonRidge) {
                // Sky dome with warm horizon glow + volumetric cloud band
                const tSky = Math.min(1, Math.max(0, (ny - horizonRidge) / 0.85));
                r = 164 - 92 * tSky;
                g = 212 - 74 * tSky;
                b = 248 - 22 * tSky;

                if (ny > 0.05) {
                    const cx = (nx / (ny + 0.35)) * 3.2;
                    const cz = (nz / (ny + 0.35)) * 3.2;
                    const cl = valueNoise2d(cx, cz) * 0.65 + valueNoise2d(cx * 2.1, cz * 2.1) * 0.35;
                    if (cl > 0.56) {
                        const w = Math.min(1, (cl - 0.56) * 3.2) * Math.min(1, ny * 3.5);
                        r = r + (250 - r) * w;
                        g = g + (252 - g) * w;
                        b = b + (255 - b) * w;
                    }
                }

                // Sun disc & corona
                const sunDot = nx * sx + ny * sy + nz * sz;
                if (sunDot > 0.86) {
                    const glow = Math.pow((sunDot - 0.86) / 0.14, 2);
                    r = Math.min(255, r + glow * 95);
                    g = Math.min(255, g + glow * 85);
                    b = Math.min(255, b + glow * 45);
                }
            } else if (ny > -0.04) {
                // Distant forested mountains & snowy peaks along horizon
                const peak = ny > horizonRidge - 0.032;
                const tex = valueNoise2d(az * 18, ny * 48);
                if (peak && horizonRidge > 0.095) {
                    r = 224 + tex * 22;
                    g = 232 + tex * 18;
                    b = 242 + tex * 12;
                } else {
                    r = 54 + tex * 26;
                    g = 96 + tex * 38;
                    b = 58 + tex * 20;
                }
            } else {
                // Shimmering ocean & emerald archipelago floor below horizon
                const pxPlane = (nx / Math.min(-0.04, ny)) * 4.5;
                const pzPlane = (nz / Math.min(-0.04, ny)) * 4.5;
                const land = valueNoise2d(pxPlane * 0.55, pzPlane * 0.55);
                const wave = valueNoise2d(pxPlane * 3.2, pzPlane * 3.2);
                if (land > 0.64) {
                    // Lush shoreline blocks
                    r = 68 + wave * 34;
                    g = 128 + wave * 42;
                    b = 54 + wave * 20;
                } else {
                    // Deep turquoise ocean with sky reflection near horizon
                    const fresnel = Math.min(1, Math.max(0, 1 + ny * 2.2));
                    r = 28 + wave * 22 + fresnel * 62;
                    g = 76 + wave * 34 + fresnel * 78;
                    b = 148 + wave * 38 + fresnel * 68;
                }
            }

            const o = (py * width + px) * 4;
            data[o] = Math.max(0, Math.min(255, Math.round(r)));
            data[o + 1] = Math.max(0, Math.min(255, Math.round(g)));
            data[o + 2] = Math.max(0, Math.min(255, Math.round(b)));
            data[o + 3] = 255;
        }
    }
    return c.toPNG();
}

function insideRoundedRect(px, py, x0, y0, w, h, r) {
    if (px < x0 || px >= x0 + w || py < y0 || py >= y0 + h) return false;
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    const cx = px < x0 + rr ? x0 + rr : px > x0 + w - 1 - rr ? x0 + w - 1 - rr : px;
    const cy = py < y0 + rr ? y0 + rr : py > y0 + h - 1 - rr ? y0 + h - 1 - rr : py;
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy <= rr * rr;
}

function fillRoundedRing(c, x0, y0, w, h, t, rOuter, {
    clipX0 = x0,
    clipY0 = y0,
    clipX1 = x0 + w,
    clipY1 = y0 + h,
    topLeftSquare = false,
    botLeftSquare = false,
    skip = null
} = {}) {
    const rInner = Math.max(0, rOuter - t);
    for (let y = Math.max(y0, clipY0); y < Math.min(y0 + h, clipY1); y++) {
        for (let x = Math.max(x0, clipX0); x < Math.min(x0 + w, clipX1); x++) {
            if (skip && skip(x, y)) continue;
            const inOuter = (topLeftSquare && x < x0 + rOuter && y < y0 + rOuter)
                || (botLeftSquare && x < x0 + rOuter && y >= y0 + h - rOuter)
                || insideRoundedRect(x, y, x0, y0, w, h, rOuter);
            if (!inOuter) continue;
            const inInner = x >= x0 + t && x < x0 + w - t && y >= y0 + t && y < y0 + h - t && (
                (topLeftSquare && x < x0 + t + rInner && y < y0 + t + rInner)
                || (botLeftSquare && x < x0 + t + rInner && y >= y0 + h - t - rInner)
                || insideRoundedRect(x, y, x0 + t, y0 + t, w - 2 * t, h - 2 * t, rInner)
            );
            if (!inInner) c.put(x, y, WHITE, 255);
        }
    }
}

function fillThickSegment(c, x0, y0, x1, y1, halfWidth, minX, minY, maxX, maxY) {
    const vx = x1 - x0;
    const vy = y1 - y0;
    const len2 = vx * vx + vy * vy || 1;
    const hw2 = halfWidth * halfWidth;
    for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
            const t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / len2));
            const px = x0 + t * vx;
            const py = y0 + t * vy;
            const dx = x - px;
            const dy = y - py;
            if (dx * dx + dy * dy <= hw2) c.put(x, y, WHITE, 255);
        }
    }
}

function drawDisplayGlyph(c, ch, x0, y0, w, h, t) {
    const x1 = x0 + w;
    const y1 = y0 + h;
    const halfT = t * 0.52;
    const r = Math.round(w * 0.42);
    if (ch === 'M') {
        c.rect(x0, y0, t, h, WHITE, 255);
        c.rect(x1 - t, y0, t, h, WHITE, 255);
        const mx = x0 + w * 0.5;
        const my = y0 + h * 0.62;
        fillThickSegment(c, x0 + t * 0.5, y0 + t * 0.3, mx, my, halfT * 0.92, x0, y0, x1, y1);
        fillThickSegment(c, x1 - t * 0.5, y0 + t * 0.3, mx, my, halfT * 0.92, x0, y0, x1, y1);
    } else if (ch === 'O') {
        fillRoundedRing(c, x0, y0, w, h, t, r);
    } else if (ch === 'J') {
        c.rect(x1 - t, y0, t, h - r, WHITE, 255);
        fillRoundedRing(c, x0, y0, w, h, t, r, { clipY0: y0 + Math.floor(h * 0.58) });
        c.rect(x0, y0 + Math.floor(h * 0.58), t, Math.ceil(h * 0.14), WHITE, 255);
    } else if (ch === 'A') {
        const mx = x0 + w * 0.5;
        fillThickSegment(c, mx, y0 + t * 0.3, x0 + t * 0.45, y1 - t * 0.2, halfT, x0, y0, x1, y1);
        fillThickSegment(c, mx, y0 + t * 0.3, x1 - t * 0.45, y1 - t * 0.2, halfT, x0, y0, x1, y1);
        const barY = y0 + Math.round(h * 0.58);
        c.rect(x0 + Math.round(w * 0.2), barY, Math.round(w * 0.6), t, WHITE, 255);
    } else if (ch === 'N') {
        c.rect(x0, y0, t, h, WHITE, 255);
        c.rect(x1 - t, y0, t, h, WHITE, 255);
        fillThickSegment(c, x0 + t * 0.5, y0 + t * 0.3, x1 - t * 0.5, y1 - t * 0.3, halfT * 0.95, x0, y0, x1, y1);
    } else if (ch === 'G') {
        fillRoundedRing(c, x0, y0, w, h, t, r);
        // Open the right gap between the upper serif and the middle crossbar
        c.rect(x0 + w - t - 2, y0 + Math.floor(h * 0.28), t + 3, Math.floor(h * 0.5) - Math.floor(h * 0.28), [0, 0, 0], 0);
        c.rect(x0 + Math.floor(w * 0.48), y0 + Math.floor(h * 0.5), Math.ceil(w * 0.52), t, WHITE, 255);
    } else if (ch === 'S') {
        const midY = y0 + Math.floor((h - t) * 0.5);
        const topH = midY + t - y0;
        const botH = y1 - midY;
        const sr = Math.round(w * 0.36);
        fillRoundedRing(c, x0, y0, w, topH, t, sr, {
            skip: (x, y) => x >= x0 + Math.floor(w * 0.5) && y >= y0 + Math.floor(topH * 0.52)
        });
        fillRoundedRing(c, x0, midY, w, botH, t, sr, {
            skip: (x, y) => x < x0 + Math.ceil(w * 0.5) && y < y1 - Math.floor(botH * 0.52)
        });
        c.rect(x0 + sr - 2, midY, w - 2 * sr + 4, t, WHITE, 255);
    } else if (ch === 'T') {
        c.rect(x0, y0, w, t, WHITE, 255);
        c.rect(x0 + Math.floor((w - t) / 2), y0, t, h, WHITE, 255);
    } else if (ch === 'U') {
        c.rect(x0, y0, t, h - r, WHITE, 255);
        c.rect(x1 - t, y0, t, h - r, WHITE, 255);
        fillRoundedRing(c, x0, y0, w, h, t, r, { clipY0: y0 + Math.floor(h * 0.48) });
    } else if (ch === 'D') {
        fillRoundedRing(c, x0, y0, w, h, t, r, { topLeftSquare: true, botLeftSquare: true });
    } else if (ch === 'I') {
        c.rect(x0 + Math.floor((w - t) / 2), y0, t, h, WHITE, 255);
    }
}

function buildMojangStudiosSplash(width, height) {
    const c = makeCanvas(width, height);
    // Transparent background (alpha=0) with bold split-half geometric white display typography:
    // Top half (y=0..255): "MOJANG", Bottom half (y=256..511): "STUDIOS"
    const topWord = 'MOJANG';
    const topW = 64, topH = 112, topT = 14, topGap = 12;
    const topTotal = topWord.length * topW + (topWord.length - 1) * topGap;
    let tx = Math.floor((width - topTotal) / 2);
    const ty = Math.floor((256 - topH) / 2);
    for (const ch of topWord) {
        drawDisplayGlyph(c, ch, tx, ty, topW, topH, topT);
        tx += topW + topGap;
    }

    const botWord = 'STUDIOS';
    const botH = 112, botT = 12, botGap = 12;
    const botWidths = { S: 54, T: 54, U: 54, D: 54, I: 18, O: 54 };
    const botTotal = [...botWord].reduce((acc, ch) => acc + botWidths[ch], 0) + (botWord.length - 1) * botGap;
    let bx = Math.floor((width - botTotal) / 2);
    const by = 256 + Math.floor((256 - botH) / 2);
    for (const ch of botWord) {
        const bw = botWidths[ch];
        drawDisplayGlyph(c, ch, bx, by, bw, botH, botT);
        bx += bw + botGap;
    }

    return c.toPNG();
}

// ---------------------------------------------------------------------------
// Dispatch & Verification
// ---------------------------------------------------------------------------

function renderTarget({ target, width, height }) {
    if (target === 'assets/minecraft/textures/font/ascii.png') {
        return { bytes: buildAsciiFont(), recipe: 'bitmap-font-atlas-v1' };
    }
    if (target === 'assets/minecraft/textures/font/ascii_sga.png') {
        return { bytes: buildAsciiSgaFont(), recipe: 'bitmap-font-atlas-v1' };
    }
    if (target === 'assets/minecraft/textures/font/asciillager.png') {
        return { bytes: buildAsciillagerFont(), recipe: 'bitmap-font-atlas-v1' };
    }
    if (target === 'assets/minecraft/textures/font/accented.png') {
        return { bytes: buildAccentedFont(), recipe: 'bitmap-font-atlas-v1' };
    }
    if (target === 'assets/minecraft/textures/font/nonlatin_european.png') {
        return { bytes: buildNonLatinEuropeanFont(), recipe: 'bitmap-font-atlas-v1' };
    }

    const heartMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/hud\/heart\/([^/]+)\.png$/);
    if (heartMatch) {
        return { bytes: buildHeartSprite(heartMatch[1]), recipe: 'hud-heart-sprite-v1' };
    }

    const hudMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/hud\/([^/]+)\.png$/);
    if (hudMatch) {
        return { bytes: buildHudBarSprite(hudMatch[1], width, height), recipe: 'hud-bar-chrome-v1' };
    }

    const iconMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/icon\/([^/]+)\.png$/);
    if (iconMatch) {
        return { bytes: buildIconSprite(iconMatch[1], width, height), recipe: 'gui-icon-sprite-v1' };
    }

    const notifMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/notification\/([^/]+)\.png$/);
    if (notifMatch) {
        return { bytes: buildNotificationBadge(notifMatch[1]), recipe: 'gui-icon-sprite-v1' };
    }

    const pendingMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/pending_invite\/([^/]+)\.png$/);
    if (pendingMatch) {
        return { bytes: buildPendingInviteSprite(pendingMatch[1]), recipe: 'gui-list-icon-v1' };
    }

    const playerListMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/player_list\/([^/]+)\.png$/);
    if (playerListMatch) {
        return { bytes: buildPlayerListSprite(playerListMatch[1]), recipe: 'gui-list-icon-v1' };
    }

    const serverListMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/server_list\/([^/]+)\.png$/);
    if (serverListMatch) {
        return { bytes: buildServerListSprite(serverListMatch[1], width, height), recipe: 'gui-list-icon-v1' };
    }

    const worldListMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/world_list\/([^/]+)\.png$/);
    if (worldListMatch) {
        return { bytes: buildWorldListSprite(worldListMatch[1]), recipe: 'gui-list-icon-v1' };
    }

    const spectatorMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/spectator\/([^/]+)\.png$/);
    if (spectatorMatch) {
        return { bytes: buildSpectatorSprite(spectatorMatch[1]), recipe: 'gui-list-icon-v1' };
    }

    const transferMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/transferable_list\/([^/]+)\.png$/);
    if (transferMatch) {
        return { bytes: buildTransferableListSprite(transferMatch[1]), recipe: 'gui-list-icon-v1' };
    }

    const recipeMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/recipe_book\/([^/]+)\.png$/);
    if (recipeMatch) {
        return { bytes: buildRecipeBookSprite(recipeMatch[1], width, height), recipe: 'gui-recipe-book-v1' };
    }

    const socialMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/social_interactions\/([^/]+)\.png$/);
    if (socialMatch) {
        return { bytes: buildSocialSprite(socialMatch[1], width, height), recipe: 'gui-panel-sprite-v1' };
    }

    const statsMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/statistics\/([^/]+)\.png$/);
    if (statsMatch) {
        return { bytes: buildStatisticsSprite(statsMatch[1]), recipe: 'gui-panel-sprite-v1' };
    }

    if (target === 'assets/minecraft/textures/gui/sprites/popup/background.png') {
        return { bytes: buildPopupBackground(width, height), recipe: 'gui-panel-sprite-v1' };
    }

    const realmMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/realm_status\/([^/]+)\.png$/);
    if (realmMatch) {
        return { bytes: buildRealmStatusSprite(realmMatch[1], width, height), recipe: 'gui-panel-sprite-v1' };
    }

    const toastMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/toast\/([^/]+)\.png$/);
    if (toastMatch) {
        return { bytes: buildToastSprite(toastMatch[1], width, height), recipe: 'gui-widget-chrome-v1' };
    }

    const widgetMatch = target.match(/^assets\/minecraft\/textures\/gui\/sprites\/widget\/([^/]+)\.png$/);
    if (widgetMatch) {
        return { bytes: buildWidgetSprite(widgetMatch[1], width, height), recipe: 'gui-widget-chrome-v1' };
    }

    const panoMatch = target.match(/^assets\/minecraft\/textures\/gui\/title\/background\/panorama_([0-5])\.png$/);
    if (panoMatch) {
        return { bytes: buildPanoramaFace(Number(panoMatch[1]), width, height), recipe: 'gui-title-panorama-v1' };
    }

    if (target === 'assets/minecraft/textures/gui/title/mojangstudios.png') {
        return { bytes: buildMojangStudiosSplash(width, height), recipe: 'gui-title-splash-v1' };
    }

    throw new Error(`Unhandled shard target: ${target}`);
}

export function buildCoreGuiBFonts({ outDir } = {}) {
    const items = loadShardTargets(SHARD_FILE);
    const entries = items.map((item) => {
        const { target, width, height } = item;
        const { bytes, recipe } = renderTarget(item);
        const decoded = decodePNG(bytes);
        if (decoded.width !== width || decoded.height !== height) {
            throw new Error(`Dimension mismatch for ${target}: expected ${width}x${height}, got ${decoded.width}x${decoded.height}`);
        }
        return { target, bytes, recipe };
    });

    const opts = {
        shard: 'core-gui-b-fonts',
        producer: 'core-gui-b-fonts',
        entries,
        receiptDir: RECEIPT_DIR
    };
    if (outDir !== undefined) opts.outDir = outDir;
    return writeExpansionOutputs(opts);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const result = buildCoreGuiBFonts();
    console.log(JSON.stringify(result, null, 2));
}
