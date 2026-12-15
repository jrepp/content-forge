// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
};
const short = id => id.slice(0, 12);
let currentPerson = null, authRequired = false, editorBuild = null;
const selectedCandidates = new Set();
const editors = new Map();
window.addEventListener('message', event => {
    if (event.origin !== location.origin || !['forge:ready', 'forge:saved', 'forge:candidate'].includes(event.data?.type)) return;
    const editor = editors.get(event.data.session);
    if (!editor || event.source !== editor.window || (editor.instance && editor.instance !== event.data.instance)) return;
    editor.instance = event.data.instance;
    if (event.data.type !== 'forge:ready') load().catch(error => { document.querySelector('#loading').textContent = error.message; });
});
async function api(path, input) {
    const response = await fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(input)});
    const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Operation failed'); return result;
}
async function identity() {
    const info = await fetch('/api/identity').then(r => r.json());
    currentPerson = info.person; authRequired = info.authenticated; editorBuild = info.editor;
    const host = document.querySelector('#identity'); host.replaceChildren();
    if (currentPerson) {
        host.append(el('p', `${currentPerson.name} · ${currentPerson.role}`));
        const logout = el('button', 'Sign out'); logout.onclick = async () => { await api('/api/logout', {}); location.reload(); }; host.append(logout);
    } else if (authRequired) {
        const form = el('form'), label = el('label', 'Workspace access token'), input = el('input'), message = el('p');
        input.type = 'password'; input.required = true; input.autocomplete = 'off'; label.append(input);
        const button = el('button', 'Sign in'); button.type = 'submit';
        form.append(label, button, message);
        form.onsubmit = async event => { event.preventDefault(); try { await api('/api/login', {token: input.value}); await identity(); await load(); } catch (error) { message.textContent = error.message; } };
        host.append(el('p', 'Use the one-time access token provided by the workspace operator.'), form);
    }
}
function download(family, revision, kind, label) {
    const a = el('a', label);
    a.href = `/api/families/${family}/revisions/${revision}/${kind}`;
    return a;
}
function renderFamily(family) {
    const card = el('article');
    card.append(el('h2', family.title), el('p', family.description));
    const members = el('div', undefined, 'members');
    for (const member of family.members) members.append(el('span', member.replace('minecraft:', '').replaceAll('_', ' ')));
    card.append(members);
    const summary = el('div', undefined, 'summary'), source = el('section'), candidate = el('section');
    source.append(el('h3', 'Current source'), el('code', short(family.head.id)), el('p', `Saved by ${family.head.author} · ${new Date(family.head.createdAt).toLocaleString()}`),
        download(family.id, family.head.id, 'source', 'Download Blockbench source'));
    if (!family.checkoutMatchesHead) source.append(el('p', 'Workspace edits are saved separately from the repository source.', 'state'));
    const labels = {unsupported: 'Source editing available · consumer export pending', none: 'No candidate yet', current: 'Candidate matches this source', stale: 'Candidate uses an earlier source or family definition', unavailable: 'Candidate could not be verified'};
    candidate.append(el('h3', 'Latest candidate'), el('p', labels[family.candidate.status], 'state'));
    if (family.candidate.path) candidate.append(el('code', family.candidate.path));
    if (family.candidate.issue) candidate.append(el('p', family.candidate.issue, 'error'));
    summary.append(source, candidate); card.append(summary);
    if (family.animationReview) {
        const review = el('a', family.animationReview.status === 'current' ? 'Review animations' : 'Review animations from an earlier source');
        review.href = `/api/animation-reviews/${family.animationReview.id}/index.html`;
        card.append(review);
    }
    if (currentPerson?.role === 'author' && editorBuild) {
        const launch = el('button', 'Edit in Blockbench'), editorStatus = el('p');
        launch.onclick = async () => {
            const windowRef = window.open('about:blank', '_blank');
            if (!windowRef) { editorStatus.textContent = 'Allow a new tab to open the editor.'; return; }
            try {
                const session = await api(`/api/families/${family.id}/editor-sessions`, {revision: family.head.id});
                editors.set(session.id, {window: windowRef, instance: null}); windowRef.location = session.url;
                const revoke = el('button', 'Disconnect editor session');
                revoke.onclick = async () => { try { await api(`/api/editor-sessions/${session.id}/revoke`, {}); editorStatus.textContent = 'Session disconnected. Unsaved editor work remains available locally.'; revoke.remove(); } catch (error) { editorStatus.textContent = error.message; } };
                card.append(revoke); editorStatus.textContent = 'Editor opened with the selected source revision.';
            } catch (error) { windowRef.close(); editorStatus.textContent = error.message; }
        };
        card.append(launch, editorStatus);
    }

    const savePanel = el('details'), form = el('form'), message = el('p', '', 'message'); message.setAttribute('role', 'status');
    savePanel.append(el('summary', 'Save an edited source'), el('p', 'Download the current source, edit and save it in Blockbench, then upload the .bbmodel here. A competing save preserves your upload as a separate draft.'));
    const authorLabel = el('label', 'Your name'), author = el('input'); author.required = true; author.maxLength = 200; author.autocomplete = 'name';
    authorLabel.append(author);
    const fileLabel = el('label', 'Edited Blockbench source'), file = el('input'); file.type = 'file'; file.accept = '.bbmodel'; file.required = true; fileLabel.append(file);
    const button = el('button', 'Save source revision'); button.type = 'submit';
    form.append(authorLabel, fileLabel, el('p', `Based on revision ${short(family.head.id)}. Textures must be embedded in the source.`), button, message);
    let pending = null;
    const resetRequest = () => { pending = null; };
    file.addEventListener('change', resetRequest); author.addEventListener('input', resetRequest);
    form.addEventListener('submit', async event => {
        event.preventDefault(); button.disabled = true; file.disabled = true; author.disabled = true;
        try {
            const selected = file.files[0];
            if (!selected || selected.size > 8 * 1024 * 1024) throw new Error('Choose a .bbmodel of up to 8 MiB.');
            if (!pending) {
                const sourceBase64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = () => reject(reader.error); reader.readAsDataURL(selected);
                });
                pending = {expectedRevision: family.head.id, sourceBase64, author: author.value, requestId: crypto.randomUUID()};
            }
            message.textContent = 'Saving source…';
            const response = await fetch(`/api/families/${family.id}/revisions`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(pending)});
            const result = await response.json();
            if (!response.ok && result.status !== 'conflict') throw new Error(result.error || 'Save failed');
            const notice = result.status === 'conflict'
                ? `Another save arrived first. Your draft ${short(result.revision)} is preserved in revision history. Download both sources and merge your edits before saving again.`
                : `Saved revision ${short(result.revision)}. You can download and reopen it now.`;
            await load(notice);
        } catch (error) { message.textContent = `${error.message}\nYour file is still selected. Retry uses the same save request.`; }
        finally { button.disabled = false; file.disabled = false; author.disabled = false; }
    });
    savePanel.append(form); if (!currentPerson || currentPerson.role === 'author') card.append(savePanel);
    const history = el('details'), list = el('ol'); history.append(el('summary', `Revision history · ${family.history.length}`));
    for (const revision of family.history) {
        const item = el('li'), label = revision.id === family.head.id ? 'Current' : family.conflicts.includes(revision.id) ? 'Preserved conflict draft' : 'Previous revision';
        item.append(el('strong', `${label} · ${short(revision.id)}`), el('p', `${revision.author} · ${new Date(revision.createdAt).toLocaleString()}`));
        if (revision.parent) item.append(el('p', `Based on ${short(revision.parent)}`));
        const links = el('div', undefined, 'actions');
        for (const [kind, title] of [['source', 'Source'], ['family', 'Family definition'], ['provenance', 'Source lineage']]) links.append(download(family.id, revision.id, kind, title));
        item.append(links); list.append(item);
    }
    history.append(list); card.append(history); return card;
}
function renderCandidate(candidate) {
    const card = el('article'); card.append(el('h2', `${candidate.family} · candidate ${short(candidate.id)}`));
    const latest = candidate.reviews.at(-1);
    card.append(el('p', `${candidate.current ? 'Current source' : 'Earlier source revision'} · ${latest?.decision || 'Awaiting review'}`, 'state'));
    const sheet = el('a', 'Open model and texture review sheet'); sheet.href = `/api/candidates/${candidate.id}/artifacts/review.html`; sheet.target = '_blank'; card.append(sheet);
    for (const review of candidate.reviews) card.append(el('p', `${review.reviewer.name}: ${review.decision} — ${review.note}`));
    const evidenceList = el('div', undefined, 'actions');
    for (const evidence of candidate.evidence) for (const capture of evidence.captures) {
        const link = el('a', `Minosoft: ${capture.member.replace('minecraft:', '')}`); link.href = `/api/candidates/${candidate.id}/evidence/${evidence.id}/${capture.image}`; link.target = '_blank'; evidenceList.append(link);
    }
    card.append(evidenceList);
    const message = el('p', '', 'message'); message.setAttribute('role', 'status');
    if (currentPerson) {
        const captureButton = el('button', 'Validate in Minosoft');
        captureButton.onclick = async () => {
            captureButton.disabled = true;
            try {
                const job = await api(`/api/candidates/${candidate.id}/captures`, {}); message.textContent = 'Launching isolated Minosoft validation…';
                const timer = setInterval(async () => {
                    try {
                        const jobs = await fetch('/api/jobs').then(r => r.json()), current = jobs.jobs.find(j => j.id === job.id);
                        if (!current) return;
                        message.textContent = current.error || current.progress || current.status;
                        if (current.status !== 'running') { clearInterval(timer); captureButton.disabled = false; if (current.status === 'complete') await load('Minosoft evidence attached. Review the captured images before approving.'); }
                    } catch (error) { clearInterval(timer); captureButton.disabled = false; message.textContent = error.message; }
                }, 2000);
            } catch (error) { captureButton.disabled = false; message.textContent = error.message; }
        };
        card.append(captureButton);
        const attach = el('details'); attach.append(el('summary', 'Attach an existing Minosoft evidence bundle'));
        const input = el('input'); input.type = 'file'; input.accept = '.json';
        input.onchange = async () => { try { await api(`/api/candidates/${candidate.id}/evidence`, JSON.parse(await input.files[0].text())); await load('Evidence attached to the exact candidate.'); } catch (error) { message.textContent = error.message; } };
        attach.append(input); card.append(attach);
    }
    if (currentPerson?.role === 'reviewer') {
        const form = el('form'), decisionLabel = el('label', 'Review decision'), decision = el('select');
        for (const [value, text] of [['reviewed', 'Reviewed'], ['needs-work', 'Needs work'], ['approved', 'Approve with attached Minosoft evidence']]) {
            const option = el('option', text); option.value = value; decision.append(option);
        }
        decisionLabel.append(decision);
        const noteLabel = el('label', 'Findings'), note = el('textarea'); note.required = true; note.rows = 3; noteLabel.append(note);
        const submit = el('button', 'Record review'); submit.type = 'submit'; form.append(decisionLabel, noteLabel, submit);
        form.onsubmit = async event => {
            event.preventDefault(); submit.disabled = true;
            try { await api(`/api/candidates/${candidate.id}/reviews`, {snapshot: candidate.snapshot, sheetSha256: candidate.sheetSha256, decision: decision.value, note: note.value, evidence: candidate.evidence.map(e => e.id)}); await load('Review recorded for this exact snapshot.'); }
            catch (error) { message.textContent = error.message; submit.disabled = false; }
        };
        card.append(form);
    }
    if (candidate.current && latest?.decision === 'approved') {
        const label = el('label', 'Include in approved pack'), checkbox = el('input'); checkbox.type = 'checkbox'; checkbox.checked = selectedCandidates.has(candidate.id);
        checkbox.onchange = () => checkbox.checked ? selectedCandidates.add(candidate.id) : selectedCandidates.delete(candidate.id); label.append(checkbox); card.append(label);
    }
    card.append(message); return card;
}
async function renderConstruction() {
    const host = document.querySelector('#construction'); host.replaceChildren();
    const response = await fetch('/api/construction');
    if (!response.ok) { host.append(el('p', 'Construction queue unavailable')); return; }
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
    const scroll = el('div', undefined, 'queue-scroll'); scroll.append(table); card.append(filter, scroll); host.append(card);
}
async function load(notice = '') {
    if (authRequired && !currentPerson) { document.querySelector('#loading').textContent = 'Sign in to open your workspace.'; document.querySelector('#families').replaceChildren(); document.querySelector('#construction').replaceChildren(); return; }
    initAssetSheet();
    if(currentPerson && typeof initRegistry==='function')initRegistry();
    if(typeof initModAudit==='function')initModAudit();
    await renderConstruction();
    const response = await fetch('/api/catalog');
    if (!response.ok) throw new Error('Could not load the asset catalog');
    const data = await response.json();
    document.querySelector('#families').replaceChildren(...data.families.map(renderFamily));
    const candidates = await fetch('/api/candidates').then(r => r.json());
    if (candidates.candidates.length) {
        const root = document.querySelector('#families'); root.append(el('h2', 'Candidates and shared reviews'), ...candidates.candidates.map(renderCandidate));
        const build = el('button', 'Build selected approved pack'), message = el('p', '', 'message');
        build.onclick = async () => {
            build.disabled = true;
            try { const result = await api('/api/pack-builds', {selection: [...selectedCandidates]}); message.replaceChildren(el('span', `Pack ${short(result.id)} ready. `)); const link = el('a', 'Download ZIP'); link.href = `/api/pack-builds/${result.id}.zip`; message.append(link); }
            catch (error) { message.textContent = error.message; } finally { build.disabled = false; }
        };
        root.append(build, message);
    }
    document.querySelector('#loading').textContent = notice || (data.families.length ? `${data.families.length} retained asset ${data.families.length===1?'family':'families'}` : 'No families imported. Run npm run workspace:init to add the retained sources.');
}
identity().then(() => load()).catch(error => { document.querySelector('#loading').textContent = error.message; });

