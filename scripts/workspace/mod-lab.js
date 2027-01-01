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
    const bulk=action=>['sweep','full','resume'].includes(action);
    let coverage=catalog.coverage;
    let status=catalog.status,page=0,revision=0,ready=false;
    let mods=status.busy&&!bulk(status.action)?status.mods:known.has('chisel')?['chisel']:[...known].slice(0,1);
    if(status.busy)page=status.page??0;
    const presets=[
        ['All stations','forge_utilities','chisel','forge_logistics','forge_machinery','forge_smeltery'],
        ['Processing','forge_machinery','forge_logistics','forge_smeltery'],
        ['Machinery','ic2','mekanism','enderio'],
        ['Interiors','chisel','bibliocraft','quark'],
        ['Orchard','forestry','harvestcraft','biomesoplenty'],
        ['Cyclic conveyor','forge_utilities'],['Chisel cargo','forge_utilities','chisel']
    ].filter(([, ...ids])=>ids.every(id=>known.has(id)));
    root.innerHTML=`<div class="lab-layout">
        <section><h3>Blocks by mod · ${known.size}</h3>
        <div class="stack-filters"><input type="search" aria-label="Filter mods" placeholder="Find a namespace"></div>
        <div class="lab-mods" aria-label="Select up to six mods"></div></section>
        <section>
        <div class="lab-coverage">
          <div class="between"><h3>Placement coverage</h3><strong id="labRatio"></strong></div>
          <progress id="labProgress" aria-label="Verified block entries"></progress>
          <div class="between"><span id="labCounts"></span><div class="stack-chips">
            <button id="labNextGap">Review next gap</button>
            <button id="labResume" data-domain="job">Test remaining</button>
          </div></div>
          <details><summary>Inventory runs</summary>
            <a href="/api/mod-lab?export" download>Download coverage CSV</a>
            <div class="stack-filters"><button id="labSweep">Quick sweep</button> First page per mod
            <button id="labFull">Retest all</button> Every page</div>
            <p>Results track block placement. Changing the staged registry, materials or server mods starts a new record.</p>
          </details>
        </div>
        <div class="stack-chips lab-presets"></div>
        <div class="stack-filters"><strong id="labTitle"></strong><button id="labReset">Clear</button></div>
        <p id="labSummary"></p>
        <div class="stack-chips">
          <button id="labTest" data-domain="job">Run tests</button>
          <button id="labLaunch" class="primary" data-domain="runtime">Launch in Minosoft</button>
          <button id="labStop" hidden>Stop &amp; discard</button>
        </div>
        <p role="status" aria-live="polite"></p>
        <div class="lab-stations"></div>
        <div class="between"><h3>Texture preview</h3><div class="stack-chips"><button id="labPrev" aria-label="Previous page">←</button><span id="labPage"></span><button id="labNext" aria-label="Next page">→</button></div></div>
        <div class="lab-fixtures"></div>
        <p class="muted">Fabric 1.20.4 · Full stack loaded. Tests check registry bindings and place this page in a disposable world. Quick sweep checks page one of each mod. Station checks run before Minosoft joins. Preview swatches show one material per block. Acceptance requires in-game review.</p>
        </section></div>`;
    const text=(sel,value)=>{$(sel).textContent=value;};
    const message=value=>text('[role=status]',value);
    function drawCoverage(){
        const {passed,total,failed,untested}=coverage;
        const meter=$('#labProgress');
        meter.max=total||1;
        meter.value=passed;
        text('#labRatio',passed.toLocaleString()+' / '+total.toLocaleString()+' passed');
        text('#labCounts',failed+' failed · '+untested.toLocaleString()+' untested');
        const stats=new Map(coverage.mods.map(m=>[m.id,m]));
        for(const button of root.querySelectorAll('.lab-mods button')){
            const info=stats.get(button.dataset.mod);
            if(!info)continue;
            button.textContent=info.id+' · '+info.passed+'/'+info.total+(info.failed?' · '+info.failed+' failed':'');
        }
    }
    function controls(){
        const busy=Boolean(status.busy);
        $('#labStop').hidden=!busy;
        $('#labFull').disabled=$('#labSweep').disabled=busy;
        $('#labResume').disabled=$('#labNextGap').disabled=busy||coverage.total===coverage.passed;
        $('#labLaunch').disabled=$('#labTest').disabled=busy||!ready;
        for(const b of root.querySelectorAll('.lab-mods button,.lab-presets button,#labReset'))
            b.disabled=busy||(b.dataset.mod&&mods.length>=6&&!mods.includes(b.dataset.mod));
        $('#labPrev').disabled=busy||!page;
        $('#labNext').disabled=busy||!ready||page+1>=pages;
    }
    let pages=0,planned=[],lastView='';
    function showStations(rows,connected=false,active=''){
        const key=JSON.stringify([rows,connected,active]);
        if(key===lastView)return;
        lastView=key;
        const list=$('.lab-stations');
        list.replaceChildren();
        if(!rows.length)return;
        const heading=document.createElement('h3');
        heading.textContent='Functional stations';
        list.append(heading);
        function visit(container,id,label){
            const b=document.createElement('button');
            b.textContent=label;
            b.dataset.domain='runtime';
            b.disabled=id===active;
            b.onclick=()=>update('visit',id);
            container.append(b);
        }
        if(connected)visit(list,'samples','Return to samples');
        for(const row of rows){
            const line=document.createElement('div'),title=document.createElement('strong'),detail=document.createElement('span');
            line.className='lab-station';
            title.textContent=row.title;
            detail.textContent=[row.goal,row.cargo,row.error].filter(Boolean).join(' · ');
            line.append(title,detail);
            if(connected)visit(line,row.id,row.id===active?'Here':'Visit '+row.title);
            else{
                const state=document.createElement('strong');
                state.textContent=row.state||'Planned';
                state.dataset.result=row.state||'planned';
                line.append(state);
            }
            list.append(line);
        }
    }
    async function refresh(){
        const token=++revision;
        ready=false;planned=[];showStations([]);
        text('#labTitle',mods.join(' + ')||'Select one to six mods');
        for(const b of root.querySelectorAll('[data-mod]'))b.setAttribute('aria-pressed',String(mods.includes(b.dataset.mod)));
        text('.lab-fixtures','');text('#labPage','');text('#labSummary','');message('');
        controls();
        if(!mods.length)return;
        try{
            const data=await api.request(url+'?'+new URLSearchParams({mods:mods.join(','),page}));
            if(token!==revision||signal.aborted)return;
            pages=data.pages;planned=data.stations;showStations(planned);
            text('#labPage',`${page+1} / ${pages}`);
            text('#labSummary',data.checks.map(c=>c.mod+' · '+c.blocks+' entries'+(c.missing?' · '+c.missing+' missing':'')).join('   /   '));
            for(const r of data.samples){
                const fig=document.createElement('figure'),caption=document.createElement('figcaption');
                if(r.preview){
                    const img=document.createElement('img');
                    img.src=url+'?texture='+encodeURIComponent(r.id);img.alt='';fig.append(img);
                }else fig.append('No swatch');
                const label=r.swatch==='generated'?'Generated stand-in':r.swatch==='unresolved'?'Unresolved':r.swatch==='vanilla'?'Vanilla face':r.art;
                caption.textContent=r.source+' · '+label+' · placement '+r.result;
                if(r.texture)fig.title=r.texture;
                fig.append(caption);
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
    $('#labNextGap').onclick=()=>{
        const next=coverage.mods.find(m=>m.failed)||coverage.mods.find(m=>m.untested);
        if(!next)return;
        mods=[next.id];page=next.firstFailedPage??next.firstUntestedPage;
        $('input').value='';
        for(const b of root.querySelectorAll('[data-mod]'))b.hidden=false;
        void refresh();
    };
    let timer;
    async function update(action,station){
        clearTimeout(timer);
        if(signal.aborted||!root.isConnected)return;
        if(action){status.busy=true;controls();message(action==='visit'?'Moving to station…':action==='stop'?'Discarding world…':'Starting…');}
        try{
            status=await api.request(action?url:url+'?status',action?{action,mods,page,station}:undefined);
            if(!status.busy){
                coverage=(await api.request(url)).coverage;
                drawCoverage();
                await refresh();
            }
            showStations(status.stations||(bulk(status.action)?[]:planned),status.phase==='connected',status.station);
            message([status.mods?.join(' + '),status.phase,status.error,status.address,
                status.total?status.checked+'/'+status.total+' checked · '+status.placed+' passed':'',
                status.failedCount?status.failedCount+' failed':'',status.failures?.slice(0,3).join(', ')].filter(Boolean).join(' · '));
            controls();
            if(status.busy)timer=setTimeout(()=>update(),1200);
        }catch(e){message(e.message);timer=setTimeout(()=>update(),3000);}
    }
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    drawCoverage();
    $('#labFull').onclick=()=>update('full');
    $('#labResume').onclick=()=>update('resume');
    $('#labSweep').onclick=()=>update('sweep');
    $('#labTest').onclick=()=>update('test');
    $('#labLaunch').onclick=()=>update('launch');
    $('#labStop').onclick=()=>update('stop');
    await refresh();
    if(status.busy)await update();
});
