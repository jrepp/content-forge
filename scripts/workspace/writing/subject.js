// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Subjects: who and what the story is about.
const KINDS = {character: 'Characters', place: 'Places', item: 'Items', group: 'Groups', event: 'Events'};
const ONE = {character: 'A character', place: 'A place', item: 'An item', group: 'A group', event: 'Something that happened'};
const subject = () => story.subjects[s.subject];
const fields = x => x.kind === 'character' ? {voice: ['How they speak', 'Short or wordy? What would they never say?'], note: ['For the team', 'What should everyone know?']} : {note: ['For the team', 'What should everyone know?']};
const mentions = id => [
    ...story.passages.filter(p => p.blocks.some(b => b.when.to === id || b.lines.some(l => l.by === id) || b.if.some(c => c.fact === 'carries' && c.of === id))).map(p => ['script', p.id, p.title]),
    ...Object.entries(story.lore).filter(([, l]) => l.about.includes(id) || l.known_by.includes(id)).map(([k, l]) => ['lore', k, l.title]),
    ...Object.entries(story.subjects).filter(([, x]) => x.at === id).map(([k, x]) => ['subject', k, x.name])];
PAGES.subject = {
    // The page writes a title; a subject calls it a name.
    doc: () => { const x = subject(); return {get title() { return x.name; }, set title(v) { x.name = v; }, get thoughts() { return x.thoughts; }, set thoughts(v) { x.thoughts = v; }}; },
    library: () => `<div class="library"><h1>People and places</h1>${locked ? '' : `<form id="add" class="add"><input id="add-name" aria-label="Name" placeholder="Name someone or something" maxlength="120" autocomplete="off"><select id="add-kind" data-domain="subject" aria-label="What it is">${Object.entries(ONE).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select><button class="primary">Add</button></form>`}
        ${Object.entries(KINDS).map(([k, label]) => { const all = Object.entries(story.subjects).filter(([, x]) => x.kind === k); return all.length ? `<h2>${label}</h2>${all.map(([id, x]) => `<button class="entry" data-open="${id}"><b>${esc(x.name || 'No name yet')}</b><span>${esc(x.voice || x.note || 'Nothing written yet.')}</span></button>`).join('')}` : ''; }).join('') || '<p>Nobody yet. Scripts and lore refer to whoever you add here.</p>'}</div>`,
    write: () => { const x = subject(); return `<article class="sheet script"><input id="title" class="title" value="${esc(x.name)}" placeholder="Name" aria-label="Name" maxlength="120" autocomplete="off">
        ${Object.entries(fields(x)).map(([k, [label, ask]]) => `<section><p class="cue">${label}</p>${surface(`${s.subject}:${k}`, x[k] ?? '', label, ask)}</section>`).join('')}</article>`; },
    connect: () => {
        const x = subject(), places = Object.entries(story.subjects).filter(([id, y]) => y.kind === 'place' && id !== s.subject);
        return `<article class="sheet ask"><h1>${esc(x.name)}</h1><section><h2>What is it?</h2>${Object.entries(ONE).map(([k, v]) => `<label class="pick"><input type="radio" name="subject-kind" value="${k}" ${x.kind === k ? 'checked' : ''}> ${v}</label>`).join('')}</section>
            <section><h2>Where is it?</h2><div class="chips"><select data-domain="subject" data-at aria-label="Where it is"><option value="">Nowhere in particular</option>${places.map(([id, y]) => `<option value="${id}" ${x.at === id ? 'selected' : ''}>${esc(y.name)}</option>`).join('')}</select></div></section>
            ${thoughts(x)}<div class="row"><button data-phase="write">Keep writing</button><button class="primary" data-phase="check">Check it</button></div></article>`;
    },
    check: () => {
        const all = mentions(s.subject), n = all.length;
        return `<article class="sheet ask"><h1>${n ? `Comes up in ${n} ${n === 1 ? 'place' : 'places'}.` : 'Nothing mentions this yet.'}</h1><div class="row"><button data-phase="write">Keep writing</button><button class="primary" data-library>Done</button></div>
            <ul class="ways">${all.map(([view, id, title]) => `<li><small>${VIEWS[view]}</small><p><button class="link" data-go="${view}" data-id="${id}" data-phase="write">${esc(title || 'Untitled')}</button></p></li>`).join('')}</ul></article>`;
    },
    typed(key, text) { const k = key.split(':')[1]; if (text) subject()[k] = text; else delete subject()[k]; },
    words: () => wordCount(Object.keys(fields(subject())).map(k => subject()[k] ?? '').join(' ')),
    click(el, d) {
        if (!d.open) return false;
        s.subject = d.open; s.key = `${d.open}:${Object.keys(fields(subject()))[0]}`; s.scroll = 0; toPhase('write'); return true;
    },
    change(t, d) {
        if (t.name === 'subject-kind') subject().kind = t.value;
        else if ('at' in d) { if (t.value) subject().at = t.value; else delete subject().at; }
        else return false;
        return true;
    },
};
