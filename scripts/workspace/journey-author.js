// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const draftPack='@draft';
ContentForge.register('import',(api,{params,person})=>{
    const {root:main,find:$,request}=api;
    if(person.role!=='author'){
        main.innerHTML=title('Review access','Ask an author to import the source','You can review prepared drafts from the queue.')+link('#queue','Review queue');
        return;
    }
    const origin=params.get('original')?{pack:params.get('original'),id:params.get('actor'),source:params.get('source')}:null;
    const initial=params.get('draft')||'';
    main.innerHTML=title('Studio · Workspace drafts','Import an animated character','Choose a trusted Bedrock or Free .bbmodel with embedded PNG textures. Inspect it before saving. Drafts keep their own history and never overwrite pack files.')+
        (origin?'<p>Linked character · '+esc(origin.pack+' / '+origin.id)+'</p>':'')+
        `<form class="box" id="importer"><div class="row">
        <label>Draft ID <input name="actor" value="${esc(initial)}" required maxlength="64" pattern="[a-z][a-z0-9_]*" placeholder="wizard_study"></label>
        <label>Front <select data-domain="actor" name="front"><option value="0">0°</option><option value="180">180°</option></select></label></div>
        <div class="row"><input type="file" name="file" required aria-label="Blockbench project" accept=".bbmodel"><button class="primary">Inspect file</button></div>
        <div id="inspection"></div><p role="status"></p></form><div class="row">${link('#packs','Packs')}${link('/assets#registry','Scan installed mods')}</div>`;
    const form=$('#importer'),fields=form.elements,result=$('#inspection'),message=$('form p');
    fields.front.value=params.get('front')==='180'?'180':'0';
    let change=0;
    form.oninput=()=>{change++;result.replaceChildren();message.textContent='';};
    form.onsubmit=async e=>{
        e.preventDefault();
        const current=++change;
        const file=fields.file.files[0];
        result.replaceChildren();
        try{
            if(file.size>8*1024*1024||!file.name.toLowerCase().endsWith('.bbmodel'))throw Error('Use a .bbmodel up to 8 MiB.');
            const encoded=await new Promise((resolve,reject)=>{
                const reader=new FileReader();
                reader.onload=()=>resolve(reader.result.split(',')[1]);
                reader.onerror=()=>reject(reader.error);
                reader.readAsDataURL(file);
            });
            if(change!==current)return;
            const input={id:fields.actor.value,front:Number(fields.front.value),encoded,origin};
            const info=await request('/api/character-drafts',input);
            if(change!==current||!form.isConnected)return;
            result.innerHTML=`<hr><h2>${esc(info.id)} · ${info.codec}</h2><p>${info.textures} textures · ${info.clips.length} clips · ${info.hash.slice(0,12)}</p>
            <p>${info.clips.map(esc).join(' · ')}</p><button type="button" class="primary">${info.expected?'Save revision after #'+info.expected:'Create draft'}</button>`;
            message.textContent='';
            const save=result.querySelector('button');
            save.onclick=async()=>{
                save.disabled=true;
                try{
                    await request('/api/character-drafts',{...input,commit:info.hash,expected:info.expected});
                    if(form.isConnected&&current===change)location.hash=route({pack:draftPack,id:info.id});
                }catch(error){message.textContent=error.message;save.disabled=false;}
            };
        }catch(error){message.textContent=error.message;}
    };
});
function draftLinks(data){
    const {pack,id,front,source,revisions,origin}=data;
    const original=pack===draftPack?origin:{pack,id,source};
    const params={import:'',draft:pack===draftPack?id:(id+'_study').slice(0,64),front,
        ...(original?{original:original.pack,actor:original.id,source:original.source}:{})};
    return link(route(params),pack===draftPack?'Import revision':'Import linked draft')+
        (origin?link(route({pack:origin.pack,id:origin.id}),'View original'):'')+
        (revisions?'<details><summary>Draft history · '+revisions.length+'</summary>'+
        revisions.map(r=>link('/api/character-source?'+new URLSearchParams({pack,id,source:r.hash,revision:r.revision}),'#'+r.revision+' · '+r.author+' · '+r.hash.slice(0,8))).join(' ')+'</details>':'');
}
function assignmentPanel(data,c,getIndex,getTrack){
    const a=c.assignment;
    const panel=document.createElement('section');
    $('#history').before(panel);
    if(a){
        const question=document.createElement('p');
        question.className='banner note';
        question.textContent='Assigned to '+a.reviewer+' · pose '+(a.index+1)+(a.fingerprint!==c.fingerprint?' · evidence changed':'')+'\n'+a.question;
        $('aside h2').after(question);
    }
    if(person.role!=='author')return;
    panel.innerHTML=`<details><summary>${a?'Edit assignment':'Assign this pose'}</summary><form class="box">
        <label>Workspace member <select data-domain="actor" required><option value="">Select a member</option></select></label>
        <label>Question<textarea required maxlength="1000"></textarea></label>
        <button>Assign selected pose</button> ${a?'<button type="button">Clear assignment</button>':''}<p role="status"></p></form></details>`;
    const form=panel.querySelector('form'),members=form.querySelector('select'),question=form.querySelector('textarea'),message=form.querySelector('p');
    question.value=a?.question??'';
    panel.querySelector('details').ontoggle=async e=>{
        if(!e.target.open||members.options.length>1)return;
        try{
            const people=await request('/api/clip-assignment');
            for(const p of people)members.add(new Option(p.name+' · '+p.role+' · '+p.id.slice(0,8),p.id));
            members.value=a?.assignee??'';
        }catch(error){message.textContent=error.message;}
    };
    async function save(assignee){
        try{
            await request('/api/clip-assignment',{pack:data.pack,id:data.id,name:c.name,index:getIndex(),track:getTrack(),
                question:question.value,assignee,head:c.head,previous:a?.event??null,fingerprint:c.fingerprint});
            if(form.isConnected)show();
        }catch(error){message.textContent=error.message;}
    }
    form.onsubmit=e=>{e.preventDefault();save(members.value);};
    if(a)form.querySelector('[type=button]').onclick=()=>save(null);
}
