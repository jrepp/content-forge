// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

(function initComposableInteractionLayer(){
    if(typeof ContentForge==='undefined'||globalThis.__cfInteractionMounted)return;
    globalThis.__cfInteractionMounted=true;

    const {domain,selection,auth,events,request}=ContentForge;
    const ui=ContentForge.createUI();
    const jobsList=ui.signal([]);
    const sseConnected=ui.signal(false);
    let activeEventSource=null;

    function currentRole(){
        return auth.state.peek().person?.role||'author';
    }

    async function refreshJobs(){
        if(!auth.state.peek().person)return;
        try{
            const res=await request('/api/jobs?limit=25');
            if(Array.isArray(res.jobs))jobsList.set(res.jobs);
        }catch{}
    }

    function upsertLiveJob(job){
        if(!job?.id)return;
        const cur=jobsList.peek();
        const idx=cur.findIndex(j=>j.id===job.id);
        if(idx>=0){
            const copy=[...cur];
            copy[idx]=job;
            jobsList.set(copy);
        }else{
            jobsList.set([job,...cur].slice(0,30));
        }
    }

    function syncEventStream(){
        const person=auth.state.peek().person;
        if(!person){
            if(activeEventSource){
                try{activeEventSource.close();}catch{}
                activeEventSource=null;
                sseConnected.set(false);
            }
            return;
        }
        if(activeEventSource||typeof EventSource==='undefined')return;
        try{
            const es=new EventSource('/api/events');
            activeEventSource=es;
            es.onopen=()=>sseConnected.set(true);
            es.onerror=()=>sseConnected.set(false);
            es.onmessage=event=>{
                try{
                    const msg=JSON.parse(event.data);
                    if(msg.type==='connected')sseConnected.set(true);
                    if(msg.type==='job:updated'&&msg.job)upsertLiveJob(msg.job);
                    events.dispatchEvent(new CustomEvent('sse:message',{detail:msg}));
                    if(msg.type)events.dispatchEvent(new CustomEvent('sse:'+msg.type,{detail:msg}));
                }catch{}
            };
            void refreshJobs();
        }catch{}
    }

    ui.effect(()=>{
        auth.state.get();
        syncEventStream();
    });
    window.addEventListener('pagehide',()=>{
        if(activeEventSource){
            try{activeEventSource.close();}catch{}
            activeEventSource=null;
        }
    },{once:true});

    function friendlyRelationLabel(edge){
        const relMap={
            pack:'Pack',
            package:'Pack',
            asset:'File',
            dependency:'Uses',
            design:'Brief',
            cohort:'3D Set',
            'cohort-entry':'3D View',
            member:'Item',
            directive:'Task',
            'stack-slot':'Stack Slot',
            unlocks:'Unlocks',
            'depends-on':'Needs',
            requires:'Needs',
            'required-by':'Used by',
            'e2-reference':'E2 Mod',
            'e2-depends-on':'E2 Dep',
            'e2-required-by':'E2 Dependent',
            candidate:'Candidate',
            family:'Source',
            actor:'Character',
            clip:'Clip',
            'world-biome':'Biome',
            'world-scene':'Scene',
            'structure-nbt':'Structure'
        };
        const prefix=relMap[edge.relation]||edge.relation;
        const raw=edge.ref.label||edge.ref.id||'';
        const clean=raw.replace(/^(Cohort|Pack|Design|Slot|Directive|Family|E2 Mod|Biome|Scene|World Ecology)\s*·\s*/,'');
        return `${prefix}: ${clean}`;
    }

    // 1. Human-Centered 4-Stage Journey & Provenance Sheet
    function openInspector(rawRef){
        let initialRef;
        try{initialRef=domain.parseForgeRef(rawRef);}
        catch{return;}

        const existing=document.getElementById('cf-inspector-dialog');
        if(existing)existing.remove();

        const ctrl=new AbortController();
        const dui=ContentForge.createUI(ctrl.signal);
        const activeRef=dui.signal(initialRef);
        const loading=dui.signal(true);
        const errorMsg=dui.signal('');
        const graph=dui.signal(null);
        const copiedMsg=dui.signal('');

        async function loadGraph(refToLoad){
            loading.set(true);
            errorMsg.set('');
            copiedMsg.set('');
            try{
                const parsed=domain.parseForgeRef(refToLoad);
                activeRef.set(parsed);
                const data=await domain.inspect(parsed,ctrl.signal);
                graph.set(data);
            }catch(err){
                if(!ctrl.signal.aborted)errorMsg.set(err.message);
            }finally{
                if(!ctrl.signal.aborted)loading.set(false);
            }
        }

        const bodyHost=dui.el('div',{class:'grid gap-3'});
        dui.effect(()=>{
            const isBusy=loading.get();
            const err=errorMsg.get();
            const data=graph.get();
            const ref=activeRef.get();
            const copied=copiedMsg.get();

            if(err){
                bodyHost.replaceChildren(dui.loadState({
                    state:'error',
                    title:'Could not load item journey',
                    detail:err,
                    onRetry:()=>loadGraph(ref)
                }));
                return;
            }
            if(isBusy||!data){
                bodyHost.replaceChildren(...dui.skeletonCards(2,{lines:3}));
                return;
            }

            const journey=data.journey||domain.projectToJourney(data);
            const cliInspect=domain.formatCliCommand('entity.inspect',[data.ref]);
            const inSel=selection.has(data.ref);
            const routeLabels={cohort:'3D Review',studio:'Grades & cohorts',assets:'Assets',painter:'Pixel Painter',journey:'Animation Review',posePreview:'Pose PNG',inspectApi:'JSON Brief',workspace:'Mod Stack',origin:'Origin'};

            const heroCard=dui.el('div',{class:'rounded-lg border border-edge bg-bg p-4 grid gap-2.5'},
                dui.el('div',{class:'flex flex-wrap items-start justify-between gap-2'},
                    dui.el('div',{class:'grid gap-0.5 min-w-0'},
                        dui.el('span',{'data-domain':data.ref.kind,class:'text-xs text-muted'},journey?.subtitle||data.entityType?.label||data.ref.kind),
                        dui.el('h3',{class:'m-0 text-lg font-bold text-ink capitalize'},journey?.headline||data.ref.label||data.ref.id)
                    ),
                    dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                        journey?.stagePill?dui.badge({label:journey.stagePill.label,tone:journey.stagePill.tone}):null,
                        dui.button({
                            size:'sm',
                            variant:inSel?'warn':'secondary',
                            label:inSel?'Selected ✓':'+ Select',
                            onClick:()=>{selection.toggle(data.ref);graph.set({...data});}
                        })
                    )
                ),
                Object.entries(data.routes||{}).filter(([,href])=>Boolean(href)).length?dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                    ...Object.entries(data.routes).filter(([,href])=>Boolean(href)).map(([name,href])=>dui.el('a',{
                        href,
                        class:'inline-flex items-center rounded-sm border border-edge bg-surface px-2.5 py-1 text-xs font-semibold text-mint hover:border-mint'
                    },`${routeLabels[name]||name} →`))
                ):null
            );

            const nextStep=journey?.nextStep;
            const nextStepCard=nextStep?dui.el('div',{class:'rounded-lg border border-mint bg-cue p-3 flex flex-wrap items-center justify-between gap-3'},
                dui.el('div',{class:'grid gap-0.5 min-w-0'},
                    dui.el('span',{class:'font-mono text-2xs uppercase text-mint'},'Recommended next step'),
                    dui.el('strong',{class:'text-sm font-semibold text-ink'},nextStep.label),
                    dui.el('span',{class:'text-xs text-muted'},nextStep.hint)
                ),
                nextStep.route
                    ?dui.el('a',{
                        href:nextStep.route,
                        class:'inline-flex items-center rounded-md border border-mint bg-mint px-3.5 py-2 text-xs font-semibold text-deep'
                    },`${nextStep.label} →`)
                    :dui.button({
                        size:'sm',
                        variant:'primary',
                        label:`${nextStep.label} →`,
                        onClick:()=>{
                            dialog.close();
                            openCommandPalette({
                                initialCommand:nextStep.commandId,
                                initialParams:nextStep.params||{},
                                overrideSelection:[data.ref]
                            });
                        }
                    })
            ):null;

            const stageCards=(journey?.stages||[]).map(st=>{
                const tone=st.state==='done'?'mint':st.state==='attention'||st.state==='active'?'gold':'neutral';
                const stateLabel=st.state==='done'?'Complete':st.state==='attention'?'Needs action':st.state==='active'?'In progress':'Pending';
                return dui.el('div',{class:'rounded-md border border-edge bg-bg p-3 grid gap-1 content-start'},
                    dui.el('div',{class:'flex items-center justify-between gap-1.5'},
                        dui.el('strong',{class:'text-xs font-semibold text-ink'},`${st.step} · ${st.title}`),
                        dui.badge({label:stateLabel,tone})
                    ),
                    dui.el('span',{class:'text-xs text-muted'},st.summary)
                );
            });

            const journeySec=stageCards.length?dui.el('div',{class:'grid gap-1.5'},
                dui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                    dui.el('span',{class:'text-xs font-semibold text-ink'},'Authoring & Verification Trajectory'),
                    dui.el('span',{class:'text-2xs text-muted'},'Only Stage 04 grants release approval')
                ),
                dui.el('div',{class:'grid gap-2 sm:grid-cols-2'},...stageCards)
            ):null;

            const neighborsSec=(data.relatedRefs||[]).length?dui.el('div',{class:'grid gap-1.5'},
                dui.el('span',{class:'text-xs font-semibold text-ink'},'Connected items'),
                dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                    ...data.relatedRefs.slice(0,14).map(edge=>dui.button({
                        size:'sm',
                        variant:'secondary',
                        className:'text-xs py-0.5 px-2',
                        label:friendlyRelationLabel(edge),
                        onClick:()=>loadGraph(edge.ref)
                    }))
                )
            ):null;

            const otherActions=(data.applicableCommands||[]).filter(c=>c.id!=='entity.inspect'&&c.id!==nextStep?.commandId);
            const actionsSec=otherActions.length?dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                ...otherActions.map(cmd=>dui.button({
                    size:'sm',
                    variant:'secondary',
                    label:cmd.shortLabel||cmd.title,
                    onClick:()=>{
                        dialog.close();
                        openCommandPalette({initialCommand:cmd.id,overrideSelection:[data.ref]});
                    }
                }))
            ):null;

            const techDisclosure=dui.el('details',{class:'rounded-md border border-edge bg-bg p-3'},
                dui.el('summary',{class:'cursor-pointer text-xs font-semibold text-muted'},'CLI & Technical Provenance (ForgeRef, 7-tier evidence)'),
                dui.el('div',{class:'grid gap-2 mt-2.5'},
                    dui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                        dui.el('code',{class:'font-mono text-2xs text-ink break-all'},data.ref.uri),
                        dui.button({
                            size:'sm',
                            variant:'ghost',
                            className:'text-2xs py-0.5 px-2',
                            label:copied||'Copy CLI',
                            onClick:async()=>{
                                try{await navigator.clipboard.writeText(cliInspect);copiedMsg.set('Copied ✓');}
                                catch{copiedMsg.set(cliInspect);}
                            }
                        })
                    ),
                    dui.el('code',{class:'font-mono text-2xs text-mint break-all'},cliInspect),
                    dui.el('div',{class:'grid gap-1'},
                        ...(data.evidenceLadder||[]).map(t=>dui.el('div',{class:'flex items-center justify-between gap-2 font-mono text-2xs text-muted border-t border-edge pt-1'},
                            dui.el('span',{},`T${t.rank} ${t.label} (${t.authority})`),
                            dui.el('span',{class:t.status==='absent'?'text-muted':'text-ink'},t.status)
                        ))
                    )
                )
            );

            bodyHost.replaceChildren(
                heroCard,
                ...(nextStepCard?[nextStepCard]:[]),
                ...(journeySec?[journeySec]:[]),
                ...(neighborsSec?[neighborsSec]:[]),
                ...(actionsSec?[actionsSec]:[]),
                techDisclosure
            );
        });

        const dialog=dui.el('dialog',{id:'cf-inspector-dialog',class:'cf-dialog',onClose:()=>ctrl.abort()},
            dui.el('div',{class:'grid gap-3 p-6 max-h-screen overflow-y-auto'},
                dui.el('div',{class:'flex items-center justify-between gap-3 border-b border-edge pb-3'},
                    dui.el('h2',{class:'m-0 text-base font-semibold text-ink'},'Item Journey & Context'),
                    dui.button({size:'sm',label:'Close',onClick:()=>dialog.close()})
                ),
                bodyHost
            )
        );
        document.body.append(dialog);
        dialog.showModal();
        void loadGraph(initialRef);
        return dialog;
    }

    // 2. Unified Quick Actions & Background Scans Dialog (⌘K)
    function openCommandPalette({initialCommand='',initialParams=null,overrideSelection=null,tab='actions'}={}){
        const existing=document.getElementById('cf-command-dialog');
        if(existing)existing.remove();

        const ctrl=new AbortController();
        const dui=ContentForge.createUI(ctrl.signal);
        const activeTab=dui.signal(tab==='jobs'?'jobs':'actions');
        const workingSelection=dui.signal(overrideSelection?domain.normalizeSelection(overrideSelection):selection.peek());
        const refInput=dui.signal('');
        const activeCmdId=dui.signal(initialCommand||'');
        const paramValues=dui.signal({});
        const running=dui.signal(false);
        const feedbackMsg=dui.signal('');
        const resultOut=dui.signal(null);
        const launchingJob=dui.signal('');

        if(tab==='jobs')void refreshJobs();

        function selectCommand(cmd,preset=null){
            activeCmdId.set(cmd?.id||'');
            resultOut.set(null);
            feedbackMsg.set('');
            if(!cmd)return;
            const defaults={};
            for(const p of cmd.params||[])defaults[p.name]=preset?.[p.name]??p.defaultValue??'';
            paramValues.set(defaults);
        }

        const initialCmdObj=domain.FORGE_COMMANDS.find(c=>c.id===initialCommand);
        if(initialCmdObj)selectCommand(initialCmdObj,initialParams);

        async function startBackgroundJob(kind,label){
            launchingJob.set(kind);
            feedbackMsg.set('');
            try{
                const res=await request('/api/jobs',{kind,label},ctrl.signal);
                if(res.job)upsertLiveJob(res.job);
                feedbackMsg.set(`Started ${label}.`);
            }catch(err){
                feedbackMsg.set(err.message);
            }finally{
                launchingJob.set('');
            }
        }

        // Go to any view by name: the same list as the header, so nothing is reachable from one and not the other.
        const goQuery=dui.signal('');
        const goMatches=()=>{
            const q=goQuery.get().trim().toLowerCase();
            if(!q)return [];
            return ContentForge.places.flatMap(place=>place.views.map(view=>({...view,place:place.label})))
                .filter(view=>(view.place+' '+view.label).toLowerCase().includes(q)).slice(0,8);
        };
        const goResults=dui.el('div',{class:'flex flex-wrap items-center gap-1.5','data-cf-goto-results':'1'});
        dui.effect(()=>{
            goResults.replaceChildren(...goMatches().map(view=>dui.el('a',{
                href:view.url,
                'data-domain':view.kind,
                class:'inline-flex items-center gap-1 rounded-sm border border-edge bg-surface px-2.5 py-1 text-xs font-semibold text-mint hover:border-mint'
            },`${view.place} · ${view.label}`)));
        });
        const goBox=dui.el('form',{
            role:'search',
            class:'grid gap-2 m-0 max-w-none',
            onSubmit:ev=>{
                ev.preventDefault();
                const first=goMatches()[0];
                if(first)location.assign(first.url);
            }
        },
            dui.input({
                value:goQuery,
                type:'search',
                'aria-label':'Go to a view',
                'data-cf-goto':'1',
                placeholder:'Go to a view: corners, clips, packs, runtimes…',
                className:'py-1.5 px-2.5 text-xs'
            }),
            goResults
        );

        const contentHost=dui.el('div',{class:'grid gap-3'});
        dui.effect(()=>{
            const mode=activeTab.get();
            const msg=feedbackMsg.get();
            const jobs=jobsList.get();
            const runningJobsCount=jobs.filter(j=>j.status==='running').length;

            const modeTabs=dui.el('div',{class:'flex items-center gap-2'},
                dui.button({
                    size:'sm',
                    variant:mode==='actions'?'primary':'secondary',
                    label:'Quick Actions',
                    onClick:()=>{activeTab.set('actions');feedbackMsg.set('');}
                }),
                dui.button({
                    size:'sm',
                    variant:mode==='jobs'?'primary':'secondary',
                    label:runningJobsCount?`Background Scans (${runningJobsCount} active)`:'Background Scans',
                    onClick:()=>{activeTab.set('jobs');feedbackMsg.set('');void refreshJobs();}
                })
            );

            if(mode==='jobs'){
                const isAuthor=currentRole()==='author';
                const busyKind=launchingJob.get();
                const launchCard=isAuthor?dui.el('div',{class:'rounded-lg border border-edge bg-bg p-3 flex flex-wrap items-center gap-2'},
                    dui.button({
                        size:'sm',
                        variant:'primary',
                        busy:()=>busyKind==='mod-audit-scan',
                        label:'Run Mod Audit',
                        busyLabel:'Starting…',
                        onClick:()=>startBackgroundJob('mod-audit-scan','Mod inventory & JAR audit')
                    }),
                    dui.button({
                        size:'sm',
                        variant:'secondary',
                        busy:()=>busyKind==='registry-scan',
                        label:'Scan Modpack Registry',
                        busyLabel:'Starting…',
                        onClick:()=>startBackgroundJob('registry-scan','Modpack registry scan')
                    }),
                    dui.button({
                        size:'sm',
                        variant:'secondary',
                        busy:()=>busyKind==='enigmatica-index',
                        label:'Sync Enigmatica 2 Index',
                        busyLabel:'Starting…',
                        onClick:()=>startBackgroundJob('enigmatica-index','Enigmatica 2 index check')
                    })
                ):null;

                const jobRows=jobs.length?jobs.map(job=>{
                    const tone=job.status==='complete'?'mint':job.status==='running'?'gold':'danger';
                    return dui.el('div',{class:'rounded-md border border-edge bg-bg p-3 flex flex-wrap items-center justify-between gap-2'},
                        dui.el('div',{class:'grid gap-0.5 min-w-0'},
                            dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                                dui.badge({label:job.status,tone}),
                                dui.el('strong',{'data-domain':'job',class:'text-xs font-semibold text-ink'},job.label||job.kind)
                            ),
                            dui.el('span',{class:'text-xs text-muted'},job.error||job.progress||job.kind)
                        ),
                        job.status==='running'&&isAuthor?dui.button({
                            size:'sm',
                            variant:'danger',
                            label:'Cancel',
                            onClick:async()=>{
                                try{await request('/api/jobs/cancel',{id:job.id},ctrl.signal);await refreshJobs();}
                                catch(e){feedbackMsg.set(e.message);}
                            }
                        }):null
                    );
                }):[dui.el('p',{class:'m-0 text-xs text-muted'},'No recent background scans.')];

                contentHost.replaceChildren(
                    modeTabs,
                    ...(launchCard?[launchCard]:[]),
                    ...(msg?[dui.el('p',{role:'status',class:'m-0 font-mono text-xs text-mint'},msg)]:[]),
                    dui.el('div',{class:'grid gap-2 max-h-80 overflow-y-auto'},...jobRows)
                );
                return;
            }

            // Quick Actions mode
            const refs=workingSelection.get();
            const chosenId=activeCmdId.get();
            const pVals=paramValues.get();
            const out=resultOut.get();

            const cmds=domain.applicableCommands(refs,{role:currentRole(),includeGlobal:true});
            const chosen=cmds.find(c=>c.id===chosenId)||cmds[0]||null;
            if(chosen&&chosen.id!==chosenId){
                queueMicrotask(()=>selectCommand(chosen));
            }

            const selectionSummary=refs.length?dui.el('div',{class:'flex flex-wrap items-center justify-between gap-2 rounded-md border border-edge bg-bg px-3 py-2'},
                dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                    dui.badge({label:`${refs.length} selected`,tone:'mint'}),
                    ...refs.slice(0,4).map(r=>dui.el('span',{'data-domain':r.kind,class:'inline-flex items-center gap-1 rounded-sm border border-edge bg-surface px-2 py-0.5 text-xs text-ink'},
                        (r.label||r.id).replace(/^(Cohort|Pack|Design|Slot|Directive|Family|E2 Mod)\s*·\s*/,''),
                        dui.button({
                            size:'sm',
                            variant:'ghost',
                            className:'py-0 px-1 text-2xs',
                            label:'×',
                            onClick:()=>{
                                const next=refs.filter(x=>x.uri!==r.uri);
                                workingSelection.set(next);
                                if(!overrideSelection)selection.remove(r);
                            }
                        })
                    )),
                    ...(refs.length>4?[dui.el('span',{class:'text-xs text-muted'},`+${refs.length-4} more`)]:[])
                ),
                dui.button({
                    size:'sm',
                    variant:'ghost',
                    className:'text-xs py-0.5 px-2',
                    label:'Clear',
                    onClick:()=>{
                        workingSelection.set([]);
                        if(!overrideSelection)selection.clear();
                    }
                })
            ):dui.el('p',{class:'m-0 text-xs text-muted'},'Select cards on any page to act on them together, or run a workspace scan.');

            const cmdPills=dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                ...cmds.map(c=>dui.button({
                    size:'sm',
                    variant:chosen?.id===c.id?'primary':'secondary',
                    label:c.shortLabel||c.title,
                    onClick:()=>selectCommand(c)
                }))
            );

            let composerCard=null;
            let cliPreview='';
            if(chosen){
                cliPreview=domain.formatCliCommand(chosen.id,refs,pVals);
                const fields=(chosen.params||[]).map(p=>{
                    const currentVal=pVals[p.name]??p.defaultValue??'';
                    if(p.type==='select'){
                        return dui.el('label',{class:'grid gap-1 text-xs text-muted'},p.label,
                            dui.select({domain:'directive',
                                value:currentVal,
                                options:p.options,
                                className:'py-1.5 px-2.5 text-xs',
                                onChange:val=>paramValues.set({...paramValues.peek(),[p.name]:val})
                            })
                        );
                    }
                    if(p.type==='textarea'){
                        const ta=dui.el('textarea',{
                            rows:'2',
                            placeholder:p.placeholder||'',
                            class:'w-full rounded-md border border-edge bg-bg px-2.5 py-1.5 text-xs text-ink',
                            onInput:ev=>paramValues.set({...paramValues.peek(),[p.name]:ev.target.value})
                        });
                        ta.value=currentVal;
                        return dui.el('label',{class:'grid gap-1 text-xs text-muted'},p.label,ta);
                    }
                    return dui.el('label',{class:'grid gap-1 text-xs text-muted'},p.label,
                        dui.input({
                            value:currentVal,
                            placeholder:p.placeholder||'',
                            className:'py-1.5 px-2.5 text-xs',
                            onInput:val=>paramValues.set({...paramValues.peek(),[p.name]:val})
                        })
                    );
                });

                composerCard=dui.el('form',{
                    class:'rounded-lg border border-edge bg-elevated p-4 grid gap-3 m-0 max-w-none',
                    onSubmit:async ev=>{
                        ev.preventDefault();
                        if(chosen.id==='entity.inspect'&&refs[0]){
                            dialog.close();
                            openInspector(refs[0]);
                            return;
                        }
                        running.set(true);
                        feedbackMsg.set('');
                        resultOut.set(null);
                        try{
                            const res=await domain.act(chosen.id,refs,paramValues.peek(),ctrl.signal);
                            if(res.result?.url){
                                location.assign(res.result.url);
                                return;
                            }
                            resultOut.set(res);
                            feedbackMsg.set(`Done: ${chosen.shortLabel||chosen.title}.`);
                        }catch(err){
                            feedbackMsg.set(err.message);
                        }finally{
                            running.set(false);
                        }
                    }
                },
                    dui.el('div',{class:'grid gap-0.5'},
                        dui.el('strong',{class:'text-sm font-semibold text-ink'},chosen.title),
                        dui.el('span',{class:'text-xs text-muted'},chosen.description)
                    ),
                    ...(fields.length?[dui.el('div',{class:'grid gap-2'},...fields)]:[]),
                    dui.el('div',{class:'flex items-center justify-end gap-2'},
                        dui.button({
                            type:'submit',
                            size:'sm',
                            variant:'primary',
                            busy:running,
                            label:chosen.shortLabel||chosen.title,
                            busyLabel:'Working…'
                        })
                    )
                );
            }

            const advancedBox=dui.el('details',{class:'rounded-md border border-edge bg-bg p-2.5'},
                dui.el('summary',{class:'cursor-pointer text-xs text-muted'},'CLI command & manual reference input'),
                dui.el('div',{class:'grid gap-2 mt-2'},
                    cliPreview?dui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                        dui.el('code',{class:'font-mono text-2xs text-mint break-all'},cliPreview),
                        dui.button({
                            size:'sm',
                            variant:'ghost',
                            className:'text-2xs py-0.5 px-2',
                            label:'Copy CLI',
                            onClick:async()=>{
                                try{await navigator.clipboard.writeText(cliPreview);feedbackMsg.set('CLI command copied.');}
                                catch{feedbackMsg.set(cliPreview);}
                            }
                        })
                    ):null,
                    dui.el('form',{
                        class:'flex flex-wrap items-center gap-2 m-0 max-w-none',
                        onSubmit:ev=>{
                            ev.preventDefault();
                            const raw=refInput.peek().trim();
                            if(!raw)return;
                            try{
                                const parsed=domain.parseForgeRef(raw);
                                const next=domain.normalizeSelection([...refs,parsed]);
                                workingSelection.set(next);
                                if(!overrideSelection)selection.add(parsed);
                                refInput.set('');
                            }catch(err){feedbackMsg.set(err.message);}
                        }
                    },
                        dui.input({
                            value:refInput,
                            placeholder:'Add ID or path (e.g. minecraft:stone, artwork-models-001)…',
                            className:'py-1 px-2.5 text-xs font-mono flex-1 min-w-48'
                        }),
                        dui.button({type:'submit',size:'sm',label:'+ Add'})
                    )
                )
            );

            contentHost.replaceChildren(
                modeTabs,
                selectionSummary,
                ...(cmds.length?[cmdPills]:[]),
                ...(composerCard?[composerCard]:[]),
                ...(msg?[dui.el('p',{role:'status',class:'m-0 text-xs text-mint font-semibold'},msg)]:[]),
                ...(out?.producedRefs?.length?[dui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                    ...out.producedRefs.slice(0,4).map(pr=>dui.button({
                        size:'sm',
                        variant:'secondary',
                        label:`View ${pr.label||pr.id}`,
                        onClick:()=>{dialog.close();openInspector(pr);}
                    }))
                )]:[]),
                advancedBox
            );
        });

        const dialog=dui.el('dialog',{id:'cf-command-dialog',class:'cf-dialog',onClose:()=>ctrl.abort()},
            dui.el('div',{class:'grid gap-3 p-6 max-h-screen overflow-y-auto'},
                dui.el('div',{class:'flex items-center justify-between gap-3 border-b border-edge pb-3'},
                    dui.el('h2',{class:'m-0 text-base font-semibold text-ink'},'Quick Actions'),
                    dui.button({size:'sm',label:'Close',onClick:()=>dialog.close()})
                ),
                goBox,
                contentHost
            )
        );
        document.body.append(dialog);
        dialog.showModal();
        if(!initialCommand&&tab!=='jobs')goBox.querySelector('input').focus();
        return dialog;
    }

    function openJobsDialog(){
        return openCommandPalette({tab:'jobs'});
    }

    // 3. Single Calm Header ⌘K Trigger & Clean Floating Selection Bar
    function mountGlobalWidgets(){
        const headerBar=document.querySelector('header.cf-header .bar');
        const actionsHost=headerBar?.querySelector('.cf-header-actions');
        if(headerBar&&!headerBar.querySelector('[data-cf-cmd-btn]')){
            const cmdBtn=ui.button({
                size:'sm',
                variant:'secondary',
                className:'py-1.5 px-2.5 text-xs shrink-0',
                'data-cf-cmd-btn':'1',
                hidden:()=>!auth.state.get().person,
                label:()=>{
                    const runningCount=jobsList.get().filter(j=>j.status==='running').length;
                    const selCount=selection.items.get().length;
                    if(runningCount)return `⌘K · ${runningCount} running`;
                    if(selCount)return `⌘K · ${selCount} selected`;
                    return '⌘K';
                },
                onClick:()=>{
                    const hasRunning=jobsList.peek().some(j=>j.status==='running');
                    openCommandPalette({tab:hasRunning&&!selection.peek().length?'jobs':'actions'});
                }
            });
            if(actionsHost)headerBar.insertBefore(cmdBtn,actionsHost);
            else headerBar.append(cmdBtn);
        }

        if(!document.getElementById('cf-selection-tray')){
            const tray=ui.el('aside',{
                id:'cf-selection-tray',
                class:'cf-selection-tray',
                'aria-label':'Selected items',
                hidden:()=>selection.items.get().length===0
            });
            ui.effect(()=>{
                const refs=selection.items.get();
                if(!refs.length){tray.replaceChildren();return;}
                const cmds=domain.applicableCommands(refs,{role:currentRole()}).filter(c=>c.id!=='entity.inspect'&&c.id!=='job.enqueue');
                tray.replaceChildren(
                    ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                        ui.el('div',{class:'flex flex-wrap items-center gap-1.5 min-w-0'},
                            ui.badge({label:`${refs.length} selected`,tone:'mint'}),
                            ...refs.slice(0,3).map(r=>ui.el('span',{'data-domain':r.kind,class:'inline-flex items-center gap-1 rounded-sm border border-edge bg-bg px-2 py-0.5 text-xs text-ink'},
                                (r.label||r.id).replace(/^(Cohort|Pack|Design|Slot|Directive|Family|E2 Mod|Actor)\s*·\s*/,''),
                                ui.button({
                                    size:'sm',
                                    variant:'ghost',
                                    className:'py-0 px-1 text-2xs',
                                    label:'×',
                                    'aria-label':`Deselect ${r.uri}`,
                                    onClick:()=>selection.remove(r)
                                })
                            )),
                            ...(refs.length>3?[ui.el('span',{class:'text-xs text-muted'},`+${refs.length-3}`)]:[])
                        ),
                        ui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                            ...(refs.length===1?[ui.button({
                                size:'sm',
                                variant:'secondary',
                                className:'text-xs py-1 px-2.5',
                                label:'Journey',
                                onClick:()=>openInspector(refs[0])
                            })]:[]),
                            ...cmds.slice(0,3).map(cmd=>ui.button({
                                size:'sm',
                                variant:'primary',
                                className:'text-xs py-1 px-2.5',
                                label:cmd.shortLabel||cmd.title,
                                onClick:()=>openCommandPalette({initialCommand:cmd.id})
                            })),
                            ui.button({
                                size:'sm',
                                variant:'ghost',
                                className:'text-xs py-1 px-2',
                                label:'More…',
                                onClick:()=>openCommandPalette()
                            }),
                            ui.button({
                                size:'sm',
                                variant:'ghost',
                                className:'text-xs py-1 px-2',
                                label:'Clear',
                                onClick:()=>selection.clear()
                            })
                        )
                    )
                );
            });
            document.body.append(tray);
        }
    }

    window.addEventListener('keydown',event=>{
        if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){
            event.preventDefault();
            openCommandPalette();
        }
    });

    if(document.readyState==='loading'){
        document.addEventListener('DOMContentLoaded',mountGlobalWidgets,{once:true});
    }else{
        mountGlobalWidgets();
    }

    globalThis.ContentForgeInteraction=Object.freeze({
        openInspector,
        openCommandPalette,
        openJobsDialog,
        refreshJobs,
        remountHeader:mountGlobalWidgets
    });
})();
