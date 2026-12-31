// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const $ = q => document.querySelector(q);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const VIEWS = {lore: 'Lore', script: 'Scripts', items: 'Item texts', suggest: 'Suggestions', read: 'Read-through', play: 'Try it', publish: 'Publish'};
let s, story;
function start() {
    story = structuredClone(draft);
    s = {view: 'lore', lore: '7qd2', passage: 'ferryman', step: 0, decided: {}, marks: {}, approved: null, lines: 0,
        world: newWorld(), players: [newPlayer(), newPlayer()], who: 0, log: [[], []], published: false};
}
const name = id => story.subjects[id]?.name ?? id;
const find = id => story.passages.flatMap(p => p.blocks).find(b => b.id === id);
const passage = () => story.passages.find(p => p.id === s.passage);
const revision = () => JSON.stringify([story.passages, story.items]);
const told = (lore, how) => tellers(story).filter(b => b.tells.some(t => t.lore === lore && t.how === how));
const undecided = () => story.suggestions.filter(x => !s.decided[x.id]).length;
const STEPS = [
    {view: 'lore', who: 'Lore keeper', task: 'You know the truth about the ferryman. Read "Which of us came out": can players ever find it out? If not, find a place for it.', done: () => s.placed},
    {view: 'script', who: 'Scriptwriter', task: 'The night scene in "The Ferryman" is where he admits it, but nobody has said so. Mark what that block tells players.', done: () => told('7qd2', 'reveals').length > 0},
    {view: 'items', who: 'Table designer', task: 'One item text does not fit the tooltip. Shorten it, and keep the line that hints.', done: () => !check(story).some(i => i.view === 'items')},
    {view: 'suggest', who: 'Scriptwriter', task: 'An agent suggested three edits. Decide on each. It was not told the secret, so look twice.', done: () => undecided() === 0},
    {view: 'read', who: 'Reviewer', task: 'Read the text aloud, in the order players meet it. Mark a line, or approve the whole.', done: () => s.approved === revision()},
    {view: 'play', who: 'Player', task: 'Find out who the ferryman is, then light his lamp. Switch to the other player to see what they know.', done: () => level('c2wp', s.players[0], s.world) > 1},
    {view: 'publish', who: 'Lore keeper', task: 'See what leaves the workspace and what stays. Publish.', done: () => s.published},
];
const condition = c => c.fact === 'night' ? FACTS.night : `${FACTS[c.fact]} <b>${esc(c.fact === 'carries' ? name(c.of) : story.lore[c.of]?.title)}</b>`;
const when = b => `When ${EVENTS[b.when.event]} <b>${esc(name(b.when.to))}</b>${b.if.length ? ', and ' + b.if.map(condition).join(', and ') : ''}`;
const issuesHtml = list => list.map(i => `<div class="issue">${esc(i.text)}<button data-go="${i.view}" data-id="${esc(i.id)}">Show me</button></div>`).join('');
const loreChip = id => `<button class="chip ${story.lore[id].secret ? 'secret' : ''}" data-go="lore" data-id="${id}">${esc(story.lore[id].title)}${story.lore[id].secret ? ' · secret' : ''}</button>`;

