// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const SceneBlocks = vm.runInNewContext(readFileSync(new URL('../scripts/workspace/scene-blocks.js', import.meta.url), 'utf8') + ';SceneBlocks', {esc});

// A 5 × 5 × 5 room at 10, 60, 20 with the given blocks, the target in the middle and the player to the south-east.
const scene = (blocks, extra = {}) => {
    const palette = ['minecraft:air'], data = new Array(125).fill(0);
    for (const [x, y, z, id] of blocks) {
        if (!palette.includes(id)) palette.push(id);
        data[(y * 5 + z) * 5 + x] = palette.indexOf(id);
    }
    return {player: {eye: [18, 64, 28]}, target: {type: 'block', position: [12, 62, 22]}, entities: [], blocks: {from: [10, 60, 20], size: [5, 5, 5], palette, data}, ...extra};
};
const faces = svg => (svg.match(/<polygon[^>]*fill="/g) || []).length;
const stone = 'minecraft:stone';

test('the sketch of the blocks around a report', async t => {
    await t.test('draws only faces that can be seen', () => {
        for (const [name, blocks, count] of [
            ['nothing', [], 0], ['one block', [[2, 2, 2, stone]], 3], ['two side by side share a face', [[2, 2, 2, stone], [3, 2, 2, stone]], 5],
            ['glass does not hide what is behind it', [[2, 2, 2, stone], [3, 2, 2, 'minecraft:glass']], 6],
            ['a torch does not either', [[2, 2, 2, stone], [2, 3, 2, 'minecraft:torch']], 6]
        ]) assert.equal(faces(SceneBlocks.svg(scene(blocks), 5)), count, name);
    });
    await t.test('looks from the side of the player', () => {
        for (const [eye, side] of [[[18, 64, 28], [1, 1]], [[2, 64, 28], [-1, 1]], [[2, 64, 2], [-1, -1]], [[18, 64, 2], [1, -1]]])
            assert.deepEqual([...SceneBlocks.view(scene([], {player: {eye}})).side], side);
    });
    await t.test('is turned and never mirrored: what is right of the player is right in the sketch', () => {
        // Looking north from the south, east is right. Looking south from the north, west is right.
        const center = (s, id) => {
            const xs = [...SceneBlocks.svg(s, 5).matchAll(new RegExp(`<title>${id}</title>(.*?)</g>`, 'g'))][0][1].match(/-?[\d.]+,/g).map(parseFloat);
            return (Math.min(...xs) + Math.max(...xs)) / 2;
        };
        const row = [[0, 2, 2, 'a:west'], [4, 2, 2, 'a:east']];
        for (const x of [2, 22]) {
            assert.ok(center(scene(row, {player: {eye: [x, 64, 40]}}), 'a:east') > center(scene(row, {player: {eye: [x, 64, 40]}}), 'a:west'));
            assert.ok(center(scene(row, {player: {eye: [x, 64, 0]}}), 'a:east') < center(scene(row, {player: {eye: [x, 64, 0]}}), 'a:west'));
        }
    });
    await t.test('opens the roof when it hides the target', () => {
        assert.equal(SceneBlocks.view(scene([[2, 2, 2, stone], [3, 2, 3, stone]])).top, 5);
        assert.equal(SceneBlocks.view(scene([[2, 2, 2, stone], [3, 3, 3, stone]])).top, 3);
        assert.match(SceneBlocks.svg(scene([[2, 2, 2, stone]])), /scene-target/);
    });
    await t.test('shows the target when it is gone, and works without a target, a player or creatures', () => {
        assert.match(SceneBlocks.svg(scene([])), /scene-target/);
        const bare = scene([[1, 1, 1, stone]], {target: undefined, player: undefined, entities: undefined});
        assert.doesNotMatch(SceneBlocks.svg(bare), /scene-target|NaN|undefined/);
        assert.equal(SceneBlocks.html('a/b', {player: {}}), '');
    });
    await t.test('the color comes from the block and not from the name of its mod', () => {
        const color = id => SceneBlocks.svg(scene([[2, 2, 2, id]]), 5).match(/hsl\([^)]*\)/)[0];
        assert.notEqual(color('forge_logistics:conveyor'), color('minecraft:oak_log'));
        assert.equal(color('minecraft:stone_bricks'), color(stone));
    });
    await t.test('names from the game are text', () => {
        const html = SceneBlocks.html('"><b>/1', scene([[2, 2, 2, 'a:<script>x</script>']], {entities: [{id: '<img src=x>', position: [12, 61, 22]}]}));
        assert.doesNotMatch(html, /<script|<img|<b>/);
    });
});
