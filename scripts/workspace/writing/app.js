// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The writing pages on real documents: opening a pack, saving, what somebody else saved, and history.
const $ = q => document.querySelector(q);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const VIEWS = {script: 'Scripts', lore: 'Lore', subject: 'People and places'};
const KIND = {script: 'passage', lore: 'lore', subject: 'subject'}, VIEW = {passage: 'script', lore: 'lore', subject: 'subject'};
// Every save stays in the history, so a pause has to be a real one. Until then this browser keeps the text.
const IDLE = 10000, SOON = 500, RETRY = 5000;
let s = {view: 'script', phase: null, caret: {}, key: '', gone: {}, marks: {}, scroll: 0};
let story, outlines = {}, person, packs = [], pack, taken = null;
const name = id => story.subjects[id]?.name ?? id;
const find = id => story.passages.flatMap(p => p.blocks).find(b => b.id === id);
const told = (lore, how) => tellers(story).filter(b => b.tells.some(t => t.lore === lore && t.how === how));
const condition = c => c.fact === 'night' ? FACTS.night : `${FACTS[c.fact]} <b>${esc(c.fact === 'carries' ? name(c.of) : `“${story.lore[c.of]?.title ?? c.of}”`)}</b>`;
const say = text => { $('#say').textContent = text; };
// An ID is for good, and agents see it. So it says nothing about the text, and the page can give it out while someone types.
const newLine = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('');

async function call(path, body) {
    let res;
    try { res = await fetch(path, body && {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)}); }
    catch { throw Object.assign(new Error('The workspace cannot be reached'), {offline: true}); }
    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(result.error || 'The workspace did not answer'), {status: res.status, offline: res.status >= 500});
    return result;
}
const run = async (command, id, params) => (await call('/api/domain/act', {command, selection: [id], params})).result;
const look = async (id, revision) => (await call('/api/domain/inspect?' + new URLSearchParams({ref: id + (revision ? '@' + revision : '')}))).summary;

