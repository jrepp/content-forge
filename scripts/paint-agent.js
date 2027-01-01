// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isomorphic Pixel Painter Agent Engine (Browser + Node ESM, zero Node builtins).
// Executes deterministic JSON raster/flipbook operations and produces machine-readable
// pixel telemetry (ASCII grid, bounds, eyeRow, palette compliance, seam score, motion diffs).
import {hexToOklch, oklchToHex} from './color-theory.js';

export const PACK_REFERENCE_PALETTES = Object.freeze({
    core: ['#b8945f', '#9e7b47', '#7c5e33', '#594222', '#8d8d8d', '#6f6f6f', '#545454', '#3d3d3d', '#4e7a3b', '#355927', '#d6c49a', '#262b30'],
    seven_kettles: ['#243831', '#3b5949', '#608878', '#91d6ba', '#f1c486', '#d4924c', '#8c4a27', '#4a2518', '#5e3a58', '#9c6b8e', '#192228', '#eff5f2'],
    veilstone: ['#c9c2b2', '#aba290', '#8a8170', '#696153', '#494339', '#2f2b24', '#758a99', '#506473', '#d9b26f', '#9e7538', '#3a4742', '#1d2421'],
    ashen_winter: ['#d8eef5', '#9fcbe0', '#6699b8', '#3d6480', '#22394d', '#14212e', '#f29f67', '#c95d38', '#7a2922', '#8a8f99', '#4f5561', '#2a2e36'],
    lantern_road: ['#e9bb79', '#c78d46', '#8f5c28', '#573719', '#6e8c54', '#4a6635', '#2f4222', '#9c8f7a', '#6e6455', '#474036', '#a6c9c3', '#222b29']
});

export const DEFAULT_PAINT_PALETTE = Object.freeze((
    'fff4da ffc980 f49354 dc544e 97374b 572c46 ' +
    'f9d1ed f18ab8 c464ba 834ea5 533f80 322952 ' +
    'c8f5ff 85d9fa 58a5ef 4466c4 354583 202440 ' +
    'e2ffb1 99eb90 55e6bb 25b899 177379 164154 ' +
    'ffffff d3dae3 96a5b9 5e7188 384558 141727'
).split(' ').map(c => '#' + c));

const DEFAULT_RAMPS = Object.freeze([
    ['#fff4da', '#ffc980', '#f49354', '#dc544e', '#97374b', '#572c46'],
    ['#f9d1ed', '#f18ab8', '#c464ba', '#834ea5', '#533f80', '#322952'],
    ['#c8f5ff', '#85d9fa', '#58a5ef', '#4466c4', '#354583', '#202440'],
    ['#e2ffb1', '#99eb90', '#55e6bb', '#25b899', '#177379', '#164154'],
    ['#ffffff', '#d3dae3', '#96a5b9', '#5e7188', '#384558', '#141727']
]);

const ASCII_SYMBOLS = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz@#$%&*+=';

function check(ok, msg) {
    if (!ok) throw new Error(msg);
}

export function checkProjectBounds(w, h, n) {
    check(
        [w, h, n].every(Number.isInteger) && w >= 1 && h >= 1 && w <= 2048 && h <= 2048 && n >= 1 && n <= 64 && w * h * n <= 1048576,
        'Use 1–2048 px per side, up to 64 frames and 1,048,576 total pixels.'
    );
}

