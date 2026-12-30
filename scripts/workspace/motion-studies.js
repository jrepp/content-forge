// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('motion',(api,{model,data,scope,params})=>{
    const {root:panel,find:$}=api;
    const actors=data.items;
    panel.innerHTML=`<div class="between"><h2>Animation studies</h2><div class="row">
        <input type="search" id="studySearch" placeholder="Character or motion" aria-label="Find a study">
        <label>Renderer <select data-domain="runtime" id="rendererFilter" aria-label="Filter by renderer"><option value="">All renderers</option></select></label>
        </div></div>
        <div class="row" id="motions"></div>
        <div class="row motionControls" role="group" aria-label="Synchronized playback">
          <button id="motionLayout" type="button" aria-pressed="false">Compare grid</button>
          <button id="motionPlay" type="button" aria-pressed="false">Play all</button>
          <label>Cycle <input id="motionScrub" type="range" min="0" max="1000" value="0" aria-label="Scrub all displayed motion strips"></label>
          <output id="motionTime" for="motionScrub">0%</output><small>2.4 s per cycle · normalized samples</small>
        </div>
        <p id="studyCount" role="status" aria-live="polite"></p><div id="strips"></div>
        <div class="row" id="pages"></div>${studioIssues(model,data)}`;
    const rows=actors.flatMap(a=>a.clips.length?a.clips.map(c=>({...c,pack:a.pack,id:a.id})):[{pack:a.pack,id:a.id,name:'Render previews',views:[]}]);
    // Round-robin same-motion rows across packs so comparisons land together.
    const ranks=new Map();
    for(const r of rows){
        const group=r.pack+' / '+pretty(r.name);
        r.rank=ranks.get(group)||0;
        ranks.set(group,r.rank+1);
    }
    const interleaved=rows.slice().sort((a,b)=>a.rank-b.rank||pretty(a.name).localeCompare(pretty(b.name)));
    const names=new Map();
    for(const r of rows)names.set(pretty(r.name),(names.get(pretty(r.name))||0)+1);
    let exact=params.get('motion')||'',grid=params.get('layout')==='grid';
    const layout=$('#motionLayout');
    function motionLinks(){
        const options={renderer:renderer.value,layout:grid?'grid':'strips'};
        $('#motions').innerHTML=link(studioURL(scope,'motion',options),'All motions')+
            [...names].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([name,n])=>
                link(studioURL(scope,'motion',{...options,motion:name}),name+' · '+n)).join('');
    }
    const search=$('#studySearch'),renderer=$('#rendererFilter'),scrub=$('#motionScrub'),timeLabel=$('#motionTime'),play=$('#motionPlay');
    search.value=exact||params.get('q')||'';
    const engines=[...new Set(interleaved.flatMap(r=>r.views.map(engine)))].sort();
    renderer.innerHTML='<option value="">All renderers</option>'+engines.map(x=>`<option>${esc(x)}</option>`).join('');
    renderer.value=params.get('renderer')||'';
    let page=Math.max(0,Math.floor(Number(params.get('page'))||0)),playing=false,frame=0,raf,lastTick=0;
    const period=2400;
    const share=()=>api.navigate(studioURL(scope,'motion',{...(exact?{motion:exact}:{q:search.value}),layout:grid?'grid':'strips',renderer:renderer.value,page:String(page)}),true);
    function sync(){
        for(const line of panel.querySelectorAll('.studyLine[data-count]')){
            const idx=Math.min(+line.dataset.count-1,Math.floor(frame*Number(line.dataset.count)/1000));
            if(!line._image||line._index===idx)continue;
            line._index=idx;
            line.querySelectorAll('.poses a').forEach((a,i)=>a.classList.toggle('is-current',i===idx));
            crop(line.querySelector('.motionCurrent canvas'),line._image,line.dataset.backend,idx);
        }
        scrub.value=String(frame);timeLabel.value=`${Math.round(frame/10)}%`;
    }
    function draw(){
        const q=search.value.trim().toLowerCase().replaceAll('_',' '), selected=renderer.value;
        const matches=interleaved.filter(r=>{
            const match=exact?pretty(r.name)===exact:[r.id,r.pack,pretty(r.name)].join(' ').replaceAll('_',' ').toLowerCase().includes(q);
            return match&&(!selected||r.views.some(v=>engine(v)===selected));
        });
        motionLinks();
        const size=8,maxPage=Math.max(0,Math.ceil(matches.length/size)-1);page=Math.max(0,Math.min(maxPage,Math.floor(Number(page)||0)));const start=page*size,visible=matches.slice(start,start+size);
        $('#studyCount').textContent=visible.length?`${start+1}–${start+visible.length} of ${matches.length} studies`:'No matching studies';
        const strips=$('#strips');strips.replaceChildren();
        for(const r of visible){
            const entry=document.createElement('article');entry.className='box study';
            const target={pack:r.pack,id:r.id,...(r.views.length?{clip:r.name}:{}),queue:scope};
            const open=(extra={})=>'/journey'+route({...target,...extra});
            entry.innerHTML=`<div class="between"><div><small>${esc(data.packs.find(p=>p.id===r.pack)?.name)} · ${esc(r.status||'Blocked')}</small>
                <h3>${esc(pretty(r.id))} / ${esc(pretty(r.name))}</h3></div><div class="row">
                ${link(open(),r.views.length?'Review':'Prepare previews')}
                ${r.keyViews?.length?link(open({track:'keys'}),'Key poses · '+r.keyViews[0].times.length):''}
                ${r.movie?link(imageURL(r,r.movie),'Playback'):''}
                ${!['core',draftPack].includes(r.pack)?assetLink(r.pack,'Model',{kind:'geometries',character:r.id}):''}</div></div>`;
            strips.append(entry);
            for(const v of r.views){if(selected&&engine(v)!==selected)continue;
                const line=document.createElement('div');line.className='studyLine';line.dataset.count=v.times.length;line.dataset.backend=v.backend;
                line.innerHTML=`<small>${engine(v)}</small><div class="motionCurrent cf-media-frame cf-media-cast" aria-label="Current synchronized pose"><canvas width="180" height="180"></canvas></div><div class="poses">${v.times.map((t,i)=>
                    `<a class="cf-media-frame cf-media-cast" href="${esc(open({pose:i,track:'samples'}))}" aria-label="${engine(v)} · ${esc(time(v,i))}"><canvas width="144" height="144"></canvas></a>`).join('')}</div>`;
                entry.append(line);
                const currentBox=line.querySelector('.motionCurrent');
                const currentCtrl=api.ui.wireAssetMedia(currentBox,currentBox.querySelector('canvas'),{fallbackLabel:'Preview unavailable'});
                const poseCtrls=[...line.querySelectorAll('.poses a')].map(poseLink=>
                    api.ui.wireAssetMedia(poseLink,poseLink.querySelector('canvas'),{keepMediaOnError:true,fallbackLabel:'Unavailable'})
                );
                loadImage(imageURL(r,v)).then(img=>{
                    if(api.signal.aborted||!line.isConnected)return;
                    line._image=img;
                    line.querySelectorAll('.poses canvas').forEach((c,i)=>crop(c,img,v.backend,i));
                    currentCtrl.markReady();
                    for(const c of poseCtrls)c.markReady();
                    sync();
                }).catch(()=>{
                    if(!line.isConnected)return;
                    line.replaceChildren(api.ui.loadState({state:'error',title:engine(v)+' preview unavailable',detail:'Refresh the study or re-render sheets.'}));
                });
            }
        }
        const pages=$('#pages');pages.replaceChildren();
        for(const [label,to] of [['Previous',page-1],['Next',page+1]])if(to>=0&&to*size<matches.length){
            const b=document.createElement('button');b.textContent=label;b.onclick=()=>{page=to;share();draw();panel.scrollIntoView();};pages.append(b);
        }
        if(!matches.length)pages.innerHTML=link(studioURL('','motion'),'Browse all studies');
        sync();
    }
    const stop=()=>{playing=false;cancelAnimationFrame(raf);play.textContent='Play all';play.setAttribute('aria-pressed','false');};
    const tick=now=>{if(!playing)return;if(lastTick)frame=(frame+(now-lastTick)*1000/period)%1001;lastTick=now;sync();raf=requestAnimationFrame(tick);};
    play.onclick=()=>{playing=!playing;play.textContent=playing?'Pause all':'Play all';play.setAttribute('aria-pressed',String(playing));lastTick=0;if(playing)raf=requestAnimationFrame(tick);};
    scrub.oninput=()=>{stop();frame=+scrub.value;sync();};
    api.cleanup(stop);
    function setLayout(){
        $('#strips').classList.toggle('compareGrid',grid);
        layout.setAttribute('aria-pressed',String(grid));
        layout.textContent=grid?'Show strips':'Compare grid';
        motionLinks();
    }
    layout.onclick=()=>{grid=!grid;setLayout();share();};
    setLayout();
    search.oninput=()=>{exact='';page=0;share();draw();};renderer.onchange=()=>{page=0;share();draw();};
    draw();
});
