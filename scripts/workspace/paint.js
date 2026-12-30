// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('paint',async (api,{shell:main})=>{
    const P=window.JelliPaint, Project=PaintProject;
    const el=id=>main.querySelector('#'+id);
    const paper=el('paper'), viewport=el('viewport'), context=paper.getContext('2d');
    const params=new URLSearchParams(location.search), target=params.get('target'), pack=params.get('pack')||'core';
    const key='1.'+JSON.stringify(target?[pack,target]:[]);
    const name=target?.split('/').pop().replace(/\.png$/i,'')||'sprite';
    const undo=[],redo=[];
    let doc,stroke,timer,zoom,tool='pencil',saveVersion=0;
    const current=()=>doc.frames[doc.index];
    const message=text=>el('status').textContent=text;
    const canvas=()=>document.createElement('canvas');
    const scratch=canvas();
    function put(node,b){
        node.width=b.w; node.height=b.h;
        node.getContext('2d').putImageData(new ImageData(b.data,b.w,b.h),0,0);
        return node;
    }
    function draw(b=current()){
        const {w,h}=b;
        if(paper.width!==w||paper.height!==h){paper.width=w;paper.height=h;}
        context.clearRect(0,0,w,h);
        if(!timer){
            for(const [offset,id,tint] of [[-1,'prev','#75dfff'],[1,'next','#ff927a']]){
                const neighbor=doc.frames[doc.index+offset];
                if(!neighbor||!el(id).checked)continue;
                put(scratch,neighbor);
                const c=scratch.getContext('2d');
                c.globalCompositeOperation='source-in';
                c.fillStyle=tint;c.fillRect(0,0,w,h);
                context.globalAlpha=Number(el('opacity').value)/100;
                context.drawImage(scratch,0,0);
            }
        }
        context.globalAlpha=1;
        context.drawImage(put(el('preview'),b),0,0);
        el('position').textContent='Frame '+(doc.index+1)+' / '+doc.frames.length;
        for(const [i,button] of [...el('frames').children].entries())button.setAttribute('aria-pressed',String(i===doc.index));
        el('earlier').disabled=doc.index===0;
        el('later').disabled=doc.index===doc.frames.length-1;
    }
    function resize(){
        const {w,h}=current();
        const fit=Math.min((viewport.clientWidth-24)/w,(viewport.clientHeight-24)/h);
        const factor=zoom||Math.max(1/32,fit<1?fit:Math.floor(fit));
        el('surface').classList.toggle('fine',factor<4);
        paper.style.width=w*factor+'px';
        paper.style.height=h*factor+'px';
        el('surface').style.setProperty('--step',factor+'px');
        el('preview').style.width=Math.min(180,144*w/h)+'px';
        el('fit').textContent='Fit · '+(factor<1?Math.round(factor*100)+'%':factor+'×');
        el('dimensions').textContent=name+' · '+w+' × '+h;
    }
    function color(value){
        el('ink').value=el('hex').value=value;
        for(const button of el('palette').children)button.setAttribute('aria-pressed',String(button.title===value));
    }
    function revealFrame(){
        const strip=el('frames'),button=strip.children[doc.index];
        const bounds=strip.getBoundingClientRect(),item=button.getBoundingClientRect();
        if(item.left<bounds.left)strip.scrollLeft+=item.left-bounds.left;
        if(item.right>bounds.right)strip.scrollLeft+=item.right-bounds.right;
    }
    function refresh(){
        el('fps').value=doc.fps;
        el('frames').replaceChildren(...doc.frames.map((b,i)=>{
            const button=document.createElement('button');
            button.append(String(i+1),put(canvas(),b));
            button.setAttribute('aria-label','Frame '+(i+1));
            button.onclick=()=>select(i);
            return button;
        }));
        el('palette').replaceChildren(...doc.palette.map(c=>{
            const button=document.createElement('button');
            button.style.backgroundColor=c;
            button.title=c;button.setAttribute('aria-label',c);
            button.onclick=()=>color(c);
            return button;
        }));
        color(el('ink').value);
        el('undo').disabled=!undo.length;el('redo').disabled=!redo.length;
        el('remove').disabled=el('play').disabled=doc.frames.length===1;
        resize();draw();
        revealFrame();
    }
    function stop(){
        clearInterval(timer);timer=null;
        el('play').textContent='▶ Play';
    }
    function select(i){
        if(stroke)return;
        stop();doc={...doc,index:i};draw();
        revealFrame();
    }
    // Only changed frames are copied. History shares all unchanged buffers.
    function commit(next,history=null){
        if(stroke||api.signal.aborted||!next)return;
        stop();
        if(history)history.pop();
        else redo.length=0;
        const to=history===undo?redo:undo;
        to.push(doc);
        const limit=Math.min(48,Math.floor(64*1024*1024/current().data.byteLength));
        if(to.length>limit)to.splice(0,to.length-limit);
        if(next.frames[0].w!==current().w||next.frames[0].h!==current().h)zoom=null;
        doc=next;
        refresh();
        const version=++saveVersion;
        message('Saving locally…');
        const report=text=>{if(!api.signal.aborted&&version===saveVersion)message(text);};
        api.saveDraft(key,doc).then(()=>report('Saved locally'),()=>report('Draft not saved · Save project to keep edits'));
    }
    function replace(b){
        const frames=doc.frames.slice();frames[doc.index]=b;
        commit({...doc,frames});
    }
    function editFrames(action){
        const frames=doc.frames.slice(),{w,h}=current();
        let index=doc.index;
        if(action==='remove') {
            frames.splice(index,1);index=Math.min(index,frames.length-1);
        }else if(action==='add'||action==='duplicate'){
            try{Project.check(w,h,frames.length+1);}catch(e){return message(e.message);}
            frames.splice(++index,0,action==='add'?P.blank(w,h):current());
        }else{
            const i=index+(action==='earlier'?-1:1);
            [frames[index],frames[i]]=[frames[i],frames[index]];index=i;
        }
        commit({...doc,frames,index});
    }
    for(const id of ['add','duplicate','remove','earlier','later'])el(id).onclick=()=>editFrames(id);
    el('undo').onclick=()=>commit(undo.at(-1),undo);
    el('redo').onclick=()=>commit(redo.at(-1),redo);
    el('clear').onclick=()=>replace(P.blank(current().w,current().h));
    el('play').onclick=()=>{
        if(stroke)return;
        if(timer){stop();draw();return;}
        el('play').textContent='Ⅱ Pause';
        timer=setInterval(()=>{doc={...doc,index:(doc.index+1)%doc.frames.length};draw();},1000/doc.fps);
        draw();
    };
    el('fps').onchange=()=>commit({...doc,fps:Math.max(1,Math.min(24,Math.round(Number(el('fps').value))))});
    for(const id of ['prev','next','opacity'])el(id).oninput=()=>draw();
    el('ink').oninput=()=>color(el('ink').value);
    el('hex').onchange=()=>{
        const value=el('hex').value.toLowerCase();
        color(/^#[a-f0-9]{6}$/.test(value)?value:el('ink').value);
    };
    el('keep').onclick=()=>{
        const c=el('ink').value;
        if(doc.palette.includes(c))return;
        if(doc.palette.length>=96)return message('Palette full');
        commit({...doc,palette:[c,...doc.palette]});
    };
    el('grid').onclick=()=>el('grid').setAttribute('aria-pressed',String(el('surface').classList.toggle('grid')));
    for(const [id,step] of [['plus',1],['minus',-1],['fit',0]])el(id).onclick=()=>{
        const factor=paper.clientWidth/current().w;
        if(!step)zoom=null;
        else if(factor<1||factor===1&&step<0)zoom=Math.min(1,Math.max(1/32,factor*2**step));
        else zoom=Math.max(1,Math.min(1024,factor+step*Math.ceil(factor/4)));
        resize();
        viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)/2;
        viewport.scrollTop=(viewport.scrollHeight-viewport.clientHeight)/2;
    };
    const tools=[
        ['pencil','Pencil','b','M4 16 16 4 20 8 8 20 3 21Z M13 7 17 11'],
        ['erase','Eraser','e','M4 13 15 2 22 9 11 20H8L4 16Z M8 9 15 16 M11 20H22'],
        ['flood','Fill','g','M3 12 12 3 21 12 12 21Z M5 2 13 10 M3 12H21 M21 17V21'],
        ['pick','Sample','i','M4 17 15 6 18 9 7 20 3 21Z M12 4 20 12 M16 6 20 2 22 4 18 8'],
        ['line','Line','l','M4 20 20 4'],
        ['rect','Rectangle','r','M3 5H21V19H3Z'],
        ['ellipse','Ellipse','o','M21 12A9 8 0 1 1 3 12A9 8 0 1 1 21 12Z']
    ];
    function choose(id){
        tool=id;
        for(const button of el('tools').children)button.setAttribute('aria-pressed',String(button.id===id));
    }
    for(const [id,label,key,path] of tools){
        const button=document.createElement('button');
        button.id=id;button.title=label+' ('+key.toUpperCase()+')';
        button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'+label+'<kbd>'+key.toUpperCase()+'</kbd>';
        button.onclick=()=>choose(id);el('tools').append(button);
    }
    choose(tool);
    function point(event){
        const rect=paper.getBoundingClientRect();
        const pixel=(value,extent,size)=>Math.min(size-1,Math.max(0,Math.floor(value*size/extent)));
        return [pixel(event.clientX-rect.left,rect.width,paper.width),pixel(event.clientY-rect.top,rect.height,paper.height)];
    }
    function paint(event){
        const [x,y]=point(event);
        el('cursor').textContent=tool+' · '+x+', '+y;
        if(!stroke||event.pointerId!==stroke.id)return;
        const {mode,start,last,ink}=stroke;
        const free=mode==='pencil'||mode==='erase';
        if(!free||stroke.perfect)stroke.buffer=P.copy(current());
        const b=stroke.buffer;
        let points=free?P.line(...last,x,y):P[mode](...start,x,y,el('solid').checked);
        if(stroke.perfect){
            stroke.path.push(...points);
            points=P.pixelPerfect(stroke.path);
        }
        const size=Number(el('size').value),offset=Math.floor(size/2);
        const ax=el('mirror').checked?b.w:null,ay=el('vertical').checked?b.h:null;
        for(const [px,py] of points){
            for(let i=0;i<size;i++)for(let j=0;j<size;j++){
                const u=px+i-offset,v=py+j-offset;
                P.set(b,u,v,ink);
                if(ax||ay)for(const [mx,my] of P.mirrorPoints(u,v,ax,ay))P.set(b,mx,my,ink);
            }
        }
        stroke.last=[x,y];draw(b);
    }
    paper.oncontextmenu=e=>e.preventDefault();
    paper.onpointerdown=e=>{
        if(stroke||![0,2].includes(e.button))return;
        e.preventDefault();stop();draw();
        const start=point(e),mode=e.altKey?'pick':e.button===2?'erase':tool;
        if(mode==='pick'){
            const c=P.get(current(),...start);
            if(c){color(c);choose('pencil');}
            return;
        }
        const buffer=P.copy(current()),ink=mode==='erase'?null:el('ink').value;
        if(mode==='flood'){
            if(P.flood(buffer,...start,ink))replace(buffer);
            return;
        }
        paper.setPointerCapture(e.pointerId);
        const perfect=mode==='pencil'&&el('perfect').checked&&el('size').value==='1';
        stroke={id:e.pointerId,start,last:start,mode,ink,buffer,perfect,path:[]};
        paint(e);
    };
    paper.onpointermove=paint;
    paper.onpointerup=e=>{
        if(stroke?.id!==e.pointerId)return;
        paint(e);
        const {buffer}=stroke;stroke=null;
        replace(buffer);
    };
    paper.onlostpointercapture=e=>{
        if(stroke?.id===e.pointerId){stroke=null;draw();}
    };
    function download(blob,suffix){
        const a=document.createElement('a');
        a.download=name+suffix;a.href=URL.createObjectURL(blob);a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    }
    function exportPNG(sheet){
        const frames=sheet?doc.frames:[current()],{w,h}=current(),out=canvas();
        out.width=w*frames.length;out.height=h;
        const ctx=out.getContext('2d');
        frames.forEach((b,i)=>ctx.putImageData(new ImageData(b.data,w,h),i*w,0));
        out.toBlob(blob=>blob?download(blob,sheet?'-sheet.png':'.png'):message('Export failed'));
    }
    function encodeCanvasBase64(sheet=false){
        const frames=doc.frames,{w,h}=current(),out=canvas();
        out.width=sheet?w*frames.length:w;
        out.height=sheet?h:h*frames.length;
        const ctx=out.getContext('2d');
        frames.forEach((b,i)=>ctx.putImageData(new ImageData(b.data,w,h),sheet?i*w:0,sheet?0:i*h));
        return out.toDataURL('image/png');
    }
    async function commitToPack({note='',pbr='auto',mode='exact'}={}){
        if(!target)throw new Error('No pack target bound to this Pixel Painter session');
        const res=await fetch('/api/source-images/update',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({
                pack,
                target,
                pngBase64:encodeCanvasBase64(false),
                mode,
                pbr,
                note:note||(doc.frames.length>1?`Pixel Painter (${doc.frames.length}-frame strip)`:'Pixel Painter commit')
            })
        });
        const payload=await res.json();
        if(!res.ok)throw new Error(payload.error||'Commit failed');
        const pbrTag=payload.companions?.length?` + ${payload.companions.length} PBR maps`:'';
        message(`Committed rev ${payload.revision} to ${payload.pack}${pbrTag}`);
        return payload;
    }
    const commitBtn=el('commit');
    if(target&&commitBtn){
        commitBtn.hidden=false;
        el('png').classList.remove('primary');
        commitBtn.onclick=async()=>{
            commitBtn.disabled=true;
            message('Committing to '+pack+'…');
            try{
                await commitToPack();
            }catch(err){
                message(err.message);
            }finally{
                commitBtn.disabled=false;
            }
        };
    }
    const agentDialog=el('agentDialog'),agentBtn=el('agent');
    function updateAgentSummary(){
        if(!doc||!el('agentTelemetry'))return;
        const info=ContentForge.paintAgent.inspectPaintProject(doc,{pack,includeAscii:false});
        const seam=info.tileSeamScore?` · seam ${info.tileSeamScore.mean}`:'';
        el('agentTelemetry').textContent=`${info.width}×${info.height} · ${info.frameCount}f · ${info.alphaClass} · ${info.uniqueColors} colors${seam}`;
    }
    if(agentBtn&&agentDialog){
        if(target&&el('openPaintJourney')){
            el('openPaintJourney').hidden=false;
            el('openPaintJourney').onclick=()=>{
                agentDialog.close();
                globalThis.ContentForgeInteraction?.openInspector(`forge:asset/${pack}/${target}`);
            };
        }
        agentBtn.onclick=()=>{
            stop();draw();
            updateAgentSummary();
            if(el('agentError'))el('agentError').textContent='';
            agentDialog.showModal();
        };
        el('runAgentOps').onclick=()=>{
            try{
                const ops=JSON.parse(el('agentOps').value);
                const {project:next,receipts}=ContentForge.paintAgent.applyPaintOps(doc,ops);
                commit(next);
                updateAgentSummary();
                el('agentError').textContent=`Applied ${receipts.length} operation(s)`;
            }catch(err){
                el('agentError').textContent=err.message;
            }
        };
    }
    el('png').onclick=()=>exportPNG(false);
    el('sheet').onclick=()=>exportPNG(true);
    el('save').onclick=()=>download(new Blob([Project.encode(doc)],{type:'application/json'}),'.paint.json');
    el('fresh').onclick=()=>{stop();draw();el('create').showModal();};
    el('create').onclose=()=>{
        if(el('create').returnValue==='create'){
            const w=+el('width').value,h=+el('height').value;
            try{Project.check(w,h,1);commit(Project.create(P.blank(w,h)));}
            catch(error){message(error.message);}
        }
        el('create').returnValue='';
    };
    async function readPNG(blob){
        const bitmap=await createImageBitmap(blob);
        try{
            const {width:w,height:h}=bitmap;
            Project.check(w,h,1);
            scratch.width=w;scratch.height=h;
            const ctx=scratch.getContext('2d');
            ctx.drawImage(bitmap,0,0);
            return Project.create({w,h,data:ctx.getImageData(0,0,w,h).data});
        }finally{bitmap.close();}
    }
    el('open').onclick=()=>el('file').click();
    el('file').onchange=async()=>{
        const file=el('file').files[0];
        if(!file)return;
        el('file').value='';
        try{
            if(file.size>8000000)throw Error('Choose a file under 8 MB');
            commit(file.name.endsWith('.json')?Project.decode(await file.text()):await readPNG(file));
        }catch(error){message(error.message);}
    };
    api.listen(document,'keydown',e=>{
        if(stroke||!doc||el('create').open||el('agentDialog')?.open||e.target.matches('input,select,textarea')||e.altKey)return;
        const key=e.key.toLowerCase();
        if(e.ctrlKey||e.metaKey){
            if(!['z','y','s'].includes(key))return;
            el(key==='s'?'save':key==='y'||e.shiftKey?'redo':'undo').click();
        }else if(key===' '&&!e.target.matches('button'))el('play').click();
        else if(['arrowleft','arrowright'].includes(key))select((doc.index+(key==='arrowleft'?-1:1)+doc.frames.length)%doc.frames.length);
        else{
            const match=tools.find(row=>row[2]===key);
            if(!match)return;
            choose(match[0]);
        }
        e.preventDefault();
    });
    api.cleanup(stop);
    main.inert=true;
    try{
        const saved=await api.loadDraft(key);
        if(saved){doc=saved;message('Local draft restored');}
    }catch{message('Cannot restore local draft');}
    if(!doc&&target){
        try{
            const rawLoaded=await readPNG(await api.texture({pack,target}));
            if(params.get('strip')==='1'){
                const f0=rawLoaded.frames[0];
                doc=ContentForge.paintAgent.splitStripFrames({width:f0.w,height:f0.h,data:f0.data},params.get('frameHeight')?Number(params.get('frameHeight')):null);
            }else{
                doc=rawLoaded;
            }
            api.signal.throwIfAborted();
            message('Editing a local copy');
        }catch(e){message(e.message);}
    }
    api.signal.throwIfAborted();
    if(!doc){
        doc=target?Project.create(P.blank(32,32)):Project.example();
        if(!el('status').textContent)message('Example · New for blank canvas');
    }
    main.inert=false;
    refresh();
    window.ForgePaint=Object.freeze({
        getState:()=>({
            pack,
            target,
            name,
            index:doc.index,
            frameCount:doc.frames.length,
            fps:doc.fps,
            width:current().w,
            height:current().h,
            tool,
            ink:el('ink').value,
            undoDepth:undo.length,
            redoDepth:redo.length
        }),
        inspect:(opts={})=>ContentForge.paintAgent.inspectPaintProject(doc,{pack,...opts}),
        applyOps(ops){
            const {project:next,receipts}=ContentForge.paintAgent.applyPaintOps(doc,ops);
            commit(next);
            return {receipts,telemetry:ContentForge.paintAgent.inspectPaintProject(doc,{pack,includeAscii:false})};
        },
        selectFrame:i=>{select(Number(i));return doc.index;},
        undo:()=>{el('undo').click();return doc.index;},
        redo:()=>{el('redo').click();return doc.index;},
        exportProject:()=>Project.encode(doc),
        importProject(raw){
            const next=typeof raw==='string'?Project.decode(raw):ContentForge.paintAgent.decodePaintProjectJson(raw);
            commit(next);
            return this.getState();
        },
        toDataURL:(sheet=false)=>encodeCanvasBase64(Boolean(sheet)),
        commitToPack
    });
    api.cleanup(()=>{if(window.ForgePaint)delete window.ForgePaint;});
    const observer=new ResizeObserver(resize);
    observer.observe(viewport);
    api.cleanup(()=>observer.disconnect());
    api.on('layout:changed',resize);
});
const paintShell=ContentForge.mount('shell',document.querySelector('[data-shell]'),{name:'paint'});
paintShell.then(shell=>shell.attach('paint','stage')).catch(error=>{
    document.getElementById('status').textContent=error.message;
});
