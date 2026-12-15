// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const $ = selector => document.querySelector(selector);
const main = $('#main');
const actors = {wizard:'Lantern Road / Wizard', glass_widow:'Seven Kettles / Glass Widow'};
const clips = {walk:'Walk', idle:'Idle', turn:'Turnaround'};
const cache = new Map();
let actor, clip, frame, mode, notes, results, timer, scenario, selected;
function reset(){
    actor='wizard'; clip='walk'; frame=0; mode='ready'; notes={}; results={};
    scenario=0; selected='sample';
}
const key=()=>actor+'/'+clip;
const footage=engine=>renders[actor][engine].clips[clip];
const label=(engine,i)=>{
    const f=footage(engine);
    return f.angles ? f.angles[i]+'°' : f.times[i].toFixed(2)+' s';
};
const card=(url,title,desc,action)=>`<a class="choice" href="#${url}"><h3>${title}</h3><p>${desc}</p><b>${action} →</b></a>`;
const title=(step,name,desc)=>`<div class="eyebrow">${step}</div><h1>${name}</h1><p>${desc}</p>`;
const canvas=(id,engine,name,i)=>`<canvas width="256" height="256" data-img="${id} ${engine} ${name}" data-i="${i}" aria-label="${actors[id]} · ${engine} · ${clips[name]} · view ${i+1}"></canvas>`;
async function paint(){
    for(const c of main.querySelectorAll('canvas')){
        const [id,engine,name]=c.dataset.img.split(' ');
        if(!cache.has(c.dataset.img)){
            const img=new Image();
            img.src=renders[id][engine].clips[name].image;
            cache.set(c.dataset.img,img.decode().then(()=>img));
        }
        const img=await cache.get(c.dataset.img);
        const i=Number(c.dataset.i), col=i%4, row=Math.floor(i/4);
        const rect=engine==='blockbench'?[20+250*col,86+286*row,240,240]:[12+268*col,40+296*row,256,256];
        const ctx=c.getContext('2d');
        ctx.imageSmoothingEnabled=false;
        ctx.clearRect(0,0,256,256);
        ctx.drawImage(img,...rect,0,0,256,256);
    }
}
function start(){
    return `<section class="hero"><div><div class="eyebrow">Welcome to Content Forge</div>
    <h1>Does the walk feel right?</h1><p>Watch a wizard take a step. Compare the artist’s poses with the game client’s render, then leave a note on the exact moment you’d change.</p>
    <a class="btn primary" href="#sample">Try a sample review →</a><p class="hint">Two characters · No setup or sign-in</p></div>
    <div class="box pair">${Object.keys(actors).map(id=>`<figure class="slot">${canvas(id,'blockbench','walk',2)}<figcaption>${actors[id]}</figcaption></figure>`).join('')}</div></section>
    <div class="cards">${card('workspace','Start a workspace','Bring a mod, try a starter kit or explore the catalog.','Choose a starting point')}
    ${card('invite','Join a team','Follow an invitation straight to the work assigned to you.','Try an invitation')}
    ${card('queue','Resume work','Return to a draft, a pending render or a fix to verify.','Open review queue')}</div>`;
}
const screens={
    start,
    workspace:()=>title('Author · Empty workspace','What would you like to do first?','There are no packs here yet. These examples simulate setup and leave your files untouched.')+
        '<div class="cards">'+card('sample','Review movement','Explore two characters with previews already prepared.','Use sample kits')+
        card('import','Build or edit','Connect an existing mod and find its character sources.','Connect a mod')+
        card('catalog','Audit content','Explore pack dependencies, assets and placement rules.','Browse an example pack')+'</div>',
    catalog:()=>title('Example catalog · Lantern Road','Follow the wizard into the world','A pack connects character sources to dependencies and locations. Choose the question you need to answer.')+
        '<div class="cards">'+card('queue','Which clips need review?','Filter the catalog to characters and open their pending work.','Review characters')+
        card('audit','Where can this appear?','Trace placement rules and required assets for a location.','Inspect placement')+
        card('import','What can I edit?','Check the retained source before opening the editor.','Inspect source')+'</div>',
    audit:()=>title('Placement audit · Example handoff','Check the location separately','Inspect the location’s biome filters, required blocks and party spawn references. Follow the wizard reference to review his motion. A clip decision leaves placement approval unchanged.')+
        '<a class="btn primary" href="#sample">Follow wizard reference →</a> <a class="btn" href="#catalog">Back to pack</a>',
    import:()=>title('Author · Simulated import','Link a character source','Example scan of Lantern Road. Match the wizard to his retained Blockbench file before asking for previews.')+
        '<div class="cards">'+card('stale','Source linked','The wizard changed since the last render.','Check previews')+card('missing','No source found','Only exported geometry is available.','Resolve missing source')+'</div>',
    missing:()=>title('Author · Source required','Find the editable character','Locate the original .bbmodel in the pack, confirm the character ID and link its revision. Keep the exported geometry in the catalog while the source is missing.')+
        '<a class="btn primary" href="#stale">Simulate linking source →</a> <a class="btn" href="#catalog">Back to pack</a>',
    invite:()=>title('Invitation · Example only','Seven Kettles needs a reviewer','Your assignment is Glass Widow / Walk. You can inspect and comment on this clip. An author handles changes and renders.')+
        '<div class="cards">'+card('assigned','Accept invitation','Go directly to the assigned character.','Open walk')+card('expired','Expired invitation','Keep the destination while requesting access again.','Try recovery')+'</div>',
    expired:()=>title('Access required','Ask the workspace owner for a fresh link','Your assignment stays pending. A replacement link returns you to the same clip.')+
        '<a class="btn primary" href="#assigned">Try replacement link →</a>',
    stale:()=>title('Author · Example mismatch','The previews belong to an older revision','Hold the decision. Prepare both sets of samples from the linked source, then compare their revisions and timestamps.')+
        '<div class="cards">'+card('sample','Both renders finish','The revision and sample times match.','Review wizard')+
        card('offline','Minosoft unavailable','Inspect the studio sheet while the client render is pending.','Use Blockbench only')+'</div>',
    queue:()=>title('Review queue · Sample workspace','Pick up where you left off','Drafts and decisions last until you reload or start over.')+
        '<div class="cards">'+card('review',actors[actor],clips[clip]+' · '+label('blockbench',frame)+' · '+(results[key()]?.decision|| (notes[key()]?'Draft':'In progress')),'Resume')+
        card(actor==='wizard'?'assigned':'sample',actor==='wizard'?actors.glass_widow:actors.wizard,'Walk · '+(results[(actor==='wizard'?'glass_widow':'wizard')+'/walk']?.decision||'Awaiting review'),'Open walk')+
        card('fix','Verify a fix','Follow a note back to its pose and check for a newer render.','Recheck')+'</div>',
    review, map:journeyMap, receipt, fix
};
function figure(engine){
    return `<figure class="slot">${canvas(actor,engine,clip,frame)}<figcaption>${engine==='blockbench'?'Blockbench · Studio':'Minosoft · Client'} · ${label(engine,frame)}</figcaption></figure>`;
}
function review(){
    const turn=clip==='turn', ready=mode==='ready', f=footage('blockbench');
    return `<div class="between"><div><div class="eyebrow">${actors[actor]} · ${renders[actor].blockbench.source.slice(0,8)}</div><h1>${clips[clip]}</h1></div>
    <a class="btn" href="#queue">Review queue →</a></div>
    <div class="split"><section class="box"><div class="between"><div class="tools">
    ${Object.entries(clips).map(([id,name])=>`<button data-clip="${id}" aria-pressed="${id===clip}">${name}</button>`).join('')}</div>
    <span class="stamp">${ready?'Same source':'Studio only'}</span></div>
    <div id="stage" class="${ready?'pair':''}"></div>
    <div class="film">${Array.from({length:8},(_,i)=>`<button data-frame="${i}">${canvas(actor,'blockbench',clip,i)}${label('blockbench',i)}</button>`).join('')}</div>
    <div class="row"><button id="play">Play samples</button><button data-step="-1" aria-label="Previous pose">←</button><button data-step="1" aria-label="Next pose">→</button><span class="mono" id="position"></span></div>
    <small>${turn?'Studio shows idle at zero. Client shows a neutral pose. Yaw conventions differ.':'Eight poses over '+f.length.toFixed(2)+' s. Playback steps through samples. Check the seam from 8 to 1.'}</small></section>
    <aside class="box"><div class="eyebrow">${ready?'Sample review':'Client render pending'}</div><h2>${turn?'Check the silhouette':clip==='idle'?'Does the loop settle?':actor==='wizard'?'Watch the stride':'Does the hover read clearly?'}</h2>
    <p>${turn?'Check the outline and attachments from every angle. Switch back to a motion clip to decide.':clip==='idle'?'Check for a jump as the pose returns to the start.':actor==='wizard'?'Follow the feet and robe. Does the staff move naturally with the step in both views?':'Follow the height of the body and the delayed movement of the veil through the loop.'}</p>
    ${ready?'':'<p class="warm">You can leave feedback. Passing requires a client render.</p><a class="btn" href="#stale">Retry as author</a><hr>'}
    <label for="note">Feedback · <span id="anchor"></span></label>
    <textarea id="note" placeholder="What did you see? What did you expect?"></textarea><small>Typing pauses playback and pins your note.</small>
    <div class="row">${ready&&!turn?'<button class="primary" data-action="Pass clip">Pass clip</button>':''}<button data-action="Needs work">Needs work</button><button data-action="Defer">Defer</button></div>
    <div class="hint" role="status" id="status"></div></aside></div>`;
}
function stop(){
    clearInterval(timer); timer=null;
    if($('#play'))$('#play').textContent='Play samples';
}
function pose(i){
    frame=(i+8)%8;
    $('#stage').innerHTML=figure('blockbench')+(mode==='ready'?figure('minosoft'):'');
    $('#position').textContent=(frame+1)+' / 8';
    $('#anchor').textContent=label('blockbench',notes[key()]?.i??frame);
    main.querySelectorAll('[data-frame]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.frame===frame));
    paint();
}
function receipt(){
    const result=results[key()];
    if(!result)return screens.queue();
    return title('Sample decision · '+actors[actor],result.decision,clips[clip]+' · '+label('blockbench',result.i)+' · '+(result.mode==='ready'?'Both renders':'Studio only'))+
        '<div class="box"><div class="note"></div><p>'+({'Pass clip':'This decision applies only to this clip revision. Pack grades and release approval stay separate.','Needs work':'The author gets the pose, source revision and note. Recheck once fresh previews arrive.',Defer:'The question stays open in your queue.'}[result.decision])+
        '</p><div class="row"><a class="btn primary" href="#'+(actor==='wizard'?'assigned':'sample')+'">Next character →</a> <a class="btn" href="#review">Revisit clip</a> '+(result.decision==='Needs work'?'<a class="btn" href="#fix">Follow author handoff</a>':'')+'</div></div>';
}
function fix(){
    const item=Object.entries(results).reverse().find(([,r])=>r.decision==='Needs work');
    const [k,r]=item??['wizard/walk',{i:3,text:'Check staff clearance as the forward foot lands. (Example note)'}];
    const [id,name]=k.split('/');
    return title('Author handoff · '+actors[id],clips[name]+' · Pose '+(r.i+1),'The author opens the retained source, revises it and requests both renders. The reviewer returns to the original note.')+
        `<div class="box"><div class="note"></div><p class="warm">No newer revision is included in this demo. The note remains open.</p><button data-return="${k}" data-index="${r.i}">Inspect original pose</button> <a class="btn" href="#stale">Explore render recovery</a></div>`;
}
function show(){
    stop();
    let page=location.hash.slice(1)||document.body.dataset.start;
    if(['sample','assigned','offline'].includes(page)){
        actor=page==='assigned'?'glass_widow':'wizard';
        mode=page==='offline'?'offline':'ready'; clip='walk'; frame=0;
        history.replaceState(null,'','#review'); page='review';
    }
    if(!Object.hasOwn(screens,page))page='start';
    $('#diagram').classList.toggle('active',page==='map');
    $('#walk').classList.toggle('active',page!=='map');
    main.innerHTML=screens[page]();
    if($('#note')){
        $('#note').value=notes[key()]?.text??'';
        $('#note').onfocus=stop;
        $('#note').oninput=e=>{
            stop();
            if(e.target.value)notes[key()]={text:e.target.value,i:notes[key()]?.i??frame};
            else delete notes[key()];
            pose(frame);
        };
        pose(frame);
    }else paint();
    if($('.note'))$('.note').textContent=page==='fix'?
        Object.values(results).reverse().find(r=>r.decision==='Needs work')?.text??'Check staff clearance as the forward foot lands. (Example note)':results[key()].text;
    lines();
}
main.onclick=e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const d=b.dataset;
    if(d.route||d.node){
        if(d.route){scenario=+d.route;selected=paths[scenario][1].split(' ')[0];}
        else selected=d.node;
        show();
        $(d.route?'[data-route="'+scenario+'"]':'.node[data-node="'+selected+'"]').focus({preventScroll:true});
        if(d.node&&innerWidth<=920) $('.inspect').scrollIntoView();
    }
    if(d.clip){clip=d.clip;show();$('[data-clip="'+clip+'"]').focus();}
    if(d.frame||d.step){stop();pose(d.frame?+d.frame:frame+Number(d.step));}
    if(b.id==='play'){
        if(timer)return stop();
        b.textContent='Pause';
        timer=setInterval(()=>pose(frame+1),(footage('blockbench').length||4)*125);
    }
    if(d.action){
        stop();
        if(d.action==='Needs work'&&!$('#note').value.trim()){
            $('#status').textContent='Add a note so the author can find the issue.';$('#note').focus();return;
        }
        results[key()]={decision:d.action,mode,i:frame,text:'',...notes[key()]};
        location.hash='receipt';
    }
    if(d.return){
        [actor,clip]=d.return.split('/'); frame=+d.index;
        mode=results[key()]?.mode??'ready';location.hash='review';
    }
};
$('#reset').onclick=()=>{reset();location.hash='start';show();};
window.onresize=lines;
window.onhashchange=()=>{show();main.focus({preventScroll:true});scrollTo(0,0);};
reset();
show();
