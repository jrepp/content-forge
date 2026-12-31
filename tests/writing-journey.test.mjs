// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {writingPalettes} from '../scripts/workspace/design-tokens.mjs';
import {act, brief, check, fromText, toText, newPlayer, newWorld, publish, level} from '../docs/writing-journey/story.js';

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

test('every writing page is easy to read', () => {
    const light = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const [name, c] of Object.entries(writingPalettes)) for (const back of ['bg', 'tile'])
        for (const [ink, least] of Object.entries({ink: 7, muted: 4.5, mint: 4.5, gold: 4.5, lilac: 4.5}))
            assert.ok(contrast(c[ink], c[back]) >= least, `${name}: ${ink} on ${back} is ${contrast(c[ink], c[back]).toFixed(1)}`);
});

test('a script survives being typed', async t => {
    const s = finished(), all = s.passages.flatMap(p => p.blocks);
    for (const b of all) assert.deepEqual(fromText(s, toText(s, b), b.lines, [], () => 'new'), b.lines.map(l => ({...l})), `${b.id} reads back as it was`);
    const old = [{id: 'a', by: 'ferryman', text: 'The ferry is not running.'}, {id: 'b', by: 'ferryman', text: 'You did not see a boot, did you?', pause: 2}, {id: 'c', by: 'ferryman', text: 'Small one.'}];
    const [A, B, C] = ['The Ferryman: The ferry is not running.', '[2s] You did not see a boot, did you?', 'Small one.'];
    const cases = {
        'a letter changes': [[A, B, 'Small ones.'], 'a b c'],
        'a line is rewritten': [[A, 'Go home.', C], 'a b c'],
        'a line goes in between': [[A, 'It is late.', B, C], 'a new b c'],
        'a line is taken out': [[A, C], 'a c'],
        'a line moves up': [['The Ferryman: Small one.', 'The ferry is not running.', B], 'c a b'],
        'a line is split': [[A, 'You did not see a boot,', 'did you?', C], 'a b new c'],
        'two are joined': [[A, '[2s] You did not see a boot, did you? Small one.'], 'a b'],
        'an empty line is only space': [[A, '', B, C], 'a b c'],
    };
    for (const [name, [typed, want]] of Object.entries(cases)) await t.test(name, () =>
        assert.equal(fromText(s, typed.join('\n'), old, [], () => 'new').map(l => l.id).join(' '), want));
    const gone = [], less = fromText(s, [A, C].join('\n'), old, gone, () => 'new');
    assert.equal(fromText(s, [A, B, C].join('\n'), less, gone, () => 'new')[1].id, 'b', 'undo brings the same line back');
});

test('what a typed line means', async t => {
    const s = finished(), read = typed => fromText(s, typed, [], [], () => 'x').map(({id, ...l}) => l);
    const cases = {
        'innkeeper: Boots.': [{by: 'innkeeper', text: 'Boots.'}],
        'THE FERRYMAN: (quietly) [3s] Yes.\nNo.': [{by: 'ferryman', text: 'Yes.', pause: 3, direction: 'quietly'}, {by: 'ferryman', text: 'No.'}],
        'Innkeeper: One.\nor: Two.\nor: Three.\nFour.': [{by: 'innkeeper', text: 'One.', group: 1}, {by: 'innkeeper', text: 'Two.', group: 1}, {by: 'innkeeper', text: 'Three.', group: 1}, {by: 'innkeeper', text: 'Four.'}],
        'Listen: the river.': [{text: 'Listen: the river.'}],
        'MILLER: No.': [{by: 'MILLER', text: 'No.'}],
        'Room 1. A tinker.': [{text: 'Room 1. A tinker.'}],
    };
    for (const [typed, want] of Object.entries(cases)) await t.test(typed.split('\n')[0], () => assert.deepEqual(read(typed), want));
});
