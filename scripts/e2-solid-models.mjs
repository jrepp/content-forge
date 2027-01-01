// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const directions = [['west', 'east'], ['down', 'up'], ['north', 'south']];

// Prove coverage of every strip, allowing multiple abutting neighbors.
// Use exact endpoints so even a subpixel gap keeps the original face.
function covered([left, right, bottom, top], rects) {
    const edges = [left, right, ...rects.flatMap(([a,b]) => [a,b])
        .filter(x => x > left && x < right)].sort((a,b) => a-b);
    rects.sort((a,b) => a[2]-b[2]);
    for (let i = 1; i < edges.length; i++) {
        let y = bottom;
        for (const [a,b,c,d] of rects) {
            if (a <= edges[i-1] && b >= edges[i] && c <= y) y = Math.max(y,d);
        }
        if (y < top) return false;
    }
    return true;
}

export function pruneInterior(model, opaque) {
    const elements = model.elements || [];
    const boxes = elements.filter(e => !e.rotation?.angle && e.from.every((v,i) => v < e.to[i]));
    // Only the covering volume must be opaque. A cutout against a solid can
    // lose its inward face, but the solid behind its holes must stay intact.
    const solids = boxes.filter(e => directions.flat().every(dir => {
        const face = e.faces[dir];
        return face && (!face.cullface || face.cullface === dir) && opaque(face.texture);
    }));
    const remove = [];
    for (const el of boxes) {
        for (const [axis, dirs] of directions.entries()) {
            const rect = box => [0,1,2].filter(i => i !== axis).flatMap(i => [box.from[i], box.to[i]]);
            for (const [side, dir] of dirs.entries()) {
                if (!el.faces[dir]) continue;
                const plane = (side ? el.to : el.from)[axis];
                const touching = solids.filter(other => other.faces[dirs[1-side]]
                    && (side ? other.from : other.to)[axis] === plane);
                if (touching.length && covered(rect(el), touching.map(rect))) remove.push([el, dir]);
            }
        }
    }
    for (const [el, dir] of remove) delete el.faces[dir];
    return remove.length;
}
