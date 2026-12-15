// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
async function worldStudio(panel,model,data,scope,params){
    const packs=model.packs.filter(p=>(!scope||scope===p.id)&&(p.kinds.structures||p.kinds.worldgen));
    panel.innerHTML=`<div class="between"><h2>Structures and placement</h2><div class="row">
        <input type="search" id="siteSearch" placeholder="Find a site or character" aria-label="Find a site or character">
        <select id="siteView" aria-label="Structure view"><option value="exterior">Exterior</option><option value="cutaway">Cutaway</option></select>
        <select id="siteOrder" aria-label="Sort structures"><option value="pack">Group by pack</option><option value="blocks">Most blocks</option><option value="height">Tallest</option></select></div></div>
        <p id="siteCount" role="status">Reading structure catalogs…</p>
        <div id="siteGallery" class="shelf"></div><div id="siteTools" class="shelf"></div>${studioIssues(model,data)}`;
    const search=$('#siteSearch'),order=$('#siteOrder'),view=$('#siteView'),gallery=$('#siteGallery');
    search.value=params.get('q')||'';
    if(params.get('view')==='cutaway')view.value='cutaway';
    if(['blocks','height'].includes(params.get('sort')))order.value=params.get('sort');
    const tools=$('#siteTools');
    tools.innerHTML=packs.map(p=>`<section class="box"><h3>${esc(p.name)}</h3>
        <div class="row">${kindsFor(p,k=>['structures','worldgen','loot_tables','tags'].includes(k))}
        ${p.kinds.worldgen?assetLink(p.id,'Edit placement rules',{kind:'structures'}):''}</div></section>`).join('');
    const sites=[],errors=[];
    for(const p of packs){
        if(!gallery.isConnected)return;
        try{
            let offset=0;
            while(offset<p.kinds.structures){
                const {assets}=await request('/api/assets?'+new URLSearchParams({pack:p.id,kind:'structures',limit:100,offset}));
                if(!assets.length||!gallery.isConnected)break;
                for(const asset of assets){
                    const site=asset.target.replace(/^data\/([^/]+)\/structures\//,'$1:').replace(/\.nbt$/,'');
                    const actors=(p.reviewActors[site]||[]).filter(id=>data.items.some(a=>a.pack===p.id&&a.id===id));
                    sites.push({p,asset,site,actors});
                }
                offset+=assets.length;
            }
        }catch(e){errors.push(p.name+' · '+e.message);}
    }
    if(!gallery.isConnected)return;
    for(const message of errors){const issue=document.createElement('p');issue.textContent=message;panel.append(issue);}
    function draw(){
        const q=search.value.trim().toLowerCase().replaceAll('_',' ');
        const results=sites.filter(({p,site,actors})=>[p.name,site,...actors].join(' ').replaceAll('_',' ').toLowerCase().includes(q));
        if(order.value!=='pack'){
            const measure=({asset:{metrics}})=>order.value==='blocks'?metrics?.blocks:metrics?.size?.[1];
            results.sort((a,b)=>(measure(b)||0)-(measure(a)||0));
        }
        $('#siteCount').textContent=results.length+' of '+sites.length+' structures · Studio previews';
        gallery.innerHTML=results.map(({p,site,asset,actors})=>{
            const {metrics,grading,target,family}=asset;
            const src='/api/asset-thumbnail?'+new URLSearchParams({pack:p.id,target,view:view.value});
            const url='/assets'+route({pack:p.id,target,kind:'structures',family});
            const detail=metrics?.size?metrics.size.join(' × ')+' · '+metrics.blocks.toLocaleString()+' blocks':'Dimensions unavailable';
            return `<article class="site box"><small>${esc(p.name)} · ${esc(grading?.stale?'Grade outdated':grading?.grade||'Ungraded')}</small>
                <h3>${esc(pretty(site.split(':').at(-1)))}</h3>
                <div class="examples"><a href="${esc(url)}"><img loading="lazy" src="${esc(src)}" alt="${esc(pretty(family)+' '+view.value)}"></a></div>
                <p>${esc(detail)}</p><div class="row">${link(url,'Inspect and grade')}
                ${actors.map(id=>link('/journey'+route({pack:p.id,id,queue:p.id,site}),pretty(id))).join('')}</div></article>`;
        }).join('')||link(studioURL('','world'),'Browse all structures');
        for(const img of gallery.querySelectorAll('img'))img.onerror=()=>img.replaceWith('Studio preview unavailable');
    }
    function change(){
        history.replaceState(null,'',studioURL(scope,'world',{q:search.value,view:view.value,sort:order.value}));
        draw();
    }
    search.oninput=change;order.onchange=view.onchange=change;draw();
}

function reviewStudio(panel,model,data,scope,params){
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
        ${studioIssues(model,data)}`;
}