export function normalizeHex(color) {
    if (color === null || color === undefined || color === '' || color === 'transparent' || color === 'erase') return null;
    const raw = String(color).trim().toLowerCase();
    const hex = raw.startsWith('#') ? raw : `#${raw}`;
    if (/^#[0-9a-f]{6}$/.test(hex)) return {hex, a: 255};
    if (/^#[0-9a-f]{8}$/.test(hex)) {
        const a = parseInt(hex.slice(7, 9), 16);
        return a === 0 ? null : {hex: hex.slice(0, 7), a};
    }
    throw new Error(`Invalid hex color '${color}' (expected #rrggbb, #rrggbbaa, or null)`);
}

export function blankFrame(w, h) {
    return {w, h, data: new Uint8ClampedArray(w * h * 4)};
}

export function copyFrame(b) {
    return {w: b.w, h: b.h, data: new Uint8ClampedArray(b.data)};
}

function inside(b, x, y) {
    return x >= 0 && y >= 0 && x < b.w && y < b.h;
}

export function getPixelHex(b, x, y) {
    if (!inside(b, x, y)) return null;
    const i = (y * b.w + x) * 4, d = b.data;
    return d[i + 3] ? '#' + [d[i], d[i + 1], d[i + 2]].map(v => v.toString(16).padStart(2, '0')).join('') : null;
}

function getPixelRgba(b, x, y) {
    if (!inside(b, x, y)) return [0, 0, 0, 0];
    const i = (y * b.w + x) * 4, d = b.data;
    return [d[i], d[i + 1], d[i + 2], d[i + 3]];
}

export function setPixel(b, x, y, color) {
    if (!inside(b, x, y)) return;
    const i = (y * b.w + x) * 4, d = b.data;
    const parsed = typeof color === 'object' && color !== null ? color : normalizeHex(color);
    if (!parsed) {
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
        return;
    }
    d[i] = parseInt(parsed.hex.slice(1, 3), 16);
    d[i + 1] = parseInt(parsed.hex.slice(3, 5), 16);
    d[i + 2] = parseInt(parsed.hex.slice(5, 7), 16);
    d[i + 3] = parsed.a ?? 255;
}

function setPixelRgba(b, x, y, [r, g, bl, a]) {
    if (!inside(b, x, y)) return;
    const i = (y * b.w + x) * 4, d = b.data;
    if (!a) {
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
        return;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = bl; d[i + 3] = a;
}

// ---------- Pure Geometry Rasterizers ----------

function traceLine(x0, y0, x1, y1) {
    const pts = [], dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, cx = x0, cy = y0;
    for (;;) {
        pts.push([cx, cy]);
        if (cx === x1 && cy === y1) return pts;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; cx += sx; }
        if (e2 <= dx) { err += dx; cy += sy; }
    }
}

export function rasterLine(x0, y0, x1, y1) {
    if (x1 < x0 || (x1 === x0 && y1 < y0)) return traceLine(x1, y1, x0, y0).reverse();
    return traceLine(x0, y0, x1, y1);
}

const RATIOS = [[1, 0], [3, 1], [2, 1], [1, 1], [1, 2], [1, 3], [0, 1]];

export function snapCleanEndpoint(x0, y0, x1, y1) {
    const ax = Math.abs(x1 - x0), ay = Math.abs(y1 - y0), sx = Math.sign(x1 - x0) || 1, sy = Math.sign(y1 - y0) || 1;
    if (RATIOS.some(([rx, ry]) => (ax + 1) * ry === (ay + 1) * rx && (!rx || (ax + 1) % rx === 0) && (!ry || (ay + 1) % ry === 0))) return [x1, y1];
    if (!ax || !ay) return [x1, y1];
    const angle = Math.atan2(ay, ax), off = ([rx, ry]) => Math.abs(Math.atan2(ry, rx) - angle);
    const [rx, ry] = RATIOS.reduce((best, r) => off(r) < off(best) ? r : best);
    if (!ry) return [x1, y0];
    if (!rx) return [x0, y1];
    const k = Math.max(1, Math.round(((ax + 1) * rx + (ay + 1) * ry) / (rx * rx + ry * ry)));
    return [x0 + sx * (rx * k - 1), y0 + sy * (ry * k - 1)];
}

export function rasterCleanLine(x0, y0, x1, y1) {
    const ax = Math.abs(x1 - x0) + 1, ay = Math.abs(y1 - y0) + 1, sx = x1 < x0 ? -1 : 1, sy = y1 < y0 ? -1 : 1;
    const n = Math.max(ax, ay) / Math.min(ax, ay);
    if (ax === 1 || ay === 1 || !Number.isInteger(n)) return rasterLine(x0, y0, x1, y1);
    const pts = [];
    for (let i = 0; i < Math.max(ax, ay); i++) {
        pts.push(ax >= ay ? [x0 + sx * i, y0 + sy * Math.floor(i / n)] : [x0 + sx * Math.floor(i / n), y0 + sy * i]);
    }
    return pts;
}

export function rasterRect(ax, ay, bx, by, filled = false) {
    const x0 = Math.min(ax, bx), y0 = Math.min(ay, by), x1 = Math.max(ax, bx), y1 = Math.max(ay, by);
    const pts = [];
    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            if (filled || y === y0 || y === y1 || x === x0 || x === x1) pts.push([x, y]);
        }
    }
    return pts;
}

export function rasterEllipse(ax, ay, bx, by, filled = false) {
    let x0 = Math.min(ax, bx), y0 = Math.min(ay, by), x1 = Math.max(ax, bx), y1 = Math.max(ay, by);
    const seen = new Set(), out = [];
    const add = (x, y) => { const k = `${x},${y}`; if (!seen.has(k)) { seen.add(k); out.push([x, y]); } };
    const a = x1 - x0, b = y1 - y0, b1 = b & 1;
    let dx = 4 * (1 - a) * b * b, dy = 4 * (b1 + 1) * a * a, err = dx + dy + b1 * a * a;
    y0 += (b + 1) >> 1; y1 = y0 - b1;
    const aa = 8 * a * a, bb = 8 * b * b;
    do {
        add(x1, y0); add(x0, y0); add(x0, y1); add(x1, y1);
        const e2 = 2 * err;
        if (e2 <= dy) { y0++; y1--; err += dy += aa; }
        if (e2 >= dx || 2 * err > dy) { x0++; x1--; err += dx += bb; }
    } while (x0 <= x1);
    while (y0 - y1 <= b) { add(x0 - 1, y0); add(x1 + 1, y0++); add(x0 - 1, y1); add(x1 + 1, y1--); }
    if (!filled) return out;
    const rows = new Map();
    for (const [x, y] of out) {
        const r = rows.get(y);
        rows.set(y, r ? [Math.min(r[0], x), Math.max(r[1], x)] : [x, x]);
    }
    const pts = [];
    for (const [y, [lo, hi]] of [...rows].sort((p, q) => p[0] - q[0])) {
        for (let x = lo; x <= hi; x++) pts.push([x, y]);
    }
    return pts;
}

