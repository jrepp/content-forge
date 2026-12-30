// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
ContentForge.register('audit',(tool,{currentPerson})=>{
    const {root,request:api}=tool;
    root.replaceChildren();
    const author=currentPerson?.role==='author';
    const panel=el('details'),title=el('summary','Mod inventory and audits'),summary=el('div',undefined,'audit-totals');
    const filters=el('div',undefined,'audit-filters'),actions=el('div',undefined,'actions'),bulk=el('div',undefined,'actions');
    const status=el('p','','message'),scroll=el('div',undefined,'queue-scroll'),detail=el('div',undefined,'audit-detail');
    scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Mod inventory records');
    const table=el('table'),pager=el('div',undefined,'actions');
    const fields={},selected=new Map();
    tool.cleanup(()=>{clearTimeout(timer);serial++;});
    let offset=0,serial=0,timer,report;
    const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
    const input=placeholder=>{const i=el('input');i.placeholder=placeholder;i.setAttribute('aria-label',placeholder);return i;};
    function options(select,first,values) {
        const prior=select.value;
        select.replaceChildren(new Option(first,''));
        for(const v of values)select.add(Array.isArray(v)?new Option(v[1],v[0]):new Option(v,v));
        select.value=prior;if(select.selectedIndex<0)select.selectedIndex=0;
    }
    const captions={scan:'Snapshot',base:'Compare with',pack:'Pack',scope:'Location',kind:'Type',flag:'Audit check',
        change:'Change',collection:'Collection',tag:'Tag',owner:'Owner',status:'Work status',grade:'Grade',producer:'Producer'};
    for(const [key,text] of Object.entries(captions)){
        const select=ContentForge.createPicker('filter'),label=el('label',text);
        label.append(select);filters.append(label);fields[key]=select;
        select.onchange=()=>{if(key==='scan')fields.base.value='';change();};
    }
    options(fields.flag,'Everything',[['issues','Audit findings'],['duplicates','Identical bytes'],['open','Open requests'],
        ['stale','Stale grades'],['ungraded','Ungraded resources'],['generated','Generated'],['unassigned','No owner'],['changed','All differences']]);
    options(fields.change,'All',['added','removed','changed','unchanged']);
    options(fields.grade,'All',['pass','needs-work','reject','ungraded']);
    options(fields.producer,'All',['generated','mod-data','mod-pack']);
    fields.q=input('Find paths, dependencies or notes');
    fields.q.oninput=()=>{clearTimeout(timer);timer=setTimeout(change,220);};
    actions.append(fields.q,button('Reset filters',()=>{for(const [k,f] of Object.entries(fields))if(k!=='scan')f.value='';change();}));
    const jsonLink=el('a','JSON'),csvLink=el('a','CSV');
    actions.append(jsonLink,csvLink);
    if(author){
        const name=input('Snapshot label');
        const scan=button('Scan all mods',async()=>{
            scan.disabled=true;status.textContent='Checking resources, dependencies and JARs…';
            try {
                await api('/api/mod-audit/scan',{label:name.value});
                name.value='';fields.scan.value='';fields.base.value='';change();
            } catch(error){status.textContent=error.message;}
            finally{scan.disabled=false;}
        });
        actions.append(name,scan);
    }
    const op=ContentForge.createPicker('directive'),value=input('Value'),workStatus=ContentForge.createPicker('status'),count=el('small');
    options(op,'Choose bulk action',[['add','Add to collection'],['remove','Remove from collection'],['tag','Add tag'],['untag','Remove tag'],
        ['owner','Assign owner'],['status','Set work status'],['note','Replace note']]);
    op.onchange=()=>{value.hidden=op.value==='status';workStatus.hidden=!value.hidden;};op.onchange();
    function selectionCount(){count.textContent=selected.size+' selected';}
    const selectPage=button('Select page',()=>{for(const r of report.rows)if(r.change!=='removed')selected.set(r.key,r.version);renderRows();});
    const selectAll=button('Select all matches',async()=>{
        const ticket=serial;
        try {
            if(report.total>5000)throw Error('Narrow to 5,000 records or fewer for one edit.');
            const all=await api('/api/mod-audit.json?'+params());
            if(serial!==ticket)return;
            for(const r of all.rows)if(r.change!=='removed')selected.set(r.key,r.version);
            renderRows();
        }catch(error){status.textContent=error.message;}
    });
    const apply=button('Apply to selected',async()=>{
        if(!op.value||!selected.size){status.textContent='Choose records and a bulk action.';return;}
        apply.disabled=true;
        try{
            const patch={[op.value]:op.value==='status'?workStatus.value:value.value.trim()};
            const result=await api('/api/mod-audit/edit',{scan:report.scan,selection:[...selected].map(([key,version])=>({key,version})),patch});
            selected.clear();value.value='';await loadPage();status.textContent='Updated '+result.updated+' records.';
        }catch(error){status.textContent=error.message;}
        finally{apply.disabled=false;}
    });
    bulk.append(selectPage,selectAll,button('Clear selection',()=>{selected.clear();renderRows();}),count,op,value,workStatus,apply);
    function params(){
        const p=new URLSearchParams({offset,limit:80});
        for(const [key,field] of Object.entries(fields))if(field.value)p.set(key,field.value);
        return p;
    }
    function change(){offset=0;selected.clear();detail.replaceChildren();loadPage();}
    function renderRows(){
        const editable=author&&report.scan===report.snapshots[0]?.id;
        bulk.hidden=!editable;selectionCount();
        const header=el('tr');
        for(const col of ['','Pack','Target','Type','Review','Organization','Audit'])header.append(el('th',col));
        table.replaceChildren(header);
        for(const r of report.rows){
            const line=el('tr'),cell=el('td'),target=el('td'),org=r.organization;
            if(editable&&r.change!=='removed'){
                const box=el('input');box.type='checkbox';box.setAttribute('aria-label','Select '+r.target);box.checked=selected.has(r.key);
                box.onchange=()=>{if(box.checked)selected.set(r.key,r.version);else selected.delete(r.key);selectionCount();};
                cell.append(box);
            }
            const inspect=button(r.target,async()=>{
                const ticket=serial;
                const history=await api('/api/mod-audit/history?'+new URLSearchParams({key:r.key,scan:report.scan}));
                if(ticket!==serial)return;
                detail.replaceChildren(el('h3',r.target),button('Close record',()=>detail.replaceChildren()));
                if(r.scope==='resource'&&r.change!=='removed'){
                    const assetRef=`forge:asset/${r.pack}/${r.target}`;
                    const domRow=el('div',undefined,'actions');
                    const selBtn=button(tool.selection.has(assetRef)?'Selected ✓':'+ Select',()=>{
                        tool.selection.toggle(assetRef);
                        selBtn.textContent=tool.selection.has(assetRef)?'Selected ✓':'+ Select';
                    });
                    const graphBtn=button('Journey',()=>globalThis.ContentForgeInteraction?.openInspector(assetRef));
                    domRow.append(graphBtn,selBtn);
                    detail.append(domRow);
                }
                if(r.fingerprint&&r.change!=='removed'){
                    const jump=el('a','Open current asset sheet');
                    jump.href='/assets#'+new URLSearchParams({pack:r.pack,q:r.target});detail.append(jump);
                }
                if(r.characterSheets?.length){
                    const link=el('a','Review current animation sheets');
                    link.href='/#'+new URLSearchParams({pack:r.pack,kind:'geometries',character:r.family});
                    link.target='_blank';link.rel='noopener';
                    detail.append(el('p',r.characterSheets.map(s=>s.backend+' · '+s.clips+' clips and turnaround').join(' / ')),link);
                }
                if(r.previews?.length) {
                    const views=el('div',undefined,'studio-views');
                    for(const frame of r.previews) {
                        const url='/api/studio?'+new URLSearchParams({pack:r.pack,target:r.target,
                            fingerprint:r.fingerprint,view:frame.view,archive:'1'});
                        const label=frame.view+' · '+short(frame.sha);
                        const link=el('a');link.target='_blank';link.href=url;
                        const media=tool.ui.mediaFrame({src:url,alt:label,variant:'studio',fallbackLabel:'Archived view unavailable'});
                        link.append(media.frame,el('span',label));views.append(link);
                    }
                    detail.append(views);
                }
                if(history.usedBy.length)detail.append(el('h3','Used by '+history.usedBy.length+' resources'),el('pre',history.usedBy.join('\n')));
                detail.append(el('pre',JSON.stringify({...r,organizationHistory:history.edits},null,2)));
                detail.scrollIntoView({block:'nearest'});
            });
            target.append(inspect);
            const findings=el('td',[...r.issues,r.change!=='current'?r.change:'',r.sameBytes?'Same bytes × '+r.sameBytes:''].filter(Boolean).join(' · ')||'—');
            if(r.issues.length)findings.className='state';
            line.append(cell,el('td',r.pack),target,el('td',r.scope+' · '+r.kind),
                el('td',r.stale?'Stale':r.grade||r.requestStatus||'—'),
                el('td',[org.owner,org.status,...org.collections||[],...org.tags||[]].filter(Boolean).join(' · ')||'—'),findings);
            table.append(line);
        }
    }
    async function loadPage(){
        const ticket=++serial;
        try{
            const data=await api('/api/mod-audit?'+new URLSearchParams(params()));
            if(ticket!==serial)return;
            report=data;
            if(!data.snapshots.length){status.textContent='An author can run the first scan here.';bulk.hidden=true;return;}
            const option=r=>[String(r.id),'#'+r.id+' '+(r.label||r.at.slice(0,16))];
            options(fields.scan,'Latest',data.snapshots.map(option));fields.scan.value=String(data.scan);
            options(fields.base,'No comparison',data.snapshots.filter(s=>s.id<data.scan).map(option));
            for(const [key,facet] of Object.entries({pack:'pack',kind:'kind',scope:'scope',collection:'collections',tag:'tags',owner:'owners',status:'status'}))
                options(fields[key],'All',data.facets[facet]);
            options(workStatus,'Choose status',data.facets.status);
            const selectedScan=data.snapshots.find(s=>s.id===data.scan);
            status.textContent=selectedScan.at.slice(0,19)+' UTC · '+selectedScan.author+' · '+short(selectedScan.digest);
            summary.replaceChildren(...Object.entries(data.summary).map(([name,n])=>el('strong',n.toLocaleString()+' '+name)));
            jsonLink.href='/api/mod-audit.json?'+params();csvLink.href='/api/mod-audit.csv?'+params();
            renderRows();scroll.scrollTop=0;
            pager.replaceChildren();
            if(offset)pager.append(button('Previous',()=>{offset-=80;loadPage();}));
            pager.append(el('span',data.total?(offset+1)+'–'+(offset+data.rows.length)+' of '+data.total:'No matching records'));
            if(offset+80<data.total)pager.append(button('Next',()=>{offset+=80;loadPage();}));
        }catch(error){status.textContent=error.message;}
    }
    scroll.append(table);
    panel.append(title,el('p','Compare recorded inventories across all mod packs. Collections and assignments stay current across snapshots. Grades and release approval are separate.'),
        actions,summary,filters,bulk,status,scroll,pager,detail);
    root.append(panel);
    panel.ontoggle=()=>{
        if(panel.open) {
            history.replaceState(null,'','#audit');
            if(!report)loadPage();
        } else if(location.hash==='#audit')history.replaceState(null,'',location.pathname);
    };
    tool.on('sse:audit:updated',()=>{if(panel.open||report)void loadPage();});
    panel.open=location.hash==='#audit';
});
