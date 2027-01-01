// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('overview',(api,{model,data,scope,person})=>{
    const {find:$}=api;
    const resume=localStorage.getItem('forge.resume.'+person.id);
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
            <div class="cf-media-frame cf-media-cast"><canvas width="256" height="256" aria-hidden="true"></canvas></div><strong>${esc(pretty(a.id))}</strong>
            <small>${esc(pretty(a.name))} · ${esc(a.status)}</small></a>`).join('')}</div>
        ${featured.length?'':'<p>No rendered clips yet. Open a character in Review to check its source and render status.</p>'}`;
    $('#motion').querySelectorAll('canvas').forEach((canvas,i)=>{
        const a=featured[i],v=a.views.find(v=>v.backend==='minosoft')||a.views[0];
        const ctrl=api.ui.wireAssetMedia(canvas.parentElement,canvas,{fallbackLabel:'Preview unavailable'});
        loadImage(imageURL(a,v)).then(img=>{
            crop(canvas,img,v.backend,Math.min(2,v.times.length-1));
            ctrl.markReady();
        }).catch(()=>ctrl.markEmpty('Preview unavailable'));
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
});