// ---- Each document, what of it was saved, and what was not
const records = new Map();
const idOf = (kind, doc) => `${kind}:${pack}/${doc}`;
const current = () => s.phase ? records.get(idOf(KIND[s.view], s[s.view === 'script' ? 'passage' : s.view])) : null;
const track = (kind, doc, head = null) => { const r = {id: idOf(kind, doc), kind, name: doc, pack, head}; records.set(r.id, r); r.saved = head ? JSON.stringify(contentOf(r)) : null; return r; };
const holder = r => r.kind === 'lore' ? story.lore : r.kind === 'subject' ? story.subjects : outlines;
function contentOf(r) {
    if (r.kind !== 'passage') return structuredClone(holder(r)[r.name]);
    const {id, ...content} = structuredClone(story.passages.find(p => p.id === r.name)); return content;
}
function putContent(r, content) {
    if (r.kind !== 'passage') { if (content) holder(r)[r.name] = content; else delete holder(r)[r.name]; return; }
    const i = story.passages.findIndex(p => p.id === r.name);
    if (!content) { if (i >= 0) story.passages.splice(i, 1); } else if (i < 0) story.passages.push({id: r.name, ...content}); else story.passages[i] = {id: r.name, ...content};
}
const exists = r => r.pack === pack && (r.kind === 'passage' ? story.passages.some(p => p.id === r.name) : Object.hasOwn(holder(r), r.name));
const changed = r => exists(r) && JSON.stringify(contentOf(r)) !== r.saved && (r.head !== null || r.touched);
// Until the server has it, the text is also kept in this browser, with the request that was under way.
const draftKey = r => `forge-draft/${person.id}/${r.id}`;
function keepDraft(r) {
    try {
        if (changed(r) || r.pending) localStorage.setItem(draftKey(r), JSON.stringify({head: r.head, content: contentOf(r), pending: r.pending, story: r.story}));
        else localStorage.removeItem(draftKey(r));
    } catch { r.error ??= 'This browser cannot keep a copy. Stay on the page until it is saved'; }
}
function touch(r) {
    if (!r || locked) return;
    r.touched = true; r.error = null; keepDraft(r); showState();
    clearTimeout(r.timer); r.timer = setTimeout(() => save(r), r.kind === 'story' ? SOON : IDLE);
}
const fresh = () => touch(current());
function save(r) {
    clearTimeout(r.timer);
    if (r.busy) return r.busy;
    if (r.clash || locked || !(r.pending || changed(r))) return Promise.resolve();
    return r.busy = send(r).finally(() => { r.busy = null; keepDraft(r); showState(); if (r.again) { r.again = false; r.timer = setTimeout(() => save(r), r.error ? RETRY : IDLE); } });
}
async function send(r) {
    if (!r.pending) {
        const content = contentOf(r);
        if (r.kind === 'subject' && !content.name.trim()) { r.error = 'It needs a name before it can be saved'; return; }
        r.pending = {content, expectedRevision: r.head ?? '', requestId: crypto.randomUUID()};
        keepDraft(r);
    }
    showState();
    const sent = r.pending;
    try {
        const result = await run('document.save', r.id, sent);
        r.pending = null; r.error = null;
        if (result.status === 'conflict') { r.clash = result.head; r.aside = JSON.stringify(sent.content); await showClash(r); return; }
        r.head = result.revision; r.saved = JSON.stringify(sent.content);
        if (r.story && outlines[r.story]) { const list = outlines[r.story].passages; if (!list.includes(r.name)) list.push(r.name); touch(records.get(idOf('story', r.story))); r.story = null; }
        r.again = changed(r);
        if (!s.phase) draw();
    } catch (error) {
        // Asking again with the same request can never save twice.
        if (error.offline) { r.error = 'Not saved yet. Trying again'; r.again = true; }
        else if ([401, 403].includes(error.status)) r.error = 'Not saved. Sign in again; your text is kept in this browser';
        else { r.pending = null; r.error = 'Not saved. ' + error.message; }
    }
}
const flush = () => Promise.all([...records.values()].map(save));
function showState() {
    const all = [...records.values()].filter(r => r.pack === pack), wrong = all.find(r => r.error), r = current();
    const text = locked ? 'You can read, not change' : wrong ? wrong.error : all.some(x => x.clash) ? 'Saved twice. Choose one' : all.some(x => x.busy) ? 'Saving…' : all.some(changed) ? 'Not saved yet' : r?.head || !s.phase ? 'Saved' : '';
    for (const x of document.querySelectorAll('.state')) { x.textContent = text; x.classList.toggle('wrong', !!wrong); }
    document.body.classList.toggle('trouble', !!wrong);
}

// ---- Two people saved the same thing. Both are kept, and one of them is what everybody sees.
const plain = (r, c) => !c ? 'It was taken out of the story.' : r.kind === 'passage' ? [c.title, ...c.blocks.map(b => toText(story, b))].join('\n\n')
    : r.kind === 'story' ? [c.title, ...c.passages.map(id => story.passages.find(p => p.id === id)?.title ?? id)].join('\n') : [c.title ?? c.name, c.truth ?? c.voice, c.note].filter(Boolean).join('\n\n');
async function showClash(r) {
    try { r.theirs = await look(r.id); } catch { r.theirs = null; }
    const box = $('#clash');
    box.innerHTML = `<h2>${esc(r.theirs?.author ?? 'Someone')} saved this while you were writing</h2><p>Both texts are kept. Which one should everybody see?</p>
        <details><summary>Read theirs</summary><pre>${esc(r.theirs ? plain(r, r.theirs.content) : 'It cannot be opened right now.')}</pre></details>
        <div class="row"><button class="primary" data-clash="mine">Use mine</button><button data-clash="theirs">Use theirs</button></div>`;
    box.dataset.id = r.id; box.hidden = false;
}
async function settle(choice) {
    const box = $('#clash'), r = records.get(box.dataset.id);
    if (choice === 'theirs' && !r.theirs) { await showClash(r); if (!r.theirs) return; }
    // What was typed since is not on the server yet. It is set aside there too before it leaves the page.
    if (choice === 'theirs' && exists(r) && JSON.stringify(contentOf(r)) !== r.aside) await run('document.save', r.id, {content: contentOf(r), expectedRevision: r.head ?? '', requestId: crypto.randomUUID()});
    // The server may have moved on again. Then this save meets the next conflict, and asks again.
    r.head = r.theirs?.head ?? r.clash; r.clash = null; box.hidden = true;
    if (choice === 'mine') { r.saved = null; r.touched = true; await save(r); }
    else {
        putContent(r, r.theirs.content); r.saved = r.theirs.content ? JSON.stringify(contentOf(r)) : null; r.touched = false; keepDraft(r);
        if (!r.theirs.content) s.phase = null;
        draw();
    }
    const next = [...records.values()].find(x => x.clash); if (next) showClash(next);
    showState();
}

