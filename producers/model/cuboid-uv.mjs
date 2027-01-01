// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

// Crop each face around its authored UV centre at one texel per model unit.
// Apply only to tileable materials. A complete illustration may need the full tile.
export function fitCuboidUV(element, keep = []) {
    const [x, y, z] = element.to.map((v, i) => v - element.from[i]);
    const faces = {};
    for (const [side, face] of Object.entries(element.faces)) {
        if (keep.includes(face.texture)) {
            faces[side] = face;
            continue;
        }
        let width = side === 'east' || side === 'west' ? z : x;
        let height = side === 'up' || side === 'down' ? z : y;
        if (face.rotation % 180) [width, height] = [height, width];
        const [u, v, endU, endV] = face.uv;
        const start = (a, b, size) => Math.max(0, Math.min(16 - size, Math.floor((a + b - size) / 2)));
        const left = start(u, endU, width);
        const top = start(v, endV, height);
        const right = left + width, bottom = top + height;
        faces[side] = {...face, uv: [
            u > endU ? right : left, v > endV ? bottom : top,
            u > endU ? left : right, v > endV ? top : bottom
        ]};
    }
    return {...element, faces};
}
