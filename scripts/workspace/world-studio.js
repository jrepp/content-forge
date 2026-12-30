// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('world',async (api,{model,data,scope,params})=>{
    const {root:panel,find:$}=api;
    const packs=model.packs.filter(p=>(!scope||scope===p.id)&&(p.kinds.structures||p.kinds.worldgen));
    panel.innerHTML=`<div class="between"><h2>Structures and placement</h2><div class="row">
        <input type="search" id="siteSearch" placeholder="Find a site or character" aria-label="Find a site or character">
        <select data-domain="world-scene" id="siteView" aria-label="Structure view"><option value="exterior">Exterior</option><option value="cutaway">Cutaway</option></select>
        <select data-domain="filter" id="siteOrder" aria-label="Sort structures"><option value="pack">Group by pack</option><option value="blocks">Most blocks</option><option value="height">Tallest</option></select></div></div>
        <p id="siteCount" role="status">Reading structure catalogs…</p>
        <div id="siteGallery" class="shelf"></div><div id="siteTools" class="shelf"></div>${studioIssues(model,data)}`;
    const search=$('#siteSearch'),order=$('#siteOrder'),view=$('#siteView'),gallery=$('#siteGallery');
    gallery.setAttribute('aria-busy','true');
    gallery.replaceChildren(...api.ui.skeletonCards(6,{lines:2,withMedia:true}));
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
                const {assets}=await api.request('/api/assets?'+new URLSearchParams({pack:p.id,kind:'structures',limit:100,offset}));
                if(!assets.length||!gallery.isConnected)break;
                for(const asset of assets){
                    const site=asset.target.replace(/^data\/([^/]+)\/structures\//,'$1:').replace(/\.nbt$/,'');
                    const actors=(p.reviewActors[site]||[]).filter(id=>data.items.some(a=>a.pack===p.id&&a.id===id));
                    sites.push({p,asset,site,actors});
                }
                offset+=assets.length;
                await api.yield();
            }
        }catch(e){errors.push(p.name+' · '+e.message);}
    }
    if(!gallery.isConnected)return;
    gallery.removeAttribute('aria-busy');
    for(const message of errors){panel.append(api.ui.loadState({state:'error',title:'Structure catalog warning',detail:message}));}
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
                <div class="examples"><a href="${esc(url)}"><div class="cf-media-frame cf-media-studio"><img loading="lazy" decoding="async" data-src="${esc(src)}" alt="${esc(pretty(family)+' '+view.value)}"></div></a></div>
                <p>${esc(detail)}</p><div class="row">${link(url,'Inspect and grade')}
                ${actors.map(id=>link('/journey'+route({pack:p.id,id,queue:p.id,site}),pretty(id))).join('')}</div></article>`;
        }).join('')||link(studioURL('','world'),'Browse all structures');
        for(const frame of gallery.querySelectorAll('.cf-media-frame')){
            const img=frame.querySelector('img');
            api.ui.wireAssetMedia(frame,img,{fallbackLabel:'Studio preview unavailable'});
            img.src=img.dataset.src;
        }
    }
    function change(){
        api.navigate(studioURL(scope,'world',{q:search.value,view:view.value,sort:order.value}),true);
        draw();
    }
    search.oninput=change;order.onchange=view.onchange=change;draw();
});
