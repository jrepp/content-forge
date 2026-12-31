// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {act, brief, check, newPlayer, newWorld, publish, level} from '../docs/writing-journey/story.js';

const draft = () => JSON.parse(readFileSync(new URL('../docs/writing-journey/story.json', import.meta.url)));
const block = (s, id) => s.passages.flatMap(p => p.blocks).find(b => b.id === id);
function finished() {
    const s = draft();
    block(s, 'f3').tells.push({lore: '7qd2', how: 'reveals'});
    s.items[0].text[0] = 'Still wet. No rain in weeks.';
    return s;
}

test('the draft has the problems the walkthrough is about, and fixing them leaves none', () => {
    assert.deepEqual(check(draft()).map(i => i.text), [
        'Players can never find out "Which of us came out". Nothing reveals it.',
        'Players can never find out "The ferry runs again". What reveals it can never happen.',
        'The Ferryman: "The lamp on the landing has oil in it." can never be heard.',
        'Notices: "The ferry at the Low Crossing is running again." can never be heard.',
        'Wet Boot: "Still wet. It has not rained in weeks." is 2 characters too long.']);
    assert.deepEqual(check(finished()), []);
});

test('checks find each kind of mistake', async t => {
    const cases = {
        'lore for the team is told': [s => block(s, 'm2').tells.push({lore: 'x5mz', how: 'hints'}), /for the team only/],
        'someone reveals what they do not know': [s => { s.lore['7qd2'].known_by = ['innkeeper']; }, /The Ferryman reveals .* without knowing it/],
        'a hint comes after the reveal': [s => block(s, 'f4').tells.push({lore: '7qd2', how: 'hints'}), /already know it/],
        'a subject is gone': [s => { delete s.subjects.landing; }, /"landing", which does not exist/],
        'a secret is given away': [s => { block(s, 'm2').lines[0].text = 'The ferryman is Tam.'; }, /gives away/],
        'a line is empty': [s => { block(s, 'm2').lines[0].text = ' '; }, /empty line/],
    };
    for (const [name, [change, want]] of Object.entries(cases)) await t.test(name, () => {
        const s = finished(); change(s);
        assert.ok(check(s).some(i => want.test(i.text)), JSON.stringify(check(s)));
    });
});

test('what one player finds out stays theirs, except what the whole world learns', () => {
    const s = finished(), world = newWorld(), a = newPlayer(), b = newPlayer();
    const first = (p, e, to) => act(s, p, world, e, to, () => 0);
    assert.equal(first(a, 'talk', 'ferryman').block.id, 'f1');
    assert.deepEqual(first(a, 'take', 'wet_boot').learned, [{lore: '7qd2', how: 'hints'}]);
    assert.equal(first(a, 'talk', 'ferryman').block.id, 'f2');
    assert.equal(first(a, 'talk', 'ferryman').block.id, 'f2', 'by day he says no more');
    world.night = true;
    assert.deepEqual(first(a, 'talk', 'ferryman').learned, [{lore: '7qd2', how: 'reveals'}]);
    assert.deepEqual(first(b, 'light', 'ferry_lamp').lines, [], 'the lamp means nothing to the other player');
    first(a, 'light', 'ferry_lamp');
    assert.equal(level('7qd2', b, world), 0);
    assert.equal(level('c2wp', b, world), 2);
});

test('secrets reach neither an agent nor the published files', () => {
    const s = finished(), given = brief(s, 'ferryman');
    assert.equal(given.withheld, 1);
    assert.deepEqual(given.blocks.find(b => b.id === 'f3').lines, [], 'nor the lines that reveal it');
    for (const l of Object.values(s.lore).filter(x => x.secret)) for (const text of [l.title, l.truth]) {
        assert.ok(!JSON.stringify(given).includes(text));
        assert.ok(!JSON.stringify(publish(s)).includes(text));
    }
    assert.ok(!JSON.stringify(given).includes('7qd2'), 'nor which lines are about one');
    assert.ok(!JSON.stringify(publish(s)).includes('too quickly'), 'staging notes stay behind');
    assert.ok(!JSON.stringify(publish(s)).includes('x5mz'));
    assert.equal(brief(s, 'ferryman', ['7qd2']).withheld, 0);
});