export function pixelPerfectPath(pts) {
    const out = [];
    for (const p of pts) {
        const last = out.at(-1);
        if (last && last[0] === p[0] && last[1] === p[1]) continue;
        out.push(p);
        if (out.length >= 3) {
            const a = out[out.length - 3], mid = out[out.length - 2], c = p;
            const ortho = (u, v) => Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) === 1;
            if (ortho(a, mid) && ortho(mid, c) && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1) {
                out.splice(out.length - 2, 1);
            }
        }
    }
    return out;
}

function mirrorTwins(x, y, w, h, mirrorH, mirrorV) {
    const out = [];
    const add = (px, py) => {
        if ((px !== x || py !== y) && !out.some(([qx, qy]) => qx === px && qy === py)) out.push([px, py]);
    };
    const mx = w - 1 - x, my = h - 1 - y;
    if (mirrorH) add(mx, y);
    if (mirrorV) add(x, my);
    if (mirrorH && mirrorV) add(mx, my);
    return out;
}

function stampPoints(b, points, color, {size = 1, mirrorH = false, mirrorV = false} = {}) {
    const brush = Math.max(1, Math.min(16, Math.round(Number(size) || 1)));
    const offset = Math.floor(brush / 2);
    const parsed = normalizeHex(color);
    let touched = 0;
    for (const [px, py] of points) {
        const ix = Math.round(px), iy = Math.round(py);
        for (let i = 0; i < brush; i++) {
            for (let j = 0; j < brush; j++) {
                const u = ix + i - offset, v = iy + j - offset;
                if (inside(b, u, v)) { setPixel(b, u, v, parsed); touched++; }
                if (mirrorH || mirrorV) {
                    for (const [mx, my] of mirrorTwins(u, v, b.w, b.h, mirrorH, mirrorV)) {
                        if (inside(b, mx, my)) { setPixel(b, mx, my, parsed); touched++; }
                    }
                }
            }
        }
    }
    return touched;
}

function clipRect(b, r) {
    if (!r) return {x: 0, y: 0, w: b.w, h: b.h};
    const x0 = Math.max(0, Math.round(r.x ?? 0));
    const y0 = Math.max(0, Math.round(r.y ?? 0));
    const x1 = Math.min(b.w, x0 + Math.round(r.w ?? b.w));
    const y1 = Math.min(b.h, y0 + Math.round(r.h ?? b.h));
    check(x1 > x0 && y1 > y0, 'Operation rect is empty or outside frame bounds');
    return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
}

// ---------- Multi-Frame Strip & Project Helpers ----------

export function frameColours(b) {
    const counts = new Map();
    for (let y = 0; y < b.h; y++) {
        for (let x = 0; x < b.w; x++) {
            const hex = getPixelHex(b, x, y);
            if (hex) counts.set(hex, (counts.get(hex) || 0) + 1);
        }
    }
    return [...counts].sort((p, q) => q[1] - p[1]);
}

export function createPaintProject({width = 16, height = 16, frames = 1, fps = 6, palette = null} = {}) {
    checkProjectBounds(width, height, frames);
    const frameList = Array.from({length: frames}, () => blankFrame(width, height));
    const pal = Array.isArray(palette) && palette.length
        ? [...new Set(palette.map(c => normalizeHex(c)?.hex).filter(Boolean))]
        : [...DEFAULT_PAINT_PALETTE];
    return {
        frames: frameList,
        index: 0,
        fps: Math.max(1, Math.min(24, Math.round(fps))),
        palette: pal.slice(0, 96)
    };
}

export function splitStripFrames({width, height, data}, frameHeight = null) {
    const fh = frameHeight
        ? Number(frameHeight)
        : (height > width && height % width === 0 && height / width <= 64 ? width : height);
    check(Number.isInteger(fh) && fh >= 1 && height % fh === 0, `Image height ${height} is not divisible by frameHeight ${fh}`);
    const count = height / fh;
    checkProjectBounds(width, fh, count);
    const frames = [];
    const stride = width * fh * 4;
    for (let i = 0; i < count; i++) {
        const slice = new Uint8ClampedArray(stride);
        slice.set(data.subarray(i * stride, (i + 1) * stride));
        frames.push({w: width, h: fh, data: slice});
    }
    const colors = frameColours(frames[0]).slice(0, 18).map(([c]) => c);
    return {
        frames,
        index: 0,
        fps: 6,
        palette: [...new Set([...colors, ...DEFAULT_PAINT_PALETTE])].slice(0, 96)
    };
}

