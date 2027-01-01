// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('mod-lab',async (api,{author})=>{
    const {root,find:$,signal}=api;
    if(!author){root.textContent='Open the lab as a workspace author.';return;}
    const url='/api/mod-lab';
    root.innerHTML=`<p role="status">Loading staged blocks…</p>`;
    let catalog;
    try{catalog=await api.request(url);}
    catch(e){root.textContent='Lab unavailable. '+e.message;return;}
    const known=new Set(catalog.mods.map(m=>m.id));
    let status=catalog.status,page=0,revision=0,ready=false;
    let mods=status.busy&&status.action!=='sweep'?status.mods:known.has('chisel')?['chisel']:[...known].slice(0,1);
    if(status.busy)page=status.page;
    const presets=[
        ['Machinery','ic2','mekanism','enderio'],
        ['Interiors','chisel','bibliocraft','quark'],
        ['Orchard','forestry','harvestcraft','biomesoplenty'],
        ['Cyclic conveyor','forge_utilities'],['Chisel cargo','forge_utilities','chisel']
    ].filter(([, ...ids])=>ids.every(id=>known.has(id)));
    root.innerHTML=`<div class="lab-layout">
        <section><h3>Blocks by mod · ${known.size}</h3>
        <div class="stack-filters"><input type="search" aria-label="Filter mods" placeholder="Find a namespace"></div>
        <div class="lab-mods" aria-label="Select up to six mods"></div></section>
        <section><div class="stack-chips lab-presets"></div>
        <div class="stack-filters"><strong id="labTitle"></strong><button id="labReset">Clear</button></div>
        <p id="labSummary"></p>
        <div class="stack-chips">
          <button id="labTest" data-domain="job">Run tests</button>
          <button id="labLaunch" class="primary" data-domain="runtime">Launch in Minosoft</button>
          <button id="labSweep">Sweep all mods</button>
          <button id="labStop" hidden>Stop &amp; discard</button>
        </div>
        <p role="status" aria-live="polite"></p>
        <div class="between"><h3>Texture preview</h3><div class="stack-chips"><button id="labPrev" aria-label="Previous page">←</button><span id="labPage"></span><button id="labNext" aria-label="Next page">→</button></div></div>
        <div class="lab-fixtures"></div>
        <p class="muted">Fabric 1.20.4 · Full stack loaded. Tests check registry bindings and place this page in a disposable world. Sweep checks page one of each mod. Forge Utilities also tests a Cyclic belt with cargo. Preview swatches show one material per block. Acceptance requires in-game review.</p>
        </section></div>`;
    const text=(sel,value)=>{$(sel).textContent=value;};
    const message=value=>text('[role=status]',value);
    function controls(){
        const busy=Boolean(status.busy);
        $('#labStop').hidden=!busy;
        $('#labSweep').disabled=busy;
        $('#labLaunch').disabled=$('#labTest').disabled=busy||!ready;
        for(const b of root.querySelectorAll('.lab-mods button,.lab-presets button,#labReset'))
            b.disabled=busy||(b.dataset.mod&&mods.length>=6&&!mods.includes(b.dataset.mod));
        $('#labPrev').disabled=busy||!page;
        $('#labNext').disabled=busy||!ready||page+1>=pages;
    }
    let pages=0;
    async function refresh(){
        const token=++revision;
        ready=false;
        text('#labTitle',mods.join(' + ')||'Select one to six mods');
        for(const b of root.querySelectorAll('[data-mod]'))b.setAttribute('aria-pressed',String(mods.includes(b.dataset.mod)));
        text('.lab-fixtures','');text('#labPage','');text('#labSummary','');message('');
        controls();
        if(!mods.length)return;
        try{
            const data=await api.request(url+'?'+new URLSearchParams({mods:mods.join(','),page}));
            if(token!==revision||signal.aborted)return;
            pages=data.pages;
            text('#labPage',`${page+1} / ${pages}`);
            text('#labSummary',data.checks.map(c=>c.mod+' · '+c.blocks+' entries'+(c.missing?' · '+c.missing+' missing':'')).join('   /   '));
            for(const r of data.samples){
                const fig=document.createElement('figure'),caption=document.createElement('figcaption');
                if(r.preview){
                    const img=document.createElement('img');
                    img.src=url+'?texture='+encodeURIComponent(r.id);img.alt='';fig.append(img);
                }else fig.append('No swatch');
                caption.textContent=r.source+' · '+r.art;fig.append(caption);
                $('.lab-fixtures').append(fig);
            }
            ready=data.checks.every(c=>!c.missing);
            controls();
        }catch(e){if(token===revision)message(e.message);}
    }
    function add(target,label,select){
        const b=document.createElement('button');
        b.textContent=label;b.type='button';b.onclick=()=>{mods=select();page=0;void refresh();};
        $(target).append(b);return b;
    }
    for(const [label,...ids] of presets)add('.lab-presets',label,()=>ids);
    for(const {id,count} of catalog.mods)
        add('.lab-mods',id+' · '+count,()=>mods.includes(id)?mods.filter(m=>m!==id):[...mods,id]).dataset.mod=id;
    $('input').oninput=e=>{
        for(const b of root.querySelectorAll('[data-mod]'))b.hidden=!b.dataset.mod.includes(e.target.value.toLowerCase().trim());
    };
    $('#labReset').onclick=()=>{mods=[];page=0;void refresh();};
    $('#labPrev').onclick=()=>{page--;void refresh();};
    $('#labNext').onclick=()=>{page++;void refresh();};
    let timer;
    async function update(action){
        clearTimeout(timer);
        if(signal.aborted||!root.isConnected)return;
        if(action){status.busy=true;controls();message(action==='stop'?'Discarding world…':'Starting…');}
        try{
            status=await api.request(action?url:url+'?status',action?{action,mods,page}:undefined);
            message([status.mods?.join(' + '),status.phase,status.error,status.address,
                status.placed!=null?status.placed+' blocks verified':'',status.failures?.join(', '),status.behavior].filter(Boolean).join(' · '));
            controls();
            if(status.busy)timer=setTimeout(()=>update(),1200);
        }catch(e){message(e.message);timer=setTimeout(()=>update(),3000);}
    }
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    $('#labSweep').onclick=()=>update('sweep');
    $('#labTest').onclick=()=>update('test');
    $('#labLaunch').onclick=()=>update('launch');
    $('#labStop').onclick=()=>update('stop');
    await refresh();
    if(status.busy)await update();
});