let sheetInitialized = false;
function initAssetSheet() {
    if (sheetInitialized) return;
    sheetInitialized = true;
    const root = document.querySelector('#asset-browser');
    root.append(el('h1', 'Asset library'));
    const controls = el('div', undefined, 'asset-filters'), grid = el('div', undefined, 'asset-grid'), status = el('p', '', 'asset-count');
    status.setAttribute('role', 'status');
    const filters = {}, initial = new URLSearchParams(location.hash.slice(1));
    const input = (key, label, placeholder) => {
        const wrapper = el('label', label), field = el('input'); field.placeholder = placeholder; field.value = initial.get(key) || '';
        wrapper.append(field); controls.append(wrapper); filters[key] = field; return field;
    };
    const packLabel=el('label','Content pack'),packSelect=el('select');packSelect.setAttribute('aria-label','Content pack');
    const coreOption=el('option','Core content');coreOption.value='core';packSelect.append(coreOption);packLabel.append(packSelect);controls.append(packLabel);filters.pack=packSelect;
    fetch('/api/content-packs').then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error);for(const pack of data.packs || []){if(pack.id==='core')continue;const option=el('option',pack.name+' · mod');option.value=pack.id;packSelect.append(option);}packSelect.value=initial.get('pack') || 'core';world.load(packSelect.value,null,initial.get('kind')==='structures');refresh();}).catch(error=>{status.textContent=error.message;});
    input('q', 'Search index', 'Name, recipe, property text…');
    const selects = {};
    for (const [key, label] of [['kind','Kind'],['status','Status'],['family','Family'],['tag','Tag'],['grade','Grade']]) {
        const wrapper = el('label', label), select = el('select'); wrapper.append(select); controls.append(wrapper); filters[key] = selects[key] = select;
        const all = el('option', 'All'); all.value = ''; select.append(all);
        if (key === 'grade') for (const value of ['ungraded','pass','needs-work','reject']) { const option = el('option', value); option.value = value; select.append(option); }
        const selected = initial.get(key) || '';
        if (selected && ![...select.options].some(o => o.value === selected)) { const option = el('option', selected); option.value = selected; select.append(option); }
        select.value = selected;
    }
    input('classification', 'Classification', 'Exact classification');
    const property = input('property', 'Property contains', 'material=oak');
    const properties = el('datalist'); properties.id = 'asset-property-keys'; property.setAttribute('list', properties.id); controls.append(properties);
    const pageSize = el('select');
    for (const size of [60,120,240,480]) { const option = el('option', `${size} per sheet`); option.value = size; pageSize.append(option); }
    pageSize.value = initial.get('limit') || '120';
    const sizeLabel = el('label', 'Sheet size'); sizeLabel.append(pageSize); controls.append(sizeLabel);
    const zoom = el('input'); zoom.type = 'range'; zoom.min = '100'; zoom.max = '280'; zoom.value = '150'; zoom.setAttribute('aria-label','Tile size');
    zoom.oninput = () => grid.style.setProperty('--asset-size', `${zoom.value}px`);
    const zoomLabel = el('label','Tile size'); zoomLabel.append(zoom); controls.append(zoomLabel);
    const clear = el('button', 'Clear filters'); clear.type = 'button'; controls.append(clear);
    const more=el('details',undefined,'extra-filters'),extra=el('div',undefined,'asset-filters');
    for(const name of ['family','tag','classification','property']){
        extra.append(filters[name].parentElement);
        if(initial.get(name))more.open=true;
    }
    extra.append(sizeLabel,zoomLabel);
    more.append(el('summary','More filters and display options'),extra);
    const previous = el('button','Previous sheet'), next = el('button','Next sheet'), paging = el('div', undefined, 'actions'); paging.append(previous, next);
    const detail = el('div', undefined, 'asset-detail');
    const cli = el('code');
    const world=typeof worldgenControls==='function'?worldgenControls(root,detail,refresh):{host:el('div'),load() {}};
    packSelect.addEventListener('change',()=>world.load(packSelect.value,null,true));
    root.append(controls, more, world.host, detail, status, grid, paging, el('p', 'Export these filters for batch grading:'), cli);
    let offset = 0, timer, controller;
    const currentFilters = () => {
        const params = new URLSearchParams({limit:pageSize.value, offset:String(offset)});
        for (const [key, field] of Object.entries(filters)) if (field.value.trim()) params.set(key, field.value.trim());
        return params;
    };
    const show = asset => {
        if(world.review && asset.pack && asset.pack!=='core')return world.review(asset.target);
        detail.replaceChildren(el('h3',asset.target), el('p', asset.tags.join(' · ')));
        const pre = el('pre', JSON.stringify({properties:asset.properties, grading:asset.grading, metrics:asset.metrics, blockbenchSource:asset.authoring, modelBudget:asset.budget, source:asset.source, producer:asset.producer, recipe:asset.recipe}, null, 2));
        if(asset.budget?.checks?.length){const table=el('table'),header=el('tr');for(const text of ['Metric','Actual','Budget','Status'])header.append(el('th',text));table.append(header);for(const check of asset.budget.checks){const row=el('tr');for(const text of [check.metric,check.actual ?? 'Unmeasured',`${check.rule} ${check.limit}`,check.status])row.append(el('td',String(text)));table.append(row);}detail.append(table);}
        detail.append(pre); detail.scrollIntoView({block:'nearest', behavior:'smooth'});
    };
    async function refresh() {
        controller?.abort(); controller = new AbortController();
        const signal = controller.signal, params = currentFilters();
        status.textContent = 'Filtering index…';
        previous.disabled = next.disabled = true;
        try {
            const response = await fetch('/api/assets?' + params, {signal}), data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Could not load assets');
            if (signal.aborted) return;
            for (const [key, select] of Object.entries(selects)) {
                if (key === 'grade') continue;
                const selected = select.value || select.dataset.initial || ''; delete select.dataset.initial;
                const options = [el('option','All')]; options[0].value = '';
                for (const facet of data.facets[key] || []) { if (!facet.value) continue; const option = el('option',`${facet.value} (${facet.count})`); option.value = facet.value; options.push(option); }
                if (selected && !options.some(o => o.value === selected)) { const option = el('option',selected); option.value = selected; options.push(option); }
                select.replaceChildren(...options); select.value = selected;
            }
            properties.replaceChildren(...data.facets.property.map(p => { const option = el('option'); option.value = p.value + '='; return option; }));
            grid.replaceChildren(...data.assets.map(asset => {
                const tile = el('button', undefined, 'asset-tile'); tile.type = 'button'; tile.title = asset.target;
                const image = el('img'); image.loading = 'lazy'; image.decoding = 'async'; image.width = 128; image.height = 128; image.alt = `Preview for ${asset.name || asset.target}`;
                image.src = '/api/asset-thumbnail?target=' + encodeURIComponent(asset.target)+'&pack='+encodeURIComponent(data.pack || 'core');
                image.onerror = () => { image.remove(); tile.prepend(el('span', 'No source image', 'asset-missing')); };
                tile.append(image, el('span', asset.name || asset.target), el('small', `${asset.kind} · ${asset.status}`));
                if(asset.metrics?.size)tile.append(el('small',asset.metrics.size.join(' × ')+' · '+asset.metrics.blocks+' blocks'));
                if(asset.metrics?.kind==='model')tile.append(el('small',`${asset.metrics.triangles ?? '?'} triangles · ${asset.metrics.bones ?? '?'} bones · ${asset.budget?.status || 'unconfigured'}`));
                if(asset.metrics?.kind==='texture')tile.append(el('small',`${asset.metrics.width} × ${asset.metrics.height} · ${asset.budget?.status || 'unconfigured'}`));
                if (asset.grading) tile.append(el('small', `${asset.grading.stale ? 'Stale grade: ' : ''}${asset.grading.grade} · ${asset.grading.classification}`));
                tile.onclick = () => show(asset); return tile;
            }));
            status.textContent = data.total ? `${data.pack || 'core'} · ${offset + 1}–${offset + data.assets.length} of ${data.total.toLocaleString()} assets` : 'No assets match. Clear or adjust filters.';
            previous.disabled = offset === 0; next.disabled = offset + data.assets.length >= data.total;
            const share = currentFilters(); share.delete('offset'); if(!document.querySelector('#mod-audit details[open],#registry details[open]'))history.replaceState(null, '', '#' + share);
            if(initial.has('target')&&data.pack===initial.get('pack')){
                const match=data.assets.find(a=>a.target===initial.get('target'));
                initial.delete('target');
                if(match)show(match);
            }
            const requested=initial.get('character');
            if(requested&&data.pack===initial.get('pack')){
                const match=data.assets.find(a=>a.family===requested&&['geometries','animations'].includes(a.kind));
                if(match){initial.delete('character');show(match);}
            }
            const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
            cli.textContent = 'npm run catalog -- export --output work/grading/batch-01 ' + [...params].map(([key,value]) => `--${key} ${quote(value)}`).join(' ');
        } catch (error) { if (error.name !== 'AbortError') status.textContent = error.message; }
    }
    const changed = () => { offset = 0; clearTimeout(timer); controller?.abort(); timer = setTimeout(refresh, 180); };
    for (const field of Object.values(filters)) field.addEventListener(field.tagName === 'SELECT' ? 'change' : 'input', changed);
    pageSize.onchange = changed;
    clear.onclick = () => { for (const [key,field] of Object.entries(filters)) { if(key==='pack')continue;field.value = ''; delete field.dataset.initial; } detail.replaceChildren(); changed(); };
    previous.onclick = () => { offset = Math.max(0, offset - Number(pageSize.value)); refresh(); };
    next.onclick = () => { offset += Number(pageSize.value); refresh(); };
    refresh();
}
