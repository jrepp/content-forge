// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

(function bootstrapDynamicCohortSheet(){
    if(typeof ContentForge==='undefined')return;
    const dataNode=document.querySelector('#cohort-data');
    if(!dataNode)return;
    let cohort;
    try{cohort=JSON.parse(dataNode.textContent||'{}');}catch{return;}
    if(!cohort?.id||!Array.isArray(cohort.entries))return;
    const sheetId=location.pathname.match(/^\/reviews\/([a-z0-9-]+)\.html$/)?.[1]||cohort.id;

    const controller=new AbortController();
    const ui=ContentForge.createUI(controller.signal);
    const auth=ContentForge.auth;
    const request=(path,body)=>ContentForge.request(path,body,controller.signal);

    const workflowState=ui.signal(null);
    const statusNotice=ui.signal('');
    const paletteOpen=ui.signal(localStorage.getItem('forge.cohort.palette')==='true');
    const busyRebuild=ui.signal(false);
    const busyPublish=ui.signal(false);
    const snapshotUpdateReady=ui.signal(false);
    const decisionTick=ui.signal(0);

    // 1. Unified Content Forge Top Navigation Bar (matching /, /assets, and /docs)
    function buildWordmark(){
        const link=ui.el('a',{href:'/',class:'wordmark'});
        const ns='http://www.w3.org/2000/svg';
        const svg=document.createElementNS(ns,'svg');
        svg.setAttribute('width','28');
        svg.setAttribute('height','32');
        svg.setAttribute('viewBox','0 0 28 32');
        svg.setAttribute('aria-hidden','true');
        for(const [fill,d] of [
            ['#e9bb79','M14 0 28 8 14 16 0 8Z'],
            ['#91d6ba','M0 10 13 18V32L0 24Z'],
            ['#608878','M28 10 15 18V32L28 24Z']
        ]){
            const p=document.createElementNS(ns,'path');
            p.setAttribute('fill',fill);
            p.setAttribute('d',d);
            svg.append(p);
        }
        link.append(svg,document.createTextNode('Content Forge'));
        return link;
    }

    const identityHost=ui.el('section',{class:'cf-header-actions'});
    ui.effect(()=>{
        const snap=auth.state.get();
        if(snap.person){
            identityHost.replaceChildren(
                ui.badge({label:`${snap.person.name} · ${snap.person.role}`,tone:snap.person.role==='author'?'mint':'neutral'}),
                ui.button({
                    size:'sm',
                    variant:'secondary',
                    label:'Role & access',
                    onClick:()=>auth.openTeamDialog({onAuthChange:()=>loadWorkflow()})
                })
            );
        }else if(snap.status==='anonymous'){
            identityHost.replaceChildren(
                ui.el('a',{
                    href:`/assets#next=${encodeURIComponent(location.pathname)}`,
                    class:'inline-flex items-center rounded-sm border border-mint bg-cue px-2.5 py-1 text-xs font-semibold text-mint'
                },'Sign in')
            );
        }
    });

    const topHeader=ui.el('header',{class:'cf-header'},
        ui.el('div',{class:'bar'},
            buildWordmark(),
            ui.el('nav',{'aria-label':'Primary'},
                ui.el('a',{href:'/'},'Workspace'),
                ui.el('a',{href:'/#area=stack'},'Multi-mod'),
                ui.el('a',{href:'/assets'},'Assets'),
                ui.el('a',{href:'/paint'},'Pixel painter'),
                ui.el('a',{href:'/#area=quality',class:'active','aria-current':'page'},'Review'),
                ui.el('a',{href:'/journey#world'},'World generation'),
                ui.el('a',{href:'/docs'},'Docs')
            ),
            identityHost
        )
    );
    document.body.prepend(topHeader);
    globalThis.ContentForgeInteraction?.remountHeader?.();

    // Move offline Portable HTML link quietly to footer next to Renderer license
    const footerEl=document.querySelector('body > footer');
    if(footerEl&&!footerEl.querySelector('[data-raw-link]')){
        footerEl.append(
            document.createTextNode(' · '),
            ui.el('a',{href:`${location.pathname}?raw=1`,'data-raw-link':'1'},'Download offline HTML')
        );
    }

    // 2. Wrap #cards alongside the collapsible right-hand Palette Dock
    const cardsMain=document.querySelector('main#cards');
    const paletteAside=ui.el('aside',{
        id:'cohort-palette',
        class:'cf-cohort-palette',
        'aria-label':'Palette',
        hidden:()=>!paletteOpen.get()
    });
    let paletteMounted=false;
    function ensurePaletteMounted(){
        if(paletteMounted)return;
        paletteMounted=true;
        void ContentForge.mount('palette-dock',paletteAside,{scope:'core'});
    }
    if(cardsMain&&cardsMain.parentNode){
        const workspaceWrap=ui.el('div',{class:'cf-cohort-workspace'});
        cardsMain.parentNode.insertBefore(workspaceWrap,cardsMain);
        workspaceWrap.append(cardsMain,paletteAside);
        if(paletteOpen.peek())ensurePaletteMounted();
    }

    function readCardDecisionFromDom(entryId){
        const cardEl=document.querySelector(`.card[data-id="${CSS.escape(entryId)}"]`);
        if(!cardEl)return null;
        const status=cardEl.dataset.decision||'unreviewed';
        const noteEl=cardEl.querySelector('.decision textarea');
        const checkedRadio=cardEl.querySelector('.ratings input[type="radio"]:checked');
        return {
            entryId,
            status:['unreviewed','looks-good','needs-work','in-game-check'].includes(status)?status:'unreviewed',
            rating:checkedRadio?Number(checkedRadio.value):null,
            note:noteEl?noteEl.value:''
        };
    }

    function applyDecisionToCardDom(entryId,dec){
        if(!dec)return;
        const cardEl=document.querySelector(`.card[data-id="${CSS.escape(entryId)}"]`);
        if(!cardEl)return;
        const status=['unreviewed','looks-good','needs-work','in-game-check'].includes(dec.status)?dec.status:'unreviewed';
        cardEl.dataset.decision=status;
        cardEl.querySelectorAll('.decision-buttons button').forEach(btn=>{
            btn.setAttribute('aria-pressed',String(btn.dataset.value===status));
        });
        const noteEl=cardEl.querySelector('.decision textarea');
        if(noteEl&&document.activeElement!==noteEl&&typeof dec.note==='string'){
            noteEl.value=dec.note;
        }
        cardEl.querySelectorAll('.ratings input[type="radio"]').forEach(r=>{
            r.checked=dec.rating!==null&&Number(r.value)===Number(dec.rating);
        });
        try{
            const storageKey=`content-forge-review:${cohort.id}:${cohort.snapshot}`;
            const cur=JSON.parse(localStorage.getItem(storageKey)||'{}');
            cur[entryId]={status,note:dec.note||'',rating:dec.rating??null};
            localStorage.setItem(storageKey,JSON.stringify(cur));
        }catch{}
    }

    function selectedEntryIds(){
        const ids=[];
        document.querySelectorAll('.card').forEach(c=>{
            const cb=c.querySelector('.select-asset');
            if(cb&&cb.checked&&c.dataset.id)ids.push(c.dataset.id);
        });
        return ids;
    }

    async function persistDecisions(items,{silent=false}={}){
        if(!items.length)return;
        decisionTick.update(n=>n+1);
        renderCardStrips();
        try{
            const res=await request(`/api/reviews/${encodeURIComponent(sheetId)}/decisions`,{
                snapshot:cohort.snapshot,
                entries:items
            });
            const cur=workflowState.peek();
            if(cur&&res.decisions){
                const nextEntries={...cur.entries};
                for(const [eid,d] of Object.entries(res.decisions)){
                    if(nextEntries[eid])nextEntries[eid]={...nextEntries[eid],decision:d};
                }
                const reviewedEntries=Object.values(nextEntries).filter(e=>e.decision?.status&&e.decision.status!=='unreviewed').length;
                workflowState.set({...cur,entries:nextEntries,summary:{...cur.summary,reviewedEntries}});
                renderCardStrips();
            }
            if(!silent)statusNotice.set('Saved review.');
        }catch(err){
            statusNotice.set(`Could not save: ${err.message}`);
        }
    }

    async function handleRebuild(){
        busyRebuild.set(true);
        statusNotice.set('Refreshing 3D models from latest files…');
        try{
            await request(`/api/reviews/${encodeURIComponent(sheetId)}/rebuild`,{});
            location.reload();
        }catch(err){
            statusNotice.set(`Refresh failed: ${err.message}`);
        }finally{
            busyRebuild.set(false);
        }
    }

    async function queueEntryDirective(entryId,{forceRole=null}={}){
        const entry=cohort.entries.find(e=>e.id===entryId);
        if(!entry)return null;
        const wfEntry=workflowState.peek()?.entries?.[entryId];
        const domDec=readCardDecisionFromDom(entryId);
        const role=forceRole||(domDec?.status==='in-game-check'?'testing':'generation');
        const finding=role==='testing'?'minosoft-test-needed':'visual-defect';
        const priority=domDec?.status==='needs-work'?'high':'normal';
        const target=wfEntry?.primaryTarget||entry.dependencies?.[0]?.target||entry.id;
        const pack=wfEntry?.pack||'core';
        const userNote=(domDec?.note||'').trim();
        const note=userNote
            ?`[${sheetId} · ${entry.id}] ${userNote}`
            :`[${sheetId} · ${entry.id}] ${role==='testing'?'Verify 3D model, UV tiling, and lighting in Minosoft.':'Refine model/texture based on 3D review.'}${entry.focus?' Focus: '+entry.focus:''}`;
        return request('/api/directives',{
            pack,
            scope:'asset',
            target,
            agentRole:role,
            priority,
            finding,
            note,
            returnUrl:location.pathname
        });
    }

    // Unified Trajectory Outcome: promotes Looks good / Needs work to Catalog Grades
    // AND queues agent tasks for Needs work / In-game check items without an open task.
    async function handlePublishReview(onlyEntryIds=null){
        busyPublish.set(true);
        try{
            const scopeIds=onlyEntryIds||cohort.entries.map(e=>e.id);
            const domItems=scopeIds.map(readCardDecisionFromDom).filter(Boolean);
            if(domItems.length)await persistDecisions(domItems,{silent:true});

            const gradeRes=await request(`/api/reviews/${encodeURIComponent(sheetId)}/grade`,{
                entries:onlyEntryIds
            });
            const gradedCount=gradeRes.graded?.length||0;

            const wfSnap=workflowState.peek();
            let tasksCreated=0;
            for(const item of domItems){
                if(item.status!=='needs-work'&&item.status!=='in-game-check')continue;
                const activeDirs=(wfSnap?.entries?.[item.entryId]?.directives||[])
                    .filter(d=>!['verified','dismissed'].includes(d.status));
                if(activeDirs.length)continue;
                const dir=await queueEntryDirective(item.entryId);
                if(dir)tasksCreated++;
            }

            await loadWorkflow();
            const parts=[];
            if(gradedCount)parts.push(`${gradedCount} ${gradedCount===1?'grade':'grades'} recorded`);
            if(tasksCreated)parts.push(`${tasksCreated} agent ${tasksCreated===1?'task':'tasks'} assigned`);
            statusNotice.set(parts.length?`Published: ${parts.join(' · ')}.`:'Decisions saved (mark cards Looks good or Needs work to publish grades/tasks).');
        }catch(err){
            statusNotice.set(`Publish failed: ${err.message}`);
        }finally{
            busyPublish.set(false);
        }
    }

    // 3. Calm, Focused Cohort Sub-Nav
    const subnavHost=ui.el('section',{
        class:'cf-cohort-subnav',
        'aria-label':'3D review navigation',
        'data-docked':'true'
    });
    topHeader.after(subnavHost);

    ui.effect(()=>{
        const wf=workflowState.get();
        const msg=statusNotice.get();
        const staleReload=snapshotUpdateReady.get();
        decisionTick.get();
        const nav=wf?.nav;
        const sum=wf?.summary||{totalEntries:cohort.entries.length,driftedEntries:0,reviewedEntries:0};

        const navControls=ui.el('div',{class:'flex flex-wrap items-center gap-2'},
            ui.el('a',{
                href:'/assets#cohorts',
                class:'inline-flex items-center rounded-sm border border-edge bg-bg px-2.5 py-1 text-xs font-semibold text-ink hover:border-mint'
            },'← Cohorts'),
            nav?.prev?ui.el('a',{
                href:nav.prev.url,
                title:nav.prev.title,
                class:'inline-flex items-center rounded-sm border border-edge bg-bg px-2.5 py-1 text-xs font-semibold text-ink hover:border-mint'
            },'← Prev'):null,
            nav?.siblings?.length>1?ui.select({domain:'cohort-entry',
                value:sheetId,
                'aria-label':'Switch 3D review set',
                className:'py-1 px-2 text-xs',
                options:nav.siblings.map(s=>[s.id,`${s.id} (${s.entries})`]),
                onChange:nextId=>{
                    const target=nav.siblings.find(s=>s.id===nextId);
                    if(target)location.assign(target.url);
                }
            }):ui.badge({label:sheetId,tone:'mint'}),
            nav?.next?ui.el('a',{
                href:nav.next.url,
                title:nav.next.title,
                class:'inline-flex items-center rounded-sm border border-edge bg-bg px-2.5 py-1 text-xs font-semibold text-ink hover:border-mint'
            },'Next →'):null
        );

        const actionControls=ui.el('div',{class:'flex flex-wrap items-center gap-2'},
            ui.badge({
                label:`${sum.reviewedEntries} / ${sum.totalEntries} reviewed`,
                tone:sum.reviewedEntries===sum.totalEntries&&sum.totalEntries>0?'mint':'neutral'
            }),
            sum.driftedEntries?ui.button({
                size:'sm',
                variant:'warn',
                busy:busyRebuild,
                label:`Files updated (${sum.driftedEntries}) · Refresh 3D`,
                busyLabel:'Refreshing…',
                onClick:handleRebuild
            }):ui.button({
                size:'sm',
                variant:'ghost',
                busy:busyRebuild,
                label:'Refresh 3D',
                busyLabel:'Refreshing…',
                onClick:handleRebuild
            }),
            ui.button({
                size:'sm',
                variant:'primary',
                busy:busyPublish,
                label:'Publish review',
                busyLabel:'Publishing…',
                onClick:()=>handlePublishReview(null)
            }),
            ui.button({
                size:'sm',
                variant:'secondary',
                label:()=>paletteOpen.get()?'Hide Palette':'Palette',
                'aria-pressed':()=>String(paletteOpen.get()),
                onClick:()=>{
                    const next=!paletteOpen.peek();
                    paletteOpen.set(next);
                    if(next)ensurePaletteMounted();
                    try{localStorage.setItem('forge.cohort.palette',String(next));}catch{}
                }
            })
        );

        subnavHost.replaceChildren(
            ui.el('div',{class:'cf-cohort-subnav-inner'},navControls,actionControls),
            ...(staleReload?[ui.el('div',{class:'cf-cohort-subnav-inner mt-2 pt-2 border-t border-edge'},
                ui.el('span',{class:'text-xs text-gold font-semibold'},'3D models were updated on disk.'),
                ui.button({size:'sm',variant:'warn',label:'Reload 3D sheet',onClick:()=>location.reload()})
            )]:[]),
            ...(msg?[ui.el('div',{class:'cf-cohort-subnav-inner mt-1'},
                ui.el('span',{role:'status',class:'text-xs text-mint'},msg)
            )]:[])
        );
    });

    // 4. Calm Per-Card Contextual Trajectory Strip
    const cardStrips=new Map();
    let cardsWired=false;
    const noteTimers=new Map();

    function renderCardStrips(){
        const wf=workflowState.peek();
        for(const entry of cohort.entries){
            const host=cardStrips.get(entry.id);
            if(!host)continue;
            const info=wf?.entries?.[entry.id];
            const domDec=readCardDecisionFromDom(entry.id);
            const curStatus=domDec?.status||info?.decision?.status||'unreviewed';

            const topGrade=info?.catalogTargets?.[0];
            const activeDirs=(info?.directives||[]).filter(d=>!['verified','dismissed'].includes(d.status));
            const searchSlug=entry.id.split(':').pop();

            // 1 single synthesized status pill
            let statusBadge=null;
            if(info?.liveStatus==='drifted'){
                statusBadge=ui.badge({label:'Files updated',tone:'gold'});
            }else if(activeDirs.length){
                statusBadge=ui.badge({label:`Agent assigned (${activeDirs[0].agentRole})`,tone:'gold'});
            }else if(topGrade&&topGrade.grade!=='ungraded'){
                statusBadge=ui.badge({
                    label:`Grade: ${topGrade.grade}`,
                    tone:topGrade.grade==='pass'?'mint':'gold'
                });
            }

            // 1 contextual next-step action matching the reviewer's chosen decision
            let nextActionBtn=null;
            if(curStatus==='needs-work'&&!activeDirs.length){
                nextActionBtn=ui.button({
                    size:'sm',
                    variant:'warn',
                    className:'text-xs py-0.5 px-2.5',
                    label:'Assign fix →',
                    busyLabel:'Assigning…',
                    onClick:async()=>{
                        try{
                            const dir=await queueEntryDirective(entry.id,{forceRole:'generation'});
                            await loadWorkflow();
                            if(dir)statusNotice.set(`Assigned generation fix (${dir.id}) for ${entry.name}.`);
                        }catch(err){statusNotice.set(err.message);}
                    }
                });
            }else if(curStatus==='in-game-check'&&!activeDirs.length){
                nextActionBtn=ui.button({
                    size:'sm',
                    variant:'secondary',
                    className:'text-xs py-0.5 px-2.5',
                    label:'Queue in-game check →',
                    busyLabel:'Queueing…',
                    onClick:async()=>{
                        try{
                            const dir=await queueEntryDirective(entry.id,{forceRole:'testing'});
                            await loadWorkflow();
                            if(dir)statusNotice.set(`Queued Minosoft check (${dir.id}) for ${entry.name}.`);
                        }catch(err){statusNotice.set(err.message);}
                    }
                });
            }else if(curStatus==='looks-good'&&topGrade?.grade!=='pass'&&info?.liveStatus==='current'){
                nextActionBtn=ui.button({
                    size:'sm',
                    variant:'secondary',
                    className:'text-xs py-0.5 px-2.5',
                    label:'Record pass',
                    busyLabel:'Saving…',
                    onClick:()=>handlePublishReview([entry.id])
                });
            }

            host.replaceChildren(
                ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                    ui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                        ...(statusBadge?[statusBadge]:[]),
                        ...(nextActionBtn?[nextActionBtn]:[])
                    ),
                    ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                        ui.button({
                            size:'sm',
                            variant:'ghost',
                            className:'text-xs py-0.5 px-2',
                            label:'Journey',
                            onClick:()=>globalThis.ContentForgeInteraction?.openInspector(`forge:cohort/${sheetId}#${entry.id}`)
                        }),
                        ui.el('a',{
                            href:`/assets#q=${encodeURIComponent(searchSlug)}&pack=${encodeURIComponent(info?.pack||'core')}`,
                            class:'text-xs text-mint hover:underline'
                        },'Assets ↗')
                    )
                )
            );
        }
    }

    function wireCardsOnce(){
        if(cardsWired)return;
        const cards=document.querySelectorAll('.card');
        if(!cards.length)return;
        cardsWired=true;

        cards.forEach(cardEl=>{
            const entryId=cardEl.dataset.id;
            const entry=cohort.entries.find(e=>e.id===entryId);
            if(!entryId||!entry)return;

            const entryRef=`forge:cohort/${sheetId}#${entryId}`;
            const selectCb=cardEl.querySelector('.select-asset');
            if(selectCb){
                selectCb.addEventListener('change',()=>{
                    if(selectCb.checked)ContentForge.selection.add(entryRef);
                    else ContentForge.selection.remove(entryRef);
                },{signal:controller.signal});
            }

            const scheduleSave=(delayMs=0)=>{
                clearTimeout(noteTimers.get(entryId));
                if(delayMs<=0){
                    const item=readCardDecisionFromDom(entryId);
                    if(item)void persistDecisions([item]);
                }else{
                    noteTimers.set(entryId,setTimeout(()=>{
                        const item=readCardDecisionFromDom(entryId);
                        if(item)void persistDecisions([item],{silent:true});
                    },delayMs));
                }
            };

            cardEl.querySelectorAll('.decision-buttons button').forEach(btn=>{
                btn.addEventListener('click',()=>queueMicrotask(()=>scheduleSave(0)),{signal:controller.signal});
            });
            cardEl.querySelectorAll('.ratings input[type="radio"]').forEach(radio=>{
                radio.addEventListener('change',()=>queueMicrotask(()=>scheduleSave(0)),{signal:controller.signal});
            });
            const clearBtn=cardEl.querySelector('.clear-rating');
            if(clearBtn)clearBtn.addEventListener('click',()=>queueMicrotask(()=>scheduleSave(0)),{signal:controller.signal});
            const noteArea=cardEl.querySelector('.decision textarea');
            if(noteArea)noteArea.addEventListener('input',()=>scheduleSave(350),{signal:controller.signal});

            const swatches=cardEl.querySelectorAll('.swatch');
            swatches.forEach((fig,idx)=>{
                const tex=entry.textures?.[idx];
                const img=fig.querySelector('img');
                if(!tex)return;
                fig.title='Click to sample colors in Palette';
                fig.addEventListener('click',event=>{
                    if(event.target.closest('a'))return;
                    if(!paletteOpen.peek()){
                        paletteOpen.set(true);
                        ensurePaletteMounted();
                        try{localStorage.setItem('forge.cohort.palette','true');}catch{}
                    }
                    ContentForge.events.dispatchEvent(new CustomEvent('palette:inspect',{
                        detail:{pack:'core',target:tex.target,src:img?.src||tex.data}
                    }));
                },{signal:controller.signal});
                const cap=fig.querySelector('figcaption');
                if(cap&&!cap.querySelector('[data-paint-link]')){
                    cap.append(ui.el('a',{
                        href:ContentForge.paintURL({pack:'core',target:tex.target}),
                        'data-paint-link':'1',
                        class:'ml-1.5 text-mint hover:underline'
                    },'Paint ↗'));
                }
            });

            const strip=ui.el('section',{class:'cf-card-workflow'});
            const sourceSec=cardEl.querySelector('.source-validation');
            if(sourceSec)cardEl.insertBefore(strip,sourceSec);
            else cardEl.append(strip);
            cardStrips.set(entryId,strip);
        });

        document.querySelectorAll('#bulk-status button').forEach(btn=>{
            btn.addEventListener('click',()=>queueMicrotask(()=>{
                const ids=selectedEntryIds();
                const items=ids.map(readCardDecisionFromDom).filter(Boolean);
                if(items.length)void persistDecisions(items);
            }),{signal:controller.signal});
        });
        const selAllBtn=document.querySelector('#select-all');
        if(selAllBtn){
            selAllBtn.addEventListener('click',()=>queueMicrotask(()=>{
                ContentForge.selection.add(cohort.entries.map(e=>`forge:cohort/${sheetId}#${e.id}`));
            }),{signal:controller.signal});
        }
        const clearSelBtn=document.querySelector('#clear-selection');
        if(clearSelBtn){
            clearSelBtn.addEventListener('click',()=>queueMicrotask(()=>{
                ContentForge.selection.remove(cohort.entries.map(e=>`forge:cohort/${sheetId}#${e.id}`));
            }),{signal:controller.signal});
        }
        ContentForge.events.addEventListener('domain:acted',()=>void loadWorkflow(),{signal:controller.signal});
    }

    let backfilledLocal=false;
    async function loadWorkflow(){
        try{
            const wf=await request(`/api/reviews/${encodeURIComponent(sheetId)}/workflow`);
            workflowState.set(wf);
            if(cardsWired){
                const toBackfill=[];
                for(const entry of cohort.entries){
                    const serverDec=wf.entries?.[entry.id]?.decision;
                    if(serverDec){
                        applyDecisionToCardDom(entry.id,serverDec);
                    }else if(!backfilledLocal){
                        const localDec=readCardDecisionFromDom(entry.id);
                        if(localDec&&(localDec.status!=='unreviewed'||localDec.note||localDec.rating)){
                            toBackfill.push(localDec);
                        }
                    }
                }
                backfilledLocal=true;
                if(toBackfill.length)void persistDecisions(toBackfill,{silent:true});
                renderCardStrips();
            }
        }catch{}
    }

    function onCardsReady(){
        wireCardsOnce();
        const wf=workflowState.peek();
        if(wf){
            for(const entry of cohort.entries){
                const serverDec=wf.entries?.[entry.id]?.decision;
                if(serverDec)applyDecisionToCardDom(entry.id,serverDec);
            }
            renderCardStrips();
        }
        void loadWorkflow();
    }

    if(document.body.dataset.ready==='true'){
        onCardsReady();
    }else{
        const obs=new MutationObserver(()=>{
            if(document.body.dataset.ready==='true'){
                obs.disconnect();
                onCardsReady();
            }
        });
        obs.observe(document.body,{attributes:true,attributeFilter:['data-ready']});
    }

    void auth.refresh(controller.signal).catch(()=>{});
    void loadWorkflow();

    ContentForge.events.addEventListener('sse:message',event=>{
        const msg=event.detail;
        if(!msg)return;
        if(msg.type==='cohort:updated'&&(msg.cohort===sheetId||msg.cohort===cohort.id)&&msg.decisions){
            for(const [eid,dec] of Object.entries(msg.decisions)){
                applyDecisionToCardDom(eid,dec);
            }
            void loadWorkflow();
        }else if(msg.type==='cohort:rebuilt'&&(msg.cohort===sheetId||msg.cohort===cohort.id)){
            if(msg.snapshot&&msg.snapshot!==cohort.snapshot)snapshotUpdateReady.set(true);
        }else if(['directive:updated','catalog:updated','design:updated'].includes(msg.type)){
            void loadWorkflow();
        }
    },{signal:controller.signal});
})();
