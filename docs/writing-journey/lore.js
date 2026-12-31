// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Writing lore, in three moments that never mix: write it, connect it, check it.
const FACES = {serif: 'ui-serif, "New York", "Iowan Old Style", Charter, Georgia, serif', sans: 'var(--cf-font-sans)', mono: 'var(--cf-font-mono)'};
const DEFAULTS = {face: 'serif', own: '', size: 20, width: 65, space: 1.7, page: 'night', focus: 'page', middle: false, quotes: true, count: false, spelling: false};
// The writer's own, so it belongs to the person and not to the story.
let desk = {...DEFAULTS};
try { desk = {...DEFAULTS, ...JSON.parse(localStorage.getItem('forge-writing-desk'))}; } catch { /* the defaults do */ }
function keepDesk() { try { localStorage.setItem('forge-writing-desk', JSON.stringify(desk)); } catch { /* lasts for this visit */ } }
function setDesk() {
    const own = desk.own.replace(/["\\;]/g, '').trim(), st = document.body.style;
    st.setProperty('--page-face', desk.face === 'own' && own ? `"${own}", ${FACES.serif}` : FACES[desk.face] ?? FACES.serif);
    st.setProperty('--page-size', desk.size + 'px');
    st.setProperty('--page-title', desk.size * 1.5 + 'px');
    st.setProperty('--page-small', Math.max(14, desk.size * 0.85) + 'px');
    st.setProperty('--page-width', desk.width * 0.84 + 'ch'); // a digit is wider than the average letter
    st.setProperty('--page-space', desk.space);
    document.body.dataset.page = s.view === 'lore' && s.phase ? desk.page : '';
    document.body.classList.toggle('middle', desk.middle);
    const text = $('#text');
    if (text) text.spellcheck = desk.spelling;
    $('#words')?.toggleAttribute('hidden', !desk.count);
    dim();
}
const GROUPS = {player: 'Each player finds out', world: 'Everyone finds out at once', never: 'For the team only'};
const PHASES = {write: 'Write', connect: 'Connect', check: 'Check'};
const lore = () => story.lore[s.lore];
const wordCount = t => (t.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;
// Names the text already mentions, so that nobody has to stop and link them.
const named = l => Object.keys(story.subjects).filter(id => `${l.title}\n${l.truth}`.toLowerCase().includes(story.subjects[id].name.toLowerCase().replace(/^the /, '')));

function library() {
    const all = check(story);
    return `<div class="library"><div class="between"><h1>Lore</h1><button class="primary" data-new>Write something new</button></div>
        ${Object.entries(GROUPS).map(([k, label]) => `<h2>${label}</h2>${Object.entries(story.lore).filter(([, l]) => l.found === k).map(([id, l]) => `<button class="entry" data-open="${id}">
            <b>${esc(l.title || 'Untitled')}</b>${l.secret ? ' <span class="chip secret">secret</span>' : ''}<span>${esc(l.truth.split('\n')[0] || 'Nothing written yet.')}</span>
            ${all.some(i => i.view === 'lore' && i.id === id) ? '<small>Players cannot find this out yet.</small>' : ''}</button>`).join('') || '<p>Nothing here.</p>'}`).join('')}</div>`;
}
const quiet = body => `<div class="quiet"><button data-library>‹ Lore</button><div class="phases" role="group" aria-label="Steps">${Object.entries(PHASES).map(([k, v]) => `<button data-phase="${k}" ${k === s.phase ? 'aria-current="step"' : ''}>${v}</button>`).join('')}</div><button id="aa" aria-expanded="false" aria-controls="desk" aria-label="Change how the page looks and behaves">Aa</button></div>${body}${settings()}`;
const phases = {
    write: l => `<article class="sheet"><input id="title" class="title" value="${esc(l.title)}" placeholder="Title" aria-label="Title" autocomplete="off">
        <div id="text" class="prose" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="What is true" data-empty="What is true?">${esc(l.truth)}</div></article>
        <div class="foot"><span id="words" hidden></span><span id="note"></span></div>
        <form class="park" id="park" hidden><label for="thought">Keep a thought for later</label><input id="thought" autocomplete="off"><small>Enter keeps it and takes you back. Esc drops it.</small></form>`,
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
            ${l.thoughts?.length ? `<section><h2>Thoughts you kept</h2>${l.thoughts.map((t, i) => `<label class="pick"><input type="checkbox" data-thought="${i}"> ${esc(t)}</label>`).join('')}</section>` : ''}
            <div class="row"><button data-phase="write">Keep writing</button><button class="primary" data-phase="check">Check it</button></div></article>`;
    },
    check: l => {
        const bad = check(story).some(i => i.view === 'lore' && i.id === s.lore), ways = Object.entries({hints: 'Hinted at', reveals: 'Revealed', denies: 'Denied'})
            .flatMap(([how, label]) => told(s.lore, how).map(b => `<li><small>${label} in <button class="link" data-go="${b.view}" data-id="${b.id}">${esc(b.title)}</button></small><p>${esc(b.lines.at(-1)?.text ?? b.item.text.filter(Boolean).at(-1))}</p></li>`));
        const at = told(s.lore, 'reveals')[0]?.id ?? tellers(story).find(b => b.view === 'script' && b.if.some(c => c.fact === 'suspects' && c.of === s.lore))?.id ?? (s.lore === 'c2wp' ? 'f3' : '');
        return `<article class="sheet ask"><h1>${l.found === 'never' ? 'This stays with the team.' : bad ? 'Players cannot find this out yet.' : 'Players can find this out.'}</h1>
            <p>${l.found === 'never' ? (ways.length ? 'But a text touches on it:' : 'Nothing tells them.') : bad ? (told(s.lore, 'reveals').length ? 'Something reveals it, but that can never happen.' : 'No text reveals it.') : 'Someone who tries everything will get there.'}</p>
            <div class="row"><button data-phase="write">Keep writing</button>${bad ? `<button class="primary" data-go="script" data-id="${at}">Find a place for it</button>` : '<button class="primary" data-library>Done</button>'}</div>
            ${ways.length ? `<section><h2>Where it comes up</h2><ul class="ways">${ways.join('')}</ul></section>` : ''}</article>`;
    },
};
function settings() {
    const radios = (key, label, options) => `<fieldset><legend>${label}</legend><div class="chips">${Object.entries(options).map(([v, t]) => `<label class="opt opt-${key}-${v}"><input type="radio" name="desk-${key}" data-desk="${key}" value="${v}" ${desk[key] === v ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>`;
    const range = (key, label, min, max, step, unit) => `<label class="slide"><span>${label}</span><output>${desk[key]}${unit}</output><input type="range" data-desk="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${desk[key]}"></label>`;
    const flag = (key, label) => `<label class="pick"><input type="checkbox" data-desk="${key}" ${desk[key] ? 'checked' : ''}> ${label}</label>`;
    return `<aside id="desk" class="desk-panel" aria-label="Your page" hidden><div class="between"><h2>Your page</h2><button data-desk-close aria-label="Close">×</button></div>
        ${radios('page', 'Page', {night: 'Night', dusk: 'Dusk', paper: 'Paper'})}
        ${radios('face', 'Typeface', {serif: 'Serif', sans: 'Sans', mono: 'Typewriter', own: 'My own'})}
        <label class="own" ${desk.face === 'own' ? '' : 'hidden'}>Name of a font on this computer<input data-desk="own" value="${esc(desk.own)}" placeholder="Atkinson Hyperlegible" autocomplete="off"></label>
        ${range('size', 'Text size', 16, 32, 1, ' px')}${range('space', 'Line spacing', 1.3, 2.2, 0.1, '')}${range('width', 'Line length', 40, 90, 5, ' characters')}
        ${radios('focus', 'Keep bright', {page: 'Everything', paragraph: 'This paragraph', sentence: 'This sentence'})}
        ${flag('middle', 'Keep my line in the middle')}${flag('quotes', 'Curl quotes as I type')}${flag('count', 'Show word count')}${flag('spelling', 'Mark spelling while I write')}
        <div class="row"><button data-full>Full screen</button><button data-desk-reset>Reset my page</button></div>
        <p>Yours on this computer, in every story. <kbd>⌘ ↵</kbd> goes on, <kbd>⌘ J</kbd> keeps a thought. On Windows, <kbd>Ctrl</kbd>.</p></aside>`;
}

// ---- The page while someone writes. Nothing here redraws it, so the caret, undo and scroll position are the browser's own.
const textOf = el => el.textContent.replace(/\n$/, '');
function caret(el) {
    const sel = getSelection(); if (!sel.rangeCount || !el.contains(sel.focusNode)) return null;
    const r = document.createRange(); r.selectNodeContents(el); r.setEnd(sel.focusNode, sel.focusOffset); return r.toString().length;
}
function span(el, from, to) {
    const r = document.createRange(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    r.selectNodeContents(el); r.collapse(false);
    let at = 0, begun = false;
    for (let n; (n = walk.nextNode());) {
        const end = at + n.length;
        if (!begun && from <= end) { r.setStart(n, from - at); begun = true; }
        if (begun && to <= end) { r.setEnd(n, to - at); break; }
        at = end;
    }
    return r;
}
function unit(text, at, kind) {
    let from = text.lastIndexOf('\n', at - 1) + 1, to = text.indexOf('\n', at); if (to < 0) to = text.length;
    if (kind === 'sentence') for (const x of new Intl.Segmenter(undefined, {granularity: 'sentence'}).segment(text.slice(from, to))) {
        const a = from + x.index, b = a + x.segment.length;
        if (at >= a && (at < b || b === to)) return [a, b];
    }
    return [from, to];
}
function dim() {
    if (!globalThis.CSS?.highlights) return; // an older browser keeps the whole page bright
    CSS.highlights.delete('away');
    const el = $('#text'), at = el && caret(el);
    if (!el || desk.focus === 'page' || at === null) return;
    const text = el.textContent, [from, to] = unit(text, at, desk.focus);
    CSS.highlights.set('away', new Highlight(...[[0, from], [to, text.length]].filter(([a, b]) => b > a).map(([a, b]) => span(el, a, b))));
}
function centre() {
    const el = $('#text'), at = el && caret(el); if (at == null || !desk.middle) return;
    const r = span(el, Math.max(0, at - 1), Math.max(at, 1)).getClientRects(), box = [...r].at(-1); if (!box) return;
    scrollBy({top: (el.textContent[at - 1] === '\n' ? box.bottom : box.top) - innerHeight * 0.45, behavior: 'instant'});
}
const mod = e => e.metaKey || e.ctrlKey;
const typing = on => document.body.classList.toggle('typing', on);
function mountLore() {
    document.body.classList.toggle('writing', s.view === 'lore' && !!s.phase);
    typing(false); setDesk();
    const text = $('#text'); if (!text) return;
    const l = lore(), title = $('#title'), words = () => { $('#words').textContent = `${wordCount(l.truth)} words`; };
    words();
    text.addEventListener('input', () => { l.truth = textOf(text); fresh(); words(); typing(true); dim(); centre(); });
    title.addEventListener('input', () => { l.title = title.value; fresh(); typing(true); });
    title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); place(text, 0); } });
    text.addEventListener('beforeinput', e => {
        if (!desk.quotes || e.inputType !== 'insertText' || e.isComposing || !['"', "'"].includes(e.data)) return;
        const at = caret(text), open = !at || /[\s(\[\u2014\u201c\u2018]/.test(text.textContent[at - 1]);
        e.preventDefault(); document.execCommand('insertText', false, e.data === '"' ? open ? '\u201c' : '\u201d' : open ? '\u2018' : '\u2019'); // keeps undo
    });
    text.addEventListener('blur', () => { typing(false); });
    if (!l.title) title.focus(); else place(text, s.caret[s.lore] ?? text.textContent.length);
}
function place(el, at) { el.focus({preventScroll: true}); const r = span(el, at, at); getSelection().setBaseAndExtent(r.startContainer, r.startOffset, r.startContainer, r.startOffset); s.caret[s.lore] = at; dim(); centre(); }
// The browser reports a moved caret a moment later. Leaving the page must not lose that moment.
function keepPlace() { const el = $('#text'), at = el && document.activeElement === el ? caret(el) : null; if (at !== null) s.caret[s.lore] = at; }
function toPhase(phase) { keepPlace(); s.phase = phase; draw(); scrollTo(0, 0); if (phase !== 'write') $('#main').focus({preventScroll: true}); else if (s.scroll) scrollTo(0, s.scroll); }
function panel(open) {
    $('#desk').hidden = !open; $('#aa').setAttribute('aria-expanded', open);
    if (open) $('#desk input:checked').focus(); else if ($('#text')) place($('#text'), s.caret[s.lore] ?? 0); else $('#aa').focus();
}
function park(open) {
    if (open) keepPlace();
    $('#park').hidden = !open;
    if (open) { $('#thought').value = ''; $('#thought').focus(); } else place($('#text'), s.caret[s.lore] ?? 0);
}
document.addEventListener('selectionchange', () => {
    const el = $('#text'), at = el && document.activeElement === el ? caret(el) : null;
    if (at !== null) { s.caret[s.lore] = at; dim(); }
});
addEventListener('scroll', () => { if (s.phase === 'write') s.scroll = scrollY; }, {passive: true});
addEventListener('pointermove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) typing(false); });
addEventListener('keydown', e => {
    if (s.view !== 'lore' || !s.phase) return;
    if (e.key === 'Escape') { if (!$('#desk').hidden) panel(false); else if ($('#park') && !$('#park').hidden) park(false); else typing(false); }
    else if (mod(e) && e.key === 'Enter') { e.preventDefault(); toPhase({write: 'connect', connect: 'check', check: 'write'}[s.phase]); }
    else if (mod(e) && e.key.toLowerCase() === 'j' && s.phase === 'write') { e.preventDefault(); park(true); }
});
document.addEventListener('submit', e => {
    if (e.target.id !== 'park') return;
    e.preventDefault(); const v = $('#thought').value.trim();
    if (v) (lore().thoughts ??= []).push(v);
    park(false); $('#say').textContent = v ? 'Kept for later' : '';
});
// Returns whether the click was one of the lore pages'.
function loreClick(el, d) {
    if ('new' in d) { const id = 'new' + ++s.lines; story.lore[id] = {title: '', truth: '', secret: false, found: 'player', about: [], known_by: []}; s.lore = id; s.scroll = 0; toPhase('write'); }
    else if (d.open) { s.lore = d.open; s.scroll = 0; toPhase('write'); }
    else if ('library' in d) { s.phase = null; draw(); scrollTo(0, 0); }
    else if (d.phase) toPhase(d.phase);
    else if (el.id === 'aa') panel($('#desk').hidden);
    else if ('deskClose' in d) panel(false);
    else if ('deskReset' in d) { desk = {...DEFAULTS}; keepDesk(); $('#desk').outerHTML = settings(); setDesk(); $('#desk').hidden = false; $('#desk input:checked').focus(); }
    else if ('full' in d) document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
    else if (d.toggle) { const list = lore()[d.toggle], i = list.indexOf(d.id); i < 0 ? list.push(d.id) : list.splice(i, 1); fresh(); el.setAttribute('aria-pressed', i < 0); }
    else return false;
    return true;
}
function loreChange(t) {
    const d = t.dataset, l = lore();
    if (d.desk) return true; // applied while it moves, below
    if (t.name === 'found') l.found = t.value;
    else if ('secret' in d) l.secret = t.checked;
    else if ('about' in d) { if (t.value) l.about.push(t.value); draw('[data-about]'); }
    else if (d.thought) { l.thoughts.splice(+d.thought, 1); draw(); }
    else return false;
    fresh(); return true;
}
document.addEventListener('input', e => {
    const t = e.target, key = t.dataset?.desk; if (!key) return;
    desk[key] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value;
    if (t.type === 'range') t.previousElementSibling.textContent = t.value + t.dataset.unit;
    if (key === 'face') $('.own').hidden = desk.face !== 'own';
    keepDesk(); setDesk();
});
