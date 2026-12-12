// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
function initRegistry(){
    const root=document.querySelector('#registry');
    if(root.childElementCount)return;
    const panel=el('details'),bar=el('div',undefined,'actions'),summary=el('p'),mods=el('div'),status=el('p'),scroll=el('div',undefined,'queue-scroll');
    const scan=el('select'),pack=el('select'),mod=el('select'),search=el('input'),download=el('a','Export JSON');
    const previous=el('button','Previous'),next=el('button','Next'),refresh=el('button','Scan modpacks');
    let offset=0,serial=0,timer;
    const options=(field,items,empty)=>{
        const selected=field.value;
        field.replaceChildren(...(empty?[new Option(empty,'')]:[]),...items.map(([id,label])=>new Option(label,id)));
        field.value=selected;
        if(field.selectedIndex<0)field.selectedIndex=0;
    };
    for(const [field,label] of [[scan,'Snapshot'],[pack,'Modpack'],[mod,'Mod'],[search,'Path or SHA-256']]){
        const wrapper=el('label',label);wrapper.append(field);bar.append(wrapper);
        field.onchange=()=>{if(field===scan||field===pack)mod.value='';offset=0;loadPage();};
    }
    search.oninput=()=>{clearTimeout(timer);timer=setTimeout(search.onchange,250);};
    if(currentPerson.role==='author')bar.append(refresh);
    refresh.onclick=async()=>{
        refresh.disabled=true;status.textContent='Reading configured sources…';
        try{await api('/api/registry/scan',{});scan.value='';offset=0;await loadPage();}
        catch(e){status.textContent=e.message;}finally{refresh.disabled=false;}
    };
    const params=()=>new URLSearchParams({scan:scan.value,pack:pack.value,mod:mod.value,q:search.value.trim(),offset});
    async function loadPage(){
        const token=++serial;
        try{
            const r=await fetch('/api/registry?'+params()),data=await r.json();
            if(token!==serial)return;
            if(!r.ok)throw Error(data.error);
            if(!data.scan){status.textContent='No snapshots yet. An author can scan the configured packs.';return;}
            options(scan,data.scans.map(s=>[s.id,'#'+s.id+' · '+new Date(s.created).toLocaleString()]));
            options(pack,data.packs.map(p=>[p.id,p.id+' ('+p.mods.length+')']),'All modpacks');
            const packs=data.packs.filter(p=>!pack.value||p.id===pack.value);
            const ids=[...new Set(packs.flatMap(p=>p.mods.map(m=>m.id)))].sort();
            options(mod,ids.map(id=>[id,id]),'All mods');
            const issues=packs.reduce((n,p)=>n+p.issues.length,0);
            summary.textContent=packs.length+' packs · '+ids.length+' mod IDs · '+issues+' findings';
            mods.replaceChildren();
            for(const p of packs){
                const group=el('details');
                group.append(el('summary',p.id+' · Minecraft '+p.minecraft+' · Fabric '+p.loader+' · Java '+p.java+' · '+p.issues.length+' findings'));
                for(const bundle of p.bundles||[]){
                    const b=el('details');
                    b.append(el('summary',bundle.name+' '+bundle.version+' · '+bundle.source),el('code',bundle.sha256));
                    for(const f of bundle.files)b.append(el('p',f.path+' · '+f.status));
                    group.append(b);
                }
                if(p.overlaps?.length){
                    const tags=el('details');
                    tags.append(el('summary',p.overlaps.length+' shared tags eligible for merging'));
                    for(const tag of p.overlaps)tags.append(el('div',tag));
                    group.append(tags);
                }
                if(p.nestedCandidates?.length){
                    const groupInfo=el('details');
                    groupInfo.append(el('summary',p.nestedCandidates.length+' libraries with multiple bundled candidates'));
                    for(const row of p.nestedCandidates)groupInfo.append(el('p',row.id+' · '+row.sources.join(', ')));
                    group.append(groupInfo);
                }
                for(const issue of p.issues)group.append(el('p',issue));
                for(const m of p.mods.filter(m=>!mod.value||m.id===mod.value)){
                    const d=el('details'),users=p.mods.filter(x=>x.dependencies.some(dep=>dep.id===m.id));
                    d.append(el('summary',m.id+' '+(m.version||'loose resources')+' · '+m.count+' files · '+m.dependencies.length+' dependencies'),
                        el('code',(m.origin||m.source)+' · '+m.sha256),el('p','Referenced by '+(users.map(x=>x.id).join(', ')||'no direct declarations')));
                    for(const dep of m.dependencies)d.append(el('div',[dep.kind,dep.id,JSON.stringify(dep.range),dep.status].join(' · ')));
                    d.open=!!mod.value;group.append(d);
                }
                group.open=!!pack.value||!!mod.value;mods.append(group);
            }
            const table=el('table'),heading=el('tr');
            for(const label of ['Pack','Mod','Content','Bytes','SHA-256'])heading.append(el('th',label));
            table.append(heading);
            for(const row of data.rows){
                const tr=el('tr');
                for(const value of [row.pack,row.mod,row.target,row.size,row.sha256])tr.append(el('td',String(value)));
                table.append(tr);
            }
            scroll.replaceChildren(table);
            status.textContent=data.total?(offset+1)+'–'+(offset+data.rows.length)+' of '+data.total+' files':'No matching files';
            previous.disabled=!offset;next.disabled=offset+data.rows.length>=data.total;
            download.href='/api/registry.json?'+params();
        }catch(e){if(token===serial)status.textContent=e.message;}
    }
    previous.onclick=()=>{offset=Math.max(0,offset-60);loadPage();};
    next.onclick=()=>{offset+=60;loadPage();};
    panel.append(el('summary','Modpacks, Minecraft and dependencies'),bar,summary,mods,status,previous,next,download,scroll);
    root.append(panel);
    panel.ontoggle=()=>{
        if(panel.open){history.replaceState(null,'','#registry');loadPage();}
        else if(location.hash==='#registry')history.replaceState(null,'',location.pathname);
    };
    panel.open=location.hash==='#registry';
}
