// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
async function workspace(ticket){
    const resume=localStorage.getItem('forge.resume.'+person.id);
    main.innerHTML=`<div class="between"><h1>Workspace</h1><div class="row">
        ${person.role==='author'?link('/journey#import','Import .bbmodel'):''}
        <a class="btn primary" href="/journey#queue">Review animations →</a></div></div>
        <section id="motion" aria-label="Animation previews"><p role="status">Loading characters…</p></section>
        <section id="collections"></section>
        <div class="row">${link('/assets','Asset library')}${link('/assets#families','Asset families')}
        ${link('/assets#registry','Mod registry')}${link('/assets#audit','Inventory and audits')}</div>`;
    let data;
    try{data=await request('/api/clips');}
    catch(error){
        if(ticket===version){
            $('#motion').innerHTML='<p role="alert">'+esc(error.message)+'</p><button>Retry</button>';
            $('#motion button').onclick=show;
        }
        return;
    }
    if(ticket!==version)return;
    const clips=data.items.flatMap(a=>a.clips.map(c=>({...c,id:a.id,pack:a.pack})));
    const rows=data.items.flatMap(a=>a.clips.length?a.clips.map(c=>({...c,key:noteKey(false,a.pack,a.id,c.name)})):[{status:'Blocked'}]);
    const counts=['Mine','Draft','Recheck','Needs work','Changed','Ready','Partial','Blocked'].map(filter=>{
        const count=rows.filter(c=>matchesReviewFilter(c,filter,sessionStorage)).length;
        return count?link('/journey'+route({filter}),(filter==='Draft'?'My drafts':filter)+' · '+count):'';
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
    $('#motion').innerHTML=`<div class="row">${resume?.startsWith('#pack=')?link('/journey'+resume,'Resume last pose →'):''}
        ${counts}</div>
        <div class="cast">${featured.map(a=>`<a href="/journey${esc(route({pack:a.pack,id:a.id,clip:a.name}))}">
            <canvas width="256" height="256" aria-hidden="true"></canvas><strong>${esc(pretty(a.id))}</strong>
            <small>${esc(pretty(a.name))} · ${esc(a.status)}</small></a>`).join('')}</div>
        ${featured.length?'':'<p>No rendered clips yet. Open a character in Review to check its source and render status.</p>'}`;
    $('#motion').querySelectorAll('canvas').forEach((canvas,i)=>{
        const a=featured[i],v=a.views.find(v=>v.backend==='minosoft')||a.views[0];
        loadImage(imageURL(a,v)).then(img=>crop(canvas,img,v.backend,Math.min(2,v.times.length-1)))
            .catch(()=>canvas.replaceWith('Preview unavailable'));
    });
    $('#collections').innerHTML=`<div class="between"><h2>Content packs</h2><small>${data.items.length} characters · ${clips.length} clips and turns</small></div>
        <div class="cards">${data.packs.map(p=>{
            const count=clips.filter(c=>c.pack===p.id).length;
            const hasActors=data.items.some(a=>a.pack===p.id);
            return `<section class="box"><h3>${esc(p.name)}</h3>
            ${p.id===draftPack?'':link('/assets'+route({pack:p.id}),'Browse assets')}
            ${hasActors?link('/journey'+route({queue:p.id}),count?'Review clips ('+count+')':'Prepare previews'):''}
            ${['core',draftPack].includes(p.id)?'':link('/assets'+route({pack:p.id,kind:'structures'}),'Placement rules')}</section>`;
        }).join('')}</div>`+data.issues.map(i=>'<p class="warm">'+esc(i)+'</p>').join('');
}
