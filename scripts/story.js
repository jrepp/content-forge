// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The rules a story has to obey, and a player small enough to try it with. Used by the workspace and the prototype.
export const LIMITS = {itemLines: 2, itemLine: 36, bookLine: 44, line: 60};
export const FACTS = {carries: 'the player carries', suspects: 'the player has a hint of', knows: 'the player knows', night: 'it is night'};
export const EVENTS = {talk: 'a player talks to', enter: 'a player enters', read: 'a player reads', take: 'a player picks up', light: 'a player lights'};
export const TELLS = {hints: 'Hints at', reveals: 'Reveals', denies: 'Says the opposite of'};

// Saved documents as the one story that these rules read, with the passages in the order of the outlines.
export function assemble(pack, documents) {
    const of = kind => documents.filter(d => d.kind === kind), named = kind => Object.assign(Object.create(null), Object.fromEntries(of(kind).map(d => [d.name, d.content])));
    const outline = of('story').flatMap(d => d.content.passages), place = d => { const i = outline.indexOf(d.name); return i < 0 ? outline.length : i; };
    return {pack, subjects: named('subject'), lore: named('lore'), items: [],
        passages: of('passage').sort((a, b) => place(a) - place(b)).map(d => ({id: d.name, ...d.content}))};
}
// Everything that can tell a player something, items included.
export function tellers(story) {
    return [
        ...story.passages.flatMap(p => p.blocks.map(b => ({...b, passage: p, view: 'script', title: p.title}))),
        ...story.items.map(i => ({id: 'item-' + i.of, item: i, view: 'items', title: story.subjects[i.of]?.name ?? i.of,
            when: {event: 'take', to: i.of}, if: [], tells: i.tells, lines: []})),
    ];
}
export const newWorld = () => ({night: false, known: {}});
export const newPlayer = () => ({carries: [], known: {}, heard: []});
const LEVEL = {hints: 1, reveals: 2};
export const level = (lore, player, world) => Math.max(player.known[lore] ?? 0, world.known[lore] ?? 0);
function holds(c, player, world) {
    if (c.fact === 'night') return world.night;
    if (c.fact === 'carries') return player.carries.includes(c.of);
    return level(c.of, player, world) >= (c.fact === 'knows' ? 2 : 1);
}
function learn(story, tells, player, world) {
    const learned = [];
    for (const {lore, how} of tells) {
        const to = LEVEL[how];
        if (!to || !story.lore[lore] || level(lore, player, world) >= to) continue;
        (story.lore[lore].found === 'world' ? world : player).known[lore] = to;
        learned.push({lore, how});
    }
    return learned;
}
// What happens goes down the page: the first block not yet heard whose conditions hold, and after that the last one again.
export function act(story, player, world, event, to, pick = n => Math.floor(Math.random() * n)) {
    if (event === 'take' && !player.carries.includes(to)) player.carries.push(to);
    const can = tellers(story).filter(b => b.when.event === event && b.when.to === to && b.if.every(c => holds(c, player, world)));
    const block = can.find(b => !player.heard.includes(b.id)) ?? can.at(-1);
    if (!block) return {lines: [], learned: []};
    if (!player.heard.includes(block.id)) player.heard.push(block.id);
    const lines = [], groups = new Set();
    for (const line of block.lines) {
        if (!line.group) lines.push(line);
        else if (!groups.has(line.group)) {
            groups.add(line.group);
            const versions = block.lines.filter(l => l.group === line.group);
            lines.push(versions[pick(versions.length)]);
        }
    }
    return {block, lines, learned: learn(story, block.tells, player, world)};
}
// What a player who tries everything ends up hearing and knowing.
export function explore(story) {
    const player = newPlayer(), world = {...newWorld(), night: true};
    player.carries = Object.keys(story.subjects).filter(id => story.subjects[id].kind === 'item');
    const heard = new Set();
    for (let more = true; more;) {
        more = false;
        for (const b of tellers(story)) if (!heard.has(b.id) && b.if.every(c => holds(c, player, world))) {
            heard.add(b.id); learn(story, b.tells, player, world); more = true;
        }
    }
    return {heard, known: id => level(id, player, world)};
}
const words = t => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '');
const givesAway = (lore, text) => words(text).split(' ').length > 3 && words(lore.truth).includes(words(text));
export function check(story) {
    const issues = [], add = (text, view, id, phase = 'connect') => issues.push({text, view, id, phase});
    const all = tellers(story), {heard, known} = explore(story);
    const lost = (id, view, at, what) => { if (!story.subjects[id]) add(`${what} "${id}", which does not exist.`, view, at, what.endsWith('spoken by') ? 'write' : 'connect'); };
    for (const [id, l] of Object.entries(story.lore)) {
        for (const s of [...l.about, ...l.known_by]) lost(s, 'lore', id, `"${l.title}" points to`);
        const told = all.filter(b => b.tells.some(t => t.lore === id && LEVEL[t.how]));
        if (l.found === 'never') { if (told.length) add(`"${l.title}" is for the team only, but ${told[0].title} tells players about it.`, told[0].view, told[0].id); continue; }
        if (known(id) < 2) add(`Players can never find out "${l.title}". ${all.some(b => b.tells.some(t => t.lore === id && t.how === 'reveals')) ? 'What reveals it can never happen.' : 'Nothing reveals it.'}`, 'lore', id);
        for (const b of all) for (const line of [...b.lines.map(x => x.text), ...(b.item?.text ?? [])])
            if (l.secret && givesAway(l, line) && !b.tells.some(t => t.lore === id && t.how === 'reveals')) add(`${b.title} gives away "${l.title}" word for word.`, b.view, b.id, 'write');
    }
    for (const b of all) {
        lost(b.when.to, b.view, b.id, `${b.title} waits for`);
        for (const c of b.if) if (c.fact === 'carries') lost(c.of, b.view, b.id, `${b.title} asks about`);
        else if (c.of && !story.lore[c.of]) add(`${b.title} asks about lore that does not exist.`, b.view, b.id);
        if (!heard.has(b.id)) add(`${b.title}: "${b.lines[0]?.text ?? ''}" can never be heard.`, b.view, b.id);
        for (const t of b.tells) {
            const l = story.lore[t.lore];
            if (!l) { add(`${b.title} tells of lore that does not exist.`, b.view, b.id); continue; }
            const by = [...new Set(b.lines.map(x => x.by).filter(Boolean))].filter(s => !l.known_by.includes(s));
            if (t.how === 'reveals' && by.length) add(`${story.subjects[by[0]]?.name ?? by[0]} reveals "${l.title}" without knowing it.`, b.view, b.id);
            if (t.how === 'hints' && b.if.some(c => c.fact === 'knows' && c.of === t.lore)) add(`${b.title} hints at "${l.title}" to players who already know it.`, b.view, b.id);
        }
        const most = b.passage?.kind === 'book' ? LIMITS.bookLine : LIMITS.line;
        for (const l of b.lines) {
            if (l.by) lost(l.by, b.view, b.id, `${b.title} is spoken by`);
            if (!l.text.trim()) add(`${b.title} has an empty line.`, b.view, b.id, 'write');
            if (l.text.length > most) add(`${b.title}: "${l.text}" is ${l.text.length - most} characters too long.`, b.view, b.id, 'write');
        }
        for (const l of b.item?.text ?? []) if (l.length > LIMITS.itemLine) add(`${b.title}: "${l}" is ${l.length - LIMITS.itemLine} characters too long.`, 'items', b.id);
    }
    return issues;
}
const asksLore = c => c.fact === 'knows' || c.fact === 'suspects';
export const loreIn = block => [...block.tells.map(t => t.lore), ...block.if.filter(asksLore).map(c => c.of)];
// A block for someone who may not see every secret. Its lines are missing if they reveal one, repeat one, or are only for
// players who have heard of one. Marks, conditions and staging notes about a secret go without a word, or a lie would show.
export function withhold(block, see, secrets) {
    const hidden = id => !see(id), about = loreIn(block).some(hidden);
    const lost = block.tells.some(t => t.how === 'reveals' && hidden(t.lore)) || block.if.some(c => asksLore(c) && hidden(c.of))
        || block.lines.some(l => secrets.some(s => givesAway(s, l.text)));
    return {id: block.id, when: block.when, if: block.if.filter(c => !asksLore(c) || see(c.of)), tells: block.tells.filter(t => see(t.lore)),
        lines: lost ? [] : about ? block.lines.map(({direction, ...l}) => l) : block.lines, ...(lost && {withheld: true})};
}
// What an agent is given. It learns that something is missing, but not what.
export function brief(story, passage, shared = []) {
    const p = story.passages.find(x => x.id === passage), cast = new Set(p.blocks.flatMap(b => [b.when.to, ...b.lines.map(l => l.by)]).filter(Boolean));
    const near = Object.entries(story.lore).filter(([, l]) => l.about.some(s => cast.has(s)));
    const see = id => Object.hasOwn(story.lore, id) && (!story.lore[id].secret || shared.includes(id));
    const secrets = Object.entries(story.lore).filter(([id]) => !see(id)).map(([, l]) => l);
    return {
        lore: near.filter(([id]) => see(id)).map(([id, l]) => ({id, title: l.title, truth: l.truth})),
        withheld: near.filter(([id]) => !see(id)).length,
        subjects: [...cast].map(id => ({id, ...story.subjects[id]})),
        blocks: p.blocks.map(b => withhold(b, see, secrets)),
    };
}
// What leaves the workspace. Lore goes out as a bare ID; its title, its truth and all notes stay behind.
export function publish(story) {
    const line = ({id, by, text, pause, group}) => ({id, by, text, pause, group});
    return {
        server: {
            lore: Object.fromEntries(Object.entries(story.lore).filter(([, l]) => l.found !== 'never').map(([id, l]) => [id, {found: l.found}])),
            passages: story.passages.map(p => ({id: p.id, kind: p.kind, blocks: p.blocks.map(b => ({id: b.id, when: b.when, if: b.if, tells: b.tells.filter(t => LEVEL[t.how]), lines: b.lines.map(line)}))})),
            items: story.items.map(i => ({of: i.of, tells: i.tells.filter(t => LEVEL[t.how])})),
        },
        client: {items: story.items.map(i => ({of: i.of, name: story.subjects[i.of].name, text: i.text.filter(Boolean)}))},
    };
}
// ---- A block as a writer types it. Every line of text is a line of the script:
//   The Ferryman: Text.    said by someone; the lines below are theirs too
//   (quietly) Text.        a note for whoever stages it
//   [2s] Text.             a pause before it
//   or: Text.              another version of the line above
const bare = t => t.toLowerCase().replace(/^the /, '').trim();
export function speaker(story, said) {
    return Object.keys(story.subjects).find(id => story.subjects[id].kind === 'character' && bare(story.subjects[id].name) === bare(said));
}
export function toText(story, block) {
    let by, group;
    return block.lines.map(l => {
        const or = l.group && l.group === group, who = l.by !== by && !or ? (story.subjects[l.by]?.name ?? l.by ?? '') + ': ' : '';
        by = l.by; group = l.group;
        return (or ? 'or: ' : who) + (l.pause ? `[${l.pause}s] ` : '') + (l.direction ? `(${l.direction}) ` : '') + l.text;
    }).join('\n');
}
// Where the parts of one typed line are, so that the page can color them.
export function parts(story, typed) {
    const out = {}; let rest = typed, at = 0;
    const eat = re => { const m = rest.match(re); if (m) { rest = rest.slice(m[0].length); at += m[0].length; } return m; };
    const or = eat(/^\s*or:\s*/i);
    if (or) out.or = true;
    else {
        const m = rest.match(/^\s*([^:.!?]{1,40}):\s*/), id = m && speaker(story, m[1]);
        // A known name, or one in capitals, which is somebody new. "Listen: the river." is neither.
        if (m && (id || /^[\p{Lu}\s\d'’-]+$/u.test(m[1]))) { out.by = id ?? m[1].trim(); eat(/^\s*[^:]+:\s*/); }
    }
    out.name = at;
    for (let m; (m = eat(/^\[(\d+(?:\.\d+)?)\s*s\]\s*|^\(([^)]*)\)\s*/));) { if (m[1]) out.pause = +m[1]; else out.direction = m[2]; }
    out.aside = at; out.text = rest.trimEnd();
    return out;
}
const alike = (a, b) => {
    const x = new Set(words(a).split(' ')), y = new Set(words(b).split(' '));
    return [...x].filter(w => y.has(w)).length / Math.max(x.size, y.size);
};
// Reads what was typed. A line that was moved, edited or brought back keeps its ID; only a new one gets a new ID.
export function fromText(story, typed, old, gone, newId) {
    const lines = []; let by, group;
    for (const t of typed.split('\n')) {
        if (!t.trim()) continue;
        const p = parts(story, t), above = lines.at(-1);
        if (p.or && above) { above.group ??= group = 1 + Math.max(0, ...lines.map(l => l.group ?? 0)); } else group = undefined;
        if (p.by) by = p.by;
        lines.push(Object.fromEntries(Object.entries({by, text: p.text, pause: p.pause, direction: p.direction, group: p.or && above ? above.group : undefined}).filter(([, v]) => v !== undefined && v !== '')));
        lines.at(-1).text ??= '';
    }
    const free = new Set(old), take = (l, o) => { l.id = o.id; free.delete(o); };
    for (const l of lines) { const o = [...free].find(x => x.text === l.text && l.text); if (o) take(l, o); }
    const index = new Map(old.map((o, i) => [o.id, i]));
    for (const [i, l] of lines.entries()) if (!l.id) {
        // Between the lines that are known on either side, the most similar one; a lone one is the same line rewritten.
        const from = index.get(lines.slice(0, i).findLast(x => index.has(x.id))?.id) ?? -1, to = index.get(lines.slice(i + 1).find(x => index.has(x.id))?.id) ?? old.length;
        const near = [...free].filter(o => index.get(o.id) > from && index.get(o.id) < to), unnamed = lines.filter(x => !x.id);
        const best = near.map(o => [Math.max(...unnamed.map(x => alike(o.text, x.text))) === alike(o.text, l.text) ? alike(o.text, l.text) : 0, o]).sort((a, b) => b[0] - a[0])[0];
        if (best && (best[0] > 0.3 || (near.length === 1 && unnamed.length === 1))) take(l, best[1]);
    }
    for (const l of lines) if (!l.id) { const i = gone.findIndex(o => o.text === l.text && l.text); l.id = i < 0 ? newId() : gone.splice(i, 1)[0].id; }
    gone.push(...free);
    return lines.map(({id, by, text, ...rest}) => ({id, ...(by && {by}), text, ...rest}));
}