// ---- History
PANELS.earlier = 'past';
const tools = () => `<span class="state" role="status"></span><button id="earlier" aria-expanded="false" aria-controls="past">History</button>`;
const panels = () => `<aside id="past" class="desk-panel" aria-label="History" hidden><div class="between"><h2>History</h2><button data-desk-close aria-label="Close">×</button></div><div id="revisions"><p>Opening…</p></div></aside>`;
for (const p of Object.values(PAGES)) Object.assign(p, {tools, panels});
const when = t => new Date(t).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'});
async function history_() {
    const r = current(), box = $('#revisions');
    await save(r);
    if (!r.head) { box.innerHTML = '<p>Nothing has been saved yet.</p>'; return; }
    try {
        const {history, head} = await look(r.id);
        if (current() !== r) return;
        $('#revisions').innerHTML = history.map(h => `<section><h3>${when(h.createdAt)}</h3><p>${esc(h.author)}${h.revision === head ? ' · what everybody sees' : h.conflict ? ' · set aside, because someone else saved first' : h.removed ? ' · taken out' : ''}</p>${h.removed || h.revision === head ? '' : `<button data-see="${h.revision}">Read it</button>`}</section>`).join('')
            + (locked ? '' : '<section><button data-remove>Take this out of the story</button></section>');
    } catch (error) { $('#revisions').innerHTML = `<p>${esc(error.message)}</p>`; }
}
async function see(revision, el) {
    const r = current(), {content} = await look(r.id, revision);
    r.seen = content;
    el.outerHTML = `<pre>${esc(plain(r, content))}</pre>${locked ? '' : '<button data-bring>Bring this back</button>'}`;
}
async function remove(el) {
    if (!('sure' in el.dataset)) { el.dataset.sure = ''; el.textContent = 'Take it out? Its history stays'; return; }
    const r = current(); await save(r);
    const {content} = await look(r.id), done = await run('document.remove', r.id, {expectedRevision: r.head, requestId: crypto.randomUUID()});
    if (done.status === 'conflict') { r.clash = done.head; await showClash(r); return; }
    r.head = done.revision; r.saved = null; r.touched = false; keepDraft(r); putContent(r, null);
    for (const [id, o] of Object.entries(outlines)) if (r.kind === 'passage' && o.passages.includes(r.name)) { o.passages = o.passages.filter(p => p !== r.name); touch(records.get(idOf('story', id))); }
    taken = {r, content}; s.phase = null; draw();
}

