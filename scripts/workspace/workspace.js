// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('studio',async (api,{params,person})=>{
    const {root:main,find:$}=api;
    const scope=params.get('studio')||'';
    const rawArea=params.get('area')||'overview';
    const area=rawArea==='review'?'quality':rawArea;
    if(!Object.hasOwn(studioAreas,area))throw Error('Unknown design area');
    const actions={
        overview:['/journey'+route({queue:scope}),'Review animations'],
        stack:['/assets#registry','Mod registry'],
        art:['/assets#families','Edit asset families'],
        build:['/assets#registry','Mod registry'],
        quality:['/journey'+route({queue:scope,filter:'Mine'}),'My assignments'],
        motion:['/journey'+route({queue:scope}),'Review queue']
    };
    const [url,action]=Object.hasOwn(actions,area)?actions[area]:actions.overview;
    main.innerHTML=`<div class="forge-shell"><div data-bar><h1 id="studioTitle">Workspace</h1><div class="row">
        ${person.role==='author'&&['overview','motion'].includes(area)?link('/journey#import','Import .bbmodel'):''}
        ${area==='world'?'':`<a class="btn primary" href="${esc(url)}">${action} →</a>`}<small data-selection></small><div class="dock-buttons"></div></div></div>
        <nav id="studioNav" data-dock="left" aria-label="Workspace tools"></nav><div data-stage><div id="focus"></div>
        <section id="motion" aria-label="Animation previews"><p role="status" class="font-mono text-xs text-muted">Loading characters…</p><div class="cast" aria-hidden="true">${Array.from({length:6},()=>'<div class="cf-skeleton-tile"><div class="cf-skeleton-block cf-skeleton-square"></div><div class="cf-skeleton-line"></div><div class="cf-skeleton-line-sm"></div></div>').join('')}</div></section>
        <section id="collections"></section></div><aside id="studioPalette" data-dock="right" aria-label="Palette" ${area==='art'?'':'data-default-closed'}></aside><nav data-dock="bottom" aria-label="Library links" data-default-closed>
        <div class="row">${link('/assets','Asset library')}${link('/assets#families','Asset families')}
        ${link('/assets#registry','Mod registry')}${link('/assets#audit','Inventory and audits')}</div></nav></div>`;
    if(area==='stack'){
        const bar=main.querySelector('[data-bar]');
        main.firstElementChild.classList.add('multi-workspace');
        bar.innerHTML=`<div class="row"><h1 id="studioTitle">Multi-mod</h1>
            <label class="scope-picker">Pack <select data-domain="pack" id="stackScope"></select></label>
            <select data-domain="filter" id="compactView" aria-label="Multi-mod view"></select></div>
            <div class="row"><small data-selection></small>
            <details class="stack-layout"><summary>Layout</summary><div class="dock-buttons"></div></details></div>`;
    }
    const shell=await api.mount('shell',main.firstElementChild,{name:'studio'});
    let data,model;
    try{[data,model]=await Promise.all([api.request('/api/clips'),api.request('/api/design-areas?'+new URLSearchParams({area}))]);}
    catch(error){
        if(!api.signal.aborted){
            $('#motion').replaceChildren(api.ui.loadState({state:'error',title:'Could not load studio data',detail:error.message,onRetry:show}));
        }
        return;
    }
    if(api.signal.aborted)return;
    const selected=data.packs.find(p=>p.id===scope);
    if(scope&&!selected)throw Error('This pack is unavailable.');
    if(area==='stack'){
        const picker=$('#stackScope');
        picker.add(new Option('All packs',''));
        for(const pack of data.packs){
            const option=new Option(pack.name,pack.id,false,pack.id===scope);
            option.dataset.detail=pack.id;
            picker.add(option);
        }
    }else $('#studioTitle').textContent=selected?.name||'Workspace';
    studioNavigation($('#studioNav'),data.packs,scope,area);
    if(scope){
        data.items=data.items.filter(a=>a.pack===scope);
        data.packs=[selected];
    }
    if(area!=='overview'){
        $('#motion').remove();
        $('#collections').remove();
    }
    const input={model,data,scope,params,person};
    await shell.attach('palette-dock','right',{scope});
    if(area==='overview')await shell.attach(area,'stage',input);
    else await shell.mount(area,$('#focus'),input);
});
