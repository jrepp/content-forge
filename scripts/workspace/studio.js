// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const studioAreas={
    overview:'Overview',stack:'Multi-mod author',motion:'Animator',art:'Asset artist',world:'World builder',quality:'Reviewer',build:'Pack maintainer'
};
const studioURL=(studio='',area='overview',extra={})=>'/'+route({studio,area,...extra});
const assetLink=(pack,label,params={})=>link('/assets'+route({pack,...params}),label);
function studioNavigation(nav,packs,scope,area){
    const tab=(href,name,current)=>`<a class="btn" href="${esc(href)}" ${current?'aria-current="page"':''}>${esc(name)}</a>`;
    if(area==='stack'){
        nav.innerHTML=`<div id="stackViews"></div><details class="other-areas"><summary>Workbenches</summary>
            ${Object.entries(studioAreas).filter(([id])=>id!=='stack').map(([id,name])=>tab(studioURL(scope,id),name,false)).join('')}
            ${tab(studioURL('','stack'),'All packs overview',false)}
            ${tab('/paint','Pixel painter',false)}</details>`;
        return;
    }
    const quickJump=packs.length>6?`<select data-domain="pack" aria-label="Jump to pack"><option value="">All packs (${packs.length})</option>${packs.map(p=>`<option value="${esc(p.id)}" ${p.id===scope?'selected':''}>${esc(p.name)}</option>`).join('')}</select>`:'';
    nav.innerHTML=`<div class="row" role="group" aria-label="Content scope">
        <span class="cf-nav-label">Content scope</span>
        ${quickJump}
        ${tab(studioURL('',area),'All packs',!scope)}
        ${packs.slice(0,12).map(p=>tab(studioURL(p.id,area),p.name,p.id===scope)).join('')}</div>
        <div class="row" role="group" aria-label="Design area"><span class="cf-nav-label">Workbenches</span>${Object.entries(studioAreas).map(([id,name])=>tab(studioURL(scope,id),name,id===area)).join('')}<a class="btn" href="/paint">Pixel painter ↗</a></div>`;
    const jump=nav.querySelector('[aria-label="Jump to pack"]');
    if(jump)jump.onchange=()=>{location.assign(studioURL(jump.value,area));};
}
function studioIssues(model,data){
    const issues=[...model.issues,...data.issues,...data.items.flatMap(a=>a.issues.map(i=>a.id+' · '+i))];
    return [...new Set(issues)].map(i=>'<p class="warm">'+esc(i)+'</p>').join('');
}
function kindsFor(p,filter=()=>true){
    return Object.entries(p.kinds).filter(([kind])=>filter(kind)).sort(([a],[b])=>a.localeCompare(b))
        .map(([kind,n])=>assetLink(p.id,pretty(kind)+' · '+n,{kind})).join('');
}
function packShelf(model,data,scope){
    const p=model.packs.find(x=>x.id===scope);
    const actors=data.items.map(a=>link('/journey'+route({pack:scope,id:a.id,queue:scope}),pretty(a.id)+' · '+(a.clips.length||'Render'))).join('');
    const bundles=model.bundles.filter(b=>b.members.includes(scope));
    return `<div class="shelf">${p?`<section class="box"><small>${esc(p.kind)} · ${esc(p.namespaces.join(', '))}</small>
        <h2>Asset library</h2>${assetLink(scope,'Browse all assets')}${kindsFor(p)}</section>`:''}
        ${actors?`<section class="box"><h2>Characters</h2>${link(studioURL(scope,'motion'),'Animation studies →')}${actors}</section>`:''}
        ${p?`<section class="box"><h2>Modpacks</h2>${link(studioURL(scope,'stack',{sub:'deps',pkg:scope}),'Trace dependencies →')}${bundles.map(b=>link(studioURL(scope,'build',{bundle:b.id}),pretty(b.id))).join('')||'No memberships'}
        ${p.kinds.structures?link(studioURL(scope,'world'),'World generation →'):''}</section>`:''}</div>`;
}
