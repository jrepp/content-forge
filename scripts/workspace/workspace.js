// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// One frame for every view under "/": its title, the pack it is narrowed to and its palette.
// Moving between views is the header's job (journey-navigation.js).
ContentForge.register('studio',async (api,{params,person})=>{
    const {root:main,find:$}=api;
    const scope=params.get('studio')||'';
    const rawArea=params.get('area')||'overview';
    const area=rawArea==='review'?'quality':rawArea;
    if(!studioAreas.includes(area))throw Error('Unknown design area');
    const actions={
        art:['/assets#families','Edit asset families'],
        build:['/assets#registry','Mod registry'],
        quality:['/journey'+route({queue:scope,filter:'Mine'}),'My assignments'],
        motion:['/journey'+route({queue:scope}),'Review queue']
    };
    const action=actions[area];
    main.innerHTML=`<div class="forge-shell"><div data-bar><div class="row"><h1 id="studioTitle">${esc(viewTitle())}</h1>
        <label class="scope-picker">Pack <select data-domain="pack" id="packScope"></select></label></div><div class="row">
        ${person.role==='author'&&['overview','motion'].includes(area)?link('/journey#import','Import .bbmodel'):''}
        ${action?`<a class="btn primary" href="${esc(action[0])}">${action[1]} →</a>`:''}<small data-selection></small><div class="dock-buttons"></div></div></div>
        <div data-stage><div id="focus"></div>
        <section id="motion" aria-label="Animation previews"><p role="status" class="font-mono text-xs text-muted">Loading characters…</p><div class="cast" aria-hidden="true">${Array.from({length:6},()=>'<div class="cf-skeleton-tile"><div class="cf-skeleton-block cf-skeleton-square"></div><div class="cf-skeleton-line"></div><div class="cf-skeleton-line-sm"></div></div>').join('')}</div></section>
        <section id="collections"></section></div><aside id="studioPalette" data-dock="right" aria-label="Palette" ${area==='art'?'':'data-default-closed'}></aside></div>`;
    if(area==='stack')main.firstElementChild.classList.add('multi-workspace');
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
    const picker=$('#packScope');
    picker.add(new Option('All packs',''));
    for(const pack of data.packs){
        const option=new Option(pack.name,pack.id,false,pack.id===scope);
        option.dataset.detail=pack.id;
        picker.add(option);
    }
    // The view may have changed in place since this frame was drawn, so read it from the address.
    picker.onchange=()=>{
        const sub=new URLSearchParams(location.hash.slice(1)).get('sub');
        location.assign(studioURL(picker.value,area,sub?{sub}:{}));
    };
    if(area==='overview'&&selected)$('#studioTitle').textContent=selected.name;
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
