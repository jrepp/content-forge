// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const practiceNotes=new Map();
const poseMemory=new Map();
function noteKey(sample,pack,id,name){
    return 'forge.draft.'+JSON.stringify([sample?'practice':person.id,pack,id,name]);
}
function draftStore(sample){
    return sample?{getItem:k=>practiceNotes.get(k),setItem:(k,v)=>practiceNotes.set(k,v),removeItem:k=>practiceNotes.delete(k)}:sessionStorage;
}
function reviewContext(params){
    return Object.fromEntries(['queue','filter','q','site'].filter(k=>params.get(k)).map(k=>[k,params.get(k)]));
}
function queueURL(params){
    return route({queue:'',...reviewContext(params)});
}
let board=null;

// Decode only visible film sheets. Reuse each image across the rail and grid.
function boardImages(){
    const cache=new Map();
    let observer;
    const visible=new Set();
    const pending=new Map();
    let running=0,closed=false;
    function pump(){
        if(closed)return;
        while(running<4&&pending.size){
            const [src]=pending.keys();
            pending.delete(src);
            if(![...visible].some(el=>el.url===src&&el.isConnected))continue;
            running++;
            const promise=loadImage(src);
            cache.set(src,promise);
            promise.then(img=>{
                for(const el of visible)if(el.url===src&&el.isConnected)crop(el,img,el.view.backend,el.pose);
            }).catch(()=>{
                cache.delete(src);
                for(const el of visible)if(el.url===src)el.replaceWith('Unavailable');
            }).finally(()=>{
                running--;
                while(cache.size>30)cache.delete(cache.keys().next().value);
                pump();
            });
        }
    }
    function draw(el){
        const image=cache.get(el.url);
        if(image)image.then(img=>crop(el,img,el.view.backend,el.pose)).catch(()=>{});
        else {pending.set(el.url,true);pump();}
    }
    observer=new IntersectionObserver(entries=>{
        if(closed)return;
        for(const {target,isIntersecting} of entries){
            if(isIntersecting&&target.isConnected){visible.add(target);draw(target);}
            else visible.delete(target);
        }
    });
    return {
        watch(el,row,v,index){
            el.view=v;el.url=imageURL(row,v);el.pose=index;
            observer.observe(el);
        },
        scrub(el,index){el.pose=index;if(visible.has(el))draw(el);},
        clear(){observer.disconnect();visible.clear();pending.clear();},
        close(){closed=true;this.clear();cache.clear();}
    };
}

function matchesReviewFilter(row,filter,storage){
    if(!filter)return true;
    if(filter==='Mine')return row.assignment?.assignee===person?.id;
    if(filter==='Draft')return !!storage.getItem(row.key);
    if(filter==='Changed')return row.changed;
    return row.status===filter;
}