export function joinStripFrames(project, {horizontal = false} = {}) {
    check(project?.frames?.length >= 1, 'Paint project has no frames');
    const {w, h} = project.frames[0];
    const n = project.frames.length;
    const outW = horizontal ? w * n : w;
    const outH = horizontal ? h : h * n;
    const out = new Uint8Array(outW * outH * 4);
    for (let f = 0; f < n; f++) {
        const frame = project.frames[f];
        check(frame.w === w && frame.h === h, 'All frames in a paint project must share identical dimensions');
        if (!horizontal) {
            out.set(frame.data, f * w * h * 4);
        } else {
            for (let y = 0; y < h; y++) {
                const srcOff = y * w * 4;
                const dstOff = (y * outW + f * w) * 4;
                out.set(frame.data.subarray(srcOff, srcOff + w * 4), dstOff);
            }
        }
    }
    return {width: outW, height: outH, data: out};
}

export function encodePaintProjectJson(project) {
    const {w, h} = project.frames[0];
    checkProjectBounds(w, h, project.frames.length);
    const frames = project.frames.map(({data}) => {
        let bin = '';
        for (let i = 0; i < data.length; i += 8192) {
            bin += String.fromCharCode(...data.subarray(i, i + 8192));
        }
        return btoa(bin);
    });
    return JSON.stringify({
        index: project.index ?? 0,
        fps: project.fps ?? 6,
        palette: project.palette ?? [...DEFAULT_PAINT_PALETTE],
        format: 'forge-paint/1',
        w,
        h,
        frames
    });
}

export function decodePaintProjectJson(raw) {
    const doc = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const {format, w, h, index = 0, fps = 6, palette = [...DEFAULT_PAINT_PALETTE], frames} = doc || {};
    check(
        format === 'forge-paint/1' && Array.isArray(frames) &&
        Number.isInteger(index) && index >= 0 && index < frames.length &&
        Number.isInteger(fps) && fps >= 1 && fps <= 24 &&
        Array.isArray(palette) && palette.length <= 96 &&
        palette.every(c => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c)),
        'Invalid forge-paint/1 project payload'
    );
    checkProjectBounds(w, h, frames.length);
    return {
        index,
        fps,
        palette: palette.map(c => c.toLowerCase()),
        frames: frames.map(encoded => {
            const bin = atob(encoded);
            check(bin.length === w * h * 4, 'Invalid encoded frame byte length');
            return {w, h, data: Uint8ClampedArray.from(bin, c => c.charCodeAt(0))};
        })
    };
}

export function clonePaintProject(project) {
    return {
        index: project.index ?? 0,
        fps: project.fps ?? 6,
        palette: [...(project.palette || DEFAULT_PAINT_PALETTE)],
        frames: project.frames.map(copyFrame)
    };
}

// ---------- Deterministic JSON Operation Runner ----------

