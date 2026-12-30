// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const $=s=>document.querySelector(s), main=$('#main');
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const title=(category,name,desc)=>`<div class="eyebrow">${esc(category)}</div><h1>${esc(name)}</h1><p>${esc(desc)}</p>`;
const link=(url,label)=>`<a class="btn" href="${esc(url)}">${esc(label)}</a>`;
const card=(url,label,body,action)=>`<a class="choice" href="${esc(url)}"><h3>${esc(label)}</h3><p>${esc(body)}</p><b>${esc(action)} →</b></a>`;
const route=values=>'#'+new URLSearchParams(values);
const pretty=name=>name==='@turn'?'Turnaround':name.split('.').at(-1).replaceAll('_',' ');
const sampleActors={wizard:'lantern_road',glass_widow:'seven_kettles'};
const sampleResults=new Map();
let selected='sample',scenario=0,person,version=0,timer,poll,fixtures;
const request=ContentForge.request;
function signIn(destination=''){
    ContentForge.auth.renderSignInCard(main,{
        destination,
        showPublicLinks:true,
        onSuccess:()=>{
            if(location.hash==='#invite')history.replaceState(null,'','/');
            show();
        }
    });
}
function home(){
    main.innerHTML=`<section class="hero"><div><div class="eyebrow">Content Forge · Animation review</div><h1>Does the walk feel right?</h1>
    <p>Follow the wizard’s staff across a stride. Compare two renderers and leave a note on the exact pose you’d change.</p>
    <a class="btn primary" href="#sample">Try a sample review →</a><p class="hint">No sign-in · Practice decisions stay in this tab</p></div>
    <div class="pair box">${Object.keys(sampleActors).map(id=>`<a href="#sample=${id}" class="slot"><div class="cf-media-frame cf-media-cast"><canvas width="256" height="256" id="${id}"></canvas></div><figcaption>${pretty(id)}</figcaption></a>`).join('')}</div></section>
    <div class="cards">${card('#packs','Start with a pack','Inspect an indexed mod, its sources or world generation.','Browse packs')}
    ${card('#queue','Review motion','Pick a clip, continue a draft or check a requested fix.','Open queue')}
    ${card('#map','Explore the journey','Try a first visit, an assignment or a world builder’s workflow.','Choose a path')}</div>`;
    for(const id of Object.keys(sampleActors)){
        const img=new Image(),canvas=$('#'+id);
        const ctrl=ContentForge.wireAssetMedia(canvas.parentElement,canvas,{fallbackLabel:'Sample unavailable'});
        img.onload=()=>{crop(canvas,img,'blockbench',2);ctrl.markReady();};
        img.onerror=()=>ctrl.markEmpty('Sample unavailable');
        img.src=fixtures[id].blockbench.clips.walk.image;
    }
}
function mapScreen(){
    const destinations={sample:'#start',workspace:'#packs',invite:'#invite',queue:'#queue',starter:'#sample',import:'#import',
        catalog:'#packs',assigned:'#filter=Mine',ready:'#filter=Ready',stale:'#filter=Blocked',offline:'#filter=Partial',
        audit:'#world',compare:'#filter=Ready',render:'#queue',fix:'#filter=Recheck',pass:'#filter=Pass+clip',changes:'#filter=Needs+work',defer:'#filter=Defer'};
    main.innerHTML=journeyMap().replace('Proposed experience','Workspace');
    const jump=$('.inspect a');
    jump.href=destinations[selected];jump.textContent='Open '+nodes[selected][0].toLowerCase()+' →';
    $('.inspect .row').insertAdjacentHTML('beforeend',link(practiceTarget(selected),'Practice this step')+link('/#area=quality','3D cohort reviews')+link('/assets#enigmatica','E2 1.79 index'));
    for(const b of main.querySelectorAll('button')){
        b.onclick=()=>{
            if(b.dataset.route){scenario=Number(b.dataset.route);selected=paths[scenario][1].split(' ')[0];}
            else selected=b.dataset.node;
            mapScreen();
            $(b.dataset.route?'[data-route="'+scenario+'"]':'.node[data-node="'+selected+'"]').focus({preventScroll:true});
            if(b.dataset.node&&innerWidth<=920)$('.inspect').scrollIntoView();
        };
    }
    lines();
}
ContentForge.register('panel',async (api,{id,props})=>{
    const main=api.root;
    main.innerHTML=`<div><div data-bar><div class="dock-buttons"></div></div>
        <div data-stage></div><nav data-dock="bottom" aria-label="Workspace links">
        <div class="row">${link('/','Workspace')}${link('/assets','Asset library')}${link('/paint','Pixel painter')}</div></nav></div>`;
    const shell=await api.mount('shell',main.firstElementChild,{name:id});
    return shell.attach(id,'stage',props);
});
function openPanel(id,props){
    return ContentForge.mount('panel',main,{id,props});
}
ContentForge.register('packs',(api,{data,world})=>{
    const main=api.root;
    main.innerHTML=title('Workspace',world?'World generation':'Content packs','Choose a pack to inspect its retained actors or follow a template into placement settings.')+
        '<div class="tools">'+(person.role==='author'?link('#import','Import .bbmodel'):'')+link('/assets#registry','Scan installed mods')+link('/assets#audit','Audit builds')+link('/assets#families','Edit asset families')+'</div>'+
        '<div class="cards">'+data.packs.filter(p=>!world||!['core',draftPack].includes(p.id)).map(p=>{
            const actors=data.items.filter(item=>item.pack===p.id);
            return `<section class="box"><div class="eyebrow">${esc(p.id)}</div><h2>${esc(p.name)}</h2><p>${actors.length} retained characters</p>
                <div class="row">${actors.length?link(route({queue:p.id}),'Review characters'):''}
                ${p.id===draftPack?'':link('/assets'+route({pack:p.id}),'Browse assets')}
                ${['core',draftPack].includes(p.id)?'':link('/assets'+route({pack:p.id,kind:'structures'}),'Placement settings')}</div></section>`;
        }).join('')+'</div><p>To connect a new authoring pack, add its content-pack.json and source index under packs/, then reload. Registry scans inspect installed files separately.</p>'+
        data.issues.map(i=>'<p class="warm">'+esc(i)+'</p>').join('');
});
async function queue(data,params){
    board=await reviewBoard(data,params);
}
function sampleData(id){
    if(!Object.hasOwn(sampleActors,id))throw Error('Unknown sample');
    const set=fixtures[id];
    const clips=['walk','idle','turn'].map(key=>{
        const name=key==='turn'?'@turn':key;
        const views=Object.entries(set).map(([backend,s])=>{
            const f=s.clips[key];
            return {backend,image:f.image,times:f.times??f.angles,length:f.length,keys:f.keys};
        });
        const keyViews=views.filter(v=>v.keys).map(v=>({backend:v.backend,length:v.length,...v.keys}));
        return {name,views,keyViews,paired:key!=='turn',passable:key!=='turn',status:sampleResults.get(id)?.find(r=>r.name===name)?.decision??'Sample',fingerprint:key};
    });
    return {pack:sampleActors[id],id,clips,history:sampleResults.get(id)??[],source:set.blockbench.source,issues:[]};
}
function crop(canvas,img,backend,index){
    const ctx=canvas.getContext('2d'),x=index%4,y=Math.floor(index/4);
    const rect=backend==='blockbench'?[20+250*x,86+286*y,240,240]:[12+268*x,40+296*y,256,256];
    ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,...rect,0,0,canvas.width,canvas.height);
}
const time=(view,i)=>view.length?view.times[i].toFixed(3)+' s':view.times[i]+'°';
const engine=v=>v.backend==='blockbench'?'Blockbench':'Minosoft';
const imageURL=(data,v)=>v.image||'/api/character-sheet.png?'+new URLSearchParams({pack:data.pack,id:data.id,backend:v.backend,sheet:v.sheet,sha256:v.sha256});
const proofURL=v=>v.image||'/api/clip-proof.png?hash='+v.sha256;
function loadImage(src){
    const img=new Image();img.src=src;
    return img.decode().then(()=>img);
}
function renderControls(data,ticket){
    const {pack,id,job}=data;
    const busy=job?.state==='running';
    $('#renders').innerHTML=data.issues.map(i=>'<p class="warm">'+esc(i)+'</p>').join('')+
        (busy?'<p>Rendering '+esc(job.backend)+'…</p>':job?.error?'<p class="warm">'+esc(job.error)+'</p>':'')+
        (person.role==='author'?'<div class="tools">'+link('/api/character-source?'+new URLSearchParams({pack,id,source:data.source}),'Download current .bbmodel')+
        '<button data-engine="blockbench">Render Blockbench</button>'+
        ([draftPack,'core'].includes(pack)?'':'<button data-engine="minosoft">Render Minosoft</button>')+draftLinks(data)+'</div>':'<p>An author can refresh these previews.</p>')+
        '<p role="status"></p>';
    for(const button of main.querySelectorAll('[data-engine]')){
        button.disabled=busy;
        button.onclick=async()=>{
            button.disabled=true;
            try{await request('/api/character-sheets',{pack,id,backend:button.dataset.engine});if(ticket===version)show();}
            catch(error){if(ticket===version){$('#renders [role=status]').textContent=error.message;button.disabled=false;}}
        };
    }
    if(busy)poll=setTimeout(async()=>{
        try{
            const state=await request('/api/character-sheets?'+new URLSearchParams({pack,id}));
            if(version!==ticket)return;
            if(state.job?.state==='running')renderControls({...data,job:state.job},ticket);
            else show();
        }catch{if(ticket===version)show();}
    },2500);
}
function historyPanel(data,c,go){
    const records=data.history.filter(r=>!c||r.name===c.name);
    if(!records.length)return;
    const host=$('#history');
    host.innerHTML='<h2>Review history</h2>'+records.map((r,i)=>`<details class="box" ${!i?'open':''}>
        <summary>${esc(r.decision)} · ${esc(pretty(r.name))} · pose ${r.index+1} · ${esc(r.reviewer)}</summary>
        <p class="note">${esc(r.note||'No note')}</p><div class="mono">${esc(r.source.slice(0,12))} · ${esc(new Date(r.at).toLocaleString())}</div>
        <div class="row">${r.views.map(v=>`<a class="btn" target="_blank" rel="noopener" href="${esc(proofURL(v))}">${engine(v)} · ${time(v,r.index)} ↗</a>`).join('')}
        ${c?`<a class="btn" href="${esc(go(c.name,r.index,r.track??"samples"))}">Open pose ${r.index+1}</a>`:''}</div>
        <div class="pair" id="old${i}"></div></details>`).join('');
    host.querySelectorAll('details').forEach((el,i)=>{
        const r=records[i],box=el.querySelector('.pair');
        el.ontoggle=()=>{
            if(!el.open||box.childNodes.length)return;
            for(const v of r.views){
                const frame=document.createElement('div');frame.className='cf-media-frame cf-media-cast';
                const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
                canvas.setAttribute('aria-label',engine(v)+' · original pose '+(r.index+1));
                frame.append(canvas);box.append(frame);
                const ctrl=ContentForge.wireAssetMedia(frame,canvas,{fallbackLabel:'Archived image unavailable'});
                loadImage(proofURL(v)).then(img=>{crop(canvas,img,v.backend,r.originalIndex??r.index);ctrl.markReady();}).catch(()=>ctrl.markEmpty('Archived image unavailable'));
            }
        };
    });
}
function nearestPose(times,t){
    return times.reduce((best,x,i)=>Math.abs(x-t)<Math.abs(times[best]-t)?i:best,0);
}
async function review(data,params,sample,ticket,inventory){
    const {pack,id,clips,source}=data;
    const site=!sample&&params.get('site');
    const go=(name,i,track)=>route({...(sample?{sample:id,mode:data.mode||''}:{pack,id}),...reviewContext(params),clip:name,...(track?{track}:{}),...(i===undefined?{}:{pose:i})});
    const c=params.get('clip')?clips.find(x=>x.name===params.get('clip')):clips.find(x=>pretty(x.name)==='walk')??clips[0];
    const head=(site?'<p>Related template · '+esc(site)+'</p>':'')+
        `<div class="between review-title"><div><div class="eyebrow">${sample?'Practice · no workspace writes':'Live review'} · ${esc(pack)} / ${esc(id)} · ${esc(source.slice(0,10))}</div>
        <h1>${esc(c?pretty(c.name):'Preview unavailable')}</h1></div><div class="row">${sample?link('#start','Exit sample'): '<a class="btn" id="backQueue" href="#queue">Review queue</a>'+link(studioURL(pack,'motion'),'Studies')+([draftPack,'core'].includes(pack)?'':link('/assets'+route({pack,kind:'geometries',character:id}),'Asset details'))}</div></div>`;
    if(!c){
        main.innerHTML=head+'<p>Check the retained source and render the current revision. Earlier decisions remain available below.</p><div class="row">'+
            clips.map(x=>link(go(x.name),pretty(x.name))).join('')+'</div><div id="renders"></div><div id="history"></div>';
        if(!sample)renderControls(data,ticket);
        historyPanel(data,null,go);return;
    }
    const {name}=c,turn=name==='@turn',once=c.playback==='once'||c.playback==='hold';
    const key=noteKey(sample,pack,id,name),storage=draftStore(sample);
    const draft=JSON.parse(storage.getItem(key)||'null');
    const prior=draft&&draft.fingerprint!==c.fingerprint;
    const finding=data.history.find(r=>r.event===c.open&&c.open);
    const saved=!prior&&draft?draft:c.assignment??finding;
    const requested=params.get('track')??(params.has('pose')?'samples':saved?.track??params.get('prefer'));
    const keys=requested==='keys'&&!!c.keyViews?.length;
    const track=keys?'keys':'samples',views=keys?c.keyViews:c.views,count=views[0].times.length;
    const memoryKey=key+'.'+track;
    const first=Number(params.get('pose')??((saved?.track??'samples')===track?saved?.index:undefined)??poseMemory.get(memoryKey)??0);
    let index=Number.isInteger(first)&&first>=0&&first<count?first:0,pin=prior?null:draft?.pin;
    let pinTrack=draft?.pinTrack??draft?.track??track;
    const anchorTrack=()=>pin==null?track:pinTrack;
    const anchorView=()=>anchorTrack()==='keys'?c.keyViews[0]:c.views[0];
    const playLabel=keys?'Play keys':'Play samples';
    const reason=turn?'Studio idle and client neutral use different yaw conventions. Inspect silhouette and attachments.':
        views.length===1?'Only one renderer is available. You can leave feedback or defer.':
        !c.paired?'Sample times differ. Compare the labeled times independently. Passing is disabled.':
        c.open&&!c.canResolve?'A change is requested. Recheck after the source or export changes.':
        c.canResolve?'Compare the original note below and confirm the new pose before resolving.':
        keys?'Inspect the exact key times and endpoints. Playback holds each pose until the next key.':
        once?'One-shot motion. Check the start, action and recovery. Playback stops at the last sampled pose.':
        id==='glass_widow'&&pretty(name)==='walk'?'Check for a continuous hover and delayed veil motion.':
        'Check the feet, attachments and loop seam. Playback steps through eight samples.';
    main.innerHTML=head+`<div class="split"><section class="box">
        <div class="between motion-select"><select data-domain="clip" aria-label="Animation">${clips.map((x,i)=>`<option value="${i}" ${x===c?'selected':''}>${esc(pretty(x.name))} · ${esc(x.status)}</option>`).join('')}</select>
        <span class="stamp">${turn?'Turnaround':views.length===1?'Single view':keys?'Matched keys':c.paired?'Matched samples':'Different times'}</span></div>
        <div class="row tracks">${c.keyViews?.length?`<button id="samples" aria-pressed="${!keys}">8 samples</button><button id="keyPoses" aria-pressed="${keys}">Key poses · ${c.keyViews[0].times.length}</button>`:turn?'':'<small>'+esc(c.keyIssue??'Render again to see authored keys.')+'</small>'}</div>
        ${(c.cues??[]).map(cue=>'<p class="warm">Check · '+esc(cue)+'</p>').join('')}
        <div id="stage" class="${views.length>1?'pair':''}">${views.map((v,i)=>`<figure class="slot"><div class="cf-media-frame cf-media-inline"><canvas width="256" height="256" aria-label="${engine(v)}"></canvas></div><figcaption>${engine(v)} · <span id="clock${i}"></span></figcaption></figure>`).join('')}</div>
        <div class="row transport"><button id="play" disabled>${playLabel}</button><button id="prev" aria-label="Previous pose">←</button><button id="next" aria-label="Next pose">→</button><span id="position" role="status" class="mono"></span>
        <button id="pinReference" aria-controls="comparison">Compare from here</button></div>
        <div class="film${keys?' key-film':''}">${views[0].times.map((_,i)=>`<button data-frame="${i}" aria-label="Pose ${i+1} of ${count}, ${time(views[0],i)}"><canvas aria-hidden="true" width="256" height="256"></canvas>${time(views[0],i)}</button>`).join('')}</div>
        <details id="comparison"></details>
        <div id="imageError" class="warm" role="status"></div>
        ${sample?'':'<div class="row"><button id="share" type="button">Copy pose link</button><button id="inspectClipJourney" type="button">Journey &amp; CLI</button><button id="assignClipAgent" type="button">Assign agent</button></div>'}</section>
        <aside class="box"><div class="eyebrow">${sample?'Practice decision':esc(c.status)}</div><h2>Review this pose</h2><p>${reason}</p>
        ${prior?`<p class="warm note">Earlier draft · pose ${draft.pin+1} · ${esc(draft.text)}</p>`:''}
        <label for="note">Feedback · <span id="anchor"></span></label>
        <textarea id="note" maxlength="4000" placeholder="What happened? What did you expect?"></textarea>
        <small>Typing pins the pose. Clear the note to move the pin.</small>
        ${c.canResolve?'<p><label><input type="checkbox" id="resolve"> I verified this fix against the original finding</label></p>':''}
        <div class="row">${c.passable&&views.length===2?'<button class="primary" data-decision="Pass clip" disabled>Pass clip</button>':''}<button data-decision="Needs work">Needs work</button><button data-decision="Defer">Defer</button></div>
        <div id="status" role="status" class="hint"></div></aside></div>
        <div id="receipt" hidden class="banner"></div><div class="row">${sample?link('#sample='+(id==='wizard'?'glass_widow':'wizard'),'Other sample character'):link(route({queue:pack}),'All pack clips')}</div>
        <div id="history"></div><div id="renders" class="row"></div>`;
    if(!sample)renderControls(data,ticket);
    if(sample){
        const actions={world:['#try=audit','Return to placement'],offline:['#try=render','Retry as author']};
        const extra=Object.hasOwn(actions,data.mode)?link(...actions[data.mode]):'';
        $('#renders').innerHTML=extra+link('#try=queue','Practice queue')+link('#map','Journey map');
        if(name==='walk'&&Object.hasOwn(prompts,data.mode))$('aside p').textContent=prompts[data.mode];
    }
    if(finding){
        const text=document.createElement('p');
        text.className='note warm';
        text.textContent='Original finding · '+time(finding.views[0],finding.index)+' · '+finding.note;
        $('aside p').after(text);
    }
    historyPanel(data,c,go);
    $('[aria-label="Animation"]').onchange=e=>{location.hash=go(clips[+e.target.value].name)+(keys?'&prefer=keys':'');};
    const note=$('#note'),play=$('#play'),status=$('#status'),pass=$('[data-decision="Pass clip"]');
    note.value=prior?'':draft?.text??'';
    const images=[];
    const compare=comparison(data,{...c,views,track},images,()=>index);
    $('#pinReference').onclick=()=>{
        stop();
        const baseline=$('#baseline');
        baseline.value='frame-'+index;
        $('#comparison').open=true;
        compare();
        $('#comparison').scrollIntoView({block:'nearest'});
    };
    if($('#keyPoses')){
        const changeTrack=to=>{
            if(track===to)return;
            const times=(to==='keys'?c.keyViews:c.views)[0].times,t=views[0].times[index];
            const nearest=nearestPose(times,t);
            location.hash=go(name,nearest,to);
        };
        $('#keyPoses').onclick=()=>changeTrack('keys');
        $('#samples').onclick=()=>changeTrack('samples');
    }
    const stop=()=>{
        if(timer)board?.sync();
        clearInterval(timer);timer=null;play.textContent=playLabel;
    };
    function draw(i){
        index=(i+count)%count;
        $('#position').setAttribute('aria-live',timer?'off':'polite');
        main.querySelectorAll('#stage canvas').forEach((el,j)=>{
            if(images[j])crop(el,images[j],views[j].backend,index);
            $('#clock'+j).textContent=time(views[j],index);
        });
        $('#position').textContent=(index+1)+' / '+count;
        $('#position').setAttribute('aria-label','Pose '+(index+1)+' of '+count+', '+time(views[0],index));
        $('#anchor').textContent=(anchorTrack()==='keys'?'Key · ':'')+time(anchorView(),pin??index);
        main.querySelectorAll('.film button').forEach((b,j)=>b.setAttribute('aria-pressed',index===j));
        if(keys){
            const film=$('.film'),selected=film.querySelector('[aria-pressed=true]');
            const diff=selected.getBoundingClientRect().top-film.getBoundingClientRect().top;
            if(diff<0||diff+selected.offsetHeight>film.clientHeight)film.scrollTop+=diff-4;
        }
        compare();
        if(!timer&&board&&!board.isSheet()&&poseMemory.get(memoryKey)!==index)board.sync();
        poseMemory.set(memoryKey,index);
        if(!note.readOnly){
            if(!sample)localStorage.setItem('forge.resume.'+person.id,go(name,index,track));
            if(note.value)storage.setItem(key,JSON.stringify({fingerprint:c.fingerprint,index,pin,track,pinTrack,text:note.value}));
            else if(!prior)storage.removeItem(key);
        }
    }
    draw(index);
    note.onfocus=stop;
    note.oninput=()=>{stop();if(pin==null)pinTrack=track;pin=note.value?(pin??index):null;draw(index);board.draftChanged();};
    main.querySelectorAll('.film button').forEach((b,i)=>b.onclick=()=>{stop();draw(i);});
    $('#prev').onclick=()=>{stop();draw(index-1);};
    $('#next').onclick=()=>{stop();draw(index+1);};
    play.onclick=()=>{
        if(timer)return stop();
        if((once||keys)&&index===count-1)draw(0);
        play.textContent='Pause';
        const step=()=>{
            const duration=keys?views[0].times[index+1]-views[0].times[index]:(views[0].length||4)/count;
            timer=setTimeout(()=>{
                draw(index+1);
                if((once||keys)&&index===count-1)stop();
                else step();
            },Math.max(1,duration*1000));
        };
        step();
    };
    if(!sample)assignmentPanel(data,c,()=>pin??index,anchorTrack);
    if(!sample)$('#share').onclick=async()=>{
        const url=new URL(go(name,pin??index,anchorTrack()),location.href).href;
        try{await navigator.clipboard.writeText(url);status.textContent='Pose link copied. Share a sign-in token separately.';}
        catch{status.textContent=url;}
    };
    const clipForgeUri=`forge:clip/${pack}/${id}#${name}`;
    if(!sample&&$('#inspectClipJourney'))$('#inspectClipJourney').onclick=()=>{
        globalThis.ContentForgeInteraction?.openInspector(clipForgeUri);
    };
    if(!sample&&$('#assignClipAgent'))$('#assignClipAgent').onclick=()=>{
        globalThis.ContentForgeInteraction?.openCommandPalette({
            initialCommand:'directive.queue',
            initialParams:{
                agentRole:'generation',
                finding:'visual-defect',
                priority:'normal',
                pose:String(pin??index),
                track:anchorTrack(),
                note:note.value.trim()||`Inspect ${pretty(name)} pose ${(pin??index)+1} (${time(anchorView(),pin??index)})`
            },
            overrideSelection:[clipForgeUri]
        });
    };
    window.ForgeAnimation=Object.freeze({
        getState:()=>({
            sample:Boolean(sample),
            pack,
            id,
            source,
            clip:name,
            forgeRef:clipForgeUri,
            status:c.status,
            paired:Boolean(c.paired),
            passable:Boolean(c.passable),
            canResolve:Boolean(c.canResolve),
            track,
            pose:index,
            pinnedPose:pin,
            poseCount:count,
            currentTime:views[0]?.times?.[index]??null,
            cues:c.cues||[],
            note:note.value
        }),
        selectPose(i,nextTrack){
            stop();
            if(nextTrack&&nextTrack!==track&&$('#keyPoses')){
                (nextTrack==='keys'?$('#keyPoses'):$('#samples'))?.click();
                return index;
            }
            draw(Number(i));
            return index;
        },
        setNote(text){
            note.value=String(text??'');
            note.dispatchEvent(new Event('input'));
            return {pose:index,pinnedPose:pin,note:note.value};
        },
        async decide(decision,{resolve=false}={}){
            if(resolve&&$('#resolve'))$('#resolve').checked=true;
            const btn=[...main.querySelectorAll('[data-decision]')].find(b=>b.dataset.decision===decision);
            if(!btn||btn.disabled)throw new Error(`Decision '${decision}' is unavailable on this clip`);
            await btn.onclick();
            return this.getState();
        },
        openJourney:()=>globalThis.ContentForgeInteraction?.openInspector(clipForgeUri)
    });
    const buttons=main.querySelectorAll('[data-decision]');
    for(const button of buttons)button.onclick=async()=>{
        stop();
        const decision=button.dataset.decision;
        if(decision==='Needs work'&&!note.value.trim()){status.textContent='Add a note for the author.';note.focus();return;}
        if(decision==='Pass clip'&&c.open&&!$('#resolve')?.checked){status.textContent='Confirm the original finding is resolved.';return;}
        const input={pack,id,name,decision,note:note.value,index:pin??index,track:anchorTrack(),head:c.head,fingerprint:c.fingerprint,resolve:c.open,assignment:c.assignment?.event??null};
        buttons.forEach(b=>b.disabled=true);
        try{
            if(sample){
                data.history.unshift({...input,views:input.track==='keys'?c.keyViews:c.views,source,reviewer:'Practice',at:new Date().toISOString()});
                if(data.mode!=='fix')sampleResults.set(id,data.history);
            }else{
                const saved=await request('/api/clip-review',input);
                data.history.unshift(saved);
            }
            if(ticket!==version)return;
            storage.removeItem(key);
            note.readOnly=true;
            const next=board.complete(decision);
            const receipt=$('#receipt');
            receipt.hidden=false;
            receipt.innerHTML=`<h3>${sample?'Practice · ':''}${decision} · pose ${input.index+1} · ${time(anchorView(),input.index)}</h3>
                <p class="note">${esc(input.note||'Decision applies to this clip revision.')}</p><div class="row"><button id="again">Reopen review</button>${next||''}${link(sample?'#start':queueURL(params),'Done')}</div>`;
            $('#again').onclick=show;
            status.textContent=sample?'Practice only. No workspace changes.':'Recorded in review history.';
            historyPanel(data,c,go);
            receipt.scrollIntoView({block:'nearest'});
        }catch(error){
            if(ticket!==version)return;
            status.textContent=error.message;
            const refresh=document.createElement('button');refresh.textContent='Refresh review';refresh.onclick=show;status.append(refresh);
        }
    };
    board=await reviewBoard(inventory,params,{sample,key,track,index:()=>index,stop,
        sampleIndex:()=>keys?nearestPose(c.views[0].times,views[0].times[index]):index,
        selectSample:i=>draw(keys?nearestPose(views[0].times,c.views[0].times[i]):i)
    });
    const stageCtrls=[...main.querySelectorAll('#stage canvas')].map(canvas=>
        ContentForge.wireAssetMedia(canvas.parentElement,canvas,{keepMediaOnError:true,fallbackLabel:'Sheet unavailable'})
    );
    const loaded=await Promise.allSettled(views.map(v=>loadImage(imageURL(data,v))));
    if(ticket!==version)return;
    loaded.forEach((r,i)=>{
        if(r.status==='fulfilled'){images[i]=r.value;stageCtrls[i]?.markReady();}
        else stageCtrls[i]?.markEmpty('Sheet unavailable');
    });
    if(images[0])main.querySelectorAll('.film canvas').forEach((el,i)=>crop(el,images[0],views[0].backend,i));
    draw(index);
    if(loaded.some(r=>r.status==='rejected'))$('#imageError').textContent='A sheet failed verification or loading. Refresh or request a new render.';
    else if(pass&&!note.readOnly)pass.disabled=false;
    play.disabled=!images.some(Boolean);
}
async function show(){
    const ticket=++version;
    await ContentForge.unmount(main);
    if(ticket!==version)return;
    board=null;main.classList.remove('board');
    clearInterval(timer);clearTimeout(poll);timer=null;
    const root=location.pathname==='/';
    const hash=location.hash.slice(1)||(root?'workspace':'queue'),params=new URLSearchParams(hash);
    const hasMagicInvite=Boolean(params.get('invite')||params.get('token'));
    const studioPage=hash==='workspace'||params.has('studio')||params.has('area')||(root&&hasMagicInvite);
    if(root && location.hash&&!studioPage){
        if(!params.has('id')&&!['queue','filter','import','invite','packs','world','sample','try','map','start'].some(k=>params.has(k))){
            location.replace('/assets'+location.hash);
            return;
        }
        history.replaceState(null,'','/journey'+location.hash);
    }
    const isMultiMod=studioPage&&params.get('area')==='stack';
    const gallery=isMultiMod&&params.get('sub')==='vistas';
    ContentForge.syncNavigation();
    main.innerHTML='<p class="text-sm text-muted">Opening workspace…</p>';
    main.focus({preventScroll:true});scrollTo(0,0);
    try{
        const identity=await ContentForge.auth.refresh();
        if(version!==ticket)return;
        person=identity.person;
        const devMode=Boolean(identity.localDev?.enabled);
        $('#account').textContent=person?(devMode?`Local dev · ${person.role}`:`${person.name} · Sign out`):'Sign in';
        if($('#teamInvites'))$('#teamInvites').hidden=!((person&&person.role==='author')||devMode);
        if(hasMagicInvite&&!person){
            return signIn(studioPage?'Workspace':location.pathname);
        }
        if(!identity.authenticated&&!person&&studioPage)return location.replace('/assets');
        if(studioPage&&person)return await ContentForge.mount(gallery?'vista-gallery':'studio',main,{params,person});
        if(hash==='map')return mapScreen();
        if(params.has('try'))return practice(params.get('try'));
        if(hash==='start'||params.has('sample')){
            fixtures??=await request('/sample.json');
            if(version!==ticket)return;
            if(hash==='start')return home();
            const data=preparePractice(sampleData(params.get('sample')||'wizard'),params.get('mode'));
            const items=data.mode==='fix'?[data]:Object.keys(sampleActors).map(id=>preparePractice(sampleData(id),data.mode));
            return await review(data,params,true,ticket,{items});
        }
        if(!person)return signIn(location.hash&&location.hash!=='#invite'?location.hash:'Workspace');
        if(params.has('import'))return await openPanel('import',{params,person});
        if(params.has('id')){
            const [data,inventory]=await Promise.all([request('/api/clips?'+new URLSearchParams({pack:params.get('pack'),id:params.get('id')})),request('/api/clips')]);
            if(ticket===version)await review(data,params,false,ticket,inventory);
        }else{
            const data=await request('/api/clips');
            if(ticket!==version)return;
            if(hash==='packs'||hash==='world')return await openPanel('packs',{data,world:hash==='world'});
            else await queue(data,params);
        }
    }catch(error){
        if(ticket===version)main.innerHTML=title('Workspace','Could not open this view',error.message)+
            '<div class="row"><button id="retry">Retry</button>'+link('#packs','Check packs')+link('/','Workspace')+'</div>';
        if($('#retry'))$('#retry').onclick=show;
    }
}
if($('#teamInvites'))$('#teamInvites').onclick=()=>ContentForge.auth.openTeamDialog({onAuthChange:show});
$('#account').onclick=async()=>{
    if(ContentForge.auth.state.peek().localDev?.enabled){
        ContentForge.auth.openTeamDialog({onAuthChange:show});
        return;
    }
    if(person){
        await ContentForge.auth.logout();
        person=null;
        await show();
    }else{
        const tokenField=document.getElementById('cf-workspace-token');
        if(tokenField){tokenField.focus();return;}
        if(location.hash==='#invite')show();
        else location.hash='invite';
    }
};
window.addEventListener('resize',lines);
window.addEventListener('hashchange',show);
show();
