// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Scripts: what is said, when, and what players learn from it.
const script = () => story.passages.find(p => p.id === s.passage);
const sceneIssues = p => check(story).filter(i => i.view === 'script' && p.blocks.some(b => b.id === i.id));
const cue = b => `When ${EVENTS[b.when.event]} <b>${esc(name(b.when.to))}</b>${b.if.length ? ', and ' + b.if.map(condition).join(', and ') : ''}`;
const ASKS = {book: 'What is on this page?', messages: 'What does the game say?', script: 'Who speaks? Type a name and a colon.'};
function colors(el) {
    if (!globalThis.CSS?.highlights) return;
    const marks = {who: [], aside: []};
    for (const x of document.querySelectorAll('.prose')) {
        let at = 0;
        for (const line of x.textContent.split('\n')) {
            const p = parts(story, line);
            if (p.name) marks.who.push(span(x, at, at + p.name));
            if (p.aside > p.name) marks.aside.push(span(x, at + p.name, at + p.aside));
            at += line.length + 1;
        }
    }
    for (const [k, ranges] of Object.entries(marks)) { const h = new Highlight(...ranges); h.priority = 1; CSS.highlights.set(k, h); }
}
PAGES.script = {
    doc: script,
    library: () => `<div class="library"><div class="between"><h1>Scripts</h1><button class="primary" data-new>Write something new</button></div><h2>${esc(story.title)}</h2>${story.passages.map(p => `<button class="entry" data-open="${p.id}">
        <b>${esc(p.title || 'Untitled')}</b><span>${esc(p.note || p.blocks[0]?.lines[0]?.text || 'Nothing written yet.')}</span>${sceneIssues(p).length ? '<small>Something is not settled yet.</small>' : ''}</button>`).join('')}</div>`,
    write: p => `<article class="sheet script"><input id="title" class="title" value="${esc(p.title)}" placeholder="Title" aria-label="Title" autocomplete="off">
        ${p.blocks.map((b, i) => `<section id="${b.id}"><p class="cue">${cue(b)}</p>${surface(b.id, toText(story, b), `Scene ${i + 1}`, ASKS[p.kind])}</section>`).join('')}
        <button class="more" data-scene>${p.kind === 'book' ? 'Another page' : 'Another scene'}</button></article>`,
    connect: p => {
        const pick = (label, attr, options, chosen) => `<select data-domain="passage" ${attr} aria-label="${label}">${options.map(([v, t]) => `<option value="${v}" ${v === chosen ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
        return `<article class="sheet ask"><h1>${esc(p.title || 'Untitled')}</h1>${p.blocks.map(b => {
            const facts = [['', 'Only if…'], ['night', FACTS.night], ...Object.keys(story.subjects).filter(x => story.subjects[x].kind === 'item').map(x => ['carries ' + x, `${FACTS.carries} ${name(x)}`]),
                ...Object.entries(story.lore).filter(([, l]) => l.found !== 'never').flatMap(([id, l]) => [['suspects ' + id, `${FACTS.suspects} “${l.title}”`], ['knows ' + id, `${FACTS.knows} “${l.title}”`]])];
            const free = Object.keys(story.lore).filter(id => story.lore[id].found !== 'never' && !b.tells.some(t => t.lore === id));
            return `<section class="scene ${s.focus === b.id ? 'now' : ''}" id="${b.id}"><blockquote>${b.lines.map(l => esc(l.text)).join('<br>') || 'Nothing written yet.'}</blockquote>
                <h2>When is it heard?</h2><div class="chips">${pick('What sets it off', `data-event="${b.id}"`, Object.entries(EVENTS), b.when.event)}${pick('Whom or what', `data-to="${b.id}"`, Object.entries(story.subjects).map(([id, x]) => [id, x.name]), b.when.to)}
                ${b.if.map((c, i) => `<button class="chip" data-unless="${b.id}" data-n="${i}" aria-label="Remove condition">${condition(c)} ×</button>`).join('')}${pick('Add a condition', `data-only="${b.id}"`, facts)}</div>
                <h2>What do players learn from it?</h2><div class="chips">${b.tells.map(t => `<button class="chip ${story.lore[t.lore]?.secret ? 'secret' : ''}" data-untell="${b.id}" data-lore="${t.lore}" aria-label="Remove">${TELLS[t.how]} “${esc(story.lore[t.lore]?.title)}” ×</button>`).join('')}
                ${pick('Add what players learn', `data-tell="${b.id}"`, [['', b.tells.length ? 'Something else…' : 'Nothing yet…'], ...free.flatMap(id => Object.entries(TELLS).map(([how, label]) => [`${how} ${id}`, `${label} “${story.lore[id].title}”`]))])}</div></section>`;
        }).join('')}<section><h2>What is it?</h2>${Object.entries({script: 'A conversation or a remark', book: 'Pages to read', messages: 'Messages from the game'}).map(([k, v]) => `<label class="pick"><input type="radio" name="kind" value="${k}" ${p.kind === k ? 'checked' : ''}> ${v}</label>`).join('')}</section>
            <section><h2>What is it for?</h2><p>A line for the team and the outline. Players never see it.</p><textarea data-note aria-label="What is it for?">${esc(p.note ?? '')}</textarea></section>${thoughts(p)}<div class="row"><button data-phase="write">Keep writing</button><button class="primary" data-phase="check">Check it</button></div></article>`;
    },
    check: p => {
        const bad = sceneIssues(p), marked = p.blocks.flatMap(b => b.lines.filter(l => s.marks[l.id]).map(l => [b, l])), n = bad.length + marked.length;
        return `<article class="sheet ask"><h1>${!n ? 'Every line can be heard.' : n === 1 ? 'One thing is not settled yet.' : `${n} things are not settled yet.`}</h1>
            <p>${n ? 'They can wait until you have finished writing.' : 'Nothing here contradicts the rest of the story.'}</p><div class="row"><button data-phase="write">Keep writing</button>${n ? '' : '<button class="primary" data-library>Done</button>'}</div>
            <ul class="ways">${bad.map(i => `<li><p>${esc(i.text)}</p><small><button class="link" data-go="script" data-id="${i.id}" data-phase="${i.phase}">Go there</button></small></li>`).join('')}${marked.map(([b, l]) => `<li><p>“${esc(l.text)}”</p><small>Marked in the read-through. <button class="link" data-go="script" data-id="${b.id}" data-phase="write">Go there</button></small></li>`).join('')}</ul></article>`;
    },
    // What a writer may want to know in the middle of a line, only when they ask.
    aside() {
        const p = script(), cast = [...new Set(p.blocks.flatMap(b => [...b.lines.map(l => l.by), b.when.to]))].filter(id => story.subjects[id]);
        return `<div class="between"><h2>In this script</h2><button data-desk-close aria-label="Close">×</button></div>${cast.map(id => `<section><h3>${esc(name(id))}</h3><p>${esc(story.subjects[id].voice ?? story.subjects[id].note ?? '')}</p>${Object.values(story.lore).filter(l => l.about.includes(id)).map(l => `<details><summary>${esc(l.title)}${l.secret ? ' · secret' : ''}</summary><p>${esc(l.truth)}</p></details>`).join('')}</section>`).join('')}
            <section><h3>How to type it</h3><p>The Ferryman: Text.<br>(quietly) Text.<br>[2s] Text, after a pause.<br>or: Another version of the line above.</p></section>`;
    },
    mounted: () => colors(),
    typed(key, text) { const b = find(key); b.lines = fromText(story, text, b.lines, s.gone[key] ??= [], newLine); colors(); },
    words: () => wordCount(script().blocks.flatMap(b => b.lines.map(l => l.text)).join(' ')),
    click(el, d) {
        const scene = () => { const p = script(), id = newLine(); p.blocks.push({id, when: {...(p.blocks.at(-1)?.when ?? {event: 'talk', to: Object.keys(story.subjects)[0]})}, if: [], tells: [], lines: []}); s.key = id; };
        if ('new' in d) { s.passage = newDoc('passage', d.new); scene(); s.scroll = 0; toPhase('write'); }
        else if (d.open) { s.passage = d.open; s.scroll = 0; if (!script().blocks.some(b => b.id === s.key)) s.key = script().blocks[0]?.id; toPhase('write'); }
        else if ('scene' in d) { scene(); fresh(); draw(); active().scrollIntoView({block: 'center'}); }
        else if (d.untell) { const b = find(d.untell); b.tells = b.tells.filter(t => t.lore !== d.lore); fresh(); draw(`[data-tell="${b.id}"]`); }
        else if (d.unless) { const b = find(d.unless); b.if.splice(+d.n, 1); fresh(); draw(`[data-only="${b.id}"]`); }
        else return false;
        return true;
    },
    change(t, d) {
        if ('note' in d) { script().note = t.value; return true; }
        if (t.name === 'kind') { script().kind = t.value; return true; }
        const v = t.value, id = d.event ?? d.to ?? d.only ?? d.tell, b = id && find(id); if (!b) return false;
        const [a, of] = v.split(' ');
        if (d.event) b.when.event = v; else if (d.to) b.when.to = v;
        else if (d.only && v) b.if.push(of ? {fact: a, of} : {fact: a});
        else if (d.tell && v) b.tells.push({lore: of, how: a});
        draw(`[data-${d.event ? 'event' : d.to ? 'to' : d.only ? 'only' : 'tell'}="${id}"]`); return true;
    },
};
