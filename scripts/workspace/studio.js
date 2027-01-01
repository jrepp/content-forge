// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const studioAreas=['overview','stack','motion','art','world','quality','build'];
const studioURL=(studio='',area='overview',extra={})=>'/'+route({studio,area,...extra});
const assetLink=(pack,label,params={})=>link('/assets'+route({pack,...params}),label);
// The name the header gives the view that is open.
function viewTitle(){
    const [place,view]=ContentForge.journeyLocation(location);
    return ContentForge.places.find(p=>p.id===place).views.find(v=>v.id===view).label;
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