// ---- The outline
const newDoc = (kind, into) => {
    const id = newLine();
    if (kind === 'lore') story.lore[id] = {title: '', truth: '', secret: false, found: 'player', about: [], known_by: []};
    else if (kind === 'story') outlines[id] = {title: '', passages: []};
    else story.passages.push({id, kind: 'script', title: '', note: '', blocks: []});
    const r = track(kind, id); if (kind === 'passage') r.story = into || Object.keys(outlines)[0]; return id;
};
PAGES.script.library = () => {
    const entry = (p, tools = '') => `<li><button class="entry" data-open="${p.id}"><b>${esc(p.title || 'Untitled')}</b><span>${esc(p.note || p.blocks[0]?.lines[0]?.text || 'Nothing written yet.')}</span>${sceneIssues(p).length ? '<small>Something is not settled yet.</small>' : ''}</button>${locked ? '' : tools}</li>`;
    const listed = new Set(Object.values(outlines).flatMap(o => o.passages)), loose = story.passages.filter(p => !listed.has(p.id)), able = Object.keys(story.subjects).length > 0;
    return `<div class="library"><div class="between"><h1>Scripts</h1>${locked ? '' : `<div class="row"><button data-new-story>Start a story</button>${able ? '<button class="primary" data-new>Write something new</button>' : ''}</div>`}</div>
        ${able || locked ? '' : '<div class="banner"><p>A scene begins with someone, or something, that a player meets. Add one first.</p><button class="primary" data-go="subject">Add people and places</button></div>'}
        ${Object.entries(outlines).map(([id, o]) => `<section class="shelf"><input class="story-title" data-story="${id}" value="${esc(o.title)}" placeholder="Name this story" aria-label="Name of the story" maxlength="200" ${locked ? 'readonly' : ''} autocomplete="off">
            <ol>${o.passages.map((pid, i) => { const p = story.passages.find(x => x.id === pid), at = `data-in="${id}" data-n="${i}"`; return p ? entry(p, `<span class="moves"><button ${at} data-move="-1" aria-label="Move ${esc(p.title)} up" ${i ? '' : 'disabled'}>↑</button><button ${at} data-move="1" aria-label="Move ${esc(p.title)} down" ${i < o.passages.length - 1 ? '' : 'disabled'}>↓</button><button ${at} data-move="0" aria-label="Take ${esc(p.title)} out of this story">×</button></span>`) : ''; }).join('') || '<li><p>Nothing in it yet.</p></li>'}</ol></section>`).join('')}
        ${loose.length ? `<section class="shelf"><h2>Not in a story</h2><ol>${loose.map(p => entry(p, Object.keys(outlines).length ? `<select data-domain="story" data-place="${p.id}" aria-label="Put ${esc(p.title)} in a story"><option value="">Put it in…</option>${Object.entries(outlines).map(([id, o]) => `<option value="${id}">${esc(o.title || 'Untitled')}</option>`).join('')}</select>` : '')).join('')}</ol></section>` : ''}
        ${story.passages.length || Object.keys(outlines).length || !able ? '' : '<p>Nothing written yet.</p>'}</div>`;
};