function applySingleOp(doc, step) {
    check(step && typeof step === 'object' && typeof step.op === 'string', 'Each paint step must be an object with an "op" string');
    const op = step.op;
    const targetFrameIdx = step.frame !== undefined ? Number(step.frame) : doc.index;
    const getFrame = () => {
        check(Number.isInteger(targetFrameIdx) && targetFrameIdx >= 0 && targetFrameIdx < doc.frames.length, `Frame index ${targetFrameIdx} out of range (0..${doc.frames.length - 1})`);
        return doc.frames[targetFrameIdx];
    };
    const rememberColor = (col) => {
        const parsed = normalizeHex(col);
        if (parsed && !doc.palette.includes(parsed.hex) && doc.palette.length < 96) {
            doc.palette.unshift(parsed.hex);
        }
    };

    if (op === 'selectFrame') {
        const idx = Number(step.index);
        check(Number.isInteger(idx) && idx >= 0 && idx < doc.frames.length, `selectFrame index ${idx} out of range`);
        doc.index = idx;
        return {op, frame: idx};
    }
    if (op === 'setFps') {
        const fps = Math.max(1, Math.min(24, Math.round(Number(step.fps) || 6)));
        doc.fps = fps;
        return {op, fps};
    }
    if (op === 'addFrame' || op === 'duplicateFrame') {
        const {w, h} = doc.frames[0];
        checkProjectBounds(w, h, doc.frames.length + 1);
        const after = step.after !== undefined ? Number(step.after) : doc.index;
        check(Number.isInteger(after) && after >= -1 && after < doc.frames.length, 'Invalid frame insertion index');
        const duplicate = op === 'duplicateFrame' || Boolean(step.duplicate);
        const nextFrame = duplicate ? copyFrame(doc.frames[Math.max(0, after)]) : blankFrame(w, h);
        doc.frames.splice(after + 1, 0, nextFrame);
        doc.index = after + 1;
        return {op, frameCount: doc.frames.length, index: doc.index};
    }
    if (op === 'removeFrame') {
        check(doc.frames.length > 1, 'Cannot remove the last remaining frame');
        const idx = step.index !== undefined ? Number(step.index) : doc.index;
        check(Number.isInteger(idx) && idx >= 0 && idx < doc.frames.length, 'removeFrame index out of range');
        doc.frames.splice(idx, 1);
        doc.index = Math.min(doc.index, doc.frames.length - 1);
        return {op, frameCount: doc.frames.length, index: doc.index};
    }
    if (op === 'moveFrame') {
        const from = Number(step.from), to = Number(step.to);
        check(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= 0 && from < doc.frames.length && to < doc.frames.length, 'moveFrame indices out of range');
        const [item] = doc.frames.splice(from, 1);
        doc.frames.splice(to, 0, item);
        doc.index = to;
        return {op, from, to};
    }
    if (op === 'clearFrame') {
        const b = getFrame();
        b.data.fill(0);
        return {op, frame: targetFrameIdx};
    }
    if (op === 'tweenShift') {
        const base = copyFrame(getFrame());
        const count = Number(step.frames);
        check(Number.isInteger(count) && count >= 2 && count <= 64, 'tweenShift requires frames between 2 and 64');
        checkProjectBounds(base.w, base.h, doc.frames.length + count - 1);
        const dxStep = Number(step.dxPerFrame || 0);
        const dyStep = Number(step.dyPerFrame || 0);
        const wrap = step.wrap !== false;
        const generated = [];
        for (let f = 1; f < count; f++) {
            const fb = copyFrame(base);
            shiftBuffer(fb, {x: 0, y: 0, w: fb.w, h: fb.h}, Math.round(dxStep * f), Math.round(dyStep * f), wrap);
            generated.push(fb);
        }
        doc.frames.splice(targetFrameIdx + 1, 0, ...generated);
        return {op, addedFrames: generated.length, frameCount: doc.frames.length};
    }

    const b = getFrame();

    if (op === 'pencil' || op === 'points') {
        check(Array.isArray(step.points) && step.points.length > 0, `${op} requires a non-empty points array [[x, y], ...]`);
        let pts = [];
        if (step.connect && step.points.length >= 2) {
            for (let i = 1; i < step.points.length; i++) {
                pts.push(...rasterLine(
                    Math.round(step.points[i - 1][0]), Math.round(step.points[i - 1][1]),
                    Math.round(step.points[i][0]), Math.round(step.points[i][1])
                ));
            }
        } else {
            pts = step.points.map(([x, y]) => [Math.round(x), Math.round(y)]);
        }
        if (step.pixelPerfect) pts = pixelPerfectPath(pts);
        rememberColor(step.color);
        const touched = stampPoints(b, pts, step.color, step);
        return {op, frame: targetFrameIdx, touched};
    }
    if (op === 'line' || op === 'cleanLine') {
        const x0 = Math.round(step.x0), y0 = Math.round(step.y0);
        let x1 = Math.round(step.x1), y1 = Math.round(step.y1);
        if (step.snap) [x1, y1] = snapCleanEndpoint(x0, y0, x1, y1);
        const pts = op === 'cleanLine' ? rasterCleanLine(x0, y0, x1, y1) : rasterLine(x0, y0, x1, y1);
        rememberColor(step.color);
        const touched = stampPoints(b, pts, step.color, step);
        return {op, frame: targetFrameIdx, touched};
    }
    if (op === 'rect') {
        const pts = rasterRect(Math.round(step.x0), Math.round(step.y0), Math.round(step.x1), Math.round(step.y1), Boolean(step.filled));
        rememberColor(step.color);
        const touched = stampPoints(b, pts, step.color, step);
        return {op, frame: targetFrameIdx, touched};
    }
    if (op === 'ellipse') {
        const pts = rasterEllipse(Math.round(step.x0), Math.round(step.y0), Math.round(step.x1), Math.round(step.y1), Boolean(step.filled));
        rememberColor(step.color);
        const touched = stampPoints(b, pts, step.color, step);
        return {op, frame: targetFrameIdx, touched};
    }
    if (op === 'flood') {
        const r = clipRect(b, step.rect);
        const x = Math.round(step.x), y = Math.round(step.y);
        const inR = (px, py) => px >= r.x && py >= r.y && px < r.x + r.w && py < r.y + r.h;
        check(inside(b, x, y) && inR(x, y), `flood seed (${x}, ${y}) is outside bounds`);
        const parsed = normalizeHex(step.color);
        rememberColor(step.color);
        const targetHex = getPixelHex(b, x, y);
        const nextHex = parsed ? parsed.hex : null;
        if (targetHex === nextHex) return {op, frame: targetFrameIdx, filled: 0};
        const stack = [[x, y]], seen = new Uint8Array(b.w * b.h);
        let filled = 0;
        while (stack.length) {
            const [cx, cy] = stack.pop();
            if (!inside(b, cx, cy) || !inR(cx, cy) || seen[cy * b.w + cx] || getPixelHex(b, cx, cy) !== targetHex) continue;
            seen[cy * b.w + cx] = 1;
            setPixel(b, cx, cy, parsed);
            filled++;
            stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
        }
        return {op, frame: targetFrameIdx, filled};
    }
    if (op === 'replace') {
        const r = clipRect(b, step.rect);
        const fromHex = normalizeHex(step.from)?.hex ?? null;
        const toParsed = normalizeHex(step.to);
        rememberColor(step.to);
        let changed = 0;
        for (let y = r.y; y < r.y + r.h; y++) {
            for (let x = r.x; x < r.x + r.w; x++) {
                if (getPixelHex(b, x, y) === fromHex) {
                    setPixel(b, x, y, toParsed);
                    changed++;
                }
            }
        }
        return {op, frame: targetFrameIdx, changed};
    }
    if (op === 'shift') {
        const r = clipRect(b, step.rect);
        shiftBuffer(b, r, Math.round(step.dx || 0), Math.round(step.dy || 0), Boolean(step.wrap));
        return {op, frame: targetFrameIdx};
    }
    if (op === 'flipH' || op === 'flipV' || op === 'rotateCW' || op === 'rotateCCW') {
        const r = clipRect(b, step.rect);
        if ((op === 'rotateCW' || op === 'rotateCCW') && r.w !== r.h) {
            check(r.x === 0 && r.y === 0 && r.w === b.w && r.h === b.h && doc.frames.length === 1, 'Non-square rotation requires a single full-canvas frame');
        }
        const sub = extractRect(b, r);
        let out;
        if (op === 'flipH') out = mapRegion(sub, sub.w, sub.h, (x, y) => [sub.w - 1 - x, y]);
        else if (op === 'flipV') out = mapRegion(sub, sub.w, sub.h, (x, y) => [x, sub.h - 1 - y]);
        else if (op === 'rotateCW') out = mapRegion(sub, sub.h, sub.w, (x, y) => [y, sub.h - 1 - x]);
        else out = mapRegion(sub, sub.h, sub.w, (x, y) => [sub.w - 1 - y, x]);
        if (out.w !== sub.w || out.h !== sub.h) {
            doc.frames[targetFrameIdx] = out;
        } else {
            writeRect(b, r.x, r.y, out);
        }
        return {op, frame: targetFrameIdx};
    }
    if (op === 'shade') {
        const dir = Number(step.dir) >= 0 ? 1 : -1;
        const ramps = Array.isArray(step.ramps) && step.ramps.length
            ? step.ramps.map(row => row.map(c => normalizeHex(c)?.hex).filter(Boolean))
            : DEFAULT_RAMPS;
        const coords = Array.isArray(step.points)
            ? step.points.map(([x, y]) => [Math.round(x), Math.round(y)])
            : (() => {
                const r = clipRect(b, step.rect);
                const all = [];
                for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) all.push([x, y]);
                return all;
            })();
        let shaded = 0;
        for (const [x, y] of coords) {
            const cur = getPixelHex(b, x, y);
            if (!cur) continue;
            const ramp = ramps.find(row => row.includes(cur));
            if (!ramp) continue;
            const next = ramp[ramp.indexOf(cur) + dir];
            if (next) {
                setPixel(b, x, y, next);
                rememberColor(next);
                shaded++;
            }
        }
        return {op, frame: targetFrameIdx, shaded};
    }
    if (op === 'grade') {
        const dL = Number(step.deltaL) || 0;
        const sC = step.scaleC !== undefined ? Math.max(0, Number(step.scaleC)) : 1;
        const dC = Number(step.deltaC) || 0;
        const dH = Number(step.shiftH) || 0;
        const r = clipRect(b, step.rect);
        let graded = 0;
        const mapCache = new Map();
        for (let y = r.y; y < r.y + r.h; y++) {
            for (let x = r.x; x < r.x + r.w; x++) {
                const cur = getPixelHex(b, x, y);
                if (!cur) continue;
                let next = mapCache.get(cur);
                if (!next) {
                    const ok = hexToOklch(cur);
                    const nextL = Math.max(0.03, Math.min(0.97, ok.L + dL));
                    const nextC = Math.max(0, Math.min(0.32, ok.C * sC + dC));
                    const nextH = (((ok.H + dH) % 360) + 360) % 360;
                    next = oklchToHex(nextL, nextC, nextH);
                    mapCache.set(cur, next);
                }
                if (next !== cur) {
                    setPixel(b, x, y, {hex: next, a: b.data[(y * b.w + x) * 4 + 3]});
                    rememberColor(next);
                    graded++;
                }
            }
        }
        return {op, frame: targetFrameIdx, graded};
    }
    if (op === 'outline') {
        const parsed = normalizeHex(step.color);
        check(parsed, 'outline requires a non-transparent hex color');
        rememberColor(step.color);
        const snap = copyFrame(b);
        let outlined = 0;
        for (let y = 0; y < b.h; y++) {
            for (let x = 0; x < b.w; x++) {
                const isOpaque = getPixelRgba(snap, x, y)[3] > 0;
                const neighbors = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
                if (step.inner) {
                    if (isOpaque && neighbors.some(([nx, ny]) => !inside(snap, nx, ny) || getPixelRgba(snap, nx, ny)[3] === 0)) {
                        setPixel(b, x, y, parsed);
                        outlined++;
                    }
                } else if (!isOpaque && neighbors.some(([nx, ny]) => inside(snap, nx, ny) && getPixelRgba(snap, nx, ny)[3] > 0)) {
                    setPixel(b, x, y, parsed);
                    outlined++;
                }
            }
        }
        return {op, frame: targetFrameIdx, outlined};
    }

    throw new Error(`Unsupported paint operation '${op}'`);
}