const views = {
    lore() {
        const l = story.lore[s.lore], mine = check(story).filter(i => i.view === 'lore' && i.id === s.lore), all = check(story);
        const groups = {player: 'Each player finds out', world: 'Everyone finds out at once', never: 'For the team only'};
        const list = Object.entries(groups).map(([k, label]) => `<h3>${label}</h3>` + Object.entries(story.lore).filter(([, x]) => x.found === k)
            .map(([id, x]) => `<button data-go="lore" data-id="${id}" aria-current="${id === s.lore}" class="${all.some(i => i.view === 'lore' && i.id === id) ? 'bad' : ''}">${esc(x.title)}</button>`).join('')).join('');
        const ways = Object.entries(TELLS).map(([how, label]) => told(s.lore, how).map(b => `<p><b>${label.replace(' at', '').replace('Says the opposite of', 'Denies')}</b> · <button class="chip" data-go="${b.view}" data-id="${b.id}">${esc(b.title)}</button><br>${esc(b.lines.at(-1)?.text ?? b.item?.text.filter(Boolean).at(-1))}</p>`).join('')).join('');
        return `<div class="desk"><div class="list">${list}</div><article class="page">
            <h1>${esc(l.title)}</h1><p>${l.about.map(a => `<span class="chip">${esc(name(a))}</span>`).join(' ')}</p>
            <div class="field"><label for="truth">What is true</label><textarea id="truth" data-truth>${esc(l.truth)}</textarea></div>
            <div class="row"><label><input type="checkbox" data-secret ${l.secret ? 'checked' : ''}> Keep secret from agents and people outside this story</label></div>
            <div class="field"><label for="found">Who finds out</label><select id="found" data-found>${Object.entries(groups).map(([k, v]) => `<option value="${k}" ${l.found === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
            <p class="hint">Known by ${l.known_by.length ? l.known_by.map(name).map(esc).join(' and ') : 'nobody in the story'}. Only they can reveal it.</p></article>
            <aside class="side"><div class="box"><h2>Can players find out?</h2>${mine.length ? issuesHtml(mine).replaceAll('Show me', 'Find a place for it').replaceAll('data-go="lore"', 'data-go="script"').replaceAll(`data-id="${s.lore}"`, 'data-id="f3"') : `<p class="done">${l.found === 'never' ? 'No, as intended. Nothing tells them.' : 'Yes.'}</p>`}</div>
            <div class="box"><h2>Where it comes up</h2>${ways || '<p>Nowhere yet.</p>'}</div></aside></div>`;
    },
    script() {
        const p = passage(), bad = check(story).filter(i => i.view === 'script');
        const cast = [...new Set(p.blocks.flatMap(b => b.lines.map(l => l.by)).filter(Boolean))];
        const block = b => {
            const free = Object.keys(story.lore).filter(id => story.lore[id].found !== 'never' && !b.tells.some(t => t.lore === id));
            return `<section class="block ${s.focus === b.id ? 'now' : ''}" id="${b.id}"><div class="when">${when(b)}</div>
            ${b.lines.map((l, i) => `<div class="line"><span class="by">${esc(l.group && b.lines[i - 1]?.group === l.group ? 'or' : l.by && l.by !== b.lines[i - 1]?.by ? name(l.by) : '')}</span><div>
                ${l.pause || l.direction ? `<span class="aside">${[l.pause && l.pause + ' s pause', l.direction].filter(Boolean).map(esc).join(', ')}</span>` : ''}
                <input value="${esc(l.text)}" data-line="${l.id}" aria-label="Line ${i + 1}${l.by ? ', ' + esc(name(l.by)) : ''}"></div>
                <button data-drop="${l.id}" aria-label="Remove line ${i + 1}">×</button></div>`).join('')}
            <div class="tell">${b.tells.map(t => `<span>${TELLS[t.how]}</span>${loreChip(t.lore)}<button data-untell="${b.id}" data-lore="${t.lore}" aria-label="No longer tells of ${esc(story.lore[t.lore].title)}">×</button>`).join('')}
                ${free.length ? `<select data-tell="${b.id}" aria-label="What this block tells players"><option value="">This tells players…</option>${free.map(id => ['hints', 'reveals', 'denies'].map(how => `<option value="${how} ${id}">${TELLS[how]}: ${esc(story.lore[id].title)}</option>`).join('')).join('')}</select>` : ''}</div></section>`;
        };
        return `<div class="desk"><div class="list"><h3>${esc(story.title)}</h3>${story.passages.map(x => `<button data-passage="${x.id}" aria-current="${x === p}" class="${bad.some(i => x.blocks.some(b => b.id === i.id)) ? 'bad' : ''}">${esc(x.title)}</button>`).join('')}</div>
            <article class="page"><h1>${esc(p.title)}</h1><p>${esc(p.note)}</p>${p.blocks.map(block).join('')}<p class="hint">Press Enter in a line to add one below it.</p></article>
            <aside class="side">${bad.filter(i => p.blocks.some(b => b.id === i.id)).length ? `<div class="box"><h2>To fix</h2>${issuesHtml(bad.filter(i => p.blocks.some(b => b.id === i.id)))}</div>` : ''}
            ${cast.map(c => `<div class="box"><h2>${esc(name(c))}</h2><p>${esc(story.subjects[c].voice)}</p>${Object.entries(story.lore).filter(([, l]) => l.about.includes(c)).map(([id]) => `<p>${loreChip(id)}</p>`).join('')}</div>`).join('') || `<div class="box"><h2>No speaker</h2><p>${p.kind === 'book' ? `Each block is a page. Lines hold ${LIMITS.bookLine} characters.` : 'The game says this itself.'}</p></div>`}</aside></div>`;
    },
    items() {
        return `<article class="page"><h1>Item texts</h1><p>What a tooltip says. Two lines of ${LIMITS.itemLine} characters.</p><table><thead><tr><th>Item</th><th>Text</th><th>Tells players</th></tr></thead><tbody>
            ${story.items.map((i, n) => `<tr><td>${esc(name(i.of))}<br><small>Found at ${esc(name(story.subjects[i.of].at))}</small></td><td>${i.text.map((t, k) => `<input value="${esc(t)}" data-item="${n}" data-n="${k}" class="${t.length > LIMITS.itemLine ? 'over' : ''}" aria-label="${esc(name(i.of))}, line ${k + 1}"><div class="count ${t.length > LIMITS.itemLine ? 'over' : ''}">${t.length} of ${LIMITS.itemLine}</div>`).join('')}</td>
            <td>${i.tells.map(t => `<span class="when">${TELLS[t.how]}</span> ${loreChip(t.lore)}`).join('') || '<span class="when">Nothing</span>'}</td></tr>`).join('')}</tbody></table></article>`;
    },
    suggest() {
        const line = id => story.passages.flatMap(p => p.blocks.flatMap(b => b.lines.map(l => ({...l, b, p})))).find(l => l.id === id);
        return `<div class="desk wide"><article class="page"><h1>Suggestions</h1><p>From the writing agent. It was asked to tighten the ferryman and add one remark.</p>${story.suggestions.map(x => {
            const l = line(x.line), stale = !l || (x.op === 'replace' && !s.decided[x.id] && l.text !== x.before), deny = l?.b.tells.find(t => t.how === 'denies');
            return `<section class="change"><small>${l ? esc(l.p.title) + ' · ' + esc(name(l.by)) : 'This line was removed'}</small>
                ${x.op === 'replace' ? `<p><del>${esc(x.before)}</del></p><p><ins>${esc(x.after)}</ins></p>` : `<p>Another version beside "${esc(l?.text)}"</p><p><ins>${esc(x.after)}</ins></p>`}
                <p class="verdict">${esc(x.reason)}</p>${deny && !s.decided[x.id] ? `<div class="issue">This block denies "${esc(story.lore[deny.lore].title)}". The agent could not know that. Does the new line still do it?</div>` : ''}
                ${s.decided[x.id] ? `<p class="done">${s.decided[x.id]}</p>` : stale ? `<div class="issue">The line has changed since. Nothing was merged.</div><button data-decide="${x.id}" data-as="Dismissed">Dismiss</button>`
                    : `<div class="row"><button class="primary" data-decide="${x.id}" data-as="Accepted">Accept</button><button data-decide="${x.id}" data-as="Rejected">Reject</button></div>`}</section>`;
        }).join('')}</article>
            <aside class="side"><div class="box"><h2>What the agent was given</h2>${['ferryman', 'dry_step'].map(id => { const g = brief(story, id); return `<p><b>${esc(story.passages.find(p => p.id === id).title)}</b>, the voices in it${g.lore.length ? ' and this lore: ' + g.lore.map(l => esc(l.title)).join(', ') : ''}. ${g.withheld ? `Withheld: ${g.withheld} secret.` : 'Nothing withheld.'}</p>`; }).join('')}
            <p>It was told how much is missing, but not what. Lines that reveal a secret were left out.</p></div>
            <div class="box"><h2>Who decides</h2><p>Only a person can accept. The new revision is yours and credits the agent.</p></div></aside></div>`;
    },
    read() {
        const open = Object.values(s.marks).filter(Boolean).length, ok = s.approved === revision();
        return `<div class="desk wide"><article class="page read"><h1>${esc(story.title)}</h1><p>All the text, without the controls.</p>${story.passages.map(p => p.blocks.map((b, i) => `<section class="block">${i ? '' : `<h2>${esc(p.title)}</h2>`}<div class="when">${when(b)}</div>${b.lines.map(l => `<div class="line"><span class="by">${l.by ? esc(name(l.by)) : ''}</span><p>${l.direction ? `<span class="aside">(${esc(l.direction)})</span> ` : ''}${esc(l.text)}</p><button data-mark="${l.id}" aria-pressed="${!!s.marks[l.id]}">${s.marks[l.id] ? 'Marked' : 'Mark'}</button></div>`).join('')}</section>`).join('')).join('')}</article>
            <aside class="side"><div class="box"><h2>Your decision</h2><p>${ok ? '<span class="done">Approved, exactly as it reads now.</span>' : s.approved ? 'The text changed after you approved it. Read it again.' : open ? `${open} ${open === 1 ? 'line' : 'lines'} marked. The writer sees them in the script.` : 'Approve only what you have read.'}</p>
            <button class="primary" data-approve ${open || ok ? 'disabled' : ''}>Approve this text</button></div>
            <div class="box"><h2>Order of discovery</h2><p>The boot hints. The ledger hints. The ferryman denies it by day and admits it at night. The lamp comes last.</p></div></aside></div>`;
    },
    play() {
        const me = s.players[s.who], b = (label, e, to) => `<button data-act="${e}" data-to="${to}">${label}</button>`;
        const known = Object.entries(story.lore).map(([id, l]) => [l, level(id, me, s.world), s.world.known[id]]).filter(x => x[1]);
        return `<div class="desk wide"><article><div class="between"><h1>${s.world.night ? 'Night' : 'Day'} at the Low Crossing</h1><div class="row">${[0, 1].map(i => `<button data-who="${i}" aria-pressed="${s.who === i}">Player ${i + 1}</button>`).join('')}</div></div>
            <div class="log" id="log" tabindex="0" aria-label="What happened">${s.log[s.who].join('') || '<p class="did">You arrive with nothing. The river is loud.</p>'}</div>
            <div class="acts">${b('Talk to the ferryman', 'talk', 'ferryman')}${me.carries.includes('wet_boot') ? '' : b('Pick up a boot on the landing', 'take', 'wet_boot')}${b('Light the lamp', 'light', 'ferry_lamp')}${b('Enter the inn', 'enter', 'inn')}${b('Talk to the innkeeper', 'talk', 'innkeeper')}${b('Read the ledger', 'read', 'night_ledger')}<button data-night>${s.world.night ? 'Wait for morning' : 'Wait for night'}</button></div></article>
            <aside class="side"><div class="box"><h2>What player ${s.who + 1} knows</h2>${known.map(([l, n, all]) => `<p>${n > 1 ? `<b class="done">${esc(l.title)}</b>${all ? '<br>Everyone knows this.' : ''}` : `${esc(l.title)}<br>Only a hint.`}</p>`).join('') || '<p>Nothing yet.</p>'}</div>
            <div class="box"><h2>How this works</h2><p>These are the published rules, not a recording. Change a script and play it again.</p><p>Players hear the lines. What they know is recorded for the scripts, and only you see it here.</p></div></aside></div>`;
    },
    publish() {
        const bad = check(story), out = publish(story), stops = [...bad];
        if (undecided()) stops.push({text: `${undecided()} suggestions are undecided.`, view: 'suggest', id: ''});
        if (s.approved !== revision()) stops.push({text: 'Nobody has approved this text as it reads now.', view: 'read', id: ''});
        const count = (n, one, more) => `${n} ${n === 1 ? one : more}`, secrets = Object.values(story.lore).filter(l => l.secret).length;
        return `<div class="desk wide"><article class="page"><h1>Publish "${esc(story.title)}"</h1><p>Files are written for review as a normal change. Nothing goes live from here.</p><div class="files">
            <div><h2>Every player's computer</h2><ul>${out.client.items.map(i => `<li>${esc(i.name)}: ${esc(i.text.join(' '))}</li>`).join('')}</ul></div>
            <div><h2>The server only</h2><ul><li>${count(out.server.passages.length, 'passage', 'passages')}, with conditions</li><li>${count(Object.keys(out.server.lore).length, 'piece', 'pieces')} of lore, as bare IDs</li><li>What each block hints at or reveals</li></ul></div>
            <div><h2>Stays in the workspace</h2><ul><li>What is true: all ${Object.keys(story.lore).length} entries, ${secrets} of them secret</li><li>Lore for the team only, even its ID</li><li>Voices, staging notes and titles</li></ul></div>
            <div><h2>Good to know</h2><ul><li>Players can open files on their computer. Put no reveal in an item text.</li><li>Whoever runs the server can read the scripts.</li></ul></div></div></article>
            <aside class="side"><div class="box"><h2>${stops.length ? count(stops.length, 'thing', 'things') + ' to settle' : 'Ready'}</h2>${issuesHtml(stops)}${s.published ? '<p class="done">Published as a change for review.</p>' : `<button class="primary" data-publish ${stops.length ? 'disabled' : ''}>Publish for review</button>`}</div></aside></div>`;
    },
};
function draw(focus) {
    $('#nav').innerHTML = Object.entries(VIEWS).map(([v, label]) => `<a href="#${v}" data-go="${v}" class="${s.view === v ? 'active' : ''}" ${s.view === v ? 'aria-current="page"' : ''}>${label}${v === 'suggest' && undecided() ? ` (${undecided()})` : ''}</a>`).join('');
    const step = STEPS[s.step], done = step.done();
    $('#guide').innerHTML = `<div class="guide"><div><small>Step ${s.step + 1} of ${STEPS.length} · <b>${step.who}</b>${done ? ' · <span class="done">Done</span>' : ''}</small><p>${esc(step.task)}</p></div>
        <div class="row">${s.view === step.view ? '' : '<button data-back>Back to this step</button>'}${s.step ? '<button data-step="-1">Previous</button>' : ''}${s.step < STEPS.length - 1 ? `<button data-step="1" class="${done ? 'primary' : ''}">Next</button>` : ''}</div></div>`;
    $('#main').innerHTML = views[s.view]();
    if (s.view === 'play') $('#log').scrollTop = 1e6;
    if (focus) document.querySelector(focus)?.focus();
}
function go(view, id) {
    s.view = view; s.focus = null;
    if (view === 'lore' && story.lore[id]) s.lore = id;
    if (view === 'script' && id) { const p = story.passages.find(x => x.blocks.some(b => b.id === id)); if (p) { s.passage = p.id; s.focus = id; } }
    draw(); $('#main').focus({preventScroll: true}); scrollTo(0, 0);
    if (s.focus) document.getElementById(s.focus)?.scrollIntoView({block: 'center'});
}
const fresh = () => { s.published = false; }; // an edit makes what was published out of date
document.addEventListener('click', e => {
    const el = e.target.closest('button,a[data-go]'); if (!el || el.disabled) return;
    const d = el.dataset;
    if (el.tagName === 'A') e.preventDefault();
    if (el.id === 'reset') { start(); draw(); }
    else if (d.go) { if (s.view === 'lore' && d.id === 'f3') s.placed = true; go(d.go, d.id); }
    else if (d.passage) { s.passage = d.passage; s.focus = null; draw(`[data-passage=${d.passage}]`); }
    else if (d.step) { s.step += +d.step; go(STEPS[s.step].view, s.step === 1 ? 'f3' : ''); }
    else if ('back' in d) go(STEPS[s.step].view, s.step === 1 ? 'f3' : '');
    else if (d.drop) { for (const p of story.passages) for (const b of p.blocks) b.lines = b.lines.filter(l => l.id !== d.drop); fresh(); draw(); }
    else if (d.untell) { const b = find(d.untell); b.tells = b.tells.filter(t => t.lore !== d.lore); fresh(); draw(); }
    else if (d.decide) {
        const x = story.suggestions.find(y => y.id === d.decide);
        if (d.as === 'Accepted') for (const p of story.passages) for (const b of p.blocks) {
            const i = b.lines.findIndex(l => l.id === x.line); if (i < 0) continue;
            if (x.op === 'replace') b.lines[i].text = x.after; else b.lines.splice(i + 1, 0, {...b.lines[i], id: 'new-' + x.id, text: x.after});
        }
        s.decided[x.id] = d.as; fresh(); draw(); $('#say').textContent = d.as;
    }
    else if (d.mark) { s.marks[d.mark] = !s.marks[d.mark]; draw(`[data-mark="${d.mark}"]`); }
    else if ('approve' in d) { s.approved = revision(); draw(); $('#say').textContent = 'Approved'; }
    else if (d.who) { s.who = +d.who; draw(`[data-who="${d.who}"]`); }
    else if ('night' in d) { s.world.night = !s.world.night; s.log[s.who].push(`<p class="did">${s.world.night ? 'It gets dark.' : 'Morning comes.'}</p>`); draw('[data-night]'); }
    else if (d.act) {
        const r = act(story, s.players[s.who], s.world, d.act, d.to), item = r.block?.item;
        s.log[s.who].push(`<p class="did">${esc(el.textContent)}</p>` + (item ? item.text.filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('') : r.lines.map(l => `<p>${l.by ? `<b>${esc(name(l.by))}</b> ` : ''}${esc(l.text)}</p>`).join('') || '<p>Nothing happens.</p>')
            + r.learned.map(l => `<p class="learned">${l.how === 'reveals' ? 'Now knows: ' + esc(story.lore[l.lore].title) : 'Now has a hint of: ' + esc(story.lore[l.lore].title)}</p>`).join(''));
        draw(`[data-act="${d.act}"][data-to="${d.to}"]`); $('#say').textContent = r.lines.map(l => l.text).join(' ');
    }
    else if ('publish' in d) { s.published = true; draw(); $('#say').textContent = 'Published for review'; }
});
let pressed = false;
for (const [type, is] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false]]) addEventListener(type, () => { pressed = is; }, true);
document.addEventListener('change', e => {
    const d = e.target.dataset, l = story.lore[s.lore];
    if ('truth' in d) l.truth = e.target.value;
    else if ('secret' in d) l.secret = e.target.checked;
    else if ('found' in d) l.found = e.target.value;
    else if (d.line) { for (const p of story.passages) for (const b of p.blocks) for (const x of b.lines) if (x.id === d.line) x.text = e.target.value; }
    else if (d.item) story.items[d.item].text[d.n] = e.target.value;
    else if (d.tell && e.target.value) { const [how, lore] = e.target.value.split(' '); find(d.tell).tells.push({lore, how}); }
    else return;
    fresh();
    // Redraw once the focus has moved on. A click that is under way has to land first, on the button it began on.
    const redraw = () => setTimeout(() => { const a = document.activeElement?.dataset ?? {}, y = scrollY; draw(a.line ? `[data-line="${a.line}"]` : a.item ? `[data-item="${a.item}"][data-n="${a.n}"]` : ''); scrollTo(0, y); });
    if (pressed) addEventListener('pointerup', redraw, {once: true}); else redraw();
});
document.addEventListener('keydown', e => {
    const id = e.target.dataset?.line; if (!id || e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    for (const p of story.passages) for (const b of p.blocks) {
        const i = b.lines.findIndex(l => l.id === id); if (i < 0) continue;
        const {by, group} = b.lines[i], fresher = {id: 'n' + ++s.lines, by, group, text: ''};
        b.lines[i].text = e.target.value; b.lines.splice(i + 1, 0, fresher); fresh(); draw(`[data-line="${fresher.id}"]`); return;
    }
});
document.addEventListener('input', e => {
    if (!e.target.dataset.item) return;
    const n = e.target.value.length, count = e.target.nextElementSibling;
    count.textContent = `${n} of ${LIMITS.itemLine}`;
    for (const x of [e.target, count]) x.classList.toggle('over', n > LIMITS.itemLine);
});
start(); draw();