// ---- Opening
const unsaved = r => r.pack === pack && (r.busy || r.clash || r.pending || changed(r));
async function open(id, keep) {
    // Saving a new script adds it to its outline, which then has to be saved as well.
    for (let i = 0; story && i < 3 && [...records.values()].some(unsaved); i++) await flush();
    if (story && !keep && [...records.values()].some(unsaved)) throw new Error('Something here is not saved yet, so this pack stays open');
    const {items} = await call('/api/domain/query?' + new URLSearchParams({domain: 'documents', pack: id, content: 1}));
    // Something typed or not yet saved while this was loading must not be overwritten.
    if (keep && (s.phase || [...records.values()].some(r => r.error || unsaved(r)) || document.activeElement?.matches('input,textarea,select'))) return;
    if (id !== pack) taken = null;
    pack = id; records.clear();
    outlines = Object.fromEntries(items.filter(d => d.kind === 'story').map(d => [d.name, d.content]));
    story = assemble(id, items);
    for (const d of items) track(d.kind, d.name, d.revision);
    if (!keep) $('#clash').hidden = true;
    restore();
}
function restore() {
    let n = 0; const prefix = `forge-draft/${person.id}/`;
    for (const key of locked ? [] : Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
        const m = key.slice(prefix.length).match(/^(\w+):([^/]+)\/(.+)$/); if (!m || m[2] !== pack) continue;
        let draft; try { draft = JSON.parse(localStorage.getItem(key)); } catch { continue; }
        const r = records.get(idOf(m[1], m[3])) ?? {id: idOf(m[1], m[3]), kind: m[1], name: m[3], pack, saved: null};
        records.set(r.id, r); putContent(r, draft.content);
        // It goes back on the revision it was written on, so that a newer one is noticed and not replaced.
        Object.assign(r, {pending: draft.pending, story: draft.story, touched: true}, draft.head === r.head ? {} : {head: draft.head, saved: null}); n++; save(r);
    }
    if (n) say('What you had not saved is back');
}
function route() {
    const r = current(), at = new URLSearchParams({pack}); if (r?.head) at.set('open', `${r.kind}/${r.name}`); else at.set('view', s.view);
    history.replaceState(null, '', '#' + at);
    try { localStorage.setItem('forge-writing-pack', pack); } catch { /* the first pack does */ }
}
let shown;
function draw(focus) {
    const r = current();
    if (shown && shown !== r) save(shown);
    shown = r;
    // What was begun and never typed into leaves nothing behind.
    for (const [id, x] of records) if (x !== r && !x.head && !x.touched && x.pack === pack) { putContent(x, null); records.delete(id); }
    $('#nav').innerHTML = `${Object.entries(VIEWS).map(([v, label]) => `<a href="#" data-go="${v}" ${s.view === v ? 'class="active" aria-current="page"' : ''}>${label}</a>`).join('')}<label>Pack <select id="pack" data-domain="pack">${packs.map(p => `<option ${p === pack ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>`;
    $('#main').innerHTML = (taken && !s.phase ? `<div class="library"><div class="banner between"><span>“${esc(taken.content.title ?? taken.content.name)}” was taken out.</span><button data-put-back>Put it back</button></div></div>` : '')
        + (s.phase ? quiet(PAGES[s.view][s.phase](s.view === 'subject' ? null : page().doc())) : PAGES[s.view].library());
    document.title = (s.phase && page().doc().title || VIEWS[s.view]) + ' · Writing';
    mount(); route(); showState();
    if (focus) $(focus)?.focus();
}
function go(view, id, phase = 'write') {
    keepPlace(); Object.assign(s, {view, focus: null, phase: null, scroll: 0});
    if (view === 'lore' && story.lore[id]) { s.lore = id; s.phase = phase === 'connect' ? 'check' : phase; }
    if (view === 'subject' && story.subjects[id]) { s.subject = id; s.phase = phase; s.key = `${id}:${Object.keys(fields(subject()))[0]}`; }
    const p = view === 'script' && id && story.passages.find(x => x.id === id || x.blocks.some(b => b.id === id));
    if (p) { s.passage = p.id; s.phase = phase; if (p.id !== id) s.focus = s.key = id; }
    draw(); if (s.phase !== 'write') $('#main').focus({preventScroll: true}); scrollTo(0, 0);
    if (s.focus) document.getElementById(s.focus)?.scrollIntoView({block: 'center'});
}
async function addSubject() {
    const called = $('#add-name').value.trim(), kind = $('#add-kind').value; if (!called) return;
    const stem = called.toLowerCase().normalize('NFD').replace(/^the /, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50) || newLine();
    // One that was taken out still has its name and history, so somebody new gets another.
    let id = stem; for (let n = 2; Object.hasOwn(story.subjects, id) || await look(idOf('subject', id)).then(() => true, e => { if (e.status === 400) return false; throw e; }); n++) id = `${stem}_${n}`;
    story.subjects[id] = {kind, name: called}; const r = track('subject', id); r.touched = true; s.subject = id; s.key = `${id}:${Object.keys(fields(subject()))[0]}`; s.scroll = 0;
    toPhase('write'); save(r);
}
const failed = error => { const text = error.message; say(text); for (const x of document.querySelectorAll('.state')) { x.textContent = text; x.classList.add('wrong'); } };

document.addEventListener('click', e => {
    const el = e.target.closest('button,a[data-go]'); if (!el || el.disabled) return;
    const d = el.dataset;
    if (el.tagName === 'A') e.preventDefault();
    if (el.type === 'submit' && el.form) return;
    if (d.clash) settle(d.clash).catch(failed);
    else if (!story) return;
    else if (d.see) see(d.see, el).catch(failed);
    else if ('bring' in d) { const r = current(); putContent(r, structuredClone(r.seen)); touch(r); save(r); toPhase('write'); }
    else if ('remove' in d) remove(el).catch(failed);
    else if ('putBack' in d) { const {r, content} = taken; taken = null; records.set(r.id, r); putContent(r, content); touch(r); save(r); draw(); }
    else if ('newStory' in d) { const id = newDoc('story'); touch(records.get(idOf('story', id))); draw(`[data-story="${id}"]`); }
    else if (d.move) {
        const o = outlines[d.in], [p] = o.passages.splice(+d.n, 1), to = +d.n + +d.move;
        if (+d.move) o.passages.splice(to, 0, p);
        touch(records.get(idOf('story', d.in))); draw(+d.move ? `[data-in="${d.in}"][data-n="${to}"][data-move="${d.move}"]:enabled, [data-in="${d.in}"][data-n="${to}"]:enabled` : '');
    }
    else if (d.go) go(d.go, d.id, d.phase);
    else {
        const was = s.phase;
        if (el.id === 'earlier') history_().catch(failed);
        if (deskClick(el, d) && was && !s.phase) refresh();
    }
});
document.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (t.id === 'pack') { s.phase = null; open(t.value).then(() => draw('#pack'), error => { t.value = pack; failed(error); }); return; }
    if (d.place) { outlines[t.value]?.passages.push(d.place); touch(records.get(idOf('story', t.value))); draw(); return; }
    if (s.phase) deskChange(t);
});
document.addEventListener('input', e => { const id = e.target.dataset?.story; if (id) { outlines[id].title = e.target.value; touch(records.get(idOf('story', id))); } });
document.addEventListener('submit', e => {
    if (e.target.id === 'add') { e.preventDefault(); addSubject().catch(failed); }
    if (e.target.id === 'sign-in') { e.preventDefault(); const raw = $('#token').value.trim(); call('/api/login', {token: raw.match(/(?:invite|token)=([\w-]+)/)?.[1] ?? raw}).then(start, error => { $('#wrong').textContent = error.message; }); }
});
addEventListener('keydown', e => { if (mod(e) && e.key.toLowerCase() === 's') { e.preventDefault(); flush(); } });
// What others saved shows up when someone is looking at a list, never under their hands.
const refresh = () => open(pack, true).then(() => { if (!s.phase && !document.activeElement?.matches('input,textarea,select')) draw(); }, () => {});
document.addEventListener('visibilitychange', () => { if (!story) return; if (document.hidden) flush(); else if (!s.phase) refresh(); });

async function start() {
    ({person} = await call('/api/identity'));
    if (person?.kind !== 'person') {
        $('#main').innerHTML = `<div class="library"><h1>Sign in to write</h1><p>${person ? 'Passwordless access cannot tell you from a program on this computer, and stories may hold secrets.' : 'Stories may hold secrets, so they open only to people who signed in.'} Paste an invitation. To make one, run <code>node scripts/workspace.mjs invite --author "Your name" --role author</code>.</p>
            <form id="sign-in" class="add"><input id="token" type="password" aria-label="Invitation" autocomplete="off"><button class="primary">Sign in</button></form><p id="wrong" role="alert"></p></div>`;
        return;
    }
    locked = person.role !== 'author'; $('#who').textContent = person.name;
    packs = (await call('/api/domain/query?domain=packs')).refs.map(r => r.pack);
    const at = new URLSearchParams(location.hash.slice(1)), last = localStorage.getItem('forge-writing-pack'), wanted = [at.get('pack'), last].find(p => packs.includes(p));
    await open(wanted ?? (await call('/api/domain/query?domain=documents')).items.map(d => d.pack).find(p => packs.includes(p)) ?? packs.find(p => p !== 'core') ?? packs[0]);
    const [kind, id] = (at.get('open') ?? '').split('/');
    if (VIEW[kind]) go(VIEW[kind], id); else go(Object.hasOwn(VIEWS, at.get('view')) ? at.get('view') : 'script');
}
start().catch(error => { $('#main').innerHTML = `<div class="library"><h1>Your stories cannot be opened</h1><p>${esc(error.message)}</p></div>`; });