function extractRect(b, r) {
    const out = blankFrame(r.w, r.h);
    for (let y = 0; y < r.h; y++) {
        for (let x = 0; x < r.w; x++) setPixelRgba(out, x, y, getPixelRgba(b, r.x + x, r.y + y));
    }
    return out;
}

function writeRect(b, ox, oy, sub) {
    for (let y = 0; y < sub.h; y++) {
        for (let x = 0; x < sub.w; x++) setPixelRgba(b, ox + x, oy + y, getPixelRgba(sub, x, y));
    }
}

function mapRegion(sub, w, h, fromFn) {
    const out = blankFrame(w, h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [sx, sy] = fromFn(x, y);
            setPixelRgba(out, x, y, getPixelRgba(sub, sx, sy));
        }
    }
    return out;
}

function shiftBuffer(b, r, dx, dy, wrap) {
    const src = extractRect(b, r);
    for (let y = r.y; y < r.y + r.h; y++) {
        for (let x = r.x; x < r.x + r.w; x++) setPixel(b, x, y, null);
    }
    for (let y = 0; y < r.h; y++) {
        for (let x = 0; x < r.w; x++) {
            let tx = x + dx, ty = y + dy;
            if (wrap) {
                tx = ((tx % r.w) + r.w) % r.w;
                ty = ((ty % r.h) + r.h) % r.h;
            } else if (tx < 0 || ty < 0 || tx >= r.w || ty >= r.h) continue;
            setPixelRgba(b, r.x + tx, r.y + ty, getPixelRgba(src, x, y));
        }
    }
}

