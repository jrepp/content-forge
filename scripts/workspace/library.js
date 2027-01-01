// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('library',async tool=>{
    const {root,ui}=tool;
    root.replaceChildren();
    const controls = el('div', undefined, 'asset-filters'), grid = el('div', undefined, 'asset-grid'), status = el('p', '', 'asset-count');
    status.setAttribute('role', 'status');
    const filters = {}, initial = new URLSearchParams(location.hash.slice(1));
    const input = (key, label, placeholder) => {
        const wrapper = el('label', label), field = el('input'); field.placeholder = placeholder; field.value = initial.get(key) || '';
        wrapper.append(field); controls.append(wrapper); filters[key] = field; return field;
    };
    const packLabel=el('label','Content pack'),packSelect=ContentForge.createPicker('pack');packSelect.setAttribute('aria-label','Content pack');
    const coreOption=el('option','Core content');coreOption.value='core';packSelect.append(coreOption);
    const initialPack=initial.get('pack')||'core';
    if(initialPack!=='core'){const preloadOpt=el('option',initialPack+' · mod');preloadOpt.value=initialPack;packSelect.append(preloadOpt);}
    packSelect.value=initialPack;
    packLabel.append(packSelect);controls.append(packLabel);filters.pack=packSelect;
    tool.request('/api/content-packs').then(data=>{
        const current=packSelect.value||initialPack;
        for(const pack of data.packs || []){
            if(pack.id==='core')continue;
            const existing=[...packSelect.options].find(o=>o.value===pack.id);
            if(existing){existing.textContent=pack.name+' · mod';continue;}
            const option=el('option',pack.name+' · mod');option.value=pack.id;packSelect.append(option);
        }
        const valid=[...packSelect.options].some(o=>o.value===current)&&([ 'core', ...(data.packs||[]).map(p=>p.id) ].includes(current));
        const resolved=valid?current:'core';
        const changedPack=resolved!==current;
        packSelect.value=resolved;
        tool.emit('pack:changed',{pack:packSelect.value,open:initial.get('kind')==='structures'});
        if(changedPack)refresh();
    }).catch(error=>{status.textContent=error.message;});
    input('q', 'Search index', 'Name, recipe, property text…');
    const selects = {};
    for (const [key, label] of [['kind','Kind'],['status','Status'],['family','Family'],['tag','Tag'],['grade','Grade']]) {
        const wrapper = el('label', label), select = ContentForge.createPicker('asset'); wrapper.append(select); controls.append(wrapper); filters[key] = selects[key] = select;
        const all = el('option', 'All'); all.value = ''; select.append(all);
        if (key === 'grade') for (const value of ['ungraded','pass','needs-work','reject']) { const option = el('option', value); option.value = value; select.append(option); }
        const selected = initial.get(key) || '';
        if (selected && ![...select.options].some(o => o.value === selected)) { const option = el('option', selected); option.value = selected; select.append(option); }
        select.value = selected;
    }
    input('classification', 'Classification', 'Exact classification');
    const property = input('property', 'Property contains', 'material=oak');
    const properties = el('datalist'); properties.id = 'asset-property-keys'; property.setAttribute('list', properties.id); controls.append(properties);
    const pageSize = ContentForge.createPicker('filter');
    for (const size of [60,120,240,480]) { const option = el('option', `${size} per sheet`); option.value = size; pageSize.append(option); }
    pageSize.value = initial.get('limit') || '120';
    const sizeLabel = el('label', 'Sheet size'); sizeLabel.append(pageSize); controls.append(sizeLabel);
    const zoom = el('input'); zoom.type = 'range'; zoom.min = '100'; zoom.max = '280'; zoom.value = '150'; zoom.setAttribute('aria-label','Tile size');
    zoom.oninput = () => grid.style.setProperty('--asset-size', `${zoom.value}px`);
    const zoomLabel = el('label','Tile size'); zoomLabel.append(zoom); controls.append(zoomLabel);
    const clear = el('button', 'Clear filters'); clear.type = 'button'; controls.append(clear);
    const batchToggle = el('button', 'Source images', 'secondary'); batchToggle.type = 'button'; batchToggle.setAttribute('aria-expanded', 'false'); controls.append(batchToggle);
    const batchDrawer = el('section', undefined, 'my-4 rounded-lg border border-edge bg-surface p-5'); batchDrawer.hidden = true;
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
    const world=await tool.mount('worldgen',el('section'),{detail,refresh});
    async function renderBatchSourceDrawer() {
        const ownerPack = packSelect.value || 'core';
        batchDrawer.replaceChildren(el('p', 'Loading source-image pipeline status…', 'message'));
        try {
            const st = await tool.request('/api/source-images?' + new URLSearchParams({pack: ownerPack}));
            const box = el('details'); box.open = true;
            box.append(el('summary', `Repeatable source-image pipeline · ${ownerPack} (${st.managedTargets} managed · ${st.legacyArtworkOriginals} legacy high-res originals · ${st.driftedCount} drifted)`));
            const wrap = (txt, node) => { const l = el('label', txt); l.append(node); return l; };
            const infoP = el('p', `Retained store: ${st.storeRoot} · Pinned construction guards: ${st.pinnedConstructionTargets}. Drop or select 1–100 PNGs (high-res artwork or 1:1 pixel sprites/tiles) to retain originals, sample deterministically, sync LabPBR _n/_s companions, and seal provenance.`);

            const form = el('form');
            const filesInput = el('input'); filesInput.type = 'file'; filesInput.accept = 'image/png'; filesInput.multiple = true;
            const folderSelect = ContentForge.createPicker('asset');
            for (const [v, t] of [['auto', 'Auto match existing block/item'], ['block', 'textures/block/'], ['item', 'textures/item/']]) folderSelect.append(new Option(t, v));
            const modeSelect = ContentForge.createPicker('design');
            for (const [v, t] of [['auto', 'Auto detect (1:1 or 16×16 sample)'], ['exact', 'Exact 1:1 pixels'], ['sample-sprite', 'Sample high-res → 16×16 sprite'], ['sample-tile', 'Sample high-res → 16×16 opaque tile']]) modeSelect.append(new Option(t, v));
            const pbrSelect = ContentForge.createPicker('design');
            for (const [v, t] of [['auto', 'Auto LabPBR 1.3 _n/_s'], ['labpbr', 'Force LabPBR 1.3 _n/_s'], ['neutral', 'Neutral flat _n/_s'], ['none', 'Diffuse only']]) pbrSelect.append(new Option(t, v));
            const noteInput = el('input'); noteInput.placeholder = 'Batch revision note…';

            const row = el('div', undefined, 'asset-filters');
            row.append(wrap('PNG files (1–100)', filesInput), wrap('Target folder', folderSelect), wrap('Sampling mode', modeSelect), wrap('Shader companions', pbrSelect), wrap('Revision note', noteInput));

            const actions = el('div', undefined, 'actions');
            const dryBtn = el('button', 'Dry-run batch', 'secondary'); dryBtn.type = 'button';
            const runBtn = el('button', 'Update & seal batch'); runBtn.type = 'submit';
            const resyncBtn = el('button', `Resync modified originals (${st.driftedCount})`, 'secondary'); resyncBtn.type = 'button';
            actions.append(dryBtn, runBtn, resyncBtn);

            const msg = el('p', '', 'message');
            const cliHint = el('code', `npm run source-images -- batch --pack ${ownerPack} --from-dir work/source-drops --mode auto --pbr auto`);

            const readAsDataUrl = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(new Error('Read failed')); r.readAsDataURL(f); });
            const runBatch = async (dryRun) => {
                const chosen = [...(filesInput.files || [])];
                if (!chosen.length) { msg.textContent = 'Select at least one PNG file.'; return; }
                dryBtn.disabled = runBtn.disabled = resyncBtn.disabled = true;
                msg.textContent = dryRun ? `Previewing ${chosen.length} PNG(s)…` : `Updating & sealing ${chosen.length} PNG(s)…`;
                try {
                    const entries = await Promise.all(chosen.slice(0, 100).map(async f => ({fileName: f.name, pngBase64: await readAsDataUrl(f)})));
                    const out = await tool.request('/api/source-images/batch', {
                        pack: ownerPack,
                        entries,
                        folder: folderSelect.value,
                        mode: modeSelect.value,
                        pbr: pbrSelect.value,
                        note: noteInput.value,
                        dryRun
                    });
                    msg.textContent = `${dryRun ? 'Dry-run' : 'Committed'}: ${out.processed} processed, ${out.changed} changed, ${out.companionsWritten} PBR companion maps.`;
                    if (!dryRun) {
                        refresh();
                        await renderBatchSourceDrawer();
                    }
                } catch (err) {
                    msg.textContent = err.message;
                } finally {
                    dryBtn.disabled = runBtn.disabled = resyncBtn.disabled = false;
                }
            };
            dryBtn.onclick = () => runBatch(true);
            form.onsubmit = ev => { ev.preventDefault(); runBatch(false); };
            resyncBtn.onclick = async () => {
                resyncBtn.disabled = true;
                msg.textContent = 'Resyncing modified retained originals…';
                try {
                    const out = await tool.request('/api/source-images/resync', {pack: ownerPack, onlyDrifted: true, includeLegacyArtwork: true});
                    msg.textContent = `Resynced ${out.processed} target(s) (${out.changed} changed, ${out.companionsWritten} PBR maps).`;
                    if (out.changed) refresh();
                    await renderBatchSourceDrawer();
                } catch (err) {
                    msg.textContent = err.message;
                    resyncBtn.disabled = false;
                }
            };

            form.append(row, actions, msg, cliHint);
            box.append(infoP, form);
            batchDrawer.replaceChildren(box);
        } catch (err) {
            batchDrawer.replaceChildren(el('p', err.message, 'message'));
        }
    }
    batchToggle.onclick = () => {
        batchDrawer.hidden = !batchDrawer.hidden;
        batchToggle.setAttribute('aria-expanded', String(!batchDrawer.hidden));
        if (!batchDrawer.hidden) renderBatchSourceDrawer();
    };
    packSelect.addEventListener('change',()=>{
        tool.emit('pack:changed',{pack:packSelect.value,open:true});
        if(!batchDrawer.hidden)renderBatchSourceDrawer();
    });
    const ports=ui.el('section',{'aria-label':'E2 source mods',class:'grid gap-2 min-w-0'});
    let portPack='';
    async function loadPorts(pack){
        if(pack===portPack)return;
        portPack=pack;
        ports.replaceChildren();
        ports.hidden=true;
        if(pack==='core')return;
        try{
            const data=await tool.request('/api/enigmatica?'+new URLSearchParams({pack,sort:'priority',limit:'300'}));
            if(tool.signal.aborted||portPack!==pack||!data.available||!data.mods.length)return;
            const url='/#area=stack&sub=e2index&e2pack='+encodeURIComponent(pack);
            const counts=Object.entries(data.coverage.byStatus).map(([key,n])=>n+' '+key.replaceAll('-',' ')).join(' · ');
            const link=(label,href)=>ui.el('a',{href,class:'font-semibold text-mint'},label);
            const rows=data.mods.map(({id,name,replacement,port})=>{
                const a=port.audit;
                return ui.el('tr',{},
                    ui.el('td',{},link(name,url+'&e2mod='+encodeURIComponent(id))),
                    ui.el('td',{},ui.badge({label:replacement.status.replaceAll('-',' '),tone:replacement.status==='in-progress'?'gold':'neutral'})),
                    ui.el('td',{},a?`${a.priority} · ${a.cells.toLocaleString()} blocks · ${a.tiles.toLocaleString()} block entities`:'Awaiting audit'),
                    ui.el('td',{},port.lab?.placement?
                        [`Placement ${port.lab.placement.passed}/${port.lab.placement.total}`,...port.lab.probes.map(p=>p.probe+' '+p.passed+'/'+p.total)].join(' · '):
                        port.lab?'No block fixture':'No run published'),
                    ui.el('td',{},port.reasons.slice(1).join(' · ')||port.reasons[0]),
                    ui.el('td',{},port.next,...(port.exercises||[]).map(c=>ui.el('div',{},link('Test corner · '+c.label,c.url)))));
            });
            const first=data.mods[0];
            ports.replaceChildren(
                ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                    ui.el('strong',{},`E2 · ${data.query.total} source mods`),
                    ui.el('span',{class:'text-muted'},counts),
                    link('Explore this pack →',url)),
                ui.el('details',{},
                    ui.el('summary',{},'Review by mod · '+first.name+' — '+(first.port.reasons[1]||first.port.next)),
                    ui.el('div',{class:'overflow-auto max-h-96',tabindex:'0'},
                        ui.el('table',{class:'w-full text-left text-xs'},
                            ui.el('thead',{},ui.el('tr',{},...['Source mod','Port status','Save audit','Lab checks','Open work','Acceptance check'].map(h=>ui.el('th',{},h)))),
                            ui.el('tbody',{},...rows)))));
            ports.hidden=false;
        }catch(error){
            if(portPack===pack&&!tool.signal.aborted){
                portPack='';
                ports.hidden=false;
                ports.replaceChildren(ui.loadState({state:'error',title:'Could not load E2 mappings',detail:error.message,onRetry:()=>loadPorts(pack)}));
            }
        }
    }
    root.append(controls, more, ports, batchDrawer, world.host, detail, status, grid, paging, el('p', 'Export these filters for batch grading:'), cli);
    let offset = 0, timer, controller, loadedPack = null;
    tool.cleanup(()=>{clearTimeout(timer);controller?.abort();});
    const currentFilters = () => {
        const params = new URLSearchParams({limit:pageSize.value, offset:String(offset)});
        for (const [key, field] of Object.entries(filters)) if (field.value.trim()) params.set(key, field.value.trim());
        return params;
    };
    function mountSourceImagePanel(host, ownerPack, assetTarget) {
        host.replaceChildren();
        const wrapField = (txt, node) => { const l = el('label', txt); l.append(node); return l; };
        const readFileAsDataUrl = file => new Promise((res, rej) => {
            const reader = new FileReader();
            reader.onload = () => res(String(reader.result || ''));
            reader.onerror = () => rej(new Error('Could not read PNG file'));
            reader.readAsDataURL(file);
        });

        async function renderTextureUpdater(pngTarget) {
            host.replaceChildren(el('p', 'Loading source-image lineage…', 'message'));
            try {
                const info = await tool.request('/api/source-images?' + new URLSearchParams({pack: ownerPack, target: pngTarget}));
                if (!host.isConnected) return;
                const section = el('details');
                section.open = true;
                const dimText = info.dimensions ? `${info.dimensions[0]} × ${info.dimensions[1]} px` : 'new';
                const revCount = info.revisions?.length || 0;
                section.append(el('summary', `Source image & repeatable update (${pngTarget.split('/').pop()} · ${dimText} · ${revCount} retained rev${revCount === 1 ? '' : 's'})`));

                const body = el('div');
                const metaParts = [
                    `Producer: ${info.producer || 'untracked'}${info.recipe ? ' (' + info.recipe + ')' : ''}`,
                    info.sha256 ? `SHA-256: ${info.sha256.slice(0, 12)}` : null,
                    info.companions?.length ? `Synced PBR: ${info.companions.map(c => c.channel + ' (' + c.target.split('/').pop() + ')').join(', ')}` : 'PBR companions: none',
                    info.retainedOriginal ? `Retained original: ${info.retainedOriginal.path} (${info.retainedOriginal.dimensions.join('×')}${info.retainedOriginal.drifted ? ' · DRIFTED' : ''})` : 'No high-res original retained yet'
                ].filter(Boolean);
                body.append(el('p', metaParts.join(' · ')));

                if (info.pinnedConstruction) {
                    body.append(el('p', 'Pinned construction compiler target (work/construction/assembly.json). Updating directly requires explicit override.', 'message'));
                }

                const previewsRow = el('div', undefined, 'studio-views');
                const curCard = el('div');
                const curUrl = '/api/asset-images?' + new URLSearchParams({pack: ownerPack, target: pngTarget}) + '&v=' + encodeURIComponent(info.sha256 || Date.now());
                const curMedia = ui.mediaFrame({src: curUrl, alt: 'Current pack texture', variant: 'tile', width: 96, height: 96, fallbackLabel: 'Current texture'});
                curCard.append(curMedia.frame, el('small', `Pack texture (${dimText})`));
                previewsRow.append(curCard);

                if (info.retainedOriginal) {
                    const origCard = el('div');
                    const origUrl = '/api/source-images/blob?' + new URLSearchParams({pack: ownerPack, target: pngTarget, kind: 'original'}) + '&v=' + encodeURIComponent(info.retainedOriginal.sha256 || '');
                    const origMedia = ui.mediaFrame({src: origUrl, alt: 'Retained source original', variant: 'tile', width: 96, height: 96, fallbackLabel: 'Original'});
                    origCard.append(origMedia.frame, el('small', `Retained original (${info.retainedOriginal.dimensions.join('×')})`));
                    previewsRow.append(origCard);
                }
                const dryPreviewSlot = el('div');
                previewsRow.append(dryPreviewSlot);
                body.append(previewsRow);

                if (currentPerson?.role === 'author') {
                    const form = el('form');
                    const fileInput = el('input');
                    fileInput.type = 'file';
                    fileInput.accept = 'image/png';
                    fileInput.required = true;

                    const modeSelect = ContentForge.createPicker('design');
                    for (const [val, txt] of [
                        ['auto', 'Auto detect (1:1 exact or 16×16 sample)'],
                        ['exact', 'Exact 1:1 pixels'],
                        ['sample-sprite', 'Sample high-res → 16×16 centered sprite'],
                        ['sample-tile', 'Sample high-res → 16×16 opaque tile']
                    ]) modeSelect.append(new Option(txt, val));
                    if (info.mode && [...modeSelect.options].some(o => o.value === info.mode)) modeSelect.value = info.mode;

                    const pbrSelect = ContentForge.createPicker('design');
                    for (const [val, txt] of [
                        ['auto', 'Auto LabPBR 1.3 (blocks & existing _n/_s)'],
                        ['labpbr', 'Force LabPBR 1.3 _n + _s'],
                        ['neutral', 'Neutral flat _n + _s'],
                        ['none', 'Diffuse only']
                    ]) pbrSelect.append(new Option(txt, val));

                    const noteInput = el('input');
                    noteInput.placeholder = 'Revision note (palette tweak, resampled high-res original…)';
                    noteInput.maxLength = 500;

                    let pinnedToggle = null;
                    if (info.pinnedConstruction) {
                        pinnedToggle = el('input');
                        pinnedToggle.type = 'checkbox';
                    }

                    const controlsRow = el('div', undefined, 'asset-filters');
                    controlsRow.append(
                        wrapField('Replacement PNG', fileInput),
                        wrapField('Sampling mode', modeSelect),
                        wrapField('Shader companions', pbrSelect),
                        wrapField('Revision note', noteInput)
                    );
                    if (pinnedToggle) controlsRow.append(wrapField('Override pinned construction guard', pinnedToggle));

                    const btnRow = el('div', undefined, 'actions');
                    const previewBtn = el('button', 'Preview sampling', 'secondary');
                    previewBtn.type = 'button';
                    const commitBtn = el('button', 'Update & seal in pack');
                    commitBtn.type = 'submit';
                    const paintAnchor = paintLink(tool, ownerPack, pngTarget);
                    btnRow.append(previewBtn, commitBtn, paintAnchor);

                    const msg = el('p', '', 'message');
                    const cohortRebuildRow = el('div', undefined, 'actions');

                    const submitUpdate = async (dryRun) => {
                        const file = fileInput.files?.[0];
                        if (!file) { msg.textContent = 'Choose a PNG file first.'; return; }
                        if (file.size > 16 * 1024 * 1024) { msg.textContent = 'Choose a PNG under 16 MiB.'; return; }
                        previewBtn.disabled = commitBtn.disabled = true;
                        msg.textContent = dryRun ? 'Sampling preview…' : 'Updating retained source, companions, and provenance…';
                        try {
                            const pngBase64 = await readFileAsDataUrl(file);
                            const out = await tool.request('/api/source-images/update', {
                                pack: ownerPack,
                                target: pngTarget,
                                pngBase64,
                                mode: modeSelect.value,
                                pbr: pbrSelect.value,
                                note: noteInput.value,
                                allowPinned: Boolean(pinnedToggle?.checked),
                                dryRun
                            });
                            if (dryRun) {
                                dryPreviewSlot.replaceChildren();
                                if (out.previewDataUrl) {
                                    const pm = ui.mediaFrame({src: out.previewDataUrl, alt: 'Sampled preview', variant: 'tile', width: 96, height: 96});
                                    dryPreviewSlot.append(pm.frame, el('small', `Preview (${out.outputDimensions.join('×')} · ${out.mode})`));
                                }
                                msg.textContent = `Dry-run OK: ${out.sourceDimensions.join('×')} → ${out.outputDimensions.join('×')} (${out.mode}, PBR: ${out.pbr}${out.pbrMaterial ? ' / ' + out.pbrMaterial : ''}).`;
                            } else {
                                msg.textContent = `Committed rev ${out.revision} (${out.outputDimensions.join('×')}${out.companions?.length ? ' + ' + out.companions.length + ' PBR companions' : ''}).`;
                                tool.emit('palette:inspect', {pack: ownerPack, target: pngTarget});
                                refresh();
                                await renderTextureUpdater(pngTarget);
                            }
                        } catch (err) {
                            msg.textContent = err.message;
                        } finally {
                            previewBtn.disabled = commitBtn.disabled = false;
                        }
                    };

                    previewBtn.onclick = () => submitUpdate(true);
                    form.onsubmit = ev => { ev.preventDefault(); submitUpdate(false); };

                    if (info.cohorts?.length) {
                        cohortRebuildRow.append(el('small', 'Affected 3D cohorts:'));
                        for (const c of info.cohorts) {
                            const rb = el('button', `Refresh 3D: ${c.id}`, 'secondary');
                            rb.type = 'button';
                            rb.onclick = async () => {
                                rb.disabled = true;
                                rb.textContent = `Rebuilding ${c.id}…`;
                                try {
                                    await tool.request(`/api/reviews/${encodeURIComponent(c.id)}/rebuild`, {});
                                    rb.textContent = `Rebuilt ${c.id} ✓`;
                                } catch (err) {
                                    msg.textContent = err.message;
                                    rb.textContent = `Refresh 3D: ${c.id}`;
                                    rb.disabled = false;
                                }
                            };
                            cohortRebuildRow.append(rb);
                        }
                    }

                    form.append(controlsRow, btnRow, msg, cohortRebuildRow);
                    body.append(form);
                }

                if (info.revisions?.length) {
                    const histDetails = el('details');
                    histDetails.append(el('summary', `Revision history (${info.revisions.length})`));
                    for (const rev of [...info.revisions].reverse()) {
                        const row = el('div', undefined, 'actions');
                        const summaryText = `rev ${rev.revision} · ${(rev.at || '').slice(0, 19).replace('T', ' ')} · ${rev.by} · ${rev.mode} (${(rev.outputDimensions || []).join('×')}) · ${(rev.outputSha256 || '').slice(0, 10)}${rev.note ? ' — ' + rev.note : ''}`;
                        row.append(el('small', summaryText));
                        if (currentPerson?.role === 'author' && rev.outputSha256 && rev.outputSha256 !== info.sha256) {
                            const rbBtn = el('button', `Restore rev ${rev.revision}`, 'secondary');
                            rbBtn.type = 'button';
                            rbBtn.onclick = async () => {
                                rbBtn.disabled = true;
                                try {
                                    await tool.request('/api/source-images/rollback', {
                                        pack: ownerPack,
                                        target: pngTarget,
                                        revision: rev.revision,
                                        allowPinned: true
                                    });
                                    tool.emit('palette:inspect', {pack: ownerPack, target: pngTarget});
                                    refresh();
                                    await renderTextureUpdater(pngTarget);
                                } catch (err) {
                                    rbBtn.textContent = err.message;
                                    rbBtn.disabled = false;
                                }
                            };
                            row.append(rbBtn);
                        }
                        histDetails.append(row);
                    }
                    body.append(histDetails);
                }

                section.append(body);
                host.replaceChildren(section);
            } catch (err) {
                host.replaceChildren(el('p', `Source-image metadata unavailable: ${err.message}`, 'message'));
            }
        }

        if (assetTarget.endsWith('.png')) {
            renderTextureUpdater(assetTarget);
            return;
        }
        // For models and blockstates, discover bound PNG texture dependencies for 1-click source updating
        tool.request('/api/asset-review?' + new URLSearchParams({pack: ownerPack, target: assetTarget})).then(rev => {
            if (!host.isConnected) return;
            const pngDeps = (rev?.dependencies || []).map(d => d.target).filter(t => t.endsWith('.png'));
            if (!pngDeps.length) return;
            const picker = el('div', undefined, 'actions');
            picker.append(el('small', 'Bound source textures:'));
            const subHost = el('div');
            for (const dep of pngDeps.slice(0, 10)) {
                const btn = el('button', dep.split('/').pop(), 'secondary');
                btn.type = 'button';
                btn.title = dep;
                btn.onclick = () => renderTextureUpdater(dep);
                picker.append(btn);
            }
            host.replaceChildren(picker, subHost);
            host = subHost;
            if (pngDeps.length === 1) renderTextureUpdater(pngDeps[0]);
        }).catch(() => {});
    }

    const show = asset => {
        const ownerPack=asset.pack||packSelect.value||'core';
        tool.emit('palette:inspect',{pack:ownerPack,target:asset.target});
        if(world.review && asset.pack && asset.pack!=='core'){
            Promise.resolve(world.review(asset.target)).then(()=>{
                const modSourceBox=el('div');
                detail.append(modSourceBox);
                mountSourceImagePanel(modSourceBox, ownerPack, asset.target);
            });
            return;
        }
        const actionsBar=el('div',undefined,'actions');
        if(asset.target.endsWith('.png'))actionsBar.append(paintLink(tool,ownerPack,asset.target));
        const stackLink=el('a','Trace pack in Multi-mod author →');
        stackLink.href='/#'+new URLSearchParams({studio:ownerPack==='core'?'':ownerPack,area:'stack',sub:'deps',pkg:ownerPack});
        const flagBtn=el('button','Queue agent task');
        flagBtn.type='button';
        const formBox=el('div');
        flagBtn.onclick=()=>{
            if(formBox.childElementCount){formBox.replaceChildren();return;}
            const form=el('form'),roleSelect=ContentForge.createPicker('actor'),findingSelect=ContentForge.createPicker('directive'),prioritySelect=ContentForge.createPicker('directive'),noteField=el('textarea'),submit=el('button','Submit to agent queue'),msg=el('p','','message');
            for(const r of ['generation','testing','worldgen','integration','audit'])roleSelect.append(new Option(r,r));
            for(const f of ['visual-defect','missing-replacement','budget-exceeded','minosoft-test-needed','style-guidance','dependency-conflict'])findingSelect.append(new Option(f,f));
            for(const p of ['normal','high','low'])prioritySelect.append(new Option(p,p));
            if(asset.budget?.status==='over-budget')findingSelect.value='budget-exceeded';
            noteField.required=true;noteField.maxLength=4000;noteField.placeholder='Describe what the generation or testing agent should fix or verify…';
            submit.type='submit';
            const wrap=(txt,node)=>{const l=el('label',txt);l.append(node);return l;};
            form.append(wrap('Agent role',roleSelect),wrap('Finding',findingSelect),wrap('Priority',prioritySelect),wrap('Agent instructions',noteField),submit,msg);
            form.onsubmit=async e=>{
                e.preventDefault();submit.disabled=true;
                try{
                    const share=currentFilters();share.set('target',asset.target);
                    const saved=await tool.request('/api/directives',{
                        pack:ownerPack,scope:'asset',target:asset.target,
                        agentRole:roleSelect.value,priority:prioritySelect.value,finding:findingSelect.value,
                        note:noteField.value,returnUrl:'/assets#'+share.toString()
                    });
                    formBox.replaceChildren(el('p',`Queued ${saved.id} (${saved.agentRole}) · View in Multi-mod author →`,'message'));
                }catch(err){msg.textContent=err.message;submit.disabled=false;}
            };
            formBox.replaceChildren(form);
            noteField.focus();
        };
        const assetRef=`forge:asset/${ownerPack}/${asset.target}`;
        const selectBtn=el('button',tool.selection.has(assetRef)?'Selected ✓':'+ Select','secondary');
        selectBtn.type='button';
        selectBtn.onclick=()=>{
            tool.selection.toggle(assetRef);
            selectBtn.textContent=tool.selection.has(assetRef)?'Selected ✓':'+ Select';
        };
        const inspectBtn=el('button','Journey','secondary');
        inspectBtn.type='button';
        inspectBtn.onclick=()=>globalThis.ContentForgeInteraction?.openInspector(assetRef);
        actionsBar.append(flagBtn,inspectBtn,selectBtn,stackLink);
        if(['blockstates','models','textures'].includes(asset.kind)&&currentPerson?.role==='author'){
            const live3dBtn=el('button','Compare in 3D →','secondary');
            live3dBtn.type='button';
            live3dBtn.onclick=async()=>{
                live3dBtn.disabled=true;
                live3dBtn.textContent='Opening 3D…';
                try{
                    const slug=('dynamic-'+ownerPack+'-'+String(asset.name||asset.target).toLowerCase().replace(/[^a-z0-9]+/g,'-')).replace(/^-+|-+$/g,'').slice(0,64);
                    const built=await tool.request('/api/reviews/build',{
                        id:slug,
                        title:`Live 3D study · ${asset.name||asset.target}`,
                        pack:ownerPack,
                        targets:[asset.target]
                    });
                    location.assign(built.url);
                }catch(err){
                    formBox.replaceChildren(el('p',`3D study unavailable: ${err.message}`,'message'));
                    live3dBtn.disabled=false;
                    live3dBtn.textContent='Compare in 3D →';
                }
            };
            actionsBar.prepend(live3dBtn);
        }
        const sourceBox=el('div');
        const cohortBox=el('div');
        detail.replaceChildren(el('h2',asset.target), el('p', asset.tags.join(' · ')), actionsBar, formBox, sourceBox, cohortBox);
        mountSourceImagePanel(sourceBox, ownerPack, asset.target);
        if(ownerPack==='core'){
            tool.request('/api/asset-design?'+new URLSearchParams({pack:'core',target:asset.target})).then(ctx=>{
                if(!cohortBox.isConnected||!ctx?.supported)return;
                const frag=document.createDocumentFragment();
                if(ctx.cohorts?.length){
                    const row=el('div',undefined,'actions');
                    row.append(el('small','3D cohort sheets:'));
                    for(const c of ctx.cohorts){
                        const a=el('a',`${c.title} (${c.id}) ↗`);
                        a.href=c.url;a.target='_blank';a.rel='noopener';
                        row.append(a);
                    }
                    frag.append(row);
                }
                if(ctx.captures?.length){
                    const capSec=el('div',undefined,'studio-views');
                    for(const cap of ctx.captures){
                        const wrap=el('div');
                        const media=ui.mediaFrame({src:cap.image,alt:`Minosoft capture for ${asset.target}`,variant:'studio',loading:'eager'});
                        wrap.append(media.frame,el('small',`Minosoft capture · composition ${(cap.compositionFingerprint||'').slice(0,12)}`));
                        capSec.append(wrap);
                    }
                    frag.append(capSec);
                }
                if(currentPerson?.role==='author'){
                    let curVer=ctx.design?.version||0;
                    const curProps=ctx.design?.properties||{};
                    const dsDetails=el('details');
                    dsDetails.append(el('summary',`Retained design properties (${ctx.designKey} · v${curVer})`));
                    const dsForm=el('form'),dsInputs={},dsMsg=el('p','','message');
                    for(const fieldName of ctx.designFields||['silhouette','material','palette','behavior','references','guidance']){
                        const lbl=el('label',fieldName),ta=el('textarea');
                        ta.rows=2;ta.maxLength=2000;ta.value=curProps[fieldName]||'';
                        lbl.append(ta);dsForm.append(lbl);dsInputs[fieldName]=ta;
                    }
                    const dsSave=el('button','Save design properties');dsSave.type='submit';
                    dsForm.append(dsSave,dsMsg);
                    dsForm.onsubmit=async ev=>{
                        ev.preventDefault();dsSave.disabled=true;dsMsg.textContent='Saving…';
                        try{
                            const saved=await tool.request('/api/asset-design',{
                                target:asset.target,
                                version:curVer,
                                properties:Object.fromEntries(Object.entries(dsInputs).map(([k,v])=>[k,v.value]))
                            });
                            curVer=saved.version;
                            dsDetails.querySelector('summary').textContent=`Retained design properties (${ctx.designKey} · v${curVer})`;
                            dsMsg.textContent=`Saved revision ${saved.version} to db/design-properties.json.`;
                            refresh();
                        }catch(err){dsMsg.textContent=err.message;}
                        finally{dsSave.disabled=false;}
                    };
                    dsDetails.append(dsForm);
                    frag.append(dsDetails);
                }
                cohortBox.replaceChildren(frag);
            }).catch(()=>{});
        }
        const pre = el('pre', JSON.stringify({properties:asset.properties, grading:asset.grading, metrics:asset.metrics, blockbenchSource:asset.authoring, modelBudget:asset.budget, source:asset.source, producer:asset.producer, recipe:asset.recipe}, null, 2));
        if(asset.budget?.checks?.length){const table=el('table'),header=el('tr');for(const text of ['Metric','Actual','Budget','Status'])header.append(el('th',text));table.append(header);for(const check of asset.budget.checks){const row=el('tr');for(const text of [check.metric,check.actual ?? 'Unmeasured',`${check.rule} ${check.limit}`,check.status])row.append(el('td',String(text)));table.append(row);}detail.append(table);}
        const techMeta=el('details');
        techMeta.append(el('summary','Technical properties & recipe JSON'),pre);
        detail.append(techMeta); detail.scrollIntoView({block:'nearest', behavior:'smooth'});
    };
    async function refresh() {
        controller?.abort(); controller = new AbortController();
        const signal = controller.signal, params = currentFilters();
        const targetPack = packSelect.value || 'core';
        void loadPorts(targetPack);
        const switchingPack = loadedPack !== targetPack || !grid.querySelector('.asset-tile');
        status.textContent = switchingPack ? 'Loading asset index…' : 'Filtering index…';
        status.dataset.busy = 'true';
        grid.dataset.busy = 'true';
        grid.setAttribute('aria-busy', 'true');
        if (switchingPack) grid.replaceChildren(...ui.skeletonTiles(12));
        previous.disabled = next.disabled = true;
        try {
            const response = await fetch('/api/assets?' + params, {signal}), data = await response.json();
            if (!response.ok) throw new Error(data.error || 'Could not load assets');
            if (signal.aborted) return;
            loadedPack = data.pack || 'core';
            delete status.dataset.busy;
            delete grid.dataset.busy;
            grid.removeAttribute('aria-busy');
            for (const [key, select] of Object.entries(selects)) {
                if (key === 'grade') continue;
                const selected = select.value || select.dataset.initial || ''; delete select.dataset.initial;
                const options = [el('option','All')]; options[0].value = '';
                for (const facet of data.facets[key] || []) { if (!facet.value) continue; const option = el('option',`${facet.value} (${facet.count})`); option.value = facet.value; options.push(option); }
                if (selected && !options.some(o => o.value === selected)) { const option = el('option',selected); option.value = selected; options.push(option); }
                select.replaceChildren(...options); select.value = selected;
            }
            properties.replaceChildren(...data.facets.property.map(p => { const option = el('option'); option.value = p.value + '='; return option; }));
            const formatLabelNode = raw => {
                const labelSpan = el('span');
                const str = String(raw || '');
                const parts = str.split(/([/_])/);
                for (let i = 0; i < parts.length; i++) {
                    if (!parts[i]) continue;
                    labelSpan.append(parts[i]);
                    if (parts[i] === '/' || parts[i] === '_') labelSpan.append(document.createElement('wbr'));
                }
                return labelSpan;
            };
            grid.replaceChildren(...data.assets.map(asset => {
                const tile = el('button', undefined, 'asset-tile'); tile.type = 'button'; tile.title = asset.target;
                const media = ui.mediaFrame({
                    src: '/api/asset-thumbnail?tile=1&target=' + encodeURIComponent(asset.target) + '&pack=' + encodeURIComponent(data.pack || 'core'),
                    alt: `Preview for ${asset.name || asset.target}`,
                    width: 128,
                    height: 128,
                    variant: 'tile',
                    fallbackLabel: 'No source image',
                    fallbackClass: 'asset-missing cf-media-fallback'
                });
                tile.append(media.frame, formatLabelNode(asset.name || asset.target), el('small', `${asset.kind} · ${asset.status}`));
                if(asset.metrics?.size)tile.append(el('small',asset.metrics.size.join(' × ')+' · '+asset.metrics.blocks+' blocks'));
                if(asset.metrics?.kind==='model')tile.append(el('small',`${asset.metrics.triangles ?? '?'} triangles · ${asset.metrics.bones ?? '?'} bones · ${asset.budget?.status || 'unconfigured'}`));
                if(asset.metrics?.kind==='texture')tile.append(el('small',`${asset.metrics.width} × ${asset.metrics.height} · ${asset.budget?.status || 'unconfigured'}`));
                if (asset.grading) tile.append(el('small', `${asset.grading.stale ? 'Stale grade: ' : ''}${asset.grading.grade} · ${asset.grading.classification}`));
                tile.onclick = () => show(asset); return tile;
            }));
            status.textContent = data.total ? `${data.pack || 'core'} · ${offset + 1}–${offset + data.assets.length} of ${data.total.toLocaleString()} assets` : 'No assets match. Clear or adjust filters.';
            previous.disabled = offset === 0; next.disabled = offset + data.assets.length >= data.total;
            const share = currentFilters();
            share.delete('offset');
            if (!document.querySelector('#mod-audit details[open],#registry details[open],#enigmatica details[open],#cohorts details[open]')) {
                history.replaceState(null, '', '#' + share);
                ContentForge.syncNavigation();
            }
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
        } catch (error) {
            if (error.name !== 'AbortError') {
                delete status.dataset.busy;
                delete grid.dataset.busy;
                grid.removeAttribute('aria-busy');
                status.textContent = error.message;
                if (!grid.querySelector('.asset-tile')) {
                    grid.replaceChildren(ui.loadState({state:'error',title:'Could not load assets',detail:error.message,onRetry:refresh}));
                }
            }
        }
    }
    const changed = () => { offset = 0; clearTimeout(timer); controller?.abort(); timer = setTimeout(refresh, 180); };
    for (const field of Object.values(filters)) field.addEventListener(field.tagName === 'SELECT' ? 'change' : 'input', changed);
    pageSize.onchange = changed;
    clear.onclick = () => { for (const [key,field] of Object.entries(filters)) { if(key==='pack')continue;field.value = ''; delete field.dataset.initial; } detail.replaceChildren(); changed(); };
    previous.onclick = () => { offset = Math.max(0, offset - Number(pageSize.value)); refresh(); };
    next.onclick = () => { offset += Number(pageSize.value); refresh(); };
    tool.on('domain:acted',()=>refresh());
    refresh();
});
