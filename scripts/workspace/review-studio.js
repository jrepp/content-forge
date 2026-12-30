// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('quality',(api,{model,data,scope,params,person})=>{
    const {root:panel,find:$}=api;
    const packs=model.packs.filter(p=>!scope||p.id===scope);
    const rows=data.items.flatMap(a=>(a.clips.length?a.clips:[{name:'',status:'Blocked',views:[]}])
        .map(c=>({...c,pack:a.pack,id:a.id,key:noteKey(false,a.pack,a.id,c.name)})));
    const categories=['Mine','Draft','Recheck','Needs work','Changed','Blocked','Partial','Different times','Ready','Defer','Pass clip','Turnaround'];
    const matches=(r,f)=>matchesReviewFilter(r,f,sessionStorage);
    const priority=r=>categories.findIndex(f=>matches(r,f));
    rows.sort((a,b)=>(priority(a)<0?99:priority(a))-(priority(b)<0?99:priority(b)));
    const filter=categories.includes(params.get('status'))?params.get('status'):'';
    const visible=rows.filter(r=>matches(r,filter));
    const size=10,page=Math.max(0,Math.min(Math.ceil(visible.length/size)-1,parseInt(params.get('page'),10)||0));
    const pageURL=n=>studioURL(scope,'quality',{status:filter,page:n});
    const buttons=['',...categories].map(f=>{
        const count=rows.filter(r=>matches(r,f)).length;
        return count||filter===f?`<a class="btn" ${filter===f?'aria-current="page"':''} href="${esc(studioURL(scope,'quality',{status:f}))}">${esc(f||'All')} · ${count}</a>`:'';
    }).join('');
    panel.innerHTML=`<div class="between"><h2>Review and recheck</h2>
        ${link('/journey'+route({queue:scope,filter}),'Open filtered queue')}</div>
        <div class="row reviewFilters">${buttons}</div>
        <section id="triage">${visible.slice(page*size,page*size+size).map(r=>{
            const a=r.assignment,assigned=a&&a.assignee===person.id;
            const pose=assigned&&r.views.length&&a.fingerprint===r.fingerprint?{pose:a.index,track:a.track}:{};
            const href='/journey'+route({pack:r.pack,id:r.id,queue:scope,filter,...r.name?{clip:r.name}:{},...pose});
            return `<a class="triageRow" href="${esc(href)}">
                <div><small>${esc(data.packs.find(p=>p.id===r.pack)?.name)} · ${esc(r.status)}</small>
                <strong>${esc(pretty(r.id))} / ${esc(pretty(r.name)||'Prepare previews')}</strong></div>
                <div>${a?esc((assigned?'You':a.reviewer)+' · '+a.question):esc(r.views.map(engine).join(' + '))}
                ${matches(r,'Draft')?'<small>Unsaved draft</small>':''}</div><b>Open →</b></a>`;
        }).join('')||'<p>No matching review work.</p>'}</section>
        <div class="row">${page?link(pageURL(page-1),'Previous'):''}${(page+1)*size<visible.length?link(pageURL(page+1),'Next'):''}</div>
        <h2>Asset grades</h2><div class="shelf">${packs.map(p=>`<section class="box"><h3>${esc(p.name)}</h3><div class="row">
            ${['ungraded','needs-work','reject','pass'].map(grade=>assetLink(p.id,grade,{grade})).join('')}
            ${data.items.some(a=>a.pack===p.id)?link(studioURL(p.id,'motion'),'Motion studies'):''}</div></section>`).join('')}</div>
        <h2>3D Asset Corners &amp; 3×–4× Biome Vistas · Default &amp; Bliss (LabPBR)</h2>
        <div class="shelf">${[
            ['asset-corners-005','005 · Grand Biome Vistas (3×–4×)'],
            ['asset-corners-001','001 · Heavy Industry & Power'],
            ['asset-corners-002','002 · Cybernetics, Agrarian & Guild'],
            ['asset-corners-003','003 · Core Biomes & Chambers'],
            ['asset-corners-004','004 · Lore Mods & Worldgen']
        ].map(([sid,lbl])=>`<section class="box"><h3>${esc(lbl)}</h3><div class="row">${link('/reviews/'+sid+'.html','Default 3D ↗')}${link('/reviews/'+sid+'.html?renderer=bliss','Bliss 3D ↗')}${link(studioURL('','stack',{sub:'corners',suite:sid,renderer:'split'}),'Default vs Bliss →')}</div></section>`).join('')}</div>
        <h2>3D cohort review sets</h2>
        <section id="cohortShelf" aria-label="3D cohort review sets"></section>
        ${studioIssues(model,data)}`;
    void api.mount('cohort-reviews',$('#cohortShelf'),{embedded:true});
});
