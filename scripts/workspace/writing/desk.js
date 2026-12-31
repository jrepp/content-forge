// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The page someone writes on, for lore, scripts and subjects. Writing, connecting and checking never mix.
// The workspace (app.js) and the prototype in docs/writing-journey each supply s, story, draw, fresh, newDoc and newLine.
const PAGES = {}; // each kind adds its own
const page = () => s.phase ? PAGES[s.view] : null;
let locked = false; // someone who may read but not write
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
    document.body.dataset.page = s.phase ? desk.page : '';
    document.body.classList.toggle('middle', desk.middle);
    for (const x of document.querySelectorAll('.prose')) x.spellcheck = desk.spelling;
    $('#words')?.toggleAttribute('hidden', !desk.count);
    dim();
}
const PHASES = {write: 'Write', connect: 'Connect', check: 'Check'};
const wordCount = t => (t.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;
const surface = (key, text, label, empty) => `<div class="prose" data-key="${key}" contenteditable="${locked ? 'false' : 'plaintext-only'}" role="textbox" aria-multiline="true" aria-label="${esc(label)}" data-empty="${esc(empty)}">${esc(text)}</div>`;
const thoughts = doc => doc.thoughts?.length ? `<section><h2>Thoughts you kept</h2>${doc.thoughts.map((t, i) => `<label class="pick"><input type="checkbox" data-thought="${i}"> ${esc(t)}</label>`).join('')}</section>` : '';
// Where the writer is, or was last.
const active = () => $(`.prose[data-key="${s.key}"]`) ?? $('.prose');
const quiet = body => `<div class="quiet"><button data-library>‹ ${VIEWS[s.view]}</button><div class="phases" role="group" aria-label="Steps">${Object.entries(PHASES).map(([k, v]) => `<button data-phase="${k}" ${k === s.phase ? 'aria-current="step"' : ''}>${v}</button>`).join('')}</div><div class="tools">${PAGES[s.view].tools?.() ?? ''}${PAGES[s.view].aside ? '<button id="look" aria-expanded="false" aria-controls="aside">Look up</button>' : ''}<button id="aa" aria-expanded="false" aria-controls="desk" aria-label="Change how the page looks and behaves">Aa</button></div></div>${body}${PAGES[s.view].aside ? `<aside id="aside" class="desk-panel" aria-label="Look up" hidden>${PAGES[s.view].aside()}</aside>` : ''}${PAGES[s.view].panels?.() ?? ''}${settings()}
    ${s.phase === 'write' ? '<div class="foot"><span id="words" hidden></span></div><form class="park" id="park" hidden><label for="thought">Keep a thought for later</label><input id="thought" autocomplete="off"><small>Enter keeps it and takes you back. Esc drops it.</small></form>' : ''}`;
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
    const el = active(), at = el && caret(el);
    for (const x of document.querySelectorAll('.prose')) x.classList.toggle('away', desk.focus !== 'page' && x !== el);
    if (!el || desk.focus === 'page' || at === null) return;
    const text = el.textContent, [from, to] = unit(text, at, desk.focus);
    CSS.highlights.set('away', new Highlight(...[[0, from], [to, text.length]].filter(([a, b]) => b > a).map(([a, b]) => span(el, a, b))));
}
function centre() {
    const el = active(), at = el && caret(el); if (at == null || !desk.middle) return;
    const r = span(el, Math.max(0, at - 1), Math.max(at, 1)).getClientRects(), box = [...r].at(-1); if (!box) return;
    scrollBy({top: (el.textContent[at - 1] === '\n' ? box.bottom : box.top) - innerHeight * 0.45, behavior: 'instant'});
}
const mod = e => e.metaKey || e.ctrlKey;
const typing = on => document.body.classList.toggle('typing', on);
function mount() {
    document.body.classList.toggle('writing', !!s.phase);
    typing(false); setDesk();
    if (locked) for (const x of $('#main').querySelectorAll('.ask :is(input,select,textarea,.chip)')) x.disabled = true;
    if (s.phase !== 'write') return;
    const doc = page().doc(), title = $('#title'), words = () => { $('#words').textContent = `${page().words()} words`; };
    words(); page().mounted?.();
    title.addEventListener('input', () => { doc.title = title.value; fresh(); typing(true); });
    title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if ($('.prose')) place($('.prose'), 0); } });
    for (const text of document.querySelectorAll('.prose')) {
        text.addEventListener('focus', () => { s.key = text.dataset.key; });
        text.addEventListener('blur', () => typing(false));
        text.addEventListener('input', () => { page().typed(text.dataset.key, textOf(text), text); fresh(); words(); typing(true); dim(); centre(); });
        text.addEventListener('beforeinput', e => {
            if (!desk.quotes || e.inputType !== 'insertText' || e.isComposing || !['"', "'"].includes(e.data)) return;
            const at = caret(text), open = !at || /[\s(\[\u2014\u201c\u2018]/.test(text.textContent[at - 1]);
            e.preventDefault(); document.execCommand('insertText', false, e.data === '"' ? open ? '\u201c' : '\u201d' : open ? '\u2018' : '\u2019'); // keeps undo
        });
        // Several texts on one page behave as one: the arrows go on into the next.
        text.addEventListener('keydown', e => {
            if (!['ArrowDown', 'ArrowUp'].includes(e.key) || e.shiftKey || e.altKey || e.metaKey) return;
            const all = [...document.querySelectorAll('.prose')], down = e.key === 'ArrowDown', next = all[all.indexOf(text) + (down ? 1 : -1)], at = caret(text), box = text.getBoundingClientRect();
            const now = [...span(text, Math.max(0, at - 1), at).getClientRects()].at(-1), edge = !now || (down ? box.bottom - now.bottom : now.top - box.top) < now.height;
            if (!next || !edge) return;
            e.preventDefault(); place(next, down ? 0 : textOf(next).length); active().scrollIntoView({block: 'nearest'});
        });
    }
    title.readOnly = locked;
    if (!doc.title) title.focus(); else back();
}
const back = () => { const el = active(); if (el) place(el, s.caret[el.dataset.key] ?? textOf(el).length); };
function place(el, at) { s.key = el.dataset.key; el.focus({preventScroll: true}); const r = span(el, at, at); getSelection().setBaseAndExtent(r.startContainer, r.startOffset, r.startContainer, r.startOffset); s.caret[s.key] = at; dim(); centre(); }
// The browser reports a moved caret a moment later. Leaving the page must not lose that moment.
function keepPlace() { const el = active(), at = el && document.activeElement === el ? caret(el) : null; if (at !== null) s.caret[s.key] = at; }
function toPhase(phase) { keepPlace(); s.phase = phase; draw(); scrollTo(0, 0); if (phase !== 'write') $('#main').focus({preventScroll: true}); else if (s.scroll) scrollTo(0, s.scroll); }
const PANELS = {aa: 'desk', look: 'aside'};
function panel(which, open) {
    for (const [button, id] of Object.entries(PANELS)) if ($('#' + id)) { const on = open && button === which; $('#' + id).hidden = !on; $('#' + button).setAttribute('aria-expanded', on); }
    if (open) ($(`#${PANELS[which]} input:checked`) ?? $(`#${PANELS[which]} button`)).focus(); else if (active()) back(); else $('#' + which).focus();
}
function park(open) {
    if (open) keepPlace();
    $('#park').hidden = !open;
    if (open) { $('#thought').value = ''; $('#thought').focus(); } else back();
}
document.addEventListener('selectionchange', () => { if (document.activeElement?.classList.contains('prose')) { keepPlace(); dim(); } });
addEventListener('scroll', () => { if (s.phase === 'write') s.scroll = scrollY; }, {passive: true});
addEventListener('pointermove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) typing(false); });
addEventListener('keydown', e => {
    if (!s.phase) return;
    const open = Object.keys(PANELS).find(b => $('#' + PANELS[b]) && !$('#' + PANELS[b]).hidden);
    if (e.key === 'Escape') { if (open) panel(open, false); else if ($('#park') && !$('#park').hidden) park(false); else typing(false); }
    else if (mod(e) && e.key === 'Enter') { e.preventDefault(); toPhase({write: 'connect', connect: 'check', check: 'write'}[s.phase]); }
    else if (mod(e) && e.key.toLowerCase() === 'j' && s.phase === 'write' && !locked) { e.preventDefault(); park(true); }
});
document.addEventListener('submit', e => {
    if (e.target.id !== 'park') return;
    e.preventDefault(); const v = $('#thought').value.trim();
    if (v) { (page().doc().thoughts ??= []).push(v); fresh(); }
    park(false); $('#say').textContent = v ? 'Kept for later' : '';
});
// Both return whether the page dealt with it.
function deskClick(el, d) {
    if ('library' in d) { s.phase = null; draw(); scrollTo(0, 0); }
    else if (d.phase && !d.go) toPhase(d.phase);
    else if (PANELS[el.id]) panel(el.id, $('#' + PANELS[el.id]).hidden);
    else if ('deskClose' in d) panel(Object.keys(PANELS).find(b => PANELS[b] === el.closest('.desk-panel').id), false);
    else if ('deskReset' in d) { desk = {...DEFAULTS}; keepDesk(); $('#desk').outerHTML = settings(); setDesk(); $('#desk').hidden = false; $('#desk input:checked').focus(); }
    else if ('full' in d) document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
    else return PAGES[s.view]?.click(el, d) ?? false;
    return true;
}
function deskChange(t) {
    const d = t.dataset;
    if (d.desk) return true; // applied while it moves, below
    if (d.thought) { page().doc().thoughts.splice(+d.thought, 1); draw(); }
    else if (!page()?.change(t, d)) return false;
    fresh(); return true;
}
document.addEventListener('input', e => {
    const t = e.target, key = t.dataset?.desk; if (!key) return;
    desk[key] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value;
    if (t.type === 'range') t.previousElementSibling.textContent = t.value + t.dataset.unit;
    if (key === 'face') $('.own').hidden = desk.face !== 'own';
    keepDesk(); setDesk();
});
