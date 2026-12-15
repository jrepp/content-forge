// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
function artStudio(panel,model,scope,params){
    const packs=model.packs.filter(p=>!scope||p.id===scope);
    const entries=packs.flatMap(p=>p.textures.map(x=>({...x,pack:p.id,name:p.name,key:p.id+'|'+x.target})));
    if(!entries.length){
        panel.innerHTML=link(studioURL('','art'),'Browse all indexed textures');
        return;
    }
    const selected=new Set(),pageSize=36;
    const source=x=>'/api/asset-images?'+new URLSearchParams({pack:x.pack,target:x.target});
    const detail=x=>'/assets'+route({pack:x.pack,kind:'textures',q:x.target,target:x.target});
    const tools=packs.map(p=>`<section class="box"><h3>${esc(p.name)}</h3><div class="row">
        ${kindsFor(p,k=>['models','textures','geometries','blockstates','animations'].includes(k))}
        ${assetLink(p.id,'Ungraded',{grade:'ungraded'})}
        ${p.kinds.animations?link(studioURL(p.id,'motion'),'Inspect poses'):''}</div></section>`).join('');
    panel.innerHTML=`<div class="between"><h2>Textures and materials</h2><div class="row">
        <button type="button" id="artJump">Models and grades</button></div></div>
        <div class="row art-toolbar"><input class="art-query" type="search" placeholder="Name, family or pack" aria-label="Search textures">
        <select class="art-pack" aria-label="Texture source" ${scope?'hidden':''}><option value="">All packs</option>
        ${packs.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>
        <button type="button" class="art-compare">Compare selected</button><button type="button" class="art-clear">Clear selection</button></div>
        <section class="art-comparison" aria-live="polite"></section>
        <p class="art-count" role="status"></p><div class="art-grid examples"></div>
        <button type="button" class="art-more">Load more textures</button>
        <div id="artTools" class="shelf">${tools}</div>`;
    const query=$('.art-query'),packSelect=$('.art-pack'),grid=$('.art-grid'),compare=$('.art-comparison');
    const more=$('.art-more'),button=$('.art-compare');
    $('#artJump').onclick=()=>$('#artTools').scrollIntoView();
    query.value=params.get('q')||'';
    if(!scope&&packs.some(p=>p.id===params.get('source')))packSelect.value=params.get('source');
    function updateSelection(){
        button.textContent='Compare selected · '+selected.size+'/4';
        button.disabled=!selected.size;
        $('.art-clear').disabled=!selected.size;
        for(const input of grid.querySelectorAll('input'))input.disabled=!input.checked&&selected.size>=4;
        compare.replaceChildren();
    }
    function draw(reset=false){
        if(reset)grid.replaceChildren();
        const q=query.value.trim().toLowerCase().replaceAll('_',' '),pack=packSelect.value;
        const list=entries.filter(x=>(!pack||x.pack===pack)&&[x.target,x.family,x.name,x.pack].join(' ').toLowerCase().replaceAll('_',' ').includes(q));
        const shown=grid.childElementCount;
        for(const x of list.slice(shown,shown+pageSize)){
            const card=document.createElement('article');
            card.className='art-tile';
            card.innerHTML=`<label class="art-select"><input type="checkbox" ${selected.has(x.key)?'checked':''} aria-label="Select ${esc(x.target)}"></label>
                <a href="${esc(detail(x))}"><img loading="lazy" decoding="async" src="${esc(source(x))}" alt="">
                <strong>${esc(x.target.split('/').at(-1))}</strong><small>${esc(x.name)}</small></a>`;
            const check=card.querySelector('input');
            check.disabled=!check.checked&&selected.size>=4;
            check.onchange=()=>{if(check.checked)selected.add(x.key);else selected.delete(x.key);updateSelection();};
            const img=card.querySelector('img');
            img.onerror=()=>img.replaceWith('Texture unavailable');
            grid.append(card);
        }
        $('.art-count').textContent=grid.childElementCount+' of '+list.length+' textures';
        more.hidden=grid.childElementCount>=list.length;
    }
    query.oninput=packSelect.onchange=()=>{
        history.replaceState(null,'',studioURL(scope,'art',{q:query.value,source:packSelect.value}));
        draw(true);
    };
    more.onclick=()=>draw();
    $('.art-clear').onclick=()=>{selected.clear();draw(true);updateSelection();};
    button.onclick=()=>{
        compare.replaceChildren();
        for(const x of entries.filter(x=>selected.has(x.key))){
            const box=document.createElement('article');
            box.className='art-compare-card';
            box.innerHTML=`<small>${esc(x.name)}</small><h3>${esc(x.target.split('/').at(-1))}</h3>
                <a href="${esc(detail(x))}"><img alt="${esc(x.target)}"></a><p class="art-dim"></p><div class="art-palette"></div>`;
            compare.append(box);
            const img=box.querySelector('img'),palette=box.querySelector('.art-palette');
            img.onload=()=>{
                box.querySelector('.art-dim').textContent=img.naturalWidth+' × '+img.naturalHeight+' px · Sampled colors';
                try{texturePalette(img,palette);}catch{palette.textContent='Palette unavailable';}
            };
            img.onerror=()=>palette.textContent='Texture unavailable';
            img.src=source(x);
        }
    };
    draw();updateSelection();
}
function texturePalette(img,palette){
    const c=document.createElement('canvas');
    c.width=Math.min(img.naturalWidth,128);c.height=Math.min(img.naturalHeight,128);
    const ctx=c.getContext('2d');
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(img,0,0,c.width,c.height);
    const pixels=ctx.getImageData(0,0,c.width,c.height).data,hist=new Map();
    for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+3]<24)continue;
        const hex='#'+[pixels[i],pixels[i+1],pixels[i+2]].map(v=>v.toString(16).padStart(2,'0')).join('');
        hist.set(hex,(hist.get(hex)||0)+1);
    }
    for(const [hex] of [...hist].sort((a,b)=>b[1]-a[1]).slice(0,8)){
        const swatch=document.createElement('span');
        swatch.style.backgroundColor=hex;swatch.title=hex;
        swatch.setAttribute('role','img');swatch.setAttribute('aria-label',hex);palette.append(swatch);
    }
}