export function applyPaintOps(project, ops = []) {
    check(Array.isArray(ops) && ops.length <= 2048, 'Expected an array of up to 2048 paint operations');
    const next = clonePaintProject(project);
    const receipts = [];
    for (const step of ops) {
        receipts.push(applySingleOp(next, step));
    }
    return {project: next, receipts};
}

// ---------- Agent Raster Telemetry & Visual Diagnostics ----------

function detectBounds(b) {
    let x0 = b.w, y0 = b.h, x1 = -1, y1 = -1;
    for (let y = 0; y < b.h; y++) {
        for (let x = 0; x < b.w; x++) {
            if (b.data[(y * b.w + x) * 4 + 3] > 0) {
                x0 = Math.min(x0, x); x1 = Math.max(x1, x);
                y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
        }
    }
    return x1 < 0 ? null : {x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1};
}

function detectEyeRow(b) {
    const luma = hex => parseInt(hex.slice(1, 3), 16) * 299 + parseInt(hex.slice(3, 5), 16) * 587 + parseInt(hex.slice(5, 7), 16) * 114;
    const ink = frameColours(b).map(([h]) => h).reduce((d, h) => (d === null || luma(h) < luma(d) ? h : d), null);
    if (!ink) return null;
    const near = (x, y) => {
        const out = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) out.push([x + dx, y + dy]);
        return out;
    };
    const seen = new Uint8Array(b.w * b.h), lo = b.w >> 2, hi = b.w - (b.w >> 2);
    let lit = null, top = null;
    for (let y = 0; y < b.h; y++) {
        for (let x = 0; x < b.w; x++) {
            if (seen[y * b.w + x] || getPixelHex(b, x, y) !== ink) continue;
            const group = [], stack = [[x, y]];
            let inner = true;
            seen[y * b.w + x] = 1;
            while (stack.length) {
                const [cx, cy] = stack.pop();
                group.push([cx, cy]);
                for (const [nx, ny] of near(cx, cy)) {
                    const hex = getPixelHex(b, nx, ny);
                    if (!hex) inner = false;
                    else if (hex === ink && !seen[ny * b.w + nx]) {
                        seen[ny * b.w + nx] = 1;
                        stack.push([nx, ny]);
                    }
                }
            }
            if (!inner || !group.some(([gx]) => gx >= lo && gx < hi)) continue;
            for (const [gx, gy] of group) {
                if (top === null || gy < top) top = gy;
                for (const [nx, ny] of near(gx, gy)) {
                    if (getPixelHex(b, nx, ny) === '#ffffff' && (lit === null || ny < lit)) lit = ny;
                }
            }
        }
    }
    return lit ?? top;
}

