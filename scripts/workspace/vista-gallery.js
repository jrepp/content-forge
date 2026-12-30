// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('vista-gallery',async(api,{params})=>{
    const {root,find:$}=api;
    const from=new URLSearchParams(params.get('from')||'');
    const back=new URLSearchParams({area:'stack',sub:'corners'});
    for(const key of ['studio','suite','view','size','renderer','corner','q','status'])
        if(from.get(key))back.set(key,from.get(key));
    const studio='/#'+back;
    root.innerHTML='<p role="status">Loading biome captures…</p>';
    let gallery;
    try{gallery=await api.request('/api/vistas');}catch{if(api.signal.aborted)return;}
    if(api.signal.aborted)return;
    if(!gallery?.scenes.length){
        root.innerHTML='<section class="box"><h1>Biome vistas</h1><p>Minosoft captures are unavailable in this workspace.</p><a class="btn" href="'+studio+'">Browse studio corners →</a></section>';
        return;
    }
    const {scenes,stage}=gallery;
    const names={0:'Sunrise',6000:'Midday',12000:'Sunset',18000:'Midnight'};
    const times=[0,6000,12000,18000];
    const icons={
        play:'M6 4l13 8-13 8Z',pause:'M8 5v14m8-14v14',
        left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',compare:'M12 2v20M8 5H3v14h5m8 0h5V5h-5',
        expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
        zoom:'M10 6v8m-4-4h8m2 6 5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
        open:'M14 4h6v6m0-6-10 10m0-9H4v15h15v-6',
        sunrise:'M2 19h20M5 22h14M6 16a6 6 0 0 1 12 0M12 7V1M9 4l3-3 3 3M3 9l2 2m16-2-2 2',
        midday:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
        sunset:'M2 19h20M5 22h14M6 16a6 6 0 0 1 12 0M12 1v6M9 4l3 3 3-3M3 9l2 2m16-2-2 2',
        midnight:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z'
    };
    const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>';
    const sheetNames={'Bliss-vistas.png':'Four times of day','Bliss-details.png':'Close views','comparison.png':'Before and after'};
    const notes={
        cherry:'Look under the eaves, then follow the woven bridge into the blossom canopy.',
        lush:'Compare the facets of the crystal arch with the moss-covered steps at the waterline.',
        seven:'Follow the lanterns across the raised deck to the hearth and the shadowed timber supports.',
        lantern:'Inspect the wheel hub and lower paddles against the cooler stone bank.',
        crimson:'Follow the bridge over the lava and check the light under the mushroom caps.',
        ashen:'Check the sunlight on the snow caps and the blue glow behind the ice.'
    };
    let index=Math.max(0,scenes.findIndex(s=>s.key===params.get('scene')));
    let close=params.get('camera')!=='wide',tick=Number(params.get('time')||6000);
    let prior=Number(params.get('compare')),sequence=0,drag=null;
    const group=(options,key)=>options.map(([value,label])=>`<button data-${key}="${value}">${label}</button>`).join('');
    root.innerHTML=`<div class="vg">
      <div class="vg-top">
        <div><div class="vg-kicker cf-kicker">Enigmatica 2 &nbsp; / &nbsp; Biome vistas &nbsp; / &nbsp; Stage ${stage}</div>
          <div class="vg-line"><h1 id="vg-title" aria-live="polite"></h1><span id="vg-grade" class="cf-badge" data-tone="mint"></span><small id="vg-audit"></small></div></div>
        <div class="vg-line"><a class="vg-link" href="${studio}">Studio corners →</a>
          <button id="vg-compare">${icon('compare')}Compare</button>
          <button id="vg-expand" aria-label="Full screen" title="Full screen">${icon('expand')}</button></div>
      </div>
      <div class="vg-layout">
        <div class="vg-view">
          <div class="vg-frame">
            <div class="vg-pixels" id="vg-current"></div>
            <div id="vg-mask"><div class="vg-pixels" id="vg-before"></div></div>
            <div class="vg-line vg-stamps"><span id="vg-left"></span><span>Stage ${stage}</span></div>
            <div id="vg-divider" aria-hidden="true">↔</div>
            <input id="vg-slider" type="range" min="0" max="100" value="50" aria-label="Previous stage visible percentage">
            <div class="vg-message" role="status"></div>
            <div class="vg-arrows"><button data-step="-1" aria-label="Previous biome">${icon('left')}</button><button data-step="1" aria-label="Next biome">${icon('right')}</button></div>
            <div class="vg-tools">
              <button id="vg-zoom" title="Zoom · drag to pan" aria-label="Zoom · drag to pan">${icon('zoom')}</button>
              <a id="vg-open" target="_blank" rel="noopener" title="Open full-size capture" aria-label="Open full-size capture">${icon('open')}</a>
            </div>
          </div>
          <div class="vg-controls">
            <div class="vg-group" role="group" aria-label="Time of day"><button id="vg-play" title="Play time of day" aria-label="Play time of day">${icon('play')}</button>${group(times.map(t=>[t,icon(names[t].toLowerCase())+names[t]]),'tick')}</div>
            <div class="vg-group" role="group" aria-label="Camera">${group([['close','Close'],['wide','Wide']],'camera')}</div>
          </div>
          <div class="vg-comparison"><label>Compare with <select data-domain="world-scene" id="vg-stage"></select></label><span id="vg-hint"></span></div>
          <p class="vg-note"></p>
        </div>
        <aside class="vg-side" aria-label="Biome gallery">
          <div class="vg-line vg-browse"><strong id="vg-count"></strong>
            <button data-step="-1" aria-label="Previous biome" title="Previous biome (←)">${icon('left')}</button>
            <button data-step="1" aria-label="Next biome" title="Next biome (→)">${icon('right')}</button>
          </div>
          <div class="vg-list">${scenes.map((s,i)=>`<button data-scene="${i}">${s.thumb?`<img alt="" src="${esc(s.thumb)}">`:''}
            <span>${esc(s.title)}<small>${Number(s.blocks).toLocaleString('en-US')} blocks</small></span></button>`).join('')}</div>
        </aside>
      </div>
      <div class="vg-bottom">
        <div><strong>Minosoft · Bliss 2.1</strong><small>Local plains world · Development grade${gallery.artistReviewed===false?' · Artist review pending':''}</small></div>
        <div class="vg-line">${gallery.sheets.map(name=>`<a target="_blank" rel="noopener" href="/api/vistas/8/${name}">${sheetNames[name]} ${icon('open')}</a>`).join('')}</div>
      </div>
    </div>`;
    const wrap=$('.vg'),frame=$('.vg-frame'),slider=$('#vg-slider'),pick=$('#vg-stage');
    const pressed=(node,value)=>node.setAttribute('aria-pressed',String(value));
    const format=n=>String(n).padStart(2,'0');
    const split=()=>frame.style.setProperty('--split',slider.value+'%');
    let playing=false,timer;
    function play(on){
        clearTimeout(timer);
        playing=on;
        const control=$('#vg-play');
        control.innerHTML=icon(on?'pause':'play');
        control.title=on?'Pause time of day':'Play time of day';
        control.setAttribute('aria-label',control.title);
        pressed(control,on);
        if(on)advance();
    }
    function advance(){
        const order=times.filter(t=>scenes[index].frames.some(f=>f.stage===stage&&!f.close&&f.tick===t));
        if(order.length<2)return play(false);
        close=false;
        tick=order[(order.indexOf(tick)+1)%order.length];
        show();
    }
    api.cleanup(()=>clearTimeout(timer));
    function zoom(on){
        wrap.classList.toggle('vg-zoomed',on);
        pressed($('#vg-zoom'),on);
        frame.style.setProperty('--x','0px');frame.style.setProperty('--y','0px');
        drag=null;
    }
    function loadImage(src,alt){
        const img=new Image();
        img.alt=alt;img.src=src;
        return img.decode().then(()=>img);
    }
    async function show(){
        clearTimeout(timer);
        const ticket=++sequence,s=scenes[index];
        const frames=s.frames.filter(f=>f.stage===stage);
        $('#vg-play').disabled=frames.filter(f=>!f.close).length<2;
        if(!frames.some(f=>f.close===close))close=!close;
        const available=frames.filter(f=>f.close===close);
        if(!available.some(f=>f.tick===tick))tick=available.find(f=>f.tick===(tick===12000?18000:6000))?.tick??available[0].tick;
        const current=available.find(f=>f.tick===tick);
        const options=s.frames.filter(f=>f.close===close&&f.tick===tick&&f.stage!==stage);
        const before=prior?(options.find(f=>f.stage===prior)||options[0]):null;
        prior=before?.stage||0;
        wrap.classList.toggle('vg-split',!!prior);
        zoom(false);
        $('#vg-title').textContent=s.title;
        $('#vg-grade').textContent=s.grade?'Grade '+s.grade:'';
        $('#vg-audit').textContent=Number.isInteger(s.findings)?s.findings+' audit '+(s.findings===1?'finding':'findings'):'';
        $('#vg-count').textContent='Scenes  '+format(index+1)+' / '+format(scenes.length);
        $('.vg-note').textContent=notes[s.key];
        $('#vg-open').href=current.src;
        $('#vg-compare').disabled=!options.length;
        pressed($('#vg-compare'),!!prior);
        pick.replaceChildren(...options.map(f=>new Option('Stage '+f.stage,f.stage)));
        pick.value=String(prior);
        $('#vg-left').textContent='Stage '+prior;
        $('#vg-hint').textContent=close&&s.key==='lantern'?'The Stage 8 camera turns 4° toward the wheel.':'Drag the divider to compare materials.';
        for(const b of wrap.querySelectorAll('[data-scene]'))pressed(b,+b.dataset.scene===index);
        const active=$('[data-scene="'+index+'"]'),list=active.parentElement;
        if(list.scrollWidth>list.clientWidth){
            const item=active.getBoundingClientRect(),rail=list.getBoundingClientRect();
            if(item.left<rail.left||item.right>rail.right)list.scrollLeft+=item.left-rail.left-4;
        }
        for(const b of wrap.querySelectorAll('[data-camera]')){
            const near=b.dataset.camera==='close';
            b.disabled=!frames.some(f=>f.close===near);
            pressed(b,near===close);
        }
        for(const b of wrap.querySelectorAll('[data-tick]')){
            b.disabled=!frames.some(f=>f.tick===+b.dataset.tick);
            pressed(b,+b.dataset.tick===tick);
        }
        const hash=new URLSearchParams({area:'stack',sub:'vistas',scene:s.key,camera:close?'close':'wide',time:tick});
        if(prior)hash.set('compare',prior);
        if(from.size)hash.set('from',String(from));
        history.replaceState(history.state,'','#'+hash);
        const status=$('.vg-message');
        status.textContent='Loading capture…';
        frame.setAttribute('aria-busy','true');
        const alt=s.title+', '+names[tick]+(close?', close view':', wide view');
        try{
            const [latest,old]=await Promise.all([loadImage(current.src,alt+', Stage '+stage),before&&loadImage(before.src,alt+', Stage '+prior)]);
            if(ticket!==sequence||api.signal.aborted)return;
            $('#vg-current').replaceChildren(latest);
            $('#vg-before').replaceChildren(...(old?[old]:[]));
            status.textContent='';
            if(playing)timer=setTimeout(advance,2600);
        }catch{
            if(ticket!==sequence||api.signal.aborted)return;
            play(false);
            $('#vg-current').replaceChildren();$('#vg-before').replaceChildren();
            status.innerHTML='Capture unavailable <button data-retry>Retry</button>';
        }finally{if(ticket===sequence)frame.setAttribute('aria-busy','false');}
    }
    function step(n){
        index=(index+n+scenes.length)%scenes.length;
        show();

    }
    api.listen(wrap,'click',event=>{
        const b=event.target.closest('button');
        if(!b)return;
        const d=b.dataset;
        if(b.id==='vg-play')return play(!playing);
        if(playing)play(false);
        if(d.step)return step(+d.step);
        if(d.scene)index=+d.scene;
        else if(d.tick){
            tick=+d.tick;
            if(!scenes[index].frames.some(f=>f.stage===stage&&f.close===close&&f.tick===tick))close=!close;
        }else if(d.camera)close=d.camera==='close';
        else if(b.id==='vg-compare'){prior=prior?0:5;slider.value='50';split();}
        else if(b.id==='vg-zoom')return zoom(!wrap.classList.contains('vg-zoomed'));
        else if(b.id==='vg-expand'){
            if(wrap.classList.contains('vg-theater'))return wrap.classList.remove('vg-theater');
            if(document.fullscreenElement===wrap)return document.exitFullscreen();
            if(wrap.requestFullscreen)return wrap.requestFullscreen().catch(()=>wrap.classList.toggle('vg-theater'));
            wrap.classList.toggle('vg-theater');return;
        }else if(!b.hasAttribute('data-retry'))return;
        show();
    });
    api.listen(document,'fullscreenchange',()=>{
        const label=document.fullscreenElement===wrap?'Exit full screen':'Full screen';
        $('#vg-expand').title=label;
        $('#vg-expand').setAttribute('aria-label',label);
    });
    api.listen(pick,'change',()=>{prior=+pick.value;show();});
    api.listen(slider,'input',()=>{if(playing)play(false);split();});
    api.listen(document,'visibilitychange',()=>{if(document.hidden&&playing)play(false);});
    api.listen(document,'keydown',event=>{
        if(event.altKey||event.metaKey||event.ctrlKey||event.target.matches('input,textarea,select,[contenteditable]')||event.defaultPrevented||document.querySelector('dialog[open]'))return;
        if(event.key==='Escape'){play(false);zoom(false);wrap.classList.remove('vg-theater');}
        if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();step(event.key==='ArrowLeft'?-1:1);}
    });
    api.listen(frame,'pointerdown',e=>{
        if(!wrap.classList.contains('vg-zoomed')||e.target.closest('button,a')||(prior&&Math.abs(e.clientX-frame.getBoundingClientRect().left-frame.clientWidth*slider.value/100)<24))return;
        e.preventDefault();
        drag=[e.clientX-parseFloat(frame.style.getPropertyValue('--x')),e.clientY-parseFloat(frame.style.getPropertyValue('--y'))];
        frame.setPointerCapture(e.pointerId);
    });
    api.listen(frame,'pointermove',e=>{
        if(!drag)return;
        const clamp=(v,dim)=>Math.max(-dim/2,Math.min(dim/2,v))+'px';
        frame.style.setProperty('--x',clamp(e.clientX-drag[0],frame.clientWidth));
        frame.style.setProperty('--y',clamp(e.clientY-drag[1],frame.clientHeight));
    });
    api.listen(frame,'lostpointercapture',()=>{drag=null;});
    split();show();
});
