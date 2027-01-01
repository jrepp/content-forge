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

// Subtract the contact from a face without extending the cut past its edges.
function subtract([a,b,c,d], [x,X,y,Y]) {
    const l = Math.max(a,x), r = Math.min(b,X), t = Math.max(c,y), u = Math.min(d,Y);
    if (l >= r || t >= u) return [[a,b,c,d]];
    return [[a,l,c,d], [r,b,c,d], [l,r,c,t], [l,r,u,d]].filter(([x,X,y,Y]) => x < X && y < Y);
}

const axes = [[2,1], [0,2], [0,1]];
function bounds(el, axis) {
    return axes[axis].flatMap(i => [el.from[i], el.to[i]]);
}

function fragment(el, axis, dir, rect) {
    const face = el.faces[dir];
    const full = bounds(el, axis);
    const from = [...el.from], to = [...el.to];
    const uv = [];
    axes[axis].forEach((i, k) => {
        const [a,b] = full.slice(k*2);
        const lo = from[i] = rect[k*2], hi = to[i] = rect[k*2+1];
        // Minecraft reads U backwards on north and east, V backwards except on top.
        const flip = k ? dir !== 'up' : dir === 'north' || dir === 'east';
        const start = face.uv?.[k] ?? (flip ? 16-b : a);
        const end = face.uv?.[k+2] ?? (flip ? 16-a : b);
        const map = v => start + (end-start) * (flip ? b-v : v-a) / (b-a);
        uv[k] = map(flip ? hi : lo);
        uv[k+2] = map(flip ? lo : hi);
    });
    return {...el, from, to, faces: {[dir]: {...face, uv}}};
}

// These Blockbench reliefs already have interior faces culled. Only trim
// opposing opaque quads on the reviewed meshes, never arbitrary open models.
export function trimContacts(model, opaque) {
    const boxes = (model.elements || []).filter(e => !e.rotation?.angle && e.from.every((v,i) => v < e.to[i]));
    const changes = [];
    for (const [axis, dirs] of directions.entries()) {
        const eligible = (box, dir) => {
            const face = box.faces[dir];
            return face && !face.rotation && opaque(face.texture);
        };
        const parts = new Map();
        for (const a of boxes.filter(e => eligible(e, dirs[0]))) {
            for (const b of boxes) {
                if (a.from[axis] !== b.to[axis] || !eligible(b, dirs[1])) continue;
                const [x,X,y,Y] = bounds(a,axis), [l,r,t,u] = bounds(b,axis);
                if (Math.min(X,r) <= Math.max(x,l) || Math.min(Y,u) <= Math.max(y,t)) continue;
                const pair = [a,b].map((box, side) => {
                    const face = box.faces[dirs[side]];
                    const before = parts.get(face)?.rects ?? [bounds(box, axis)];
                    const rects = before.flatMap(r => subtract(r, bounds(side ? a : b, axis)));
                    return {box, dir: dirs[side], face, rects};
                });
                // Keep the continuous backing under raised details. Cut the side
                // needing the fewest quads, preferring whole-face removal.
                const best = pair[0].rects.length <= pair[1].rects.length ? pair[0] : pair[1];
                parts.set(best.face, best);
            }
        }
        for (const {box,dir,rects} of parts.values()) {
            changes.push({box, dir, extra: rects.map(r => fragment(box, axis, dir, r))});
        }
    }
    for (const {box,dir,extra} of changes) {
        delete box.faces[dir];
        model.elements.push(...extra);
    }
    return changes.length;
}
