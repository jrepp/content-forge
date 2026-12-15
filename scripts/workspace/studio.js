// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const studioAreas={
    overview:'Overview',motion:'Animator',art:'Asset artist',world:'World builder',quality:'Reviewer',build:'Pack maintainer'
};
const studioURL=(studio='',area='overview',extra={})=>'/'+route({studio,area,...extra});
const assetLink=(pack,label,params={})=>link('/assets'+route({pack,...params}),label);
function studioNavigation(packs,scope,area){
    const tab=(href,name,current)=>`<a class="btn" href="${esc(href)}" ${current?'aria-current="page"':''}>${esc(name)}</a>`;
    $('#studioNav').innerHTML=`<div class="row" role="group" aria-label="Content scope">
        ${tab(studioURL('',area),'All packs',!scope)}
        ${packs.map(p=>tab(studioURL(p.id,area),p.name,p.id===scope)).join('')}</div>
        <div class="row" role="group" aria-label="Design area">${Object.entries(studioAreas).map(([id,name])=>tab(studioURL(scope,id),name,id===area)).join('')}</div>`;
}
function studioIssues(model,data){
    const issues=[...model.issues,...data.issues,...data.items.flatMap(a=>a.issues.map(i=>a.id+' · '+i))];
    return [...new Set(issues)].map(i=>'<p class="warm">'+esc(i)+'</p>').join('');
}
function kindsFor(p,filter=()=>true){
    return Object.entries(p.kinds).filter(([kind])=>filter(kind)).sort(([a],[b])=>a.localeCompare(b))
        .map(([kind,n])=>assetLink(p.id,pretty(kind)+' · '+n,{kind})).join('');
}
function packShelf(model,data,scope){
    const p=model.packs.find(x=>x.id===scope);
    const actors=data.items.map(a=>link('/journey'+route({pack:scope,id:a.id,queue:scope}),pretty(a.id)+' · '+(a.clips.length||'Render'))).join('');
    const bundles=model.bundles.filter(b=>b.members.includes(scope));
    return `<div class="shelf">${p?`<section class="box"><small>${esc(p.kind)} · ${esc(p.namespaces.join(', '))}</small>
        <h2>Asset library</h2>${assetLink(scope,'Browse all assets')}${kindsFor(p)}</section>`:''}
        ${actors?`<section class="box"><h2>Characters</h2>${link(studioURL(scope,'motion'),'Animation studies →')}${actors}</section>`:''}
        ${p?`<section class="box"><h2>Modpacks</h2>${bundles.map(b=>link(studioURL(scope,'build',{bundle:b.id}),pretty(b.id))).join('')||'No memberships'}
        ${p.kinds.structures?link(studioURL(scope,'world'),'World generation →'):''}</section>`:''}</div>`;
}
function previewLinks(p,kind){
    const entries=p.examples.filter(item=>item.kind===kind);
    if(!entries.length)return '';
    return '<div class="examples">'+entries.map(({target,family})=>{
        const params={pack:p.id,target};
        const url='/assets'+route({...params,kind,family});
        const src=(kind==='textures'?'/api/asset-images?':'/api/asset-thumbnail?')+new URLSearchParams(params);
        return `<a href="${esc(url)}"><img loading="lazy" src="${esc(src)}" alt=""><small>${esc(pretty(family))}</small></a>`;
    }).join('')+'</div>';
}
function studioFocus(model,data,area,scope,params){
    const packs=model.packs.filter(p=>!scope||scope===p.id);
    const panel=$('#focus');
    if(area==='motion')return studies(panel,model,data,scope,params);
    const cards=(title,body)=>`<section class="box"><h3>${esc(title)}</h3><div class="row">${body}</div></section>`;
    const queue=(filter,label)=>link('/journey'+route({queue:scope,filter}),label);
    let title,tools='',rows=[];
    if(area==='art'){
        title='Models and materials';
        tools=link('/assets#families','Edit asset families');
        rows=packs.map(p=>cards(p.name,previewLinks(p,'textures')+kindsFor(p,k=>['models','textures','geometries','blockstates','animations'].includes(k))+
            assetLink(p.id,'Ungraded',{grade:'ungraded'})+(data.items.some(a=>a.pack===p.id)?link(studioURL(p.id,'motion'),'Inspect poses'):'')));
    }else if(area==='world'){
        title='Structures and placement';
        for(const p of packs.filter(p=>p.kinds.structures||p.kinds.worldgen)){
            const sites=Object.entries(p.reviewActors).map(([site,actors])=>{
                const actorsHere=data.items.filter(a=>a.pack===p.id&&actors.includes(a.id));
                return `<div class="site"><strong>${esc(pretty(site.split(':').at(-1)))}</strong><div class="row">
                    ${actorsHere.map(a=>link('/journey'+route({pack:p.id,id:a.id,queue:p.id,site}),pretty(a.id))).join('')}</div></div>`;
            }).join('');
            rows.push(cards(p.name,previewLinks(p,'structures')+kindsFor(p,k=>['structures','worldgen','loot_tables','tags'].includes(k))+sites));
        }
    }else if(area==='quality'){
        title='Review and recheck';
        tools=queue('Mine','Assigned to me')+queue('Needs work','Requested changes')+queue('Recheck','Recheck fixes')+queue('Blocked','Missing renders');
        rows=packs.map(p=>cards(p.name,['ungraded','needs-work','reject','pass'].map(grade=>assetLink(p.id,grade,{grade})).join('')+
            (data.items.some(a=>a.pack===p.id)?link(studioURL(p.id,'motion'),'Motion studies'):'')));
    }else if(area==='build'){
        title='Modpack composition';
        tools=link('/assets#registry','Scan installed dependencies')+link('/assets#audit','Audit builds');
        const selected=params.get('bundle'),member=params.get('member');
        const memberships=model.bundles.filter(b=>!scope||b.members.includes(scope));
        const sources=new Set(memberships.flatMap(b=>b.members));
        const shared=[...sources].filter(id=>memberships.filter(b=>b.members.includes(id)).length>1);
        if(selected||member)tools+=link(studioURL(scope,'build'),'Show all memberships');
        if(shared.length)tools+='<div class="row"><small>Shared by multiple builds</small>'+shared.map(id=>
            link(studioURL(scope,'build',{member:id}),id+' · '+memberships.filter(b=>b.members.includes(id)).length)).join('')+'</div>';
        rows=memberships.filter(b=>(!member||b.members.includes(member))&&(!selected||b.id===selected)).map(b=>
            cards(pretty(b.id)+' · Minecraft '+b.minecraft,b.members.map(id=>{
                const p=model.packs.find(x=>x.id===id);
                return p?link(studioURL(id),p.name):`<small>${esc(id)}</small>`;
            }).join('')));
    }else throw Error('Unknown design area');
    panel.innerHTML=`<h2>${title}</h2><div class="row">${tools}</div><div class="shelf">${rows.join('')}</div>`+
        (rows.length?'':link(studioURL('',area),'No matching content here · Browse all packs'))+studioIssues(model,data);
}
function studies(panel,model,data,scope,params){
    const actors=data.items,query=params.get('q')||'';
    panel.innerHTML=`<div class="between"><h2>Animation studies</h2><div class="row">
        <input type="search" id="studySearch" placeholder="Character or motion" aria-label="Find a study">
        ${link('/journey'+route({queue:scope}),'Review queue')}</div></div>
        <div class="row" id="motions"></div><p id="studyCount" role="status"></p><div id="strips"></div>
        <div class="row" id="pages"></div>${studioIssues(model,data)}`;
    const rows=actors.flatMap(a=>a.clips.length?a.clips.map(c=>({...c,pack:a.pack,id:a.id})):[{pack:a.pack,id:a.id,name:'Render previews',views:[]}]);
    const names=new Map();
    for(const r of rows)names.set(pretty(r.name),(names.get(pretty(r.name))||0)+1);
    $('#motions').innerHTML=link(studioURL(scope,'motion'),'All motions')+[...names].sort((a,b)=>b[1]-a[1]).slice(0,8)
        .map(([name,n])=>link(studioURL(scope,'motion',{q:name}),name+' · '+n)).join('');
    const search=$('#studySearch');
    search.value=query;
    function draw(page){
        const q=search.value.trim().toLowerCase().replaceAll('_',' ');
        const matches=rows.filter(r=>[r.id,r.pack,pretty(r.name)].join(' ').replaceAll('_',' ').toLowerCase().includes(q));
        const size=8,start=page*size,visible=matches.slice(start,start+size);
        $('#studyCount').textContent=visible.length?`${start+1}–${start+visible.length} of ${matches.length} studies`:'No matching studies';
        const strips=$('#strips');
        strips.replaceChildren();
        for(const r of visible){
            const entry=document.createElement('article');
            entry.className='box study';
            const target={pack:r.pack,id:r.id,...(r.views.length?{clip:r.name}:{}),queue:scope};
            const open=(extra={})=>'/journey'+route({...target,...extra});
            entry.innerHTML=`<div class="between"><div><small>${esc(data.packs.find(p=>p.id===r.pack)?.name)} · ${esc(r.status||'Blocked')}</small>
                <h3>${esc(pretty(r.id))} / ${esc(pretty(r.name))}</h3></div><div class="row">
                ${link(open(),r.views.length?'Review':'Prepare previews')}
                ${r.keyViews?.length?link(open({track:'keys'}),'Key poses · '+r.keyViews[0].times.length):''}
                ${r.movie?link(imageURL(r,r.movie),'Playback'):''}
                ${!['core',draftPack].includes(r.pack)?assetLink(r.pack,'Model',{kind:'geometries',character:r.id}):''}</div></div>`;
            strips.append(entry);
            for(const v of r.views){
                const line=document.createElement('div');
                line.className='studyLine';
                line.innerHTML=`<small>${engine(v)}</small><div class="poses">${v.times.map((t,i)=>
                    `<a href="${esc(open({pose:i,track:'samples'}))}" aria-label="${engine(v)} · ${esc(time(v,i))}"><canvas width="144" height="144"></canvas></a>`).join('')}</div>`;
                entry.append(line);
                loadImage(imageURL(r,v)).then(img=>line.querySelectorAll('canvas').forEach((c,i)=>crop(c,img,v.backend,i)))
                    .catch(()=>line.textContent=engine(v)+' preview unavailable · Refresh the study');
            }
        }
        const pages=$('#pages');
        pages.replaceChildren();
        for(const [label,to] of [['Previous',page-1],['Next',page+1]])if(to>=0&&to*size<matches.length){
            const b=document.createElement('button');b.textContent=label;b.onclick=()=>{draw(to);panel.scrollIntoView();};pages.append(b);
        }
        if(!matches.length)pages.innerHTML=link(studioURL('','motion'),'Browse all studies');
    }
    search.oninput=()=>{
        history.replaceState(null,'',studioURL(scope,'motion',{q:search.value}));
        draw(0);
    };
    draw(0);
}
