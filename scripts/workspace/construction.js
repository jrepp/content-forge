// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('construction',async ({root:host,signal,ui})=>{
    host.replaceChildren(...ui.skeletonCards(1,{lines:3}));
    const response = await fetch('/api/construction',{signal});
    host.replaceChildren();
    if (!response.ok) { host.append(ui.loadState({state:'error',title:'Construction queue unavailable'})); return; }
    const data = await response.json(); if (!data.available) return;
    const card = el('article'); card.append(el('h2', 'Construction queue'), el('p', data.qualification));
    if (data.coverage) { const c = data.coverage; card.append(el('p', `Family methods: ${c.methods.implemented}/${c.methods.total} · Tracked assets routable: ${c.assets.routable}/${c.assets.tracked} · Blocked: ${c.assets.blocked} · Missing material-role profiles: ${c.missingMaterialRoles}`)); card.append(el('p', 'Routing and verified production are recorded separately. Native/Bliss gameplay and human art acceptance remain open.')); }
    card.append(el('p', Object.entries(data.counts).map(([k,v]) => `${k}: ${v}`).join(' · ')));
    if (data.production) card.append(el('p', `Produced for current inputs: ${data.production.produced}/${data.production.tracked} · Invalid candidates: ${data.production.invalid.length} · Retained older snapshots: ${data.production.retained.length}`));
    if (data.warning) card.append(el('p', data.warning, 'message'));
    const links = el('div'), groups = new Map(), retained = [];
    for (const review of data.reviews) {
        if (!review.currentInputs) { retained.push(review); continue; }
        const family = review.family || 'Other'; if (!groups.has(family)) groups.set(family, []); groups.get(family).push(review);
    }
    const appendReviews = (host, reviews) => { const actions = el('div', undefined, 'actions'); for (const review of reviews) { if (review.error) { actions.append(el('p', review.error, 'error')); continue; } const a = el('a', review.title); a.href = review.url; a.target = '_blank'; a.rel = 'noopener'; actions.append(a); } host.append(actions); };
    for (const [family, reviews] of groups) {
        const detail = el('details'), members = new Set(reviews.flatMap(r => r.members)); detail.append(el('summary', `${family.replaceAll('_', ' ')} · ${members.size} assets · ${reviews.length} review sheets`)); appendReviews(detail, reviews); links.append(detail);
    }
    if (retained.length) { const detail = el('details'); detail.append(el('summary', `Retained earlier snapshots · ${retained.length} sheets`)); appendReviews(detail, retained); links.append(detail); }
    card.append(el('p', 'Staging counts use validated receipts for the current inputs. Earlier review sheets remain retained snapshots.'));
    card.append(links, el('p', 'Reviews show retained studio snapshots. Gameplay evidence and explicit visual approval are still required.'));
    const filter = el('input'); filter.placeholder = 'Filter assets, family or status'; filter.setAttribute('aria-label', 'Filter construction queue');
    const table = el('table'), head = el('tr'); ['Asset','Family','Action','Status','States','Blocked by'].forEach(x => head.append(el('th', x))); table.append(head);
    const rows = data.jobs.map(job => { const row = el('tr'); [job.id,job.family,job.action,job.status,job.stateCombinations,(job.blocked || []).join('; ')].forEach(x => row.append(el('td', x))); table.append(row); return row; });
    filter.oninput = () => rows.forEach(row => { row.hidden = !row.textContent.toLowerCase().includes(filter.value.toLowerCase()); });
    const scroll = el('div', undefined, 'queue-scroll'); scroll.tabIndex = 0; scroll.setAttribute('role', 'region'); scroll.setAttribute('aria-label', 'Construction queue table'); scroll.append(table); card.append(filter, scroll); host.append(card);
});