function reviewBoard(data,params,active=null){
    return ContentForge.mount('review-board',main,{data,params,active});
}
ContentForge.register('review-board',(api,{data,params,active})=>{
    const {root:main,find:$}=api;
    const sample=!!active?.sample,storage=draftStore(sample),images=boardImages();
    const rows=data.items.flatMap(a=>(a.clips.length?a.clips:[{name:'',status:'Blocked',views:[]}])
        .map(c=>({...c,id:a.id,pack:a.pack,key:noteKey(sample,a.pack,a.id,c.name)})));
    const current=rows.find(r=>r.key===active?.key);
    const old=[...main.childNodes];
    main.classList.add('board');
    const statuses=sample?['','Draft','Sample','Needs work','Pass clip','Defer']:
        ['','Mine','Draft','Changed','Ready','Partial','Different times','Turnaround','Blocked','Needs work','Recheck','Pass clip','Defer'];
    const options=(items,label)=>items.map(value=>`<option value="${esc(value)}">${esc(value||label)}</option>`).join('');
    const resume=!sample&&localStorage.getItem('forge.resume.'+person.id);
    main.innerHTML=`<div class="board-layout"><div data-bar class="between board-head"><div class="dock-buttons"></div><div class="tools">
        <button id="detailMode">Detail</button><button id="sheetMode">Sheet</button>
        ${!active&&resume?.startsWith('#pack=')?link(resume,'Resume last pose'):''}
        <span class="stamp" id="draftCount"></span></div>
        <div class="tools"><button id="previousClip">↑ Previous</button><span class="mono" id="order"></span><button id="nextClip">Next ↓</button>
        <button id="shortcuts" aria-controls="keys" aria-expanded="false">Keys ?</button></div>
        <p class="hint" id="keys" hidden>J / K switch clips · ← / → step poses · Space plays or pauses · S switches views · ? shows shortcuts</p>
        </div><section data-dock="left" class="rail" aria-label="Filtered reviews">
        <div class="between"><h3>Review queue</h3><small id="count" role="status"></small>
        <button id="showQueue" aria-label="Browse review queue" aria-controls="queueControls" aria-expanded="false">Browse</button></div>
        <div id="queueControls">
        <input id="findClip" type="search" aria-label="Search clips" placeholder="Actor, pack or clip">
        <div class="filters"><select data-domain="pack" aria-label="Pack" id="scope">${options(['',...new Set(rows.map(r=>r.pack))],'All packs')}</select>
        <select data-domain="status" aria-label="Status" id="state">${options(statuses,'All statuses')}</select></div>
        <div class="row">${sample?'':'<button id="mine">Mine</button><button id="changed">Changed</button>'}<button id="clearFilters">Clear</button></div>
        <div id="list"></div></div></section>
        <div data-stage class="board-body"><div id="workspaceDetail"></div>
        <section id="contact" hidden><div class="between"><h1>Motion sheet</h1>
        <label>Pose <input id="scrub" type="range" min="0" max="7" step="1"><span class="mono" id="scrubLabel"></span></label></div>
        <p class="hint">Each card shows the same sample number. Timing and camera angles vary by clip. ${active?.track==='keys'?'Scrub to jump to the nearest key in Detail.':''}</p>
        <div id="grid"></div></section></div></div>`;
    api.mount('shell',main.firstElementChild,{name:'reviews'});
    const detail=$('#workspaceDetail'),contact=$('#contact'),grid=$('#grid'),list=$('#list');
    const search=$('#findClip'),state=$('#state'),scope=$('#scope'),scrub=$('#scrub');
    const browse=$('#showQueue');
    browse.setAttribute('aria-expanded',String(!active));
    browse.onclick=()=>{
        const expanded=browse.getAttribute('aria-expanded')!=='true';
        browse.setAttribute('aria-expanded',expanded);
        browse.textContent=expanded?'Close':'Browse';
        if(expanded)list.querySelector('[aria-current]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    };
    if(!active)browse.textContent='Close';
    if(active)detail.append(...old);
    if(data.issues?.length)main.insertAdjacentHTML('beforeend',data.issues.map(i=>'<p class="warm">'+esc(i)+'</p>').join(''));
    let matches=[],sheet=!active||params.get('view')==='sheet';
    search.value=params.get('q')||'';
    state.value=params.get('filter')||'';
    scope.value=params.get('queue')||'';
    scrub.value=params.get('samplePose')??active?.sampleIndex()??params.get('pose')??0;
    let scrubbed=sheet&&params.has('samplePose');
    const matchesStatus=r=>matchesReviewFilter(r,state.value,storage);
    function target(row,pose){
        return route({...(sample?{sample:row.id,mode:params.get('mode')||''}:{pack:row.pack,id:row.id}),
            clip:row.name,...reviewContext(params),...(pose==null?(active?.track==='keys'?{prefer:'keys'}:{}):{pose})});
    }
    function adjacent(delta,skipPassed=false){
        if(!matches.length)return;
        const i=matches.indexOf(current);
        for(let n=1;n<=matches.length;n++){
            const r=matches[((i<0?(delta>0?-1:0):i)+delta*n+matches.length)%matches.length];
            if(r!==current&&(!skipPassed||r.status!=='Pass clip'))return r;
        }
    }
    function sync(){
        const p=new URLSearchParams(location.hash.slice(1));
        for(const [name,field] of [['q',search],['filter',state],['queue',scope]]){
            if(field.value){params.set(name,field.value);p.set(name,field.value);}
            else{params.delete(name);p.delete(name);}
        }
        if(!active&&!p.has('queue'))p.set('queue','');
        if(sheet&&active)p.set('view','sheet');else p.delete('view');
        p.delete('prefer');
        if(active)p.set('track',active.track);
        if(sheet&&scrubbed&&active?.track==='keys')p.set('samplePose',scrub.value);
        else p.delete('samplePose');
        if(sheet&&active?.track==='keys')p.set('pose',active.index());
        else p.set('pose',sheet?scrub.value:active.index());
        history.replaceState(null,'','#'+p);
        if($('#backQueue'))$('#backQueue').href=queueURL(params);
    }
    function move(delta){
        const row=adjacent(delta);
        if(row)location.hash=target(row);
    }
    function badges(){
        const drafts=rows.filter(r=>storage.getItem(r.key)).length;
        $('#draftCount').textContent=drafts+' draft'+(drafts===1?'':'s')+' · '+rows.filter(r=>r.status==='Pass clip').length+' passed';
        for(const el of main.querySelectorAll('[data-mark]')){
            const r=matches[Number(el.dataset.mark)];
            el.textContent=(storage.getItem(r.key)?'Draft · ':'')+(r.assignment?r.assignment.reviewer+' · ':'')+r.status;
        }
    }
    function card(row,i,large){
        const el=document.createElement('a');
        el.className=large?'contact-card':'queue-item';
        if(current===row)el.setAttribute('aria-current','true');
        el.href=target(row,large?scrub.value:undefined);
        const views=large?row.views:row.views.slice(0,1);
        el.innerHTML=`<div class="thumbs"></div><div><strong>${esc(row.id.replaceAll('_',' '))} · ${esc(pretty(row.name)||'Prepare previews')}</strong>
            <small>${esc(row.pack)}</small><small data-mark="${i}"></small></div>`;
        for(const v of views){
            const figure=document.createElement('figure'),canvas=document.createElement('canvas');
            canvas.width=canvas.height=large?192:64;
            figure.append(canvas);
            if(large){
                const caption=document.createElement('figcaption');
                caption.textContent=engine(v)+' · '+time(v,+scrub.value);
                figure.append(caption);
            }
            el.querySelector('.thumbs').append(figure);
            images.watch(canvas,row,v,large?+scrub.value:2);
        }
        return el;
    }
    function refresh(){
        sync();images.clear();grid.replaceChildren();list.replaceChildren();
        const q=search.value.trim().toLowerCase();
        matches=rows.filter(r=>(!scope.value||r.pack===scope.value)&&matchesStatus(r)&&
            [r.pack,r.id,r.name,pretty(r.name)].join(' ').replaceAll('_',' ').toLowerCase().includes(q.replaceAll('_',' ')));
        const pos=matches.indexOf(current);
        $('#count').textContent=matches.length+(matches.length===1?' result':' results');
        browse.classList.toggle('selected',!!(search.value||scope.value||state.value));
        $('#order').textContent=pos<0?(active?'Outside filter':''):(pos+1)+' / '+matches.length;
        $('#previousClip').disabled=$('#nextClip').disabled=!adjacent(1);
        $('#detailMode').disabled=!active&&!matches.length;
        $('#detailMode').setAttribute('aria-pressed',!sheet);
        $('#sheetMode').setAttribute('aria-pressed',sheet);
        $('#changed')?.setAttribute('aria-pressed',state.value==='Changed');
        $('#mine')?.setAttribute('aria-pressed',state.value==='Mine');
        detail.hidden=sheet;contact.hidden=!sheet;
        $('#scrubLabel').textContent=(+scrub.value+1)+' / 8';
        matches.forEach((r,i)=>{list.append(card(r,i,false));if(sheet)grid.append(card(r,i,true));});
        if(!matches.length)grid.innerHTML=list.innerHTML='<p>No matches. Clear filters to see all clips.</p>';
        badges();
        const selected=list.querySelector('[aria-current]');
        if(selected){
            if(list.scrollHeight>list.clientHeight)list.scrollTop=selected.offsetTop-list.clientHeight/3;
            if(list.scrollWidth>list.clientWidth)list.scrollLeft=selected.offsetLeft;
        }
    }
    function toggle(wantSheet){
        if(!active&&!wantSheet){if(matches.length)location.hash=target(matches[0],scrub.value);return;}
        if(sheet===wantSheet)return;
        active.stop();
        if(wantSheet){
            scrub.value=active.sampleIndex();
            scrubbed=false;
        }else if(scrubbed)active.selectSample(+scrub.value);
        sheet=wantSheet;refresh();
    }
    scrub.oninput=()=>{
        scrubbed=true;
        sync();$('#scrubLabel').textContent=(+scrub.value+1)+' / 8';
        grid.querySelectorAll('a').forEach((el,i)=>{
            el.href=target(matches[i],scrub.value);
            el.querySelectorAll('canvas').forEach(canvas=>{
                images.scrub(canvas,+scrub.value);
                canvas.nextSibling.textContent=engine(canvas.view)+' · '+time(canvas.view,+scrub.value);
            });
        });
    };
    $('#detailMode').onclick=()=>toggle(false);
    $('#sheetMode').onclick=()=>toggle(true);
    $('#nextClip').onclick=()=>move(1);$('#previousClip').onclick=()=>move(-1);
    $('#shortcuts').onclick=()=>{
        $('#keys').hidden=!$('#keys').hidden;$('#shortcuts').setAttribute('aria-expanded',!$('#keys').hidden);
    };
    search.oninput=scope.onchange=state.onchange=refresh;
    $('#clearFilters').onclick=()=>{search.value=scope.value=state.value='';refresh();};
    if(!sample)for(const value of ['Mine','Changed'])$('#'+value.toLowerCase()).onclick=()=>{
        state.value=state.value===value?'':value;refresh();
    };
    refresh();
    function draftChanged(){
        if(state.value==='Draft'&&current&&matches.includes(current)!==!!storage.getItem(current.key))refresh();
        else badges();
    }
    api.cleanup(()=>images.close());
    api.listen(window,'keydown',boardKeys);
    return {sync,draftChanged,move,toggle:()=>toggle(!sheet),isSheet:()=>sheet,
        complete(decision){
            const next=adjacent(1,true);
            if(current){current.status=decision;current.changed=false;}
            refresh();
            return next&&link(target(next),'Next · '+next.id+' / '+pretty(next.name));
        }};
});
function boardKeys(e){
    if(!board||e.metaKey||e.ctrlKey||e.altKey||e.target.matches('input,select,textarea,[contenteditable]'))return;
    if(e.key==='?')$('#shortcuts').click();
    if(e.key==='s')board.toggle();
    if(e.key==='j'||e.key==='k')board.move(e.key==='j'?1:-1);
    if(board.isSheet())return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();$(e.key==='ArrowLeft'?'#prev':'#next').click();}
    if(e.key===' '&&!e.target.matches('button,a,summary')){e.preventDefault();$('#play').click();}
}

// Compare within one renderer. Archived proofs contain the full sheet.
function comparison(data,clip,images,index){
    const records=data.history.filter(r=>r.name===clip.name&&(r.track??'samples')===clip.track);
    const panel=$('#comparison');
    panel.innerHTML=`<summary>Compare poses and revisions</summary>
        <div class="row"><select data-domain="runtime" id="compareEngine" aria-label="Renderer">${clip.views.map((v,i)=>`<option value="${i}">${engine(v)}</option>`).join('')}</select>
        <select data-domain="reference" id="baseline" aria-label="Reference"></select></div>
        <figure class="slot"><canvas width="256" height="256" aria-label="Pose comparison"></canvas><figcaption></figcaption></figure>
        <div class="row"><select data-domain="filter" id="blend" aria-label="Comparison mode"><option>Swipe</option><option>Overlay</option><option>Difference</option></select>
        <label>Current <input id="mix" type="range" value="50" min="0" max="100"></label></div>`;
    const renderer=$('#compareEngine'),baseline=$('#baseline'),blend=$('#blend'),mix=$('#mix');
    const canvas=panel.querySelector('canvas'),ctx=canvas.getContext('2d'),caption=panel.querySelector('figcaption');
    const layer=document.createElement('canvas');
    layer.width=layer.height=256;
    let proof,src,epoch=0;
    async function paint(){
        const ticket=++epoch;
        if(!panel.open)return;
        const j=+renderer.value,view=clip.views[j],i=index(),current=images[j];
        const fixed=baseline.value.startsWith('frame-');
        const record=records[baseline.value];
        const ref=record?record.views.find(v=>v.backend===view.backend):view;
        const k=fixed?Number(baseline.value.slice(6)):record?(record.originalIndex!=null&&i===record.index?record.originalIndex:i):(i+view.times.length-1)%view.times.length;
        mix.disabled=blend.value==='Difference';
        ctx.clearRect(0,0,256,256);
        if(!current){caption.textContent='Waiting for current sheet';return;}
        if(k>=ref.times.length){caption.textContent='No archived pose at this index';return;}
        let image=current;
        if(record){
            caption.textContent='Opening archived sheet…';
            const url=proofURL(ref);
            if(src!==url){src=url;proof=loadImage(url);}
            try{image=await proof;}
            catch{if(epoch===ticket)caption.textContent='Archived sheet unavailable';return;}
            if(epoch!==ticket||!panel.isConnected)return;
        }
        crop(canvas,image,ref.backend,k);
        crop(layer,current,view.backend,i);
        ctx.save();
        const fraction=mix.value/100;
        if(blend.value==='Swipe'){
            ctx.beginPath();ctx.rect(256*(1-fraction),0,256*fraction,256);ctx.clip();
            ctx.clearRect(0,0,256,256);
        }else if(blend.value==='Overlay')ctx.globalAlpha=fraction;
        else ctx.globalCompositeOperation='difference';
        ctx.drawImage(layer,0,0);
        ctx.restore();
        caption.textContent=(record?'Archive':fixed?'Reference':'Previous')+' · '+time(ref,k)+' / Current · '+time(view,i);
    }
    function options(){
        const view=clip.views[+renderer.value],backend=view.backend,selection=baseline.value;
        baseline.replaceChildren();
        records.forEach((r,i)=>{
            if(r.views.some(v=>v.backend===backend))baseline.add(new Option(r.source.slice(0,12)+' · '+r.decision+' · '+new Date(r.at).toLocaleString(),String(i)));
        });
        baseline.add(new Option('Previous pose','previous'));
        view.times.forEach((_,i)=>baseline.add(new Option('Pose '+(i+1)+' · '+time(view,i),'frame-'+i)));
        if([...baseline.options].some(o=>o.value===selection))baseline.value=selection;
        paint();
    }
    renderer.onchange=options;
    baseline.onchange=blend.onchange=mix.oninput=panel.ontoggle=paint;
    options();
    return paint;
}
