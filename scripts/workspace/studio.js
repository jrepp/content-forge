// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const studioAreas={
    overview:'Overview',motion:'Animator',art:'Asset artist',world:'World builder',quality:'Reviewer',build:'Pack maintainer'
};
const studioURL=(studio='',area='overview',extra={})=>'/'+route({studio,area,...extra});
const assetLink=(pack,label,params={})=>link('/assets'+route({pack,...params}),label);
function studioNavigation(packs,scope,area){
    const tab=(href,name,current)=>`<a class="btn" href="${esc(href)}" ${current?'aria-current="page"':''}>${esc(name)}</a>`;
    $('#studioNav').innerHTML=`<div class="row" role="group" aria-label="Content scope">
        ${tab(studioURL('',area),'All packs',!scope)}
        ${packs.map(p=>tab(studioURL(p.id,area),p.name,p.id===scope)).join('')}</div>
        <div class="row" role="group" aria-label="Design area">${Object.entries(studioAreas).map(([id,name])=>tab(studioURL(scope,id),name,id===area)).join('')}</div>`;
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
        ${p?`<section class="box"><h2>Modpacks</h2>${bundles.map(b=>link(studioURL(scope,'build',{bundle:b.id}),pretty(b.id))).join('')||'No memberships'}
        ${p.kinds.structures?link(studioURL(scope,'world'),'World generation →'):''}</section>`:''}</div>`;
}
function studioFocus(model,data,area,scope,params){
    const panel=$('#focus');
    if(area==='motion')return studies(panel,model,data,scope,params);
    if(area==='art')return artStudio(panel,model,scope,params);
    if(area==='build')return buildStudio(panel,model,scope,params);
    if(area==='world')return worldStudio(panel,model,data,scope,params);
    if(area==='quality')return reviewStudio(panel,model,data,scope,params);
    throw Error('Unknown design area');
}
