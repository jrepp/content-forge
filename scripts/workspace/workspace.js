// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
async function workspace(ticket,params){
    const resume=localStorage.getItem('forge.resume.'+person.id);
    const scope=params.get('studio')||'';
    const area=params.get('area')||'overview';
    const actions={
        overview:['/journey'+route({queue:scope}),'Review animations'],
        art:['/assets#families','Edit asset families'],
        build:['/assets#registry','Mod registry'],
        quality:['/journey'+route({queue:scope,filter:'Mine'}),'My assignments'],
        motion:['/journey'+route({queue:scope}),'Review queue']
    };
    const [url,action]=Object.hasOwn(actions,area)?actions[area]:actions.overview;
    main.innerHTML=`<div class="between"><h1 id="studioTitle">Workspace</h1><div class="row">
        ${person.role==='author'&&['overview','motion'].includes(area)?link('/journey#import','Import .bbmodel'):''}
        ${area==='world'?'':`<a class="btn primary" href="${esc(url)}">${action} →</a>`}</div></div>
        <div id="studioNav"></div><div id="focus"></div>
        <section id="motion" aria-label="Animation previews"><p role="status">Loading characters…</p></section>
        <section id="collections"></section>
        <div class="row">${link('/assets','Asset library')}${link('/assets#families','Asset families')}
        ${link('/assets#registry','Mod registry')}${link('/assets#audit','Inventory and audits')}</div>`;
    let data,model;
    try{[data,model]=await Promise.all([request('/api/clips'),request('/api/design-areas?'+new URLSearchParams({area}))]);}
    catch(error){
        if(ticket===version){
            $('#motion').innerHTML='<p role="alert">'+esc(error.message)+'</p><button>Retry</button>';
            $('#motion button').onclick=show;
        }
        return;
    }
    if(ticket!==version)return;
    const selected=data.packs.find(p=>p.id===scope);
    if(scope&&!selected)throw Error('This pack is unavailable.');
    $('#studioTitle').textContent=selected?.name||'Workspace';
    studioNavigation(data.packs,scope,area);
    if(scope){
        data.items=data.items.filter(a=>a.pack===scope);
        data.packs=[selected];
    }
    if(area!=='overview'){
        $('#motion').remove();
        $('#collections').remove();
        return studioFocus(model,data,area,scope,params);
    }
    const clips=data.items.flatMap(a=>a.clips.map(c=>({...c,id:a.id,pack:a.pack})));
    const rows=data.items.flatMap(a=>a.clips.length?a.clips.map(c=>({...c,key:noteKey(false,a.pack,a.id,c.name)})):[{status:'Blocked'}]);
    const counts=['Mine','Draft','Recheck','Needs work','Changed','Ready','Partial','Blocked'].map(filter=>{
        const count=rows.filter(c=>matchesReviewFilter(c,filter,sessionStorage)).length;
        return count?link('/journey'+route({filter,queue:scope}),(filter==='Draft'?'My drafts':filter)+' · '+count):'';
    }).join('');
    const actors=data.items.map(a=>{
        const available=a.clips.filter(c=>c.views.length);
        const clip=available.find(c=>c.name.endsWith('walk'))||available[0];
        return clip&&{...clip,pack:a.pack,id:a.id};
    }).filter(Boolean);
    // Alternate packs so a large cast cannot fill the first row on its own.
    const seen=new Map();
    for(const actor of actors){
        actor.rank=seen.get(actor.pack)??0;
        seen.set(actor.pack,actor.rank+1);
    }
    const featured=actors.sort((a,b)=>Number(a.pack==='core')-Number(b.pack==='core')||a.rank-b.rank).slice(0,6);
    $('#motion').innerHTML=`<div class="row">${resume?.startsWith('#pack=')&&(!scope||new URLSearchParams(resume.slice(1)).get('pack')===scope)?link('/journey'+resume,'Resume last pose →'):''}
        ${counts}</div>
        <div class="cast">${featured.map(a=>`<a href="/journey${esc(route({pack:a.pack,id:a.id,clip:a.name,queue:scope}))}">
            <canvas width="256" height="256" aria-hidden="true"></canvas><strong>${esc(pretty(a.id))}</strong>
            <small>${esc(pretty(a.name))} · ${esc(a.status)}</small></a>`).join('')}</div>
        ${featured.length?'':'<p>No rendered clips yet. Open a character in Review to check its source and render status.</p>'}`;
    $('#motion').querySelectorAll('canvas').forEach((canvas,i)=>{
        const a=featured[i],v=a.views.find(v=>v.backend==='minosoft')||a.views[0];
        loadImage(imageURL(a,v)).then(img=>crop(canvas,img,v.backend,Math.min(2,v.times.length-1)))
            .catch(()=>canvas.replaceWith('Preview unavailable'));
    });
    if(scope){
        $('#collections').innerHTML=packShelf(model,data,scope)+studioIssues(model,data);
        return;
    }
    $('#collections').innerHTML=`<div class="between"><h2>Content packs</h2><small>${data.items.length} characters · ${clips.length} clips and turns</small></div>
        <div class="cards">${data.packs.map(p=>{
            const count=clips.filter(c=>c.pack===p.id).length;
            const hasActors=data.items.some(a=>a.pack===p.id);
            return `<section class="box"><h3><a href="${esc(studioURL(p.id))}">${esc(p.name)} →</a></h3>
            ${p.id===draftPack?'':link('/assets'+route({pack:p.id}),'Browse assets')}
            ${hasActors?link('/journey'+route({queue:p.id}),count?'Review clips ('+count+')':'Prepare previews'):''}
            ${!model.packs.find(x=>x.id===p.id)?.kinds.structures?'':link('/assets'+route({pack:p.id,kind:'structures'}),'Placement rules')}</section>`;
        }).join('')}</div>`+studioIssues(model,data);
}
