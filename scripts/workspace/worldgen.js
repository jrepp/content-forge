// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Loaded before app.js. All workspace identity and pack state comes from the active sheet.
ContentForge.register('worldgen',(tool,{detail,refresh})=>{
    const {root:host,request:api,ui}=tool;
    const workspaceGet=(path,params)=>api(path+'?'+new URLSearchParams(params));
    host.className='generation';
    tool.on('pack:changed',({pack,open})=>load(pack,null,open));
    let pack,sequence=0,selection=0,updateGrade=()=>{};
    function field(label,value,type='text') {
        const wrapper=el('label',label),input=el('input');
        input.type=type;
        if(type==='checkbox')input.checked=value;
        else input.value=value;
        wrapper.append(input);
        return {wrapper,input};
    }
    function button(label,action) {
        const b=el('button',label);b.type='button';b.onclick=action;return b;
    }
    function characterPreview(owner,id,isCurrent) {
        const backends={blockbench:'Blockbench',minosoft:'Minosoft'};
        const panel=el('section',undefined,'character-preview');
        const heading=el('h3','Character previews');
        const controls=el('div',undefined,'character-preview-controls');
        const backendLabel=el('label','Renderer'),backend=ContentForge.createPicker('runtime');
        const sheetLabel=el('label','Preview'),sheet=ContentForge.createPicker('world-scene');
        const status=el('p','Loading character previews…','character-preview-status');
        const issues=el('ul',undefined,'character-preview-issues');
        const proof=el('figure',undefined,'character-preview-proof');
        const image=el('img');
        const mediaBox=el('div',undefined,'cf-media-frame cf-media-sheet');
        mediaBox.append(image);
        const mediaCtrl=ui.wireAssetMedia(mediaBox,image,{
            fallbackLabel:'The preview image could not be loaded.',
            keepMediaOnError:true,
            onError:()=>{if(isCurrent())showStatus('The preview image could not be loaded.',true);}
        });
        const caption=el('figcaption'),summary=el('div');
        const title=el('strong'),source=el('code'),full=el('a','Open full resolution');
        const duration=new Intl.NumberFormat(undefined,{maximumFractionDigits:3});
        let data={sheets:[],job:null,issues:[]},loaded=false,starting=false,selectedBackend=false,selectedClip=null;
        const option=(value,label)=>{
            const item=el('option',label);
            item.value=value;
            return item;
        };
        full.target='_blank';full.rel='noopener';
        status.setAttribute('role','status');
        image.decoding='async';
        backend.append(...Object.entries(backends).map(([key,label])=>option(key,label)));
        backendLabel.append(backend);sheetLabel.append(sheet);
        const compare=el('a','Review motion ↗');
        compare.target='_blank';compare.rel='noopener';
        controls.append(backendLabel,sheetLabel,compare);
        summary.append(title,source);caption.append(summary,full);proof.append(caption,mediaBox);
        panel.append(heading,controls,status,proof,issues);
        proof.hidden=true;issues.hidden=true;sheet.disabled=true;

        const render=button('Render preview',async()=>{
            const choice=backend.value;
            starting=true;
            draw();
            try {
                await api('/api/character-sheets',{pack:owner,id,backend:choice});
                starting=false;
                await load();
            } catch(error) {
                if(isCurrent())showStatus(error.message,true);
            } finally {
                starting=false;
                if(isCurrent())drawControls();
            }
        });
        if(currentPerson?.role==='author')controls.append(render);

        function showStatus(message,failed=false) {
            if(status.textContent!==message)status.textContent=message;
            status.hidden=!message;
            status.classList.toggle('error',failed);
        }
        function drawControls() {
            const busy=starting||data.job?.state==='running';
            render.textContent=busy?'Rendering…':'Render '+backends[backend.value]+' preview';
            render.disabled=!loaded||busy;
        }
        function drawSheet() {
            const available=data.sheets.find(item=>item.backend===backend.value);
            const choices=(available?.clips??[]).map(clip=>({
                ...clip,label:clip.name+(Number.isFinite(clip.length)?' · '+duration.format(clip.length)+' s':''),
            }));
            if(available?.turnaround)choices.unshift({...available.turnaround,name:null,label:'Turnaround'});
            const index=Math.max(0,choices.findIndex(choice=>choice.name===selectedClip));
            const options=choices.map((choice,i)=>option(String(i),choice.label));
            if(!options.length)options.push(option('','No previews available'));
            sheet.replaceChildren(...options);
            sheet.selectedIndex=index;
            sheet.disabled=!choices.length;
            const current=choices[index];
            compare.href='/journey#'+new URLSearchParams({pack:owner,id,clip:current?.name??'@turn'});
            proof.hidden=!current;
            if(current) {
                const url='/api/character-sheet.png?'+new URLSearchParams({
                    pack:owner,id,backend:backend.value,sheet:current.sheet,sha256:current.sha256,
                });
                if(image.getAttribute('src')!==url){
                    mediaCtrl.markLoading();
                    image.src=url;
                }
                full.href=url;
                image.alt=backends[backend.value]+' preview · '+current.label;
                title.textContent=current.label;
                source.textContent=(available.backend==='minosoft'?'Native skeletal shader · static atlas · ':'Blockbench studio · ')+available.sourceSha256;
            }
            sheet.onchange=()=>{
                selectedClip=choices[sheet.selectedIndex]?.name??null;
                drawSheet();
            };
        }
        function draw() {
            drawControls();drawSheet();
            issues.replaceChildren(...data.issues.map(issue=>el('li',issue)));
            issues.hidden=!data.issues.length;
            const job=data.job;
            if(starting||job?.state==='running') {
                showStatus('Rendering character preview in '+backends[job?.backend??backend.value]+'…');
            } else if(job?.state==='failed') {
                showStatus((backends[job.backend]??'Character')+' render failed'+(job.error?' · '+job.error:''),true);
            } else {
                const available=data.sheets.some(item=>item.backend===backend.value);
                showStatus(available?'':'No '+backends[backend.value]+' preview has been rendered.');
            }
        }
        async function load() {
            if(!isCurrent())return;
            try {
                data=await workspaceGet('/api/character-sheets',{pack:owner,id});
                if(!isCurrent())return;
                loaded=true;
                if(!selectedBackend&&data.sheets.length) {
                    backend.value=data.sheets.some(item=>item.backend==='blockbench')?'blockbench':data.sheets[0].backend;
                }
                draw();
                if(data.job?.state==='running')setTimeout(load,1500);
            } catch(error) {
                if(isCurrent())showStatus(error.message,true);
            }
        }
        backend.onchange=()=>{selectedBackend=true;draw();};
        drawControls();
        void load();
        return panel;
    }
    async function review(target) {
        const ticket=++selection, owner=pack;
        detail.setAttribute('aria-busy','true');
        detail.replaceChildren(el('p','Loading evidence…'),...ui.skeletonCards(2,{lines:3,withMedia:true}));
        try {
            const r=await workspaceGet('/api/asset-review',{pack:owner,target});
            if(ticket!==selection)return;
            detail.removeAttribute('aria-busy');
            const {asset,grading,previews,fingerprint}=r;
            const title=el('div',undefined,'actions');
            title.append(el('h3',target),button('Close',()=>{selection++;detail.replaceChildren();}));
            if(target.endsWith('.png'))title.append(paintLink(tool,owner,target));
            const stackLink=el('a','Trace in Multi-mod author →');
            stackLink.href='/#'+new URLSearchParams({studio:owner,area:'stack',sub:'deps',pkg:owner});
            const taskJump=el('a','Queue agent task ↗');
            taskJump.href='/#'+new URLSearchParams({
                studio:owner,area:'stack',sub:'directives',compose:'1',
                dpack:owner,dscope:asset.kind==='worldgen'?'worldgen':'asset',dtarget:target,
                drole:asset.kind==='worldgen'?'worldgen':'generation',
                dfinding:asset.kind==='worldgen'?'worldgen-balance':'visual-defect'
            });
            title.append(taskJump,stackLink);
            const left=el('div'),right=el('div'),layout=el('div',undefined,'review-layout');
            const images=el('div',undefined,'studio-views');
            for(const frame of previews) {
                if(frame.error){left.append(el('p',frame.error,'state'));continue;}
                const url='/api/studio?'+new URLSearchParams({pack:owner,target,view:frame.view,fingerprint});
                const link=el('a');link.href=url;link.target='_blank';
                const media=ui.mediaFrame({src:url,alt:asset.name+' · '+frame.view,variant:'studio',fallbackLabel:'Studio preview unavailable'});
                link.append(media.frame,el('span',frame.view+' · '+short(frame.sha256)));images.append(link);
            }
            if(images.children.length) {
                left.prepend(images);
                left.append(el('p','Studio geometry uses simplified materials for vanilla landscape blocks. Check entities, particles, lighting and terrain in game.'));
            } else if(r.dependencies.some(d=>d.target.endsWith('.png'))) {
                const media=ui.mediaFrame({
                    src:'/api/asset-thumbnail?'+new URLSearchParams({pack:owner,target}),
                    alt:'Source texture',
                    variant:'studio',
                    imgClassName:'source-proof',
                    fallbackLabel:'Source texture unavailable'
                });
                left.append(media.frame,el('p','Source texture'));
            }
            if(r.previous.length) {
                const compare=el('details'),options=ContentForge.createPicker('world-scene'),pair=el('div',undefined,'studio-views');
                compare.append(el('summary','Compare with an earlier preview'),options,pair);
                options.setAttribute('aria-label','Previous studio preview');
                for(const frame of r.previous)options.append(el('option',frame.created.slice(0,19)+' UTC · '+frame.view+' · '+short(frame.fingerprint)));
                const show=()=>{
                    const f=r.previous[options.selectedIndex];
                    pair.replaceChildren();
                    for(const old of [true,false]) {
                        const a=el('a'),label=old?'Earlier preview':'Current preview';
                        const url='/api/studio?'+new URLSearchParams({pack:owner,target,view:f.view,
                            fingerprint:old?f.fingerprint:fingerprint,archive:old?'1':'0'});
                        a.target='_blank';a.href=url;
                        const media=ui.mediaFrame({src:url,alt:label,variant:'studio',fallbackLabel:label+' unavailable'});
                        a.append(media.frame,el('span',label));pair.append(a);
                    }
                };
                compare.ontoggle=()=>{if(compare.open)show();};options.onchange=show;left.append(compare);
            }
            if(asset.generator)left.append(el('code',asset.generator.file+' · '+(asset.generator.sha256?.slice(0,12)||'missing')));
            if(asset.metrics?.size)left.append(el('p',asset.metrics.size.join(' × ')+' · '+asset.metrics.blocks+' blocks · '+asset.metrics.entities+' entities'));
            left.append(el('p',asset.tags.join(' · ')),el('code','Evidence '+short(fingerprint)));
            for(const issue of r.issues)left.append(el('p',issue,'error'));
            right.append(el('h3',grading?(grading.stale?'Stale grade · ':'Current grade · ')+grading.grade:'Ungraded'));
            if(currentPerson) {
                const grade=ContentForge.createPicker('status'),label=el('label','Catalog grade');
                for(const [value,text] of [['','Select a grade'],['pass','Pass'],['needs-work','Needs work'],['reject','Reject']]) {
                    const option=el('option',text);option.value=value;grade.append(option);
                }
                label.append(grade);
                const classification=field('Classification',grading?.classification||'');
                const tags=field('Tags, separated by commas',grading?.tags.join(', ')||'');
                const note=el('textarea'),notes=el('label','Review notes');note.value=grading?.note||'';notes.append(note);
                const status=el('p','','message');
                const save=button('Record grade',async()=>{
                    if(!grade.value){status.textContent='Select a grade first.';return;}
                    save.disabled=true;
                    try {
                        const saved=await api('/api/asset-grade',{pack:owner,target,fingerprint,version:grading?.version||0,
                            grade:grade.value,classification:classification.input.value,note:note.value,
                            tags:tags.input.value.split(',').map(t=>t.trim()).filter(Boolean)});
                        if(pack!==owner)return;
                        updateGrade(saved);refresh();
                        if(ticket===selection)await review(target);
                    }catch(error){status.textContent=error.message;save.disabled=false;}
                });
                save.disabled=!!r.issues.length;
                right.append(label,classification.wrapper,tags.wrapper,notes,save,status,el('small','Grades apply to these inputs. Release approval is separate.'));
            }
            for(const record of r.history)right.append(el('p',record.grade+' · '+record.by+' · '+record.at.slice(0,10)+' '+record.note));
            const meta=el('details');meta.append(el('summary','Properties, sources and '+r.dependencies.length+' dependencies'),
                el('pre',JSON.stringify({properties:asset.properties,metrics:asset.metrics,budget:asset.budget,source:asset.authoring,
                    generator:asset.generator,previews,dependencies:r.dependencies,history:r.history},null,2)));
            const character=asset.character&&/^[a-z0-9_][a-z0-9_.-]*$/.test(asset.family??'')
                ?[characterPreview(owner,asset.family,()=>ticket===selection)]:[];
            layout.append(left,right);detail.replaceChildren(title,...character,layout,meta);
            detail.scrollIntoView({block:'start',behavior:'smooth'});
        } catch(error){
            if(ticket===selection){
                detail.removeAttribute('aria-busy');
                detail.replaceChildren(ui.loadState({state:'error',title:'Could not load asset evidence',detail:error.message,onRetry:()=>review(target)}));
            }
        }
    }

    function candidateMap(items) {
        const form=el('div'),inputs=el('div',undefined,'world-fields');
        const seed=field('World seed','771'),x=field('Center chunk X',0,'number'),z=field('Center chunk Z',0,'number');
        inputs.append(seed.wrapper,x.wrapper,z.wrapper);
        const layout=el('div',undefined,'candidate-map'),canvas=el('canvas'),legend=el('div'),hover=el('p');
        canvas.width=canvas.height=582;
        canvas.setAttribute('aria-label','Candidate chunks with north at the top');
        layout.append(canvas,legend);layout.hidden=true;
        const render=button('Preview saved rules',async()=>{
            render.disabled=true;layout.hidden=true;hover.textContent='';
            try {
                const ids=items.filter(t=>t.select.checked).map(t=>t.r.id);
                const result=await api('/api/placements/map',{seed:seed.input.value.trim(),x:x.input.valueAsNumber,z:z.input.valueAsNumber,ids});
                const ctx=canvas.getContext('2d'),r=result.radius;
                ctx.fillStyle='#141d24';ctx.fillRect(0,0,582,582);
                ctx.fillStyle='#2c3e48';
                for(let n=3;n<582;n+=48){ctx.fillRect(n,0,1,582);ctx.fillRect(0,n,582,1);}
                const colors=ids.map((_,i)=>'hsl('+((i*137+35)%360)+' 72% 70%)');
                legend.replaceChildren();
                ids.forEach((id,i)=>{
                    const points=result.points.filter(p=>p.id===id);
                    const line=el('p',id+' · '+points.length);
                    const mark=el('canvas');mark.width=mark.height=12;
                    const pen=mark.getContext('2d');pen.fillStyle=colors[i];pen.fillRect(0,0,12,12);
                    line.prepend(mark);legend.append(line);
                    ctx.fillStyle=colors[i];
                    for(const {cx,cz} of points)ctx.fillRect((cx-result.x+r)*6,(cz-result.z+r)*6,6,6);
                });
                canvas.onpointermove=e=>{
                    const rect=canvas.getBoundingClientRect();
                    const cx=Math.floor((e.clientX-rect.left)*97/rect.width)-r+result.x;
                    const cz=Math.floor((e.clientY-rect.top)*97/rect.height)-r+result.z;
                    const hits=result.points.filter(p=>p.cx===cx&&p.cz===cz).map(p=>p.id);
                    hover.textContent='Chunk '+cx+', '+cz+' · Block '+cx*16+', '+cz*16+' · '+hits.join(', ');
                };
                layout.hidden=false;
            }catch(error){hover.textContent=error.message;}finally{render.disabled=false;}
        });
        form.append(inputs,render,el('p','97 × 97 chunks, north up. Marks show possible starts before biome, terrain and exclusion filters. Hover to read coordinates.'),layout,hover);
        form.oninput=()=>{layout.hidden=true;hover.textContent='';};
        for(const {select} of items)select.onchange=form.oninput;
        return form;
    }
    function placementBoard(owner,apply,dirty) {
        const panel=el('details'),body=el('div'),status=el('p');
        panel.append(el('summary','Compare kits and export placement rules'),body,status);
        let ticket=0;
        async function refreshBoard(){
            const current=++ticket;
            body.replaceChildren();status.textContent='Reading saved rules…';
            try {
                const {rows,errors}=await workspaceGet('/api/placements',{});
                if(current!==ticket)return;
                status.textContent=errors.map(e=>e.target+' · '+e.error).join(' ');
                body.append(el('p','Select the sites to override. Other sites keep their existing rules. Density counts candidate chunks per 1,000 chunks before biome, terrain and exclusion checks.'));
                const items=[];
                const author=currentPerson?.role==='author';
                for(const r of rows){
                    const v=r.values,card=el('div',undefined,'placement-row');
                    const select=field(r.id+' · r'+r.revision,r.pack===owner,'checkbox');
                    select.input.disabled=r.stale||!r.eligible;
                    if(select.input.disabled)select.input.checked=false;
                    card.append(select.wrapper,el('small',(r.stale?'Stale draft · ':'')+
                        r.eligible+' eligible · '+r.span+' blocks across · '+v.spacing+' / '+v.separation+' chunks · salt '+v.salt+
                        ' · '+(1000/v.spacing**2).toFixed(2)+' candidates · '+v.biomes.join(', ')+
                        ' · Y '+v.min+'…'+v.max+' '+(r.relative||'absolute')));
                    const avoid=ContentForge.createPicker('world-biome'),radius=field('Radius in chunks',r.exclusion?.chunk_count||4,'number');
                    if(author){
                        const actions=el('div',undefined,'actions');
                        if(!r.stale)actions.append(button('Copy spacing and separation',()=>{
                            apply({spacing:v.spacing,separation:v.separation});
                            status.textContent='Copied to the current form. Save a revision to include the change.';
                        }));
                        avoid.setAttribute('aria-label','Keep '+r.id+' away from');
                        const base=el('option',r.exclusion?'Keep existing exclusion · '+r.exclusion.other_set+' · '+r.exclusion.chunk_count+' chunks':'No exclusion');
                        base.value='';avoid.append(base);
                        for(const other of rows)if(other.id!==r.id)avoid.append(el('option',other.id));
                        radius.input.min=1;radius.input.max=16;radius.input.disabled=true;
                        avoid.onchange=()=>{radius.input.disabled=!avoid.value;};
                        actions.append(el('span','Avoid'),avoid,radius.wrapper);card.append(actions);
                    }else if(r.exclusion)card.append(el('small','Avoid '+r.exclusion.other_set+' within '+r.exclusion.chunk_count+' chunks'));
                    items.push({r,select:select.input,avoid,radius:radius.input});
                    body.append(card);
                }
                body.prepend(candidateMap(items));
                const download=button('Export selected sites',async()=>{
                    download.disabled=true;
                    try {
                        if(dirty())throw Error('Save the current form or restore the saved values first.');
                        const selection=items.filter(x=>x.select.checked).map(({r,avoid,radius})=>{
                            const {pack,target,revision,fingerprint,grades}=r;
                            return {pack,target,revision,fingerprint,grades,avoid:avoid.value,radius:radius.valueAsNumber};
                        });
                        const response=await fetch('/api/placements.zip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(selection)});
                        if(!response.ok)throw Error((await response.json()).error);
                        const a=el('a');a.href=URL.createObjectURL(await response.blob());a.download='forge-placement.zip';a.click();
                        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
                        status.textContent='Exported '+selection.length+' sites. Install the selected mods with this datapack.';
                    } catch(error){status.textContent=error.message;} finally {download.disabled=false;}
                });
                body.append(el('p','Avoid rules apply only to this download. Select both sites. Minecraft checks for nearby candidate chunks of the other set in one direction. A rule cannot depend on itself.'),download,button('Reload saved rules',refreshBoard));
            } catch(error){status.textContent=error.message;}
        }
        panel.ontoggle=()=>{if(panel.open&&!ticket)refreshBoard();};
        return panel;
    }
    function mount(s,open) {
        const owner=pack;
        const panel=el('details'),heading=el('summary','World generation · '+s.templates.length+' templates · revision '+s.revision);
        const actors=el('a','Review pack characters in a new tab ↗');
        actors.target='_blank';actors.rel='noopener';actors.href='/journey#queue='+encodeURIComponent(owner);
        panel.open=open;panel.append(heading,actors);
        const selector=ContentForge.createPicker('world-scene');selector.setAttribute('aria-label','Structure set');
        for(const path of s.sets)selector.append(el('option',path));
        selector.value=s.target;selector.onchange=()=>load(owner,selector.value,true);
        const message=el('p','','message');
        if(s.stale)message.textContent='Source changed. Showing current pack defaults. Save a new revision before exporting.';
        panel.append(selector,message,el('p','Spacing and separation use chunks. Heights are '+(s.relative?'offsets from '+s.relative:'absolute Y levels')+'. A weight of zero removes a template.'));
        const fields=el('div',undefined,'world-fields'),controls={};
        for(const [key,text] of Object.entries({spacing:'Spacing',separation:'Separation',salt:'Placement salt',min:'Minimum height',max:'Maximum height',biomes:'Biome IDs or one #tag'})) {
            const {input,wrapper}=field(text,s.values[key],key==='biomes'?'text':'number');
            controls[key]=input;fields.append(wrapper);
        }
        const gate=field('Only current passing templates',s.values.passedOnly,'checkbox');
        const cards=el('div',undefined,'asset-grid pool-cards');
        const rows=s.templates.map((t,i)=>{
            const card=el('div',undefined,'pool-card');
            const media=ui.mediaFrame({
                src:'/api/asset-thumbnail?'+new URLSearchParams({target:t.path,pack:owner}),
                alt:t.id,
                variant:'tile',
                fallbackLabel:'No preview'
            });
            const choice=button(t.id.split(':')[1],()=>review(t.path));choice.prepend(media.frame);
            const weight=field('Weight',s.values.weights[i],'number'),info=el('small');
            weight.input.min='0';weight.input.max='150';
            card.append(choice,info,weight.wrapper);cards.append(card);
            if(t.reviewActors?.length){
                const links=el('details');
                links.append(el('summary','Related characters · '+t.reviewActors.length));
                for(const id of t.reviewActors){
                    const link=el('a',id.replaceAll('_',' ')+' ↗');
                    link.target='_blank';link.rel='noopener';
                    link.href='/journey#'+new URLSearchParams({pack:owner,id,site:t.id});
                    links.append(link,el('br'));
                }
                card.append(links);
            }
            return {weight:weight.input,info,t};
        });
        const actions=el('div',undefined,'actions');
        const values=()=>({...Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,k==='biomes'?c.value.split(',').map(v=>v.trim()):c.valueAsNumber])),
            passedOnly:gate.input.checked,weights:rows.map(row=>row.weight.valueAsNumber)});
        const download=el('a','Download datapack');
        download.href='/api/worldgen.zip?'+new URLSearchParams({pack:owner,target:s.target,revision:s.revision,fingerprint:s.fingerprint});
        const notice=el('p');
        function calculate(){
            const v=values(),dirty=JSON.stringify(v)!==JSON.stringify(s.values);
            const weights=rows.map(({t},i)=>v.passedOnly&&(t.grade!=='pass'||t.stale)?0:Math.max(0,v.weights[i]||0));
            const total=weights.reduce((a,b)=>a+b,0);
            rows.forEach(({info,t},i)=>{
                const why=!v.weights[i]?'zero weight':t.stale?'stale grade':'passing grade required';
                info.textContent=(t.stale?'stale · ':'')+t.grade+' · '+(weights[i]?
                    weights[i]+' of '+total+' · '+(100*weights[i]/total).toFixed(1)+'%':'excluded · '+why);
            });
            download.hidden=dirty||s.stale||!total;
            notice.textContent=(!total?'No eligible templates. ':dirty?'Save changes to export. ':'')+
                'Percentages show relative pool weights. The ZIP applies to new terrain with this mod installed.';
        }
        updateGrade=({asset,grading})=>{
            for(const row of rows)if(row.t.path===asset.target){row.t.grade=grading.grade;row.t.stale=grading.stale;}
            calculate();
        };
        const apply=v=>{
            for(const [k,c] of Object.entries(controls))c.value=v[k];
            gate.input.checked=v.passedOnly;rows.forEach((row,i)=>row.weight.value=v.weights[i]);calculate();
        };
        panel.oninput=calculate;
        if(currentPerson?.role==='author') {
            const save=button('Save revision',async()=>{
                save.disabled=true;
                try {
                    const data=await api('/api/worldgen',{pack:owner,target:s.target,values:values(),revision:s.revision,fingerprint:s.fingerprint});
                    if(host.contains(panel))mount(data,true);
                }catch(error){message.textContent=error.message;save.disabled=false;}
            });
            actions.append(save,button('Pack defaults',()=>apply(s.defaults)));
            const history=ContentForge.createPicker('job');history.setAttribute('aria-label','Load saved settings');
            history.append(el('option','Load a revision…'));
            for(const r of s.history.filter(row=>row.fingerprint===s.fingerprint)){
                const option=el('option','Revision '+r.revision+' · '+r.by+' · '+r.at.slice(0,10));
                option.value=String(r.revision);history.append(option);
            }
            history.onchange=()=>{const r=s.history.find(r=>r.revision===Number(history.value));if(r)apply(r.values);};
            actions.append(history);
        } else for(const input of [...Object.values(controls),gate.input,...rows.map(r=>r.weight)])input.disabled=true;
        actions.append(download);
        panel.append(fields,gate.wrapper,cards,actions,notice);host.replaceChildren(panel,placementBoard(owner,patch=>{
            panel.open=true;
            for(const [key,value] of Object.entries(patch))controls[key].value=value;
            calculate();
        },()=>JSON.stringify(values())!==JSON.stringify(s.values)));calculate();
    }
    async function load(owner,target,open=false){
        const ticket=++sequence;selection++;pack=owner;updateGrade=()=>{};
        host.replaceChildren();detail.replaceChildren();
        if(owner==='core'||!owner)return;
        host.replaceChildren(...ui.skeletonCards(1,{lines:2}));
        try {
            const data=await workspaceGet('/api/worldgen',{pack:owner,...target?{target}:{}});
            if(ticket!==sequence)return;
            if(data.sets.length)mount(data,open);
            else host.replaceChildren();
        }catch(error){
            if(ticket===sequence)host.replaceChildren(ui.loadState({state:'error',title:'World generation unavailable',detail:error.message,onRetry:()=>load(owner,target,open)}));
        }
    }
    return {host,load,review};
});