function measureTileSeam(b) {
    if (b.w < 2 || b.h < 2) return null;
    let hSum = 0, vSum = 0;
    for (let y = 0; y < b.h; y++) {
        const a = getPixelRgba(b, 0, y), z = getPixelRgba(b, b.w - 1, y);
        hSum += (Math.abs(a[0] - z[0]) + Math.abs(a[1] - z[1]) + Math.abs(a[2] - z[2])) / 3;
    }
    for (let x = 0; x < b.w; x++) {
        const a = getPixelRgba(b, x, 0), z = getPixelRgba(b, x, b.h - 1);
        vSum += (Math.abs(a[0] - z[0]) + Math.abs(a[1] - z[1]) + Math.abs(a[2] - z[2])) / 3;
    }
    const horizontal = Math.round((hSum / b.h) * 10) / 10;
    const vertical = Math.round((vSum / b.w) * 10) / 10;
    const mean = Math.round(((horizontal + vertical) / 2) * 10) / 10;
    return {horizontal, vertical, mean, seamless: mean <= 36};
}

function buildAsciiMap(b, topPalette) {
    if (b.w > 32 || b.h > 32) return null;
    const legend = {'.': null};
    const hexToSym = new Map();
    topPalette.slice(0, ASCII_SYMBOLS.length).forEach(([hex], idx) => {
        const sym = ASCII_SYMBOLS[idx];
        legend[sym] = hex;
        hexToSym.set(hex, sym);
    });
    const rows = [];
    for (let y = 0; y < b.h; y++) {
        let row = '';
        for (let x = 0; x < b.w; x++) {
            const hex = getPixelHex(b, x, y);
            row += !hex ? '.' : (hexToSym.get(hex) || '?');
        }
        rows.push(row);
    }
    return {legend, rows};
}

export function inspectPaintProject(project, {pack = 'core', includeAscii = true} = {}) {
    check(project?.frames?.length >= 1, 'Paint project has no frames');
    const activeIdx = Math.min(Math.max(0, project.index || 0), project.frames.length - 1);
    const b = project.frames[activeIdx];
    const totalPixels = b.w * b.h;
    let opaquePixels = 0, transparentPixels = 0, semiTransparentPixels = 0;
    for (let i = 0; i < totalPixels; i++) {
        const a = b.data[i * 4 + 3];
        if (a === 0) transparentPixels++;
        else if (a === 255) opaquePixels++;
        else semiTransparentPixels++;
    }
    const visiblePixels = opaquePixels + semiTransparentPixels;
    const alphaClass = visiblePixels === 0
        ? 'empty'
        : transparentPixels === 0 && semiTransparentPixels === 0
            ? 'opaque-tile'
            : semiTransparentPixels === 0
                ? 'binary-cutout'
                : 'translucent';

    const bounds = detectBounds(b);
    const marginClearance = bounds
        ? Math.min(bounds.x, bounds.y, b.w - (bounds.x + bounds.w), b.h - (bounds.y + bounds.h))
        : b.w;
    const sortedColors = frameColours(b);
    const paletteHistogram = sortedColors.slice(0, 24).map(([hex, count]) => ({
        hex,
        pixels: count,
        share: visiblePixels ? Math.round((count / visiblePixels) * 1000) / 10 : 0
    }));
    const refPal = PACK_REFERENCE_PALETTES[pack] || PACK_REFERENCE_PALETTES.core;
    const refSet = new Set(refPal.map(c => c.toLowerCase()));
    const offPackPalette = sortedColors.map(([hex]) => hex).filter(hex => !refSet.has(hex));

    const frameMotion = [];
    for (let i = 1; i < project.frames.length; i++) {
        const prev = project.frames[i - 1], cur = project.frames[i];
        let changed = 0;
        for (let p = 0; p < totalPixels; p++) {
            const o = p * 4;
            if (prev.data[o] !== cur.data[o] || prev.data[o + 1] !== cur.data[o + 1] || prev.data[o + 2] !== cur.data[o + 2] || prev.data[o + 3] !== cur.data[o + 3]) {
                changed++;
            }
        }
        frameMotion.push({
            fromFrame: i - 1,
            toFrame: i,
            changedPixels: changed,
            changedRatio: Math.round((changed / totalPixels) * 1000) / 1000
        });
    }

    const advisories = [];
    if (alphaClass === 'empty') advisories.push('Active frame is completely transparent');
    if (project.frames.length > 1 && frameMotion.some(m => m.changedPixels === 0)) {
        advisories.push('Adjacent animation frames have 0 changed pixels (duplicate hold)');
    }

    return {
        width: b.w,
        height: b.h,
        frameCount: project.frames.length,
        activeFrame: activeIdx,
        fps: project.fps ?? 6,
        totalPixels,
        opaquePixels,
        transparentPixels,
        semiTransparentPixels,
        fillRatio: Math.round((visiblePixels / totalPixels) * 1000) / 1000,
        alphaClass,
        bounds,
        marginClearance,
        eyeRow: detectEyeRow(b),
        uniqueColors: sortedColors.length,
        paletteHistogram,
        packPaletteId: Object.hasOwn(PACK_REFERENCE_PALETTES, pack) ? pack : 'core',
        offPackPaletteCount: offPackPalette.length,
        tileSeamScore: alphaClass === 'opaque-tile' ? measureTileSeam(b) : null,
        frameMotion,
        advisories,
        asciiMap: includeAscii ? buildAsciiMap(b, sortedColors) : null
    };
}
