// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const modelDir = join(process.cwd(), 'packs/lantern-road/src/main/resources/assets/lantern_road/models/block');
const names = ['flour_sacks', 'hearthstone', 'oak_post', 'round_window', 'settle', 'trestle_table', 'turf_cap', 'wheel_hub', 'wheel_lower_corner', 'wheel_lower_rim', 'wheel_paddle', 'wheel_side_rim', 'wheel_upper_corner'];
const sides = {
  north: [2, 'lo'], south: [2, 'hi'], west: [0, 'lo'], east: [0, 'hi'], down: [1, 'lo'], up: [1, 'hi'],
};
const eps = 1e-7;

function uncovered(model, elementIndex, face) {
  const target = model.elements[elementIndex];
  const [axis, end] = sides[face];
  const plane = target[end === 'lo' ? 'from' : 'to'][axis];
  const dims = [0, 1, 2].filter(d => d !== axis);
  const bounds = [dims.map(d => target.from[d]), dims.map(d => target.to[d])];
  const rects = [];
  for (const [otherIndex, e] of model.elements.entries()) {
    if (otherIndex === elementIndex) continue;
    const sameFace = e.faces?.[face] && Math.abs(e[end === 'lo' ? 'from' : 'to'][axis] - plane) <= eps;
    const occupiesBeyond = end === 'lo'
      ? e.from[axis] < plane - eps && e.to[axis] >= plane - eps
      : e.to[axis] > plane + eps && e.from[axis] <= plane + eps;
    if (!sameFace && !occupiesBeyond) continue;
    const lo = dims.map(d => Math.max(target.from[d], e.from[d]));
    const hi = dims.map(d => Math.min(target.to[d], e.to[d]));
    if (lo.every((v, k) => hi[k] > v + eps)) rects.push([lo[0], hi[0], lo[1], hi[1]]);
  }
  const xs = [...new Set([bounds[0][0], bounds[1][0], ...rects.flatMap(r => [r[0], r[1]])])].sort((a, b) => a - b);
  const ys = [...new Set([bounds[0][1], bounds[1][1], ...rects.flatMap(r => [r[2], r[3]])])].sort((a, b) => a - b);
  const holes = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const x0 = xs[i], x1 = xs[i + 1], y0 = ys[j], y1 = ys[j + 1];
    if (x1 <= bounds[0][0] + eps || x0 >= bounds[1][0] - eps || y1 <= bounds[0][1] + eps || y0 >= bounds[1][1] - eps) continue;
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    if (!rects.some(r => r[0] <= x + eps && r[1] >= x - eps && r[2] <= y + eps && r[3] >= y - eps)) holes.push(`[${x0},${x1}]x[${y0},${y1}]`);
  }
  return holes;
}

test('removed Croft runtime faces have complete same-side coverage', () => {
  const failures = [];
  for (const name of names) {
    const model = JSON.parse(readFileSync(join(modelDir, name + '.json'), 'utf8'));
    for (const [index, element] of model.elements.entries()) {
      for (const face of Object.keys(sides)) {
        if (element.faces[face]) continue;
        const holes = uncovered(model, index, face);
        if (holes.length) failures.push(`${name} element ${index} ${face}: ${holes.join(', ')}`);
      }
    }
  }
  assert.deepEqual(failures, [], failures.join('\n'));
});
