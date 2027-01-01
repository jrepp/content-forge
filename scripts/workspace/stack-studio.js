// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const stackSubViews={
    parity:'Target stack & E2 parity',
    lab:'Mod acceptance lab',
    corners:'Asset corners & polish',
    trajectory:'Trajectory & drift',
    ecology:'World ecology, palettes & shaders',
    e2index:'E2 1.79 reference index',
    packages:'Packages & builds',
    deps:'Dependency tracer',
    worldgen:'Cross-pack worldgen',
    directives:'Agent tasks',
    runtimes:'Runtimes & services'
};
const directiveRoles=['generation','testing','worldgen','integration','audit'];
const directivePriorities=['high','normal','low'];
const directiveFindings=[
    'missing-replacement','visual-defect','dependency-conflict',
    'worldgen-balance','budget-exceeded','minosoft-test-needed','style-guidance'
];
const directiveStatuses=['open','claimed','candidate-ready','verified','dismissed'];

ContentForge.register('stack',async (api,{scope,params,person})=>{
    const {root:panel,find:$}=api;
    const author=person?.role==='author';
    panel.replaceChildren(
        api.ui.el('p',{role:'status',class:'m-0 mb-3 font-mono text-xs text-muted'},'Loading multi-mod stack overview…'),
        api.ui.el('div',{class:'stack-grid','aria-hidden':'true'},...api.ui.skeletonCards(4,{lines:3}))
    );

    let state;
    async function reload(){
        state=await api.request('/api/multi-mod');
    }
    try{await reload();}
    catch(error){
        if(!api.signal.aborted){
            panel.replaceChildren(api.ui.loadState({
                state:'error',
                title:'Multi-mod author unavailable',
                detail:error.message,
                onRetry:()=>api.navigate(location.hash)
            }));
        }
        return;
    }
    if(api.signal.aborted)return;

    let sub=Object.hasOwn(stackSubViews,params.get('sub'))?params.get('sub'):'parity';
    let focusedPkg=params.get('pkg')||scope||'core';
    let selectedStack=params.get('stack')||state.stacks[0]?.id||'';
    let domainFilter=params.get('domain')||'';
    let statusFilter=params.get('status')||'';
    let roleFilter=params.get('role')||'';
    let queryText=params.get('q')||'';
    let composer=params.get('compose')==='1'?{
        pack:params.get('dpack')||scope||'core',
        scope:params.get('dscope')||'package',
        target:params.get('dtarget')||scope||'core',
        agentRole:params.get('drole')||'generation',
        priority:'normal',
        finding:params.get('dfinding')||'missing-replacement',
        stack:selectedStack,
        note:''
    }:null;
    let notice='',runtimeState=null,runtimeLoading=false,minosoftTrajectory=params.get('trajectory')||'default';
    let minosoftModpack='distant-horizons-bliss',minosoftTarget='both',activeLog=null,rconReplies=new Map();
    let resolvingDirective=null,ecologyState=null,ecologyLoading=false,ecologySection=params.get('esec')||'scenes';
    let trajectoryState=null,trajectoryLoading=false;
    let cornersState=null,cornersLoading=false,cornerViewMode=['cutaway','exploded','sheets'].includes(params.get('view'))?params.get('view'):'assembled',cornerRenderer=params.get('renderer')||'bliss',cornerSuiteFilter=params.get('suite')||'',cornerSizeMode=params.get('size')||'preset',focusedCornerId=params.get('corner')||'';

    let cornerFailure=false;
    function galleryLink(corner){
        const scene=corner?.id.match(/^corner-vista-(cherry|lush|seven|lantern|crimson|ashen)-/)?.[1];
        if(corner&&!scene)return '';
        const from=new URLSearchParams({studio:scope||'',suite:cornerSuiteFilter,view:cornerViewMode,size:cornerSizeMode,renderer:cornerRenderer,corner:focusedCornerId,q:queryText,status:statusFilter});
        return link('/'+route({area:'stack',sub:'vistas',scene:scene||'cherry',from:String(from)}),scene?'Minosoft captures →':'Biome vistas →');
    }
    async function loadCorners(){
        if(cornersLoading)return;
        cornersLoading=true;cornerFailure=false;
        render();
        try{
            const qp=new URLSearchParams();
            if(scope)qp.set('pack',scope);
            if(cornerSizeMode&&cornerSizeMode!=='preset')qp.set('size',cornerSizeMode);
            if(statusFilter==='issues')qp.set('issues','true');
            cornersState=await api.request('/api/corners?'+qp);
        }catch(error){cornerFailure=true;notice='Asset corners: '+error.message;}
        finally{cornersLoading=false;if(!api.signal.aborted)render();}
    }

    async function loadTrajectory(){
        if(trajectoryLoading)return;
        trajectoryLoading=true;
        render();
        try{
            const qp=new URLSearchParams({stack:selectedStack||'enigmatica_2_179'});
            if(scope)qp.set('pack',scope);
            if(roleFilter)qp.set('role',roleFilter);
            trajectoryState=await api.request('/api/trajectory?'+qp);
        }catch(error){notice='Trajectory: '+error.message;}
        finally{trajectoryLoading=false;if(!api.signal.aborted)render();}
    }

    async function loadEcology(){
        if(ecologyLoading)return;
        ecologyLoading=true;
        render();
        try{
            const qp=new URLSearchParams({stack:selectedStack||'enigmatica_2_179'});
            if(scope)qp.set('pack',scope);
            ecologyState=await api.request('/api/world-ecology?'+qp);
        }catch(error){notice='World ecology: '+error.message;}
        finally{ecologyLoading=false;if(!api.signal.aborted)render();}
    }

    async function loadRuntimes(){
        runtimeLoading=true;
        render();
        try{
            runtimeState=await api.request('/api/runtimes?'+new URLSearchParams({trajectory:minosoftTrajectory}));
            if(runtimeState.minosoft.modpacks.length&&!runtimeState.minosoft.modpacks.includes(minosoftModpack)){
                minosoftModpack=runtimeState.minosoft.modpacks[0];
            }
        }catch(error){notice='Runtime status: '+error.message;}
        finally{runtimeLoading=false;if(!api.signal.aborted)render();}
    }

    function syncUrl(){
        const next={sub};
        if(queryText)next.q=queryText;
        if(sub==='corners'){
            Object.assign(next,{view:cornerViewMode,renderer:cornerRenderer,size:cornerSizeMode});
            if(cornerSuiteFilter)next.suite=cornerSuiteFilter;
            if(focusedCornerId)next.corner=focusedCornerId;
            if(statusFilter)next.status=statusFilter;
        }
        if(sub==='deps'&&focusedPkg)next.pkg=focusedPkg;
        if(sub==='parity'||sub==='ecology'||sub==='trajectory'){
            if(selectedStack)next.stack=selectedStack;
            if(sub==='parity'){
                if(domainFilter)next.domain=domainFilter;
                if(statusFilter)next.status=statusFilter;
            }else if(sub==='ecology'&&ecologySection!=='scenes'){
                next.esec=ecologySection;
            }else if(sub==='trajectory'&&roleFilter){
                next.role=roleFilter;
            }
        }
        if(sub==='directives'){
            if(statusFilter)next.status=statusFilter;
            if(roleFilter)next.role=roleFilter;
        }
        if(sub==='runtimes'&&minosoftTrajectory!=='default')next.trajectory=minosoftTrajectory;
        api.navigate(studioURL(scope,'stack',next),true);
    }

    function badge(label,tone=''){
        return `<span class="cf-badge" data-tone="${tone==='ok'?'mint':tone==='warn'?'gold':'neutral'}">${esc(label)}</span>`;
    }

    function openComposer(preset){
        composer={
            pack:preset.pack||scope||'core',
            scope:preset.scope||'package',
            target:preset.target||preset.pack||'core',
            agentRole:preset.agentRole||'generation',
            priority:preset.priority||'normal',
            finding:preset.finding||'missing-replacement',
            stack:preset.stack||selectedStack||'',
            returnUrl:preset.returnUrl||(location.pathname+location.hash),
            note:preset.note||''
        };
        render();
        $('#directiveNote')?.focus();
    }

    function renderComposer(){
        if(!composer)return '';
        const packIds=[...new Set(['core',...state.packages.map(p=>p.id)])];
        return `<form class="stack-form" id="directiveForm">
            <div class="between"><h3>Queue task for generation or testing agent</h3>
            <button type="button" id="closeComposer">Cancel</button></div>
            <div class="stack-form-row">
                <label>Package <select data-domain="pack" name="pack">${packIds.map(id=>`<option value="${esc(id)}" ${id===composer.pack?'selected':''}>${esc(id)}</option>`).join('')}</select></label>
                <label>Scope <select data-domain="stack-slot" name="scope">${['asset','package','worldgen','stack-target'].map(s=>`<option value="${s}" ${s===composer.scope?'selected':''}>${s}</option>`).join('')}</select></label>
                <label>Agent role <select data-domain="actor" name="agentRole">${directiveRoles.map(r=>`<option value="${r}" ${r===composer.agentRole?'selected':''}>${r}</option>`).join('')}</select></label>
                <label>Priority <select data-domain="directive" name="priority">${directivePriorities.map(p=>`<option value="${p}" ${p===composer.priority?'selected':''}>${p}</option>`).join('')}</select></label>
                <label>Finding <select data-domain="directive" name="finding">${directiveFindings.map(f=>`<option value="${f}" ${f===composer.finding?'selected':''}>${f}</option>`).join('')}</select></label>
                <label>Target path or slot ID <input name="target" required value="${esc(composer.target)}"></label>
            </div>
            <label>Feedback and instructions for agent
                <textarea id="directiveNote" name="note" required maxlength="4000" placeholder="Describe what to generate, fix, integrate, or verify in Minosoft…">${esc(composer.note)}</textarea>
            </label>
            <div class="between"><small>Task orchestration only · Does not alter catalog grades or release approval</small>
            <button type="submit" class="primary">Queue agent task</button></div>
        </form>`;
    }

    function renderParity(){
        const stack=state.stacks.find(s=>s.id===selectedStack)||state.stacks[0];
        if(!stack)return '<section class="box"><p>No target stacks configured in stack-targets.json.</p></section>';
        const pkgById=new Map(state.packages.map(p=>[p.id,p]));
        const domains=[...new Set(stack.entries.map(e=>e.domain))].sort();
        const q=queryText.trim().toLowerCase();
        const entries=stack.entries.filter(e=>{
            if(scope&&!e.packages.includes(scope))return false;
            if(domainFilter&&e.domain!==domainFilter)return false;
            if(statusFilter&&e.status!==statusFilter)return false;
            if(q&&![e.id,e.legacyMod,e.domain,e.notes,...e.packages].join(' ').toLowerCase().includes(q))return false;
            return true;
        });
        const readyCount=(stack.counts.byStatus.integrated||0)+(stack.counts.byStatus.verified||0);
        return `<div class="stack-filters">
            <label>Stack <select data-domain="stack-slot" id="pickStack">${state.stacks.map(s=>`<option value="${esc(s.id)}" ${s.id===stack.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>
            <label>Domain <select data-domain="stack-slot" id="pickDomain"><option value="">All domains</option>${domains.map(d=>`<option value="${esc(d)}" ${d===domainFilter?'selected':''}>${esc(d)}</option>`).join('')}</select></label>
            <label>Status <select data-domain="status" id="pickStatus"><option value="">All statuses</option>${['unmapped','planned','in-progress','integrated','verified'].map(s=>`<option value="${s}" ${s===statusFilter?'selected':''}>${s}</option>`).join('')}</select></label>
            <input type="search" id="stackSearch" placeholder="Filter legacy mod, slot or package…" aria-label="Filter target stack" value="${esc(queryText)}">
        </div>
        <p>${esc(stack.baseline)} → ${esc(stack.consumer)} · <strong>${readyCount} / ${stack.counts.total}</strong> integrated or verified · ${stack.counts.byStatus['in-progress']||0} in progress · ${(stack.counts.byStatus.planned||0)+(stack.counts.byStatus.unmapped||0)} planned or unmapped</p>
        <div class="stack-grid">${entries.map(e=>{
            const tone=['integrated','verified'].includes(e.status)?'ok':e.status==='in-progress'?'':'warn';
            const pkgWarnings=e.packages.flatMap(id=>pkgById.get(id)?.readinessIssues.map(w=>id+': '+w)||[]);
            const suggestedRole=['integrated','verified'].includes(e.status)?'testing':e.domain==='worldgen'?'worldgen':'generation';
            const suggestedFinding=e.packages.length?'minosoft-test-needed':'missing-replacement';
            return `<article class="stack-card">
                <div class="stack-badges">${badge(e.domain)}${badge(e.status,tone)}${e.priority==='high'?badge('high priority','warn'):''}</div>
                <h3>${esc(e.legacyMod)}</h3>
                <small class="mono">${esc(e.id)}</small>
                <p>${esc(e.notes)}</p>
                <a href="/#area=stack&amp;sub=e2index&amp;e2slot=${encodeURIComponent(e.id)}">Review source mods →</a>
                <div class="stack-chips"><small>Packages:</small>${e.packages.length?e.packages.map(id=>{
                    const known=pkgById.get(id);
                    return `<button type="button" data-domain="pack" data-trace-pkg="${esc(id)}">${esc(id)}${known&&known.status==='attention'?' !':''}</button>`;
                }).join(''):badge('No replacement mapped','warn')}</div>
                ${e.dependsOn.length?`<div class="stack-chips"><small>Depends on:</small>${e.dependsOn.map(d=>badge(d)).join('')}</div>`:''}
                ${e.dependents.length?`<div class="stack-chips"><small>Unlocks:</small>${e.dependents.map(d=>badge(d)).join('')}</div>`:''}
                ${pkgWarnings.map(w=>`<small class="warm">${esc(w)}</small>`).join('')}
                <div class="stack-chips">
                    ${e.packages[0]&&pkgById.get(e.packages[0])?.origin==='authored'?link('/assets'+route({pack:e.packages[0]}),'Browse assets'):''}
                    <button type="button" data-queue-slot="${esc(e.id)}" data-pack="${esc(e.packages[0]||'core')}" data-role="${suggestedRole}" data-finding="${suggestedFinding}">Assign agent</button>
                    <button type="button" data-inspect-ref="${esc(`forge:stack-slot/${stack.id}/${e.id}`)}">Journey</button>
                    <button type="button" data-select-ref="${esc(`forge:stack-slot/${stack.id}/${e.id}`)}">${api.selection.has(`forge:stack-slot/${stack.id}/${e.id}`)?'Selected ✓':'+ Select'}</button>
                </div>
            </article>`;
        }).join('')||'<section class="box"><p>No target stack entries match these filters.</p></section>'}</div>`;
    }

    function renderCorners(){
        if(!cornersState&&!cornersLoading&&!cornerFailure){void loadCorners();}
        if(cornersLoading&&!cornersState){
            return '<section class="box"><p role="status">Assembling 1x–4x asset corners &amp; biome vistas and evaluating Z-fighting, UV-lock, seams, value collapse, and LabPBR polish…</p></section>';
        }
        if(!cornersState)return '<section class="box"><p>Asset corners unavailable.</p><button id="refreshCornersBtn">Retry</button></section>';
        const s=cornersState.summary;
        const suites=cornersState.suites||[];
        const sizeParam=cornerSizeMode&&cornerSizeMode!=='preset'?`&size=${encodeURIComponent(cornerSizeMode)}`:'';
        const q=queryText.trim().toLowerCase();
        const list=cornersState.corners.filter(c=>{
            if(cornerSuiteFilter&&c.suiteId!==cornerSuiteFilter)return false;
            if(q&&!`${c.id} ${c.title} ${c.size||''} ${c.suiteTitle||''} ${c.packs.join(' ')} ${c.distinctAssets.join(' ')}`.toLowerCase().includes(q))return false;
            return true;
        });
        const selCount=api.selection.peek().length;
        const focusedCorner=focusedCornerId?list.find(c=>c.id===focusedCornerId):null;

        const renderFocusedCompare=()=>{
            if(!focusedCorner)return '';
            const fc=focusedCorner;
            const d=fc.diagnostics;
            const dims=(fc.dimensions||[4,3,4]).join('×');
            const activeSz=fc.size||'1x';
            const vTag=encodeURIComponent((fc.snapshot||'').slice(0,10)+'-'+activeSz);
            return `<section class="stack-card" id="corner-comparison" tabindex="-1">
                <div class="between">
                    <div>
                        <div class="stack-badges">
                            ${badge(fc.suiteTitle||fc.suiteId)}
                            ${badge(`${activeSz.toUpperCase()} · ${dims} (${fc.placementCount} vox)`,activeSz!=='1x'?'ok':'')}
                            ${badge(d.status,d.counts.bug>0||d.counts['visual-bug']>0?'warn':d.clean?'ok':'')}
                            ${badge(`LabPBR ${fc.pbrTextureCount||0}/${fc.textureCount||0} tex`,fc.pbrTextureCount===fc.textureCount?'ok':'warn')}
                            ${fc.packs.map(p=>badge(p)).join('')}
                        </div>
                        <h3>Default vs Bliss 3-View Inspection · ${esc(fc.title)}</h3>
                        <p>${esc(fc.description)}</p>
                    </div>
                    <div class="stack-chips">
                        <small class="mono">Scale:</small>
                        ${[['preset',`Native (${fc.nativeSize||'1x'})`],['1x','1×'],['2x','2×'],['3x','3×'],['4x','4×']].map(([sz,lbl])=>`<button type="button" data-csize="${sz}" ${cornerSizeMode===sz?'class="primary"':''}>${esc(lbl)}</button>`).join('')}
                        ${fc.proofs.webglReviewUrl?link(fc.proofs.webglReviewUrl,'Default 3D ↗'):''}
                        ${fc.proofs.webglBlissReviewUrl?link(fc.proofs.webglBlissReviewUrl,'Bliss (LabPBR) 3D ↗'):''}
                        ${galleryLink(fc)}<button type="button" id="closeFocusedCornerBtn">Close compare</button>
                    </div>
                </div>
                <small class="mono">Row 1 · Default Renderer (Vanilla diffuse · ${esc(activeSz.toUpperCase())} ${esc(dims)})</small>
                <div class="stack-grid">
                    ${[['assembled','01 · Assembled (Default)'],['cutaway','02 · Interior cutaway (Default)'],['exploded','03 · Exploded seams (Default)']].map(([mode,lbl])=>`<div>
                        <small class="mono">${esc(lbl)}</small>
                        <img src="/api/corner-image.png?id=${encodeURIComponent(fc.id)}&amp;view=${mode}&amp;renderer=default${sizeParam}&amp;v=${vTag}" alt="${esc(fc.title+' '+lbl)}" width="360" height="360">
                    </div>`).join('')}
                </div>
                <small class="mono">Row 2 · Bliss Renderer (LabPBR 1.3 normals, metallic F0, 3D shadows, point lights &amp; bloom · ${esc(activeSz.toUpperCase())} ${esc(dims)})</small>
                <div class="stack-grid">
                    ${[['assembled','01 · Assembled (Bliss)'],['cutaway','02 · Interior cutaway (Bliss)'],['exploded','03 · Exploded seams (Bliss)']].map(([mode,lbl])=>`<div>
                        <small class="mono">${esc(lbl)}</small>
                        <img src="/api/corner-image.png?id=${encodeURIComponent(fc.id)}&amp;view=${mode}&amp;renderer=bliss${sizeParam}&amp;v=${vTag}" alt="${esc(fc.title+' '+lbl)}" width="360" height="360">
                    </div>`).join('')}
                </div>
                <div class="stack-chips"><small>Co-located assets (${fc.distinctAssetCount}):</small>${fc.distinctAssets.map(a=>badge(a)).join('')}</div>
                ${d.findings.length?`<div class="stack-grid">${d.findings.map(f=>`<article class="box">
                    <div class="stack-badges">${badge(f.severity,f.severity==='polish'?'':'warn')}${badge(f.code)}${f.pack?badge(f.pack):''}</div>
                    <strong>${esc(f.title)}</strong>
                    <p>${esc(f.detail)}</p>
                    ${f.suggestedCommand?`<code class="mono">${esc(f.suggestedCommand)}</code>`:''}
                </article>`).join('')}</div>`:'<p>Clean corner: 0 geometry, Z-fighting, UV-lock, seam, OKLCH harmony, or LabPBR findings.</p>'}
            </section>`;
        };

        const renderContactSheetsView=()=>`<div class="stack-grid">${suites.filter(st=>!cornerSuiteFilter||st.id===cornerSuiteFilter).map(st=>{
            const defUrl=st.contactImageUrl||`/api/corner-image.png?id=${encodeURIComponent(st.id)}&view=contact&renderer=default${sizeParam}`;
            const blissUrl=st.contactBlissImageUrl||`/api/corner-image.png?id=${encodeURIComponent(st.id)}&view=contact&renderer=bliss${sizeParam}`;
            return `<article class="stack-card">
            <div class="stack-badges">
                ${badge(`${st.cornerCount} corners`)}
                ${(st.sizes||[]).map(sz=>badge(sz.toUpperCase(),sz!=='1x'?'ok':'')).join('')}
                ${badge(`${st.cleanCount} clean`,st.bugCount===0?'ok':'warn')}
                ${st.bugCount?badge(`${st.bugCount} bug`,'warn'):''}
                ${st.visualBugCount?badge(`${st.visualBugCount} visual`,'warn'):''}
                ${st.polishCount?badge(`${st.polishCount} polish`):''}
            </div>
            <h3>${esc(st.title)}</h3>
            <p>${esc(st.description)}</p>
            ${cornerRenderer==='split'
                ?`<div class="stack-grid">
                    <div><small class="mono">Default (Vanilla)</small><a href="${esc(defUrl)}" target="_blank" rel="noopener"><img src="${esc(defUrl)}" alt="${esc(st.title+' Default contact sheet')}" loading="lazy"></a></div>
                    <div><small class="mono">Bliss (LabPBR + Bloom)</small><a href="${esc(blissUrl)}" target="_blank" rel="noopener"><img src="${esc(blissUrl)}" alt="${esc(st.title+' Bliss contact sheet')}" loading="lazy"></a></div>
                  </div>`
                :`<a href="${esc((cornerRenderer==='bliss'?st.webglBlissReviewUrl:st.webglReviewUrl)||(cornerRenderer==='bliss'?blissUrl:defUrl))}" target="_blank" rel="noopener">
                    <img src="${esc(cornerRenderer==='bliss'?blissUrl:defUrl)}" alt="${esc(st.title+' contact sheet')}" loading="lazy">
                  </a>`}
            <div class="stack-chips">
                ${st.webglReviewUrl?link(st.webglReviewUrl,'Default 3D ↗'):''}
                ${st.webglBlissReviewUrl?link(st.webglBlissReviewUrl,'Bliss 3D ↗'):''}
                <a class="btn" href="${esc(defUrl)}" target="_blank" rel="noopener">Default PNG ↗</a>
                <a class="btn" href="${esc(blissUrl)}" target="_blank" rel="noopener">Bliss PNG ↗</a>
                <button type="button" data-csuite="${esc(st.id)}" data-switch-grid="1">Browse ${st.cornerCount} cards</button>
            </div>
        </article>`;}).join('')}</div>`;

        return `<div class="stack-filters">
            <div class="stack-chips">
                ${s.materialPack?badge(s.materialPack,'ok'):''}
                <small class="mono">Suite:</small>
                <button type="button" data-csuite="" ${!cornerSuiteFilter?'class="primary"':''}>All (${cornersState.corners.length})</button>
                ${suites.map(st=>`<button type="button" data-csuite="${esc(st.id)}" ${cornerSuiteFilter===st.id?'class="primary"':''}>${esc(st.shortLabel||st.id)} (${st.cornerCount})</button>`).join('')}
            </div>
        </div>
        <div class="stack-filters">
            <div class="stack-chips">
                <small class="mono">Size:</small>
                ${[
                    ['preset','Preset (1× alcoves · 3×–4× biome vistas)'],
                    ['1x','1× (4×4)'],
                    ['2x','2× (8×8)'],
                    ['3x','3× (12×12)'],
                    ['4x','4× (16×16)']
                ].map(([sz,lbl])=>`<button type="button" data-csize="${sz}" ${cornerSizeMode===sz?'class="primary"':''}>${esc(lbl)}</button>`).join('')}
            </div>
            <div class="stack-chips">
                <small class="mono">Renderer:</small>
                <button type="button" data-crenderer="default" ${cornerRenderer==='default'?'class="primary"':''}>Default (Vanilla)</button>
                <button type="button" data-crenderer="bliss" ${cornerRenderer==='bliss'?'class="primary"':''}>Bliss (LabPBR)</button>
                <button type="button" data-crenderer="split" ${cornerRenderer==='split'?'class="primary"':''}>Default ↔ Bliss Split</button>
            </div>
        </div>
        <div class="stack-filters">
            <div class="stack-chips">
                <button type="button" data-cview="assembled" ${cornerViewMode==='assembled'?'class="primary"':''}>Assembled</button>
                <button type="button" data-cview="cutaway" ${cornerViewMode==='cutaway'?'class="primary"':''}>Interior cutaway</button>
                <button type="button" data-cview="exploded" ${cornerViewMode==='exploded'?'class="primary"':''}>Exploded seams</button>
                <button type="button" data-cview="sheets" ${cornerViewMode==='sheets'?'class="primary"':''}>Suite contact sheets (${suites.length})</button>
            </div>
            <input type="search" id="stackSearch" placeholder="Filter corner, size, pack, or placed asset…" aria-label="Filter asset corners" value="${esc(queryText)}">
            ${author?'<button type="button" class="primary" id="rebuildCornersBtn">Rebuild PNGs &amp; 3D sheets</button>':''}
            ${author&&selCount?`<button type="button" class="primary" id="composeSelectionCornerBtn">Compose ${esc(cornerSizeMode==='preset'?'auto':cornerSizeMode)} corner from selection (${selCount})</button>`:''}
            <button type="button" id="refreshCornersBtn">Refresh</button>
        </div>
        <div class="stack-chips corner-counts" role="status">
            <strong>Source layouts · ${list.length} of ${s.totalCorners} corners</strong>
            ${badge(list.filter(c=>c.diagnostics.clean).length+' clean','ok')}
            ${[['bug','bugs'],['visual-bug','visual issues'],['polish','polish']].map(([key,label])=>{
                const total=list.reduce((n,c)=>n+c.diagnostics.counts[key],0);
                return badge(total+' '+label,total?'warn':'');
            }).join('')}
        </div>
        ${list.some(c=>c.suiteId==='asset-corners-005')?`<small>${s.materialPack?'These findings include the E2 material pack.':'Studio findings apply to source packs.'} The Stage 8 review uses separate materials and layouts. ${galleryLink()}</small>`:''}
        ${renderFocusedCompare()}
        ${cornerViewMode==='sheets'?renderContactSheetsView():`<div class="stack-grid corner-cards">${list.map(c=>{
            const d=c.diagnostics;
            const tone=d.counts.bug>0||d.counts['visual-bug']>0?'warn':d.clean?'ok':'';
            const dims=(c.dimensions||[4,3,4]).join('×');
            const activeSz=c.size||'1x';
            const vTag=encodeURIComponent((c.snapshot||'').slice(0,10)+'-'+activeSz);
            const defImgUrl=`/api/corner-image.png?id=${encodeURIComponent(c.id)}&view=${encodeURIComponent(cornerViewMode)}&renderer=default${sizeParam}&v=${vTag}`;
            const blissImgUrl=`/api/corner-image.png?id=${encodeURIComponent(c.id)}&view=${encodeURIComponent(cornerViewMode)}&renderer=bliss${sizeParam}&v=${vTag}`;
            const activeWebglUrl=cornerRenderer==='default'?c.proofs.webglReviewUrl:(c.proofs.webglBlissReviewUrl||c.proofs.webglReviewUrl);
            const imgDim=activeSz==='4x'||activeSz==='3x'?340:300;
            return `<article class="stack-card">
                <div class="stack-badges">
                    ${badge(c.suiteId.replace('asset-corners-','#'))}
                    ${badge(`${activeSz.toUpperCase()} · ${dims}`,activeSz!=='1x'?'ok':'')}
                    ${badge(d.status,tone)}
                    ${badge(`PBR ${c.pbrTextureCount||0}/${c.textureCount||0}`,c.pbrTextureCount===c.textureCount?'ok':'warn')}
                    ${c.packs.map(p=>badge(p)).join('')}
                </div>
                <h3>${esc(c.title)}</h3>
                <p>${esc(c.description)}</p>
                ${cornerRenderer==='split'
                    ?`<div class="stack-grid">
                        <button type="button" data-focus-corner="${esc(c.id)}" title="Compare Default vs Bliss"><small class="mono">Default (${esc(activeSz)})</small><img src="${esc(defImgUrl)}" alt="${esc(c.title+' Default')}" width="180" height="180" loading="lazy"></button>
                        <button type="button" data-focus-corner="${esc(c.id)}" title="Compare Default vs Bliss"><small class="mono">Bliss (${esc(activeSz)})</small><img src="${esc(blissImgUrl)}" alt="${esc(c.title+' Bliss')}" width="180" height="180" loading="lazy"></button>
                      </div>`
                    :`<button type="button" data-focus-corner="${esc(c.id)}" title="Open Default vs Bliss 3-view comparison">
                        <img src="${esc(cornerRenderer==='bliss'?blissImgUrl:defImgUrl)}" alt="${esc(c.title+' '+cornerRenderer)}" width="${imgDim}" height="${imgDim}" loading="lazy">
                      </button>`}
                <div class="stack-chips"><small class="mono">${c.placementCount} voxels ·</small>${c.distinctAssets.slice(0,9).map(a=>`<small class="mono">${esc(a.split(':')[1]||a)}</small>`).join(' · ')}</div>
                ${d.findings.length?d.findings.slice(0,3).map(f=>`<small class="${f.severity==='polish'?'':'warm'}">[${esc(f.severity)}] ${esc(f.title)}</small>`).join(''):'<small>Clean: 0 Z-fighting, UV-lock, seam, harmony, or PBR issues.</small>'}
                <div class="stack-chips">
                    <button type="button" class="primary" data-focus-corner="${esc(c.id)}">Default vs Bliss</button>
                    ${galleryLink(c)}
                    ${activeWebglUrl?link(activeWebglUrl,cornerRenderer==='default'?'Default 3D ↗':'Bliss 3D ↗'):''}
                    <button type="button" data-inspect-ref="${esc(c.uri)}">Journey</button>
                    <button type="button" data-select-ref="${esc(c.uri)}">${api.selection.has(c.uri)?'Selected ✓':'+ Select'}</button>
                    ${d.findings.length?`<button type="button" data-queue-gap="${esc(c.id)}" data-pack="${esc(c.packs.find(p=>p!=='core')||'core')}" data-note="${esc(d.findings.map(f=>f.title).join('; '))}">Assign fix</button>`:''}
                </div>
            </article>`;
        }).join('')||'<section class="box"><p>No asset corners match filter.</p></section>'}</div>`}`;
    }

    function renderTrajectory(){
        if(!trajectoryState&&!trajectoryLoading){void loadTrajectory();}
        if(trajectoryLoading&&!trajectoryState){
            return '<section class="box"><p role="status">Synthesizing 4-stage evidence matrix, drift blockers, and executable agent playbook…</p></section>';
        }
        if(!trajectoryState)return '<section class="box"><p>Trajectory planner unavailable.</p></section>';
        const autoCount=trajectoryState.batchSpec?.steps?.length||0;
        return `<div class="stack-filters">
            <label>Agent role <select data-domain="actor" id="pickRole">
                <option value="">All roles</option>
                ${directiveRoles.map(r=>`<option value="${r}" ${roleFilter===r?'selected':''}>${r}</option>`).join('')}
            </select></label>
            ${author?`<button type="button" class="primary" id="reconcilePacksBtn">Reconcile editable packs (${trajectoryState.liveEditablePacks.length})</button>`:''}
            ${author&&autoCount?`<button type="button" class="primary" id="runAutoBatchBtn">Run automated T3/T4 batch (${autoCount})</button>`:''}
            <button type="button" id="refreshTrajectoryBtn">Refresh</button>
        </div>
        <p><strong>${trajectoryState.scopedPacks.length}</strong> packs in scope (${trajectoryState.liveEditablePacks.length} live-editable · ${trajectoryState.jarPinnedPacks.length} JAR-pinned: <small class="mono">${esc(trajectoryState.jarPinnedPacks.join(', ')||'none')}</small>)</p>
        <div class="stack-grid">${trajectoryState.stages.map(st=>{
            const tone=st.state==='done'?'ok':st.state==='attention'?'warn':'';
            const metricBadges=Object.entries(st.metrics||{}).filter(([,v])=>typeof v==='number'||typeof v==='string').slice(0,5);
            return `<article class="stack-card">
                <div class="stack-badges">${badge(`${st.step} · ${st.id}`)}${badge(st.state,tone)}${badge(`Ceiling T${st.evidenceCeiling.rank} · ${st.evidenceCeiling.id}`)}</div>
                <h3>${esc(st.title)}</h3>
                <small>${esc(st.hint)}</small>
                <div class="stack-chips">${metricBadges.map(([k,v])=>badge(`${k}: ${v}`)).join('')}</div>
                ${st.blockers.length?st.blockers.map(b=>`<small class="warm">${esc(b)}</small>`).join(''):'<small>No blockers at this stage.</small>'}
            </article>`;
        }).join('')}</div>
        <h3>Generated agent playbook (${trajectoryState.playbook.length} step${trajectoryState.playbook.length===1?'':'s'})</h3>
        <div class="stack-grid">${trajectoryState.playbook.map(step=>`<article class="stack-card">
            <div class="stack-badges">${badge(step.id)}${badge(step.stage)}${badge(step.automated?'automated T3/T4':'gated review/runtime',step.automated?'ok':'warn')}${badge(step.evidenceTier)}</div>
            <h3>${esc(step.title)}</h3>
            <code class="mono">${esc(step.cli)}</code>
            ${author&&step.automated&&step.command?`<div class="stack-chips"><button type="button" data-run-step="${esc(step.id)}">Run step</button></div>`:''}
        </article>`).join('')||'<section class="box"><p>No pending remediation steps.</p></section>'}</div>`;
    }

    function renderEcology(){
        if(!ecologyState&&!ecologyLoading){void loadEcology();}
        if(ecologyLoading&&!ecologyState){
            return '<section class="box"><p role="status">Analyzing 3D .nbt structures, block adjacencies, OKLCH palettes, and LabPBR shader grading…</p></section>';
        }
        if(!ecologyState)return '<section class="box"><p>World ecology data unavailable.</p></section>';
        const s=ecologyState.summary;
        const q=queryText.trim().toLowerCase();
        const swatchSpan=(hex,title)=>`<span class="cf-swatch" title="${esc(title||hex)}" style="background-color:${esc(hex)}"></span>`;

        const renderScenesList=()=>{
            const list=ecologyState.scenes.filter(sc=>!q||[sc.id,sc.pack,...sc.biomes,...sc.topBlocks.map(b=>b.id)].join(' ').toLowerCase().includes(q));
            return `<div class="stack-grid">${list.map(sc=>{
                const r=sc.palette.ratio60_30_10;
                const cg=sc.shaderProfile.colorGrading;
                const fx=sc.shaderProfile.effects;
                const pbr=sc.shaderProfile.pbrReadiness;
                const swatches=[...sc.palette.tiers.dominantBase,...sc.palette.tiers.secondaryStructure,...sc.palette.tiers.focalAccents].slice(0,8);
                return `<article class="stack-card">
                    <div class="stack-badges">${badge(sc.pack)}${badge(`${sc.size.join('×')} · ${sc.totalBlocks} vox`)}${badge(`LabPBR ${Math.round(pbr.coverageRatio*100)}%`,pbr.status==='complete'?'ok':'warn')}</div>
                    <h3>${esc(sc.id)}</h3>
                    <small class="mono">60-30-10 (${Math.round(r.dominant*100)}% / ${Math.round(r.secondary*100)}% / ${Math.round(r.accent*100)}%) · ${esc(sc.palette.metrics.mood)} (${esc(sc.palette.metrics.temperatureLabel)})</small>
                    <div class="cf-swatch-grid">${swatches.map(sw=>swatchSpan(sw.hex,`${sw.id} · ${sw.hex} (${Math.round(sw.share*100)}%)`)).join('')}</div>
                    <small class="mono">Shader: ${esc(cg.contrastCurve)} · EV ${esc(cg.exposureBias)} · Lift ${cg.shadowLift} · Bloom ${fx.bloomIntensity} · SSS ${fx.subsurfaceScatteringWeight}</small>
                    <div class="stack-chips"><small>Split-tone:</small>${swatchSpan(cg.splitToning.shadowTintHex,'Shadow '+cg.splitToning.shadowTintHex)}${swatchSpan(cg.splitToning.highlightTintHex,'Highlight '+cg.splitToning.highlightTintHex)}<small>Mods:</small>${sc.connectedPacks.map(p=>badge(p)).join('')}</div>
                    <div class="stack-chips">
                        <button type="button" data-inspect-ref="${esc(sc.uri)}">Journey</button>
                        <button type="button" data-select-ref="${esc(sc.uri)}">${api.selection.has(sc.uri)?'Selected ✓':'+ Select'}</button>
                    </div>
                </article>`;
            }).join('')||'<section class="box"><p>No scenes match filter.</p></section>'}</div>`;
        };

        const renderBiomesList=()=>{
            const list=ecologyState.biomes.filter(b=>!q||[b.id,b.label,...b.connectedPacks,...b.structures.map(x=>x.id)].join(' ').toLowerCase().includes(q));
            return `<div class="stack-grid">${list.map(b=>{
                const cg=b.shaderProfile.colorGrading;
                const swatches=[...b.palette.tiers.dominantBase,...b.palette.tiers.secondaryStructure,...b.palette.tiers.focalAccents].slice(0,8);
                return `<article class="stack-card">
                    <div class="stack-badges">${badge(b.origin,b.origin==='mod-authored'?'ok':'')}${badge(`${b.structureCount} structures`,b.structureCount?'ok':'warn')}${badge(`Temp ${b.temperature}`)}</div>
                    <h3>${esc(b.label)}</h3>
                    <small class="mono">${esc(b.id)} · ${esc(b.palette.metrics.mood)} · ${esc(b.palette.metrics.temperatureLabel)}</small>
                    <div class="cf-swatch-grid">${swatches.map(sw=>swatchSpan(sw.hex,`${sw.id} · ${sw.hex}`)).join('')}</div>
                    <div class="stack-chips"><small>Atmosphere:</small>${swatchSpan(b.effects.skyColor,'Sky '+b.effects.skyColor)}${swatchSpan(b.effects.fogColor,'Fog '+b.effects.fogColor)}${swatchSpan(b.effects.waterColor,'Water '+b.effects.waterColor)}<small>Split-tone:</small>${swatchSpan(cg.splitToning.shadowTintHex,'Shadow')}${swatchSpan(cg.splitToning.highlightTintHex,'Highlight')}</div>
                    <div class="stack-chips">
                        <button type="button" data-inspect-ref="${esc(b.uri)}">Journey</button>
                        <button type="button" data-select-ref="${esc(b.uri)}">${api.selection.has(b.uri)?'Selected ✓':'+ Select'}</button>
                    </div>
                </article>`;
            }).join('')}</div>`;
        };

        const renderAdjacenciesList=()=>{
            const list=ecologyState.crossModAdjacencies.filter(a=>!q||`${a.blockA} ${a.blockB} ${a.harmony.relation} ${a.scenes.join(' ')}`.toLowerCase().includes(q));
            return `<div class="stack-grid">${list.map(a=>{
                const tone=a.harmony.quality==='harmonious'?'ok':'warn';
                return `<article class="stack-card">
                    <div class="stack-badges">${badge(`${a.contactFaces} shared faces`)}${badge(a.harmony.relation,tone)}${badge(a.pbrContinuity,a.pbrContinuity==='matched-pbr'?'ok':'warn')}</div>
                    <h3>${esc(a.blockA)} ↔ ${esc(a.blockB)}</h3>
                    <div class="stack-chips">${swatchSpan(a.hexA,a.blockA+' '+a.hexA)}<small class="mono">${esc(a.hexA)}</small><span>↔</span>${swatchSpan(a.hexB,a.blockB+' '+a.hexB)}<small class="mono">${esc(a.hexB)}</small><small class="mono">|dL|=${a.harmony.deltaL} · Score ${a.harmony.score}</small></div>
                    <p>${esc(a.harmony.note)}</p>
                    <small class="mono">Scenes: ${esc(a.scenes.join(', '))}</small>
                </article>`;
            }).join('')||'<section class="box"><p>No cross-mod adjacencies match filter.</p></section>'}</div>`;
        };

        const renderGapsList=()=>{
            const list=ecologyState.gaps.filter(g=>!q||`${g.kind} ${g.pack} ${g.target} ${g.title}`.toLowerCase().includes(q));
            return `<div class="stack-grid">${list.map(g=>`<article class="stack-card">
                <div class="stack-badges">${badge(g.kind,g.priority==='high'?'warn':'')}${badge(g.pack)}${g.priority==='high'?badge('high priority','warn'):''}</div>
                <h3>${esc(g.title)}</h3>
                <p>${esc(g.recommendation)}</p>
                <div class="stack-chips">
                    ${author&&g.canAutoSync?`<button type="button" class="primary" data-sync-pbr="${esc(g.pack)}">Sync LabPBR (_n/_s)</button>`:''}
                    ${author&&g.canAutoAuthor?`<button type="button" class="primary" data-author-variant="${esc(g.target)}">Author slab & stairs</button>`:''}
                    <button type="button" data-queue-gap="${esc(g.target)}" data-pack="${esc(g.pack)}" data-note="${esc(g.recommendation)}">Assign agent</button>
                    <button type="button" data-inspect-ref="${esc(g.refUri)}">Journey</button>
                </div>
            </article>`).join('')||'<section class="box"><p>No world ecology gaps match filter.</p></section>'}</div>`;
        };

        return `<div class="stack-filters">
            <div class="stack-chips">
                <button type="button" data-esec="scenes" ${ecologySection==='scenes'?'class="primary"':''}>3D Scenes & Shaders (${ecologyState.scenes.length})</button>
                <button type="button" data-esec="biomes" ${ecologySection==='biomes'?'class="primary"':''}>Biomes & Strata (${ecologyState.biomes.length})</button>
                <button type="button" data-esec="adjacencies" ${ecologySection==='adjacencies'?'class="primary"':''}>Cross-Mod Adjacency (${s.crossModAdjacencyPairs})</button>
                <button type="button" data-esec="gaps" ${ecologySection==='gaps'?'class="primary"':''}>Gaps & Opportunities (${s.gapCount})</button>
            </div>
            <input type="search" id="stackSearch" placeholder="Filter biome, block, structure, or harmony…" aria-label="Filter world ecology" value="${esc(queryText)}">
            ${author?'<button type="button" id="syncAllPbrBtn">Sync all modpack LabPBR</button>':''}
            <button type="button" id="refreshEcologyBtn">Refresh</button>
        </div>
        <p><strong>${s.distinctBlocksPlaced}</strong> distinct blocks placed across <strong>${s.structureScenes}</strong> structures & <strong>${s.populatedBiomes}/${s.biomesTracked}</strong> biomes · <strong>${s.distinctAdjacencyPairs}</strong> 3D neighbor pairs (${s.crossModAdjacencyPairs} cross-mod) · Weighted OKLCH harmony: <strong>${s.weightedHarmonyScore}/100</strong></p>
        ${ecologySection==='biomes'?renderBiomesList():ecologySection==='adjacencies'?renderAdjacenciesList():ecologySection==='gaps'?renderGapsList():renderScenesList()}`;
    }

    function renderPackages(){
        if(scope){
            const pack=state.packages.find(p=>p.id===scope);
            return pack?packageDetail(pack):'<p>No package found for this pack.</p>';
        }
        const q=queryText.trim().toLowerCase();
        const list=state.packages.filter(p=>{
            if(scope&&p.id!==scope)return false;
            if(statusFilter==='attention'&&p.status!=='attention')return false;
            if(statusFilter==='authored'&&p.origin!=='authored')return false;
            if(statusFilter==='external'&&p.origin!=='external')return false;
            if(q&&![p.id,p.name,p.kind,...p.namespaces,...p.bundles].join(' ').toLowerCase().includes(q))return false;
            return true;
        });
        return `<div class="stack-filters">
            <label>Filter <select data-domain="pack" id="pickPkgFilter">
                <option value="">All packages (${state.packages.length})</option>
                <option value="attention" ${statusFilter==='attention'?'selected':''}>Needs attention</option>
                <option value="authored" ${statusFilter==='authored'?'selected':''}>Authored mods &amp; core</option>
                <option value="external" ${statusFilter==='external'?'selected':''}>External JARs &amp; bundles</option>
            </select></label>
            <input type="search" id="stackSearch" placeholder="Find package, namespace or bundle…" aria-label="Find package" value="${esc(queryText)}">
        </div>
        <div class="stack-grid package-grid">${list.map(p=>{
            const artLabel=!p.artifact?'No artifact declared':p.artifact.built?
                `Ready · ${p.artifact.declared}${p.artifact.bytes?' ('+Math.round(p.artifact.bytes/1024)+' KiB)':''}`:
                `Missing · ${p.artifact.declared}`;
            return `<article class="stack-card">
                <div class="stack-badges">
                    ${badge(p.origin==='authored'?p.kind:'external '+p.kind,p.status==='ready'?'ok':'warn')}
                    ${p.namespaces.map(ns=>badge('ns:'+ns)).join('')}
                    ${p.activeDirectives?badge(p.activeDirectives+' agent tasks','warn'):''}
                </div>
                <h3>${esc(p.name)} <small class="mono">(${esc(p.id)})</small></h3>
                <p>${p.origin==='authored'?`${p.totalAssets.toLocaleString()} indexed resources · ${Object.keys(p.kinds).length} asset types`:'External modpack input'}</p>
                <small class="${p.artifact?.built?'':'warm'}">${esc(artLabel)}</small>
                ${p.overrides.length?`<small>Explicit overrides: ${esc(p.overrides.slice(0,3).join(', '))}${p.overrides.length>3?' +'+(p.overrides.length-3):''}</small>`:''}
                ${p.audit?`<small>Audit: ${p.audit.flagged} flagged · ${p.audit.ungraded} ungraded · ${p.audit.stale} stale · ${p.audit.overBudget} over budget</small>`:''}
                ${p.readinessIssues.map(i=>`<small class="warm">${esc(i)}</small>`).join('')}
                ${packageActions(p)}
            </article>`;
        }).join('')||'<section class="box"><p>No packages match this filter.</p></section>'}</div>`;
    }

    function packageActions(p){
        return `<div class="stack-chips">
            ${p.origin==='authored'?link('/assets'+route({pack:p.id}),'Browse assets'):''}
            ${sub==='packages'?`<button type="button" data-domain="pack" data-trace-pkg="${esc(p.id)}">Trace dependencies →</button>`:''}
            <button type="button" data-inspect-ref="${esc('forge:pack/'+p.id)}">Journey</button>
            ${sub==='packages'?`<button type="button" data-select-ref="${esc('forge:pack/'+p.id)}">${api.selection.has('forge:pack/'+p.id)?'Selected ✓':'+ Select'}</button>`:
            `<button type="button" data-queue-pkg="${esc(p.id)}" data-finding="dependency-conflict" data-role="integration">Flag issue</button>`}
        </div>`;
    }

    function packageDetail(p){
        const kinds=Object.entries(p.kinds).sort((a,b)=>b[1]-a[1]);
        return `<article class="pack-detail">
            <div class="between"><h3 data-domain="pack">${esc(p.name)}</h3>${badge(p.status==='ready'?'Package ready':'Needs attention',p.status==='ready'?'ok':'warn')}</div>
            <p>${p.totalAssets.toLocaleString()} indexed resources across ${kinds.length} asset types · ${p.generatorCount} generators</p>
            ${p.readinessIssues.map(i=>`<p class="warm">${esc(i)}</p>`).join('')}
            ${packageActions(p)}
            <div class="pack-columns">
                <section><h4>Resources by type</h4>${kinds.map(([kind,count])=>`<a class="kind-row" href="${esc('/assets'+route({pack:p.id,kind}))}"><span>${esc(kind.replaceAll('_',' '))}</span><meter min="0" max="${kinds[0][1]}" value="${count}"></meter><strong>${count.toLocaleString()}</strong></a>`).join('')||'No indexed assets'}</section>
                <section><h4>Build details</h4>
                    <dl><dt>Package ID</dt><dd>${esc(p.id)}</dd><dt>Namespaces</dt><dd>${esc(p.namespaces.join(', ')||'None')}</dd>
                    <dt>Artifact</dt><dd>${p.artifact?esc((p.artifact.built?'Ready · ':'Missing · ')+p.artifact.declared):'None declared'}</dd>
                    <dt>Overrides</dt><dd>${esc(p.overrides.join(', ')||'None')}</dd>
                    <dt>Agent tasks</dt><dd>${p.activeDirectives}</dd></dl>
                    ${p.audit?`<h4>Asset review</h4><p>${p.audit.ungraded.toLocaleString()} ungraded · ${p.audit.flagged} flagged · ${p.audit.stale} stale · ${p.audit.overBudget} over budget</p>`:''}
                </section>
            </div>
        </article>`;
    }

    function renderDeps(){
        const pkg=state.packages.find(p=>p.id===focusedPkg);
        const byId=new Map(state.packages.map(p=>[p.id,p]));
        const picker=`<label class="trace-picker">Inspect package <select data-domain="pack" id="pickTracePkg">
            ${pkg?'':'<option value="">Choose a package</option>'}
            ${state.packages.map(p=>`<option value="${esc(p.id)}" data-detail="${esc(p.origin==='authored'?p.totalAssets.toLocaleString()+' assets':'External '+p.kind)}" ${p===pkg?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>`;
        if(!pkg)return picker+'<p>This package is unavailable in the current snapshot.</p>';
        const relation=id=>{
            const p=byId.get(id);
            return p?`<button type="button" data-domain="pack" data-trace-pkg="${esc(id)}">${esc(p.name)}${p.status==='attention'?' · needs attention':''} ↗</button>`:
                `<span class="cf-badge" title="No package record">${esc(id)}</span>`;
        };
        const count=(n,label)=>n+' '+label+(n===1?'':'s');
        const snap=state.snapshots;
        return `<div class="trace">
            <div class="between">${picker}<a href="${esc(studioURL(pkg.origin==='authored'?pkg.id:'','build',{member:pkg.id}))}">Compare profiles →</a></div>
            <div class="trace-map">
                <section><h3>Requires · ${pkg.upstream.length}</h3>
                    <div class="stack-chips">${pkg.upstream.map(relation).join('')||'No requirements recorded'}</div>
                </section>
                <section class="trace-focus">
                    <div class="cf-kicker">Selected package</div><h3 data-domain="pack" tabindex="-1">${esc(pkg.name)}</h3>
                    <p>${pkg.origin==='authored'?pkg.totalAssets.toLocaleString()+' resources · '+count(pkg.generatorCount,'generator'):'External '+esc(pkg.kind)}</p>
                    ${pkg.readinessIssues.map(i=>`<p class="warm">${esc(i)}</p>`).join('')}
                    ${packageActions(pkg)}
                </section>
                <section><h3>Dependent mods · ${pkg.downstream.length}</h3>
                    <div class="stack-chips">${pkg.downstream.map(relation).join('')||'No dependent mods recorded'}</div>
                    ${pkg.bundles.length?`<h4>Modpack profiles · ${pkg.bundles.length}</h4><div class="stack-chips">${pkg.bundles.map(b=>link(studioURL('','build',{bundle:b,member:pkg.id}),pretty(b).replace(/^./,c=>c.toUpperCase())+' ↗')).join('')}</div>`:''}
                </section>
            </div>
            ${pkg.stackSlots.map(s=>`<section class="trace-slot">
                <div class="cf-kicker">${esc(state.stacks.find(x=>x.id===s.stack)?.name||s.stack)}</div>
                <div class="between"><h3>${esc(pretty(s.entry))}</h3>${badge(s.status,s.status==='in-progress'?'warn':'')}</div>
                <p>Replaces ${esc(s.legacyMod)}</p>
            </section>`).join('')}
            <details><summary>Package details · ${esc(pkg.id)}</summary>
                <p>${esc(pkg.origin+' '+pkg.kind)} · Namespaces: ${esc(pkg.namespaces.join(', ')||'none')} · ${count(pkg.assetDepCount,'asset dependency rule')}</p>
                <p>Overrides: ${esc(pkg.overrides.join(', ')||'none')}</p>
                <p>Embedded libraries: ${esc(pkg.embeddedMods.join(', ')||'none')}</p>
            </details>
            <details><summary>Registry across all packs · ${snap.registryScan?count(snap.registryFindings.length,'finding'):'not scanned'}</summary>
                <p>${link('/assets#registry','Open registry')} ${snap.registryScan?'Snapshot #'+snap.registryScan:''}</p>
                ${snap.registryFindings.map(f=>`<p class="warm">${esc(f.bundle)} · ${esc(f.issue)}</p>`).join('')}
                <h4>${snap.nestedConflicts.length} nested libraries with multiple candidates</h4>
                ${snap.nestedConflicts.map(n=>`<p>${esc(n.id)} ← ${esc(n.sources.join(', '))}</p>`).join('')}
                <h4>${snap.sharedTags.length} shared tags</h4><p>${esc(snap.sharedTags.join(', '))}</p>
            </details>
        </div>`;
    }

    function renderWorldgen(){
        const q=queryText.trim().toLowerCase();
        const rules=state.worldgen.rules.filter(r=>(!scope||r.pack===scope)&&(!q||[r.pack,r.id,r.pool||'',...r.biomes,...r.actors].join(' ').toLowerCase().includes(q)));
        return `<div class="stack-filters">
            <input type="search" id="stackSearch" placeholder="Filter structure set, biome tag, salt or character…" aria-label="Filter worldgen rules" value="${esc(queryText)}">
            ${link(studioURL(scope,'world'),'Structure preview gallery →')}
        </div>
        ${state.worldgen.conflicts.map(c=>`<p class="warm">Placement salt conflict · Salt ${esc(c.salt)} is shared by ${esc(c.sites.join(', '))}. Distinct random-spread sets need unique salts before combined datapack export.</p>`).join('')}
        <div class="stack-table-wrap"><table class="stack-table">
            <thead><tr><th>Pack</th><th>Structure set</th><th>Spacing / Sep / Salt</th><th>Height &amp; Biomes</th><th>Pool templates</th><th>Actions</th></tr></thead>
            <tbody>${rules.map(r=>`<tr>
                <td><strong>${esc(r.packName)}</strong></td>
                <td class="mono">${esc(r.id)}${r.exclusion?`<br><small>avoids ${esc(r.exclusion)}</small>`:''}${r.error?`<br><small class="warm">${esc(r.error)}</small>`:''}</td>
                <td class="mono">${r.spacing??'—'} / ${r.separation??'—'} / <span class="${r.duplicateSalt?'warm':''}">${r.salt??'—'}</span></td>
                <td><small>${esc(r.height||'—')}</small><br><small>${esc(r.biomes.join(', ')||'—')}</small>${r.sharedBiomes?.length?`<br><small class="warm">Shared biome: ${esc(r.sharedBiomes.join(', '))}</small>`:''}</td>
                <td>${r.activeTemplates} / ${r.templateCount} active${r.actors.length?`<br><small>Actors: ${esc(r.actors.join(', '))}</small>`:''}</td>
                <td><div class="stack-chips">
                    ${link('/assets'+route({pack:r.pack,kind:'structures'}),'Tune')}
                    <button type="button" data-queue-worldgen="${esc(r.target)}" data-pack="${esc(r.pack)}">Agent task</button>
                </div></td>
            </tr>`).join('')||'<tr><td colspan="6">No worldgen structure sets match.</td></tr>'}</tbody>
        </table></div>`;
    }

    function renderDirectives(){
        const list=state.directives.directives.filter(d=>{
            if(scope&&d.pack!==scope)return false;
            if(statusFilter&&d.status!==statusFilter)return false;
            if(roleFilter&&d.agentRole!==roleFilter)return false;
            if(queryText&&![d.id,d.pack,d.target,d.finding,d.note,d.resolutionNote].join(' ').toLowerCase().includes(queryText.trim().toLowerCase()))return false;
            return true;
        });
        const briefParams=new URLSearchParams();
        if(scope)briefParams.set('pack',scope);
        if(statusFilter)briefParams.set('status',statusFilter);
        if(roleFilter)briefParams.set('role',roleFilter);
        return `<div class="stack-filters">
            <label>Status <select data-domain="status" id="pickStatus"><option value="">All statuses</option>${directiveStatuses.map(s=>`<option value="${s}" ${s===statusFilter?'selected':''}>${s} (${state.directives.counts.byStatus[s]||0})</option>`).join('')}</select></label>
            <label>Agent role <select data-domain="actor" id="pickRole"><option value="">All roles</option>${directiveRoles.map(r=>`<option value="${r}" ${r===roleFilter?'selected':''}>${r} (${state.directives.counts.byRole[r]||0})</option>`).join('')}</select></label>
            <input type="search" id="stackSearch" placeholder="Search target, finding or note…" aria-label="Search agent tasks" value="${esc(queryText)}">
            <a class="btn" href="/api/directives.json?${esc(briefParams.toString())}">Export agent brief JSON</a>
        </div>
        <div class="stack-grid">${list.map(d=>{
            const tone=d.status==='verified'?'ok':['open','candidate-ready'].includes(d.status)?'warn':'';
            const jump=d.returnUrl||(d.scope==='asset'?'/assets'+route({pack:d.pack,q:d.target,target:d.target}):
                d.scope==='worldgen'?'/assets'+route({pack:d.pack,kind:'structures'}):
                studioURL(d.pack==='core'?'':d.pack,'stack',{sub:'deps',pkg:d.pack}));
            const dirRef=`forge:directive/${d.id}`;
            const isResolving=resolvingDirective?.id===d.id;
            return `<article class="stack-card" data-directive="${esc(d.id)}" data-version="${d.version}">
                <div class="stack-badges">
                    ${badge(d.status,tone)}${badge(d.agentRole)}${badge(d.finding)}${d.priority==='high'?badge('high','warn'):''}
                </div>
                <h3>${esc(d.pack)} · <span class="mono">${esc(d.target)}</span></h3>
                <p class="note">${esc(d.note)}</p>
                ${d.resolutionNote?`<div class="directive-resolution"><strong>Agent / verification note:</strong> ${esc(d.resolutionNote)}</div>`:''}
                ${isResolving?`<form class="stack-form" data-resolve-form="${esc(d.id)}">
                    <label>Summary for <strong>${esc(resolvingDirective.nextStatus)}</strong> (paths, hashes, or Minosoft check)
                        <input name="resolutionNote" required maxlength="4000" value="${esc(d.resolutionNote||'Verified in workspace check')}">
                    </label>
                    <div class="stack-chips">
                        <button type="submit" class="primary">Confirm ${esc(resolvingDirective.nextStatus)}</button>
                        <button type="button" data-cancel-resolve="1">Cancel</button>
                    </div>
                </form>`:''}
                <small class="mono">${esc(d.id)} · v${d.version} · by ${esc(d.author)}${d.assignee?' · assigned '+esc(d.assignee):''}</small>
                <div class="stack-chips">
                    ${link(jump,'Open target →')}
                    ${d.status==='open'?`<button type="button" data-dir-action="claimed">Claim</button>`:''}
                    ${['open','claimed'].includes(d.status)?`<button type="button" data-dir-action="candidate-ready">Candidate ready</button>`:''}
                    ${d.status==='candidate-ready'?`<button type="button" data-dir-action="verified">Verify</button>`:''}
                    ${['verified','dismissed'].includes(d.status)?`<button type="button" data-dir-action="open">Reopen</button>`:
                        `<button type="button" data-dir-action="dismissed">Dismiss</button>`}
                    <button type="button" data-inspect-ref="${esc(dirRef)}">Journey</button>
                    <button type="button" data-select-ref="${esc(dirRef)}">${api.selection.has(dirRef)?'Selected ✓':'+ Select'}</button>
                </div>
            </article>`;
        }).join('')||'<section class="box"><p>No agent tasks queued yet. Use "New agent task" above or flag any asset in the Asset library.</p></section>'}</div>`;
    }

    function renderRuntimes(){
        if(!runtimeState&&!runtimeLoading){void loadRuntimes();return '<p role="status">Probing Minosoft, Minecraft servers, Java toolchains, and support services…</p>';}
        if(!runtimeState)return '<p role="status">Probing Minosoft, Minecraft servers, Java toolchains, and support services…</p>';
        const {toolchains,support,minosoft,servers}=runtimeState;
        const ms=minosoft.status||{};
        const q=queryText.trim().toLowerCase();
        const filteredServers=servers.filter(s=>{
            if(statusFilter==='running'&&!s.running&&!s.referenceClientRunning)return false;
            if(statusFilter==='reference'&&!s.hasReferenceClient)return false;
            if(q&&![s.id,s.name,s.profile,s.loader,s.levelName,s.motd].join(' ').toLowerCase().includes(q))return false;
            return true;
        });
        return `<div class="stack-filters">
            <button type="button" id="refreshRuntimesBtn" ${runtimeLoading?'disabled':''}>${runtimeLoading?'Refreshing…':'Refresh live status'}</button>
            <label>Server filter <select data-domain="runtime" id="pickStatus">
                <option value="">All instances (${servers.length})</option>
                <option value="running" ${statusFilter==='running'?'selected':''}>Running servers / Java clients</option>
                <option value="reference" ${statusFilter==='reference'?'selected':''}>Java reference client ready</option>
            </select></label>
            <input type="search" id="stackSearch" placeholder="Filter server instance, loader or world…" aria-label="Filter server instances" value="${esc(queryText)}">
        </div>
        ${activeLog?`<section class="stack-card">
            <div class="between"><h3>Runtime log · <span class="mono">${esc(activeLog.id)}</span></h3>
            <div class="stack-chips"><button type="button" data-open-log="${esc(activeLog.id)}">Refresh log</button><button type="button" id="closeLogBtn">Close</button></div></div>
            <div class="runtime-log">${esc(activeLog.exists?(activeLog.lines.join('\n')||'(empty log)'):'No managed log output recorded yet for this session.')}</div>
        </section>`:''}
        <div class="stack-grid">
            <section class="stack-card">
                <div class="eyebrow">Backend support services</div>
                <h3>Workspace, Review &amp; Toolchains</h3>
                <div class="stack-badges">
                    ${badge('Java 21 '+(toolchains.java21Ready?'ready':'default'),toolchains.java21Ready?'ok':'warn')}
                    ${badge('Java 25 '+(toolchains.java25Ready?'ready':'default'),toolchains.java25Ready?'ok':'warn')}
                    ${badge('Gradle '+(toolchains.gradleReady?'ready':'missing'),toolchains.gradleReady?'ok':'warn')}
                </div>
                <p>Workspace active${support.workspace.port?' on 127.0.0.1:'+support.workspace.port:''} · Pinned Blockbench web editor ${support.workspace.editorReady?'ready':'not built'}</p>
                <div class="stack-badges">
                    ${badge('3D Cohort Reviews: integrated in Workspace','ok')}
                    ${badge('Blockbench CDP ('+support.blockbench.cdpPort+'): '+(support.blockbench.cdpPortOpen?'listening':'closed'),support.blockbench.cdpPortOpen?'ok':'')}
                </div>
                <div class="stack-chips">
                    <a class="btn" href="/#area=quality">Open 3D Cohort Reviews →</a>
                    <a class="btn" href="/assets#cohorts">Cohorts in Assets →</a>
                </div>
            </section>
            <section class="stack-card">
                <div class="eyebrow">Minosoft consumer automation</div>
                <h3>Minosoft client &amp; managed trajectory</h3>
                <div class="stack-badges">
                    ${badge(minosoft.available?'play.sh ready':'play.sh unavailable',minosoft.available?'ok':'warn')}
                    ${badge('Server: '+(ms.serverReady?'ready':ms.serverPid?'starting ('+ms.serverPid+')':'stopped'),ms.serverReady?'ok':'')}
                    ${badge('Client: '+(ms.clientRenderReady?'render-ready':ms.clientJoined?'joined':ms.clientPid?'running ('+ms.clientPid+')':'stopped'),ms.clientRenderReady?'ok':'')}
                </div>
                ${minosoft.error?`<small class="warm">${esc(minosoft.error)}</small>`:''}
                <div class="stack-filters">
                    <label>Trajectory <input id="msTrajectory" value="${esc(minosoftTrajectory)}" aria-label="Minosoft trajectory"></label>
                    <label>Modpack <select data-domain="pack" id="msModpack"><option value="">(stack default)</option>${minosoft.modpacks.map(m=>`<option value="${esc(m)}" ${m===minosoftModpack?'selected':''}>${esc(m)}</option>`).join('')}</select></label>
                    <label>Target <select data-domain="runtime" id="msTarget">${['both','client','server'].map(t=>`<option value="${t}" ${t===minosoftTarget?'selected':''}>${t}</option>`).join('')}</select></label>
                </div>
                ${author&&minosoft.available?`<div class="stack-chips">
                    <button type="button" class="primary" data-ms-action="start">Start Minosoft</button>
                    <button type="button" data-ms-action="stop">Stop</button>
                    <button type="button" data-ms-action="compose">Compose stack</button>
                    <button type="button" data-ms-action="queue">Refresh demand queue</button>
                    <button type="button" data-ms-action="diagnose">Diagnose</button>
                    <button type="button" data-inspect-ref="forge:runtime/minosoft">Journey</button>
                    <button type="button" data-open-log="${esc(minosoft.logId)}">Logs</button>
                </div>`:'<small>Author sign-in required for Minosoft process controls.</small>'}
            </section>
        </div>
        <h3>Minecraft dedicated servers (Fabric &amp; NeoForge) &amp; Minecraft Java reference client</h3>
        <div class="stack-grid">${filteredServers.map(s=>{
            const reply=rconReplies.get(s.id);
            return `<article class="stack-card" data-server-id="${esc(s.id)}">
                <div class="stack-badges">
                    ${badge(s.loader)}
                    ${badge('Server :'+s.serverPort+' '+(s.running?'running':'stopped'),s.running?'ok':'')}
                    ${s.rconEnabled?badge('RCON :'+s.rconPort+(s.rconOpen?' open':''),s.rconOpen?'ok':''):''}
                    ${s.hasReferenceClient?badge('MC Java client: '+(s.referenceClientRunning?'running':'ready'),s.referenceClientRunning?'ok':''):''}
                </div>
                <h3>${esc(s.name)}</h3>
                <small class="mono">${esc(s.profile)} · world: ${esc(s.levelName)}</small>
                ${author?`<div class="stack-chips">
                    ${s.running?`<button type="button" data-srv-action="stop" data-srv-id="${esc(s.id)}">RCON Save &amp; Stop</button>`:
                        s.canStartServer?`<button type="button" data-srv-action="start" data-srv-id="${esc(s.id)}">Start server</button>`:''}
                    <button type="button" data-open-log="${esc(s.logId)}">Server logs</button>
                    ${s.hasReferenceClient?(s.referenceClientRunning?
                        `<button type="button" data-java-action="stop" data-srv-id="${esc(s.id)}">Stop MC Java client</button>`:
                        `<button type="button" data-java-action="start" data-srv-id="${esc(s.id)}">Launch MC Java client</button>`):''}
                    ${s.hasReferenceClient?`<button type="button" data-open-log="${esc(s.referenceClientLogId)}">Client logs</button>`:''}
                </div>`:''}
                ${author&&s.rconEnabled?`<div class="rcon-row">
                    <input type="text" data-rcon-input="${esc(s.id)}" placeholder="RCON command (list, save-all flush, witchdojo status 1…)" aria-label="RCON command for ${esc(s.name)}">
                    <button type="button" data-rcon-send="${esc(s.id)}">Send RCON</button>
                    <button type="button" data-rcon-quick="list" data-srv-id="${esc(s.id)}">list</button>
                    <button type="button" data-rcon-quick="save-all flush" data-srv-id="${esc(s.id)}">save-all</button>
                </div>`:''}
                ${reply?`<div class="rcon-output">${esc(reply)}</div>`:''}
            </article>`;
        }).join('')||'<section class="box"><p>No Minecraft server instances match this filter.</p></section>'}</div>`;
    }

    const shell=panel.closest('.forge-shell');
    const views=shell.querySelector('#stackViews');
    const compact=shell.querySelector('#compactView');
    const scopePicker=shell.querySelector('#stackScope');
    api.listen(document,'click',event=>{
        for(const menu of shell.querySelectorAll('.stack-layout[open],.stack-actions[open]')){
            if(!menu.contains(event.target))menu.open=false;
        }
    });
    api.listen(shell,'keydown',event=>{
        if(event.key!=='Escape')return;
        const menu=shell.querySelector('.stack-layout[open],.stack-actions[open]');
        if(menu){menu.open=false;menu.querySelector('summary').focus();}
    });
    const groups=[
        ['Plan',['parity','trajectory','e2index']],
        ['Build',['packages','deps','worldgen','ecology']],
        ['Review',['lab','corners','vistas','directives','runtimes']]
    ];
    const names={lab:'Mod lab',parity:'Stack parity',trajectory:'Trajectory',e2index:'E2 reference',packages:'Packages & builds',
        deps:'Dependencies',worldgen:'World generation',ecology:'Ecology & shaders',corners:'Asset corners',
        vistas:'Biome vistas ↗',directives:'Agent tasks',runtimes:'Runtimes'};
    const kinds={lab:'runtime',parity:'stack-slot',trajectory:'job',e2index:'reference',packages:'pack',deps:'stack-slot',
        worldgen:'world-scene',ecology:'world-biome',corners:'corner',vistas:'world-scene',directives:'directive',runtimes:'runtime'};
    function changeView(id){
        if(id==='vistas')return api.navigate('/#area=stack&sub=vistas');
        if(id===sub)return;
        if(sub==='deps'&&scope&&id==='packages'&&focusedPkg!==scope){
            const target=state.packages.find(p=>p.id===focusedPkg);
            return api.navigate(studioURL(target?.origin==='authored'?focusedPkg:'','stack',{sub:id}));
        }
        sub=id;statusFilter='';queryText='';syncUrl();render();
        panel.querySelector('h2')?.focus({preventScroll:true});
        window.scrollTo(0,0);
    }
    views.innerHTML=groups.map(([group,ids])=>`<div class="view-group"><span class="cf-nav-label">${group}</span>
        ${ids.map(id=>`<button type="button" data-domain="${kinds[id]}" data-sub="${id}">${esc(names[id])}</button>`).join('')}</div>`).join('');
    compact.innerHTML=groups.map(([group,ids])=>`<optgroup label="${group}">${ids.map(id=>`<option data-domain="${kinds[id]}" value="${id}">${esc(names[id])}</option>`).join('')}</optgroup>`).join('');
    compact.onchange=()=>changeView(compact.value);
    scopePicker.onchange=()=>api.navigate(studioURL(scopePicker.value,'stack',{sub}));
    for(const btn of views.querySelectorAll('[data-sub]'))btn.onclick=()=>changeView(btn.dataset.sub);

    function render(){
        compact.value=sub;
        compact.dataset.domain=kinds[sub];
        scopePicker.parentNode.hidden=sub==='deps';
        for(const btn of views.querySelectorAll('[data-sub]')){
            if(btn.dataset.sub===sub)btn.setAttribute('aria-current','page');
            else btn.removeAttribute('aria-current');
        }
        const primaryStack=state.stacks[0];
        const parityReady=primaryStack?(primaryStack.counts.byStatus.integrated||0)+(primaryStack.counts.byStatus.verified||0):0;
        const parityTotal=primaryStack?primaryStack.counts.total:0;
        const attentionCount=state.packages.filter(p=>p.status==='attention').length;
        const activeDirectives=Object.entries(state.directives.counts.byStatus||{}).filter(([k])=>!['verified','dismissed'].includes(k)).reduce((n,[,v])=>n+v,0);

        panel.innerHTML=`<div class="between stack-heading">
            <div><h2 tabindex="-1">${esc(stackSubViews[sub])}</h2>
                ${sub==='deps'?'<p>Follow a package to see what it needs and where it’s used.</p>':
                  sub==='packages'?'<p>'+(scope?'Choose a resource type to inspect its assets.':'Choose a package to browse its assets or trace its dependencies.')+'</p>':''}</div>
            <div class="stack-chips">
                ${sub==='corners'?galleryLink():''}
                ${sub==='packages'&&scope?link(studioURL('','stack',{sub}),'All packages →'):''}
                <details class="stack-actions"><summary>Actions</summary>
                    <div><button type="button" id="newDirectiveBtn">New agent task</button>
                    ${author?'<button type="button" id="scanRegistryBtn">Scan modpacks</button><button type="button" id="scanAuditBtn">Scan audits</button>':''}
                    ${link('/assets#registry','Mod registry')}</div>
                </details>
            </div>
        </div>
        ${notice?`<p role="status" class="warm">${esc(notice)}</p>`:''}
        ${sub!=='parity'?'':`        <div class="stack-kpis">
            <div class="stack-kpi"><small>Packages (${attentionCount} need attention)</small><strong>${state.packages.length}</strong></div>
            <div class="stack-kpi"><small>${esc(primaryStack?.name||'Target stack parity')}</small><strong>${parityReady} / ${parityTotal}</strong></div>
            <div class="stack-kpi"><small>Worldgen rules (${state.worldgen.conflicts.length} salt conflicts)</small><strong>${state.worldgen.rules.length}</strong></div>
            <div class="stack-kpi"><small>Active agent tasks</small><strong>${activeDirectives}</strong></div>
        </div>
`}
        ${renderComposer()}
        <div id="stackStage" class="${sub==='corners'?'corner-studio':''}">${sub==='lab'?'<div id="modLabMount"></div>':sub==='parity'?renderParity():sub==='corners'?renderCorners():sub==='trajectory'?renderTrajectory():sub==='ecology'?renderEcology():sub==='e2index'?'<div id="e2IndexMount"></div>':sub==='packages'?renderPackages():sub==='deps'?renderDeps():sub==='worldgen'?renderWorldgen():sub==='runtimes'?renderRuntimes():renderDirectives()}</div>
        ${state.issues.map(i=>`<p class="warm">${esc(i)}</p>`).join('')}`;

        if(sub==='lab')void api.mount('mod-lab',$('#modLabMount'),{author});
        if(sub==='e2index'&&$('#e2IndexMount')){
            void api.mount('enigmatica-explorer',$('#e2IndexMount'),{
                embedded:true,
                initialMod:params.get('e2mod')||'',
                initialPriority:params.get('e2priority')||'',
                initialPack:params.get('e2pack')||'',
                initialSlot:params.get('e2slot')||'',
                onQueueDirective:preset=>openComposer(preset)
            });
        }

        $('#newDirectiveBtn').onclick=()=>{
            const pack=sub==='deps'?focusedPkg:scope;
            openComposer({pack:pack||'core',scope:pack?'package':'stack-target',target:pack||'core_vanilla_replacement'});
        };
        if($('#closeComposer'))$('#closeComposer').onclick=()=>{composer=null;render();};
        if($('#directiveForm'))$('#directiveForm').onsubmit=async event=>{
            event.preventDefault();
            const fd=new FormData(event.target);
            try{
                const created=await api.request('/api/directives',{
                    pack:fd.get('pack'),scope:fd.get('scope'),target:fd.get('target'),
                    agentRole:fd.get('agentRole'),priority:fd.get('priority'),finding:fd.get('finding'),
                    note:fd.get('note'),stack:composer?.stack||null,returnUrl:composer?.returnUrl||null
                });
                composer=null;
                notice=`Queued ${created.id} for ${created.agentRole} agent on ${created.pack} (${created.target}).`;
                await reload();
                sub='directives';statusFilter='';syncUrl();render();
            }catch(error){notice=error.message;render();}
        };
        if($('#scanRegistryBtn'))$('#scanRegistryBtn').onclick=async()=>{
            $('#scanRegistryBtn').disabled=true;notice='Queued background modpack registry scan (track live in Jobs)…';render();
            try{
                const res=await api.request('/api/jobs',{kind:'registry-scan',label:'Multi-mod registry scan'});
                notice=`Running registry scan job ${res.job?.id?.slice(0,8)||''} in background…`;
            }catch(error){notice=error.message;}
            render();
        };
        if($('#scanAuditBtn'))$('#scanAuditBtn').onclick=async()=>{
            $('#scanAuditBtn').disabled=true;notice='Queued background mod audit worker (track live in Jobs)…';render();
            try{
                const res=await api.request('/api/jobs',{kind:'mod-audit-scan',label:'Multi-mod cockpit check'});
                notice=`Running mod audit job ${res.job?.id?.slice(0,8)||''} in worker process…`;
            }catch(error){notice=error.message;}
            render();
        };
        panel.querySelectorAll('[data-select-ref]').forEach(btn=>btn.onclick=()=>{
            api.selection.toggle(btn.dataset.selectRef);
            render();
        });
        panel.querySelectorAll('[data-inspect-ref]').forEach(btn=>btn.onclick=()=>{
            globalThis.ContentForgeInteraction?.openInspector(btn.dataset.inspectRef);
        });
        panel.querySelectorAll('[data-esec]').forEach(btn=>btn.onclick=()=>{
            ecologySection=btn.dataset.esec;syncUrl();render();
        });
        if($('#refreshEcologyBtn'))$('#refreshEcologyBtn').onclick=()=>loadEcology();
        if($('#refreshTrajectoryBtn'))$('#refreshTrajectoryBtn').onclick=()=>loadTrajectory();
        if($('#refreshCornersBtn'))$('#refreshCornersBtn').onclick=()=>loadCorners();
        panel.querySelectorAll('[data-cview]').forEach(btn=>btn.onclick=()=>{
            cornerViewMode=btn.dataset.cview;syncUrl();render();
        });
        panel.querySelectorAll('[data-crenderer]').forEach(btn=>btn.onclick=()=>{
            cornerRenderer=btn.dataset.crenderer||'default';syncUrl();render();
        });
        panel.querySelectorAll('[data-csize]').forEach(btn=>btn.onclick=()=>{
            cornerSizeMode=btn.dataset.csize||'preset';syncUrl();
            void loadCorners();
        });
        panel.querySelectorAll('[data-csuite]').forEach(btn=>btn.onclick=()=>{
            cornerSuiteFilter=btn.dataset.csuite||'';
            if(btn.dataset.switchGrid==='1')cornerViewMode='assembled';
            focusedCornerId='';syncUrl();
            render();
        });
        panel.querySelectorAll('[data-focus-corner]').forEach(btn=>btn.onclick=()=>{
            focusedCornerId=focusedCornerId===btn.dataset.focusCorner?'':btn.dataset.focusCorner;syncUrl();
            render();
            $('#corner-comparison')?.focus();

        });
        if($('#closeFocusedCornerBtn'))$('#closeFocusedCornerBtn').onclick=()=>{
            const previous=focusedCornerId;
            focusedCornerId='';syncUrl();render();
            panel.querySelector('[data-focus-corner="'+CSS.escape(previous)+'"]')?.focus();
        };
        if($('#rebuildCornersBtn'))$('#rebuildCornersBtn').onclick=async()=>{
            $('#rebuildCornersBtn').disabled=true;
            notice='Rendering offline corner PNGs, contact sheet, and interactive Three.js 3D sheet…';render();
            try{
                const reqBody={renderPngs:true,buildWebglSheet:true};
                if(cornerSuiteFilter)reqBody.suite=cornerSuiteFilter;
                if(cornerSizeMode&&cornerSizeMode!=='preset')reqBody.size=cornerSizeMode;
                const res=await api.request('/api/corners/compose',reqBody);
                cornersState=res;
                notice=`Rendered ${res.summary.totalCorners} asset corners (${res.summary.cleanCorners} clean) → ${res.summary.webglReviewUrl||'ok'}`;
                render();
            }catch(error){notice=error.message;render();}
        };
        if($('#composeSelectionCornerBtn'))$('#composeSelectionCornerBtn').onclick=async()=>{
            $('#composeSelectionCornerBtn').disabled=true;
            try{
                const sel=api.selection.peek().map(r=>r.uri);
                const reqBody={selection:sel,renderPngs:true,buildWebglSheet:true};
                if(cornerSizeMode&&cornerSizeMode!=='preset')reqBody.size=cornerSizeMode;
                const res=await api.request('/api/corners/compose',reqBody);
                const created=res.corners[0];
                notice=`Composed ${created?.id||'corner'} [${created?.size||'1x'}] (${created?.diagnostics?.totalFindings??0} finding(s)).`;
                await loadCorners();
            }catch(error){notice=error.message;render();}
        };
        if($('#reconcilePacksBtn'))$('#reconcilePacksBtn').onclick=async()=>{
            $('#reconcilePacksBtn').disabled=true;
            try{
                const refs=(trajectoryState?.liveEditablePacks||['core']).filter(p=>p!=='core').slice(0,16).map(p=>`forge:pack/${p}`);
                const res=await api.domain.act('pack.reconcile',refs.length?refs:['forge:pack/core'],{previews:'true',cohorts:'report',staleGrades:'report'});
                notice=`Reconciled ${res.result.packsReconciled} pack(s) · clean=${res.result.allModPacksClean} · staleGrades=${res.result.totalStaleGrades}.`;
                await loadTrajectory();
            }catch(error){notice=error.message;render();}
        };
        if($('#runAutoBatchBtn'))$('#runAutoBatchBtn').onclick=async()=>{
            $('#runAutoBatchBtn').disabled=true;
            try{
                const out=await api.domain.batch(trajectoryState.batchSpec);
                notice=`Batch executed ${out.succeeded}/${out.stepsExecuted} step(s) in ${out.durationMs}ms (highest tier: T${out.highestEvidenceTier.rank}).`;
                await reload();
                await loadTrajectory();
            }catch(error){notice=error.message;render();}
        };
        panel.querySelectorAll('[data-run-step]').forEach(btn=>btn.onclick=async()=>{
            const step=(trajectoryState?.playbook||[]).find(s=>s.id===btn.dataset.runStep);
            if(!step||!step.command)return;
            btn.disabled=true;
            try{
                await api.domain.act(step.command,step.selection||[],step.params||{});
                notice=`Completed ${step.id}: ${step.title}`;
                await reload();
                await loadTrajectory();
            }catch(error){notice=error.message;render();}
        });
        if($('#syncAllPbrBtn'))$('#syncAllPbrBtn').onclick=async()=>{
            $('#syncAllPbrBtn').disabled=true;
            try{
                const res=await api.request('/api/world-ecology/sync-pbr',{});
                notice=`Generated ${res.generatedCount} LabPBR _n/_s shader companions across mod packs.`;
                await loadEcology();
            }catch(error){notice=error.message;render();}
        };
        panel.querySelectorAll('[data-sync-pbr]').forEach(btn=>btn.onclick=async()=>{
            btn.disabled=true;
            try{
                const res=await api.request('/api/world-ecology/sync-pbr',{pack:btn.dataset.syncPbr});
                notice=`Generated ${res.generatedCount} LabPBR companions for ${btn.dataset.syncPbr}.`;
                await loadEcology();
            }catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-author-variant]').forEach(btn=>btn.onclick=async()=>{
            btn.disabled=true;
            try{
                const res=await api.request('/api/world-ecology/author-variants',{baseBlock:btn.dataset.authorVariant});
                notice=`Authored ${res.createdCount} slab/stairs transition blocks for ${btn.dataset.authorVariant}.`;
                await reload();
                await loadEcology();
            }catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-queue-gap]').forEach(btn=>btn.onclick=()=>openComposer({
            pack:btn.dataset.pack||'core',
            scope:'worldgen',
            target:btn.dataset.queueGap,
            agentRole:'generation',
            finding:'missing-replacement',
            note:btn.dataset.note||''
        }));
        if($('#refreshRuntimesBtn'))$('#refreshRuntimesBtn').onclick=()=>loadRuntimes();
        if($('#closeLogBtn'))$('#closeLogBtn').onclick=()=>{activeLog=null;render();};
        if($('#msTrajectory'))$('#msTrajectory').onchange=e=>{minosoftTrajectory=e.target.value.trim()||'default';syncUrl();loadRuntimes();};
        if($('#msModpack'))$('#msModpack').onchange=e=>{minosoftModpack=e.target.value;};
        if($('#msTarget'))$('#msTarget').onchange=e=>{minosoftTarget=e.target.value;};
        panel.querySelectorAll('[data-open-log]').forEach(btn=>btn.onclick=async()=>{
            try{activeLog=await api.request('/api/runtimes/logs?'+new URLSearchParams({id:btn.dataset.openLog,lines:'120'}));render();}
            catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-rt-kind]').forEach(btn=>btn.onclick=async()=>{
            btn.disabled=true;
            try{
                const res=await api.request('/api/runtimes/control',{kind:btn.dataset.rtKind,action:btn.dataset.rtAction});
                notice=`${btn.dataset.rtKind}: ${res.status||(res.stopped?'stopped':'updated')}`;
                setTimeout(loadRuntimes,500);
            }catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-ms-action]').forEach(btn=>btn.onclick=async()=>{
            btn.disabled=true;
            const action=btn.dataset.msAction;
            notice=`Minosoft ${action} (${minosoftTrajectory})…`;render();
            try{
                const res=await api.request('/api/runtimes/control',{
                    kind:'minosoft',action,trajectory:minosoftTrajectory,target:minosoftTarget,modpack:minosoftModpack
                });
                notice=res.composition?`Composed stack (${res.composition.fingerprint?.slice(0,12)||'ok'}).`:
                    res.queue?`Refreshed Minosoft demand queue.`:
                    res.diagnostic?`Captured diagnostic bundle.`:
                    `Minosoft ${action}: ${res.status||'ok'}`;
                setTimeout(loadRuntimes,700);
            }catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-srv-action]').forEach(btn=>btn.onclick=async()=>{
            btn.disabled=true;
            try{
                const res=await api.request('/api/runtimes/control',{
                    kind:'minecraft-server',action:btn.dataset.srvAction,id:btn.dataset.srvId
                });
                notice=`Server ${btn.dataset.srvId}: ${res.status||res.method||'updated'}`;
                setTimeout(loadRuntimes,900);
            }catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-java-action]').forEach(btn=>btn.onclick=async()=>{
            btn.disabled=true;
            try{
                const res=await api.request('/api/runtimes/control',{
                    kind:'minecraft-java',action:btn.dataset.javaAction,id:btn.dataset.srvId
                });
                notice=`Minecraft Java client (${btn.dataset.srvId}): ${res.status||(res.stopped?'stopped':'updated')}`;
                setTimeout(loadRuntimes,900);
            }catch(error){notice=error.message;render();}
        });
        const runRcon=async(id,cmd)=>{
            if(!cmd.trim())return;
            try{
                const res=await api.request('/api/runtimes/rcon',{id,command:cmd.trim()});
                rconReplies.set(id,res.replies.map(r=>`> ${r.command}\n${r.response||'(ok)'}`).join('\n'));
            }catch(error){rconReplies.set(id,'Error: '+error.message);}
            render();
        };
        panel.querySelectorAll('[data-rcon-send]').forEach(btn=>btn.onclick=()=>{
            const id=btn.dataset.rconSend;
            const input=panel.querySelector(`[data-rcon-input="${CSS.escape(id)}"]`);
            if(input)void runRcon(id,input.value);
        });
        panel.querySelectorAll('[data-rcon-quick]').forEach(btn=>btn.onclick=()=>void runRcon(btn.dataset.srvId,btn.dataset.rconQuick));
        panel.querySelectorAll('[data-trace-pkg]').forEach(btn=>btn.onclick=()=>{
            focusedPkg=btn.dataset.tracePkg;sub='deps';queryText='';syncUrl();render();
            $('.trace-focus h3')?.focus({preventScroll:true});
            window.scrollTo(0,0);
        });
        panel.querySelectorAll('[data-queue-slot]').forEach(btn=>btn.onclick=()=>openComposer({
            pack:btn.dataset.pack||'core',scope:'stack-target',target:btn.dataset.queueSlot,
            agentRole:btn.dataset.role||'generation',finding:btn.dataset.finding||'missing-replacement'
        }));
        panel.querySelectorAll('[data-queue-pkg]').forEach(btn=>btn.onclick=()=>openComposer({
            pack:btn.dataset.queuePkg,scope:'package',target:btn.dataset.queuePkg,
            agentRole:btn.dataset.role||'integration',finding:btn.dataset.finding||'minosoft-test-needed'
        }));
        panel.querySelectorAll('[data-queue-worldgen]').forEach(btn=>btn.onclick=()=>openComposer({
            pack:btn.dataset.pack,scope:'worldgen',target:btn.dataset.queueWorldgen,
            agentRole:'worldgen',finding:'worldgen-balance'
        }));
        panel.querySelectorAll('[data-dir-action]').forEach(btn=>btn.onclick=async()=>{
            const card=btn.closest('[data-directive]');
            const id=card.dataset.directive,version=Number(card.dataset.version),nextStatus=btn.dataset.dirAction;
            if(['candidate-ready','verified'].includes(nextStatus)){
                resolvingDirective={id,version,nextStatus};
                render();
                panel.querySelector(`[data-resolve-form="${CSS.escape(id)}"] input`)?.focus();
                return;
            }
            btn.disabled=true;
            try{
                await api.request('/api/directives/update',{id,version,status:nextStatus});
                await reload();
                notice=`Updated ${id} → ${nextStatus}.`;
                render();
            }catch(error){notice=error.message;render();}
        });
        panel.querySelectorAll('[data-cancel-resolve]').forEach(btn=>btn.onclick=()=>{
            resolvingDirective=null;render();
        });
        panel.querySelectorAll('[data-resolve-form]').forEach(form=>form.onsubmit=async ev=>{
            ev.preventDefault();
            if(!resolvingDirective)return;
            const fd=new FormData(form);
            const resolutionNote=String(fd.get('resolutionNote')||'').trim();
            if(!resolutionNote)return;
            const {id,version,nextStatus}=resolvingDirective;
            try{
                await api.request('/api/directives/update',{id,version,status:nextStatus,resolutionNote});
                resolvingDirective=null;
                await reload();
                notice=`Updated ${id} → ${nextStatus}.`;
                render();
            }catch(error){notice=error.message;render();}
        });
        if($('#pickStack'))$('#pickStack').onchange=e=>{selectedStack=e.target.value;syncUrl();render();};
        if($('#pickDomain'))$('#pickDomain').onchange=e=>{domainFilter=e.target.value;syncUrl();render();};
        if($('#pickStatus'))$('#pickStatus').onchange=e=>{statusFilter=e.target.value;syncUrl();render();};
        if($('#pickRole'))$('#pickRole').onchange=e=>{roleFilter=e.target.value;syncUrl();render();};
        if($('#pickPkgFilter'))$('#pickPkgFilter').onchange=e=>{statusFilter=e.target.value;syncUrl();render();};
        if($('#pickTracePkg'))$('#pickTracePkg').onchange=e=>{focusedPkg=e.target.value;syncUrl();render();$('#pickTracePkg').focus();};
        if($('#stackSearch'))$('#stackSearch').oninput=e=>{
            queryText=e.target.value;syncUrl();
            const pos=e.target.selectionStart;
            render();
            const input=$('#stackSearch');
            if(input){input.focus();input.setSelectionRange(pos,pos);}
        };
    }

    api.on('selection:changed',()=>{if(!api.signal.aborted&&!composer&&!resolvingDirective)render();});
    api.on('domain:acted',async()=>{
        if(api.signal.aborted)return;
        try{await reload();render();}catch{}
    });
    api.on('sse:message',async msg=>{
        if(api.signal.aborted||!msg)return;
        if(['directive:updated','registry:updated','audit:updated'].includes(msg.type)){
            try{
                await reload();
                if(msg.type==='registry:updated')notice=`Registry scan #${msg.scan} completed.`;
                if(msg.type==='audit:updated')notice=`Mod audit snapshot #${msg.scan} completed.`;
                render();
            }catch{}
        }
    });

    render();
});
