// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Lore: what is true in the story.
const GROUPS = {player: 'Each player finds out', world: 'Everyone finds out at once', never: 'For the team only'};
const lore = () => story.lore[s.lore];
// Names the text already mentions, so that nobody has to stop and link them.
const named = l => Object.keys(story.subjects).filter(id => `${l.title}\n${l.truth}`.toLowerCase().includes(story.subjects[id].name.toLowerCase().replace(/^the /, '')));

function library() {
    const all = check(story);
    return `<div class="library"><div class="between"><h1>Lore</h1><button class="primary" data-new>Write something new</button></div>
        ${Object.entries(GROUPS).map(([k, label]) => `<h2>${label}</h2>${Object.entries(story.lore).filter(([, l]) => l.found === k).map(([id, l]) => `<button class="entry" data-open="${id}">
            <b>${esc(l.title || 'Untitled')}</b>${l.secret ? ' <span class="chip secret">secret</span>' : ''}<span>${esc(l.truth.split('\n')[0] || 'Nothing written yet.')}</span>
            ${all.some(i => i.view === 'lore' && i.id === id) ? '<small>Players cannot find this out yet.</small>' : ''}</button>`).join('') || '<p>Nothing here.</p>'}`).join('')}</div>`;
}
PAGES.lore = {
    doc: lore,
    library,
    write: l => `<article class="sheet"><input id="title" class="title" value="${esc(l.title)}" placeholder="Title" aria-label="Title" autocomplete="off">
        ${surface(s.lore, l.truth, "What is true", "What is true?")}</article>`,
    connect: l => {
        const mentioned = named(l), rest = Object.keys(story.subjects).filter(id => !mentioned.includes(id) && !l.about.includes(id));
        const toggle = (id, key) => `<button class="chip" data-toggle="${key}" data-id="${id}" aria-pressed="${l[key].includes(id)}">${esc(name(id))}</button>`;
        const people = Object.keys(story.subjects).filter(id => story.subjects[id].kind === 'character');
        return `<article class="sheet ask"><h1>${esc(l.title || 'Untitled')}</h1>
            <section><h2>Who or what is this about?</h2><p>${mentioned.length ? 'Names found in your text come first.' : 'Your text names nobody yet.'}</p><div class="chips">${[...new Set([...mentioned, ...l.about])].map(id => toggle(id, 'about')).join('')}
                ${rest.length ? `<select data-about aria-label="Add someone or something else"><option value="">Something else…</option>${rest.map(id => `<option value="${id}">${esc(name(id))}</option>`).join('')}</select>` : ''}</div></section>
            <section><h2>Who in the story knows it?</h2><p>Only they can give it away.</p><div class="chips">${people.map(id => toggle(id, 'known_by')).join('')}</div></section>
            <section><h2>How do players learn it?</h2>${Object.entries(GROUPS).map(([k, v]) => `<label class="pick"><input type="radio" name="found" value="${k}" ${l.found === k ? 'checked' : ''}> ${v}</label>`).join('')}</section>
            <section><h2>Is it a secret?</h2><label class="pick"><input type="checkbox" data-secret ${l.secret ? 'checked' : ''}> Keep it from agents, and from people outside this story</label></section>
            ${thoughts(l)}
            <div class="row"><button data-phase="write">Keep writing</button><button class="primary" data-phase="check">Check it</button></div></article>`;
    },
    check: l => {
        const bad = check(story).some(i => i.view === 'lore' && i.id === s.lore), ways = Object.entries({hints: 'Hinted at', reveals: 'Revealed', denies: 'Denied'})
            .flatMap(([how, label]) => told(s.lore, how).map(b => `<li><small>${label} in <button class="link" data-go="${b.view}" data-id="${b.id}">${esc(b.title)}</button></small><p>${esc(b.lines.at(-1)?.text ?? b.item.text.filter(Boolean).at(-1))}</p></li>`));
        const at = told(s.lore, 'reveals')[0]?.id ?? tellers(story).find(b => b.view === 'script' && b.if.some(c => c.fact === 'suspects' && c.of === s.lore))?.id ?? (s.lore === 'c2wp' ? 'f3' : '');
        return `<article class="sheet ask"><h1>${l.found === 'never' ? 'This stays with the team.' : bad ? 'Players cannot find this out yet.' : 'Players can find this out.'}</h1>
            <p>${l.found === 'never' ? (ways.length ? 'But a text touches on it:' : 'Nothing tells them.') : bad ? (told(s.lore, 'reveals').length ? 'Something reveals it, but that can never happen.' : 'No text reveals it.') : 'Someone who tries everything will get there.'}</p>
            <div class="row"><button data-phase="write">Keep writing</button>${bad ? `<button class="primary" data-go="script" data-id="${at}" data-phase="connect">Find a place for it</button>` : '<button class="primary" data-library>Done</button>'}</div>
            ${ways.length ? `<section><h2>Where it comes up</h2><ul class="ways">${ways.join('')}</ul></section>` : ''}</article>`;
    },
    typed: (key, text) => { lore().truth = text; },
    words: () => wordCount(lore().truth),
    click(el, d) {
        if ('new' in d) { const id = 'new' + ++s.lines; story.lore[id] = {title: '', truth: '', secret: false, found: 'player', about: [], known_by: []}; s.lore = id; }
        else if (d.open) s.lore = d.open;
        else if (d.toggle) { const list = lore()[d.toggle], i = list.indexOf(d.id); i < 0 ? list.push(d.id) : list.splice(i, 1); fresh(); el.setAttribute('aria-pressed', i < 0); return true; }
        else return false;
        s.scroll = 0; toPhase('write'); return true;
    },
    change(t, d) {
        const l = lore();
        if (t.name === 'found') l.found = t.value;
        else if ('secret' in d) l.secret = t.checked;
        else if ('about' in d) { if (t.value) l.about.push(t.value); draw('[data-about]'); }
        else return false;
        return true;
    },
};
