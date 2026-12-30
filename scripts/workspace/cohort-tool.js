// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

ContentForge.register('cohort-reviews',async (tool,{embedded=false}={})=>{
    const {root,ui,request}=tool;
    root.replaceChildren();

    const queryText=ui.signal('');
    const groupFilter=ui.signal('');
    const onlyIssues=ui.signal(false);
    const offset=ui.signal(0);
    const pageSize=24;

    const payload=ui.signal(null);
    const loading=ui.signal(true);
    const errorMsg=ui.signal('');
    const notice=ui.signal('');
    const builderTitle=ui.signal('');
    const builderTargets=ui.signal('');
    const selectionTick=ui.signal(0);

    let timer=null,ticketSeq=0;
    tool.cleanup(()=>clearTimeout(timer));
    tool.on('selection:changed',()=>selectionTick.update(n=>n+1));
    tool.on('domain:acted',()=>void loadCohorts());
    tool.on('sse:cohort:updated',()=>void loadCohorts());
    tool.on('sse:cohort:rebuilt',()=>void loadCohorts());

    async function loadCohorts(){
        const ticket=++ticketSeq;
        loading.set(true);
        errorMsg.set('');
        try{
            const params=new URLSearchParams({
                q:queryText.peek(),
                group:groupFilter.peek(),
                issues:onlyIssues.peek()?'1':'0',
                limit:String(pageSize),
                offset:String(offset.peek())
            });
            const res=await request('/api/reviews?'+params.toString());
            if(ticket!==ticketSeq||tool.signal.aborted)return;
            payload.set(res);
        }catch(err){
            if(ticket===ticketSeq&&!tool.signal.aborted)errorMsg.set(err.message);
        }finally{
            if(ticket===ticketSeq)loading.set(false);
        }
    }

    const host=ui.el('div',{class:'grid gap-3'});

    ui.effect(()=>{
        const err=errorMsg.get();
        const data=payload.get();
        const isBusy=loading.get();
        const msg=notice.get();
        selectionTick.get();

        if(err){
            host.replaceChildren(ui.loadState({
                state:'error',
                title:'Could not load 3D cohort review sets',
                detail:err,
                onRetry:loadCohorts
            }));
            return;
        }
        if(!data){
            host.replaceChildren(...ui.skeletonCards(3,{lines:3}));
            return;
        }
        const st=data.stats||{totalSets:0,validSets:0,invalidSets:0,totalAssets:0,totalIssues:0};
        if(!st.totalSets){
            host.replaceChildren(ui.loadState({
                state:'empty',
                title:'No generated 3D cohort review sheets found',
                detail:'Run `npm run review:cohort` to build a Three.js cohort review sheet under work/reviews/.',
                retryLabel:'Refresh',
                onRetry:loadCohorts
            }));
            return;
        }

        const kpis=ui.el('div',{class:'grid gap-2 sm:grid-cols-4'},
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Snapshot-verified sheets'),
                ui.el('strong',{class:'text-lg font-bold text-ink'},`${st.validSets} Sets`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${st.totalSets} total in work/reviews`)
            ),
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Assets in 3D cohorts'),
                ui.el('strong',{class:'text-lg font-bold text-mint'},st.totalAssets.toLocaleString()),
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Interactive Three.js views')
            ),
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Cohort categories & progress'),
                ui.el('strong',{class:'text-lg font-bold text-ink'},`${st.reviewedSets||0} Active`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${(data.groups||[]).length} groups · synced decisions`)
            ),
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Diagnostics & drift'),
                ui.el('strong',{class:`text-lg font-bold ${(st.totalIssues||st.invalidSets)?'text-gold':'text-mint'}`},`${st.totalIssues} Issues`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${st.invalidSets} mismatched sheets`)
            )
        );

        const searchField=ui.input({
            type:'search',
            value:queryText,
            placeholder:'Search 3D cohort sets, asset IDs, or model kinds…',
            'aria-label':'Search 3D cohort review sets',
            className:'py-1.5 px-2.5 text-xs flex-1 min-w-48 sm:w-auto',
            onInput:()=>{
                offset.set(0);
                clearTimeout(timer);
                timer=setTimeout(loadCohorts,160);
            }
        });
        const groupSelect=ui.select({domain:'cohort',
            value:groupFilter,
            'aria-label':'Filter cohort sets by group',
            className:'py-1.5 px-2.5 text-xs shrink-0',
            options:[
                ['','All cohort groups ('+st.totalSets+')'],
                ...(data.groups||[]).map(g=>[g.id,`${g.id} (${g.count})`])
            ],
            onChange:()=>{offset.set(0);void loadCohorts();}
        });
        const issuesToggle=ui.button({
            size:'sm',
            variant:onlyIssues.get()?'warn':'secondary',
            label:onlyIssues.get()?'Showing flagged only':'Flagged only',
            'aria-pressed':String(onlyIssues.get()),
            onClick:()=>{onlyIssues.update(v=>!v);offset.set(0);void loadCohorts();}
        });
        const refreshBtn=ui.button({
            size:'sm',
            label:'Refresh',
            onClick:loadCohorts
        });

        const curOff=data.offset||0;
        const cards=(data.reviews||[]).map(r=>{
            if(r.error){
                return ui.el('div',{class:'rounded-md border border-gold bg-bg p-3 grid gap-1.5 content-between'},
                    ui.el('div',{class:'grid gap-1'},
                        ui.el('div',{class:'flex items-center justify-between gap-2'},
                            ui.badge({label:'Unavailable',tone:'gold'}),
                            ui.badge({label:r.group,tone:'neutral'})
                        ),
                        ui.el('strong',{class:'text-sm font-semibold text-ink'},r.id),
                        ui.el('p',{class:'m-0 text-xs text-gold'},r.error)
                    ),
                    ui.el('div',{class:'flex items-center justify-between gap-2 pt-1'},
                        ui.el('span',{class:'font-mono text-2xs text-muted'},'Sheet drift'),
                        ui.button({
                            size:'sm',
                            variant:'warn',
                            label:'Rebuild 3D',
                            busyLabel:'Rebuilding…',
                            className:'text-2xs py-0.5 px-2',
                            onClick:async()=>{
                                try{
                                    const built=await request(`/api/reviews/${encodeURIComponent(r.id)}/rebuild`,{});
                                    notice.set(`Rebuilt ${r.id} (${built.entries} assets · ${built.snapshot.slice(0,10)})`);
                                    await loadCohorts();
                                }catch(e){notice.set(e.message);}
                            }
                        })
                    )
                );
            }
            const prog=r.progress||{reviewed:0,looksGood:0,needsWork:0,inGameCheck:0};
            return ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-2 content-between'},
                ui.el('div',{class:'grid gap-1'},
                    ui.el('div',{class:'flex flex-wrap items-center justify-between gap-1.5'},
                        ui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                            ui.badge({label:r.group,tone:'mint'}),
                            ...(prog.reviewed?[ui.badge({
                                label:`${prog.reviewed}/${r.entries} reviewed${prog.needsWork?` · ${prog.needsWork} rework`:''}`,
                                tone:prog.needsWork?'gold':'mint'
                            })]:[])
                        ),
                        ui.el('span',{class:'font-mono text-2xs text-muted'},`${r.entries} ${r.entries===1?'asset':'assets'}${r.issues?` · ${r.issues} issues`:''}`)
                    ),
                    ui.el('strong',{class:'text-sm font-semibold text-ink'},r.title),
                    r.description?ui.el('p',{class:'m-0 text-xs text-muted line-clamp-2'},r.description):null,
                    ui.el('span',{class:'font-mono text-2xs text-muted'},`Snapshot ${r.snapshot.slice(0,10)}${r.kinds?.length?' · '+r.kinds.join(', '):''}`)
                ),
                ui.el('div',{class:'flex flex-wrap items-center justify-between gap-1.5 border-t border-edge pt-2'},
                    ui.el('a',{
                        href:r.url,
                        class:'inline-flex items-center rounded-sm border border-mint bg-cue px-2.5 py-1 text-xs font-semibold text-mint hover:opacity-90'
                    },'Open 3D review →'),
                    ui.el('div',{class:'flex flex-wrap items-center gap-1.5'},
                        ui.button({
                            size:'sm',
                            variant:'ghost',
                            label:'Journey',
                            className:'text-2xs py-0.5 px-2',
                            onClick:()=>globalThis.ContentForgeInteraction?.openInspector(`forge:cohort/${r.id}`)
                        }),
                        ui.button({
                            size:'sm',
                            variant:tool.selection.has(`forge:cohort/${r.id}`)?'warn':'secondary',
                            label:tool.selection.has(`forge:cohort/${r.id}`)?'Selected ✓':'+ Select',
                            className:'text-2xs py-0.5 px-2',
                            onClick:()=>tool.selection.toggle(`forge:cohort/${r.id}`)
                        })
                    )
                )
            );
        });

        const pager=ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
            ui.el('span',{role:'status',class:'font-mono text-xs text-muted'},
                isBusy?'Filtering 3D cohort sheets…':
                data.total?`Showing ${curOff+1}–${curOff+data.reviews.length} of ${data.total} cohort sets`:'No cohort sets match these filters.'
            ),
            ui.el('div',{class:'flex items-center gap-2'},
                ui.button({
                    size:'sm',
                    label:'Previous',
                    disabled:curOff===0,
                    onClick:()=>{offset.set(Math.max(0,curOff-pageSize));void loadCohorts();}
                }),
                ui.button({
                    size:'sm',
                    label:'Next',
                    disabled:curOff+data.reviews.length>=data.total,
                    onClick:()=>{offset.set(curOff+pageSize);void loadCohorts();}
                })
            )
        );

        const dynamicComposer=ui.el('details',{class:'rounded-md border border-edge bg-elevated p-3'},
            ui.el('summary',{class:'cursor-pointer text-xs font-semibold text-mint'},'Build dynamic 3D cohort sheet from live asset IDs or targets (1–12 entries)'),
            ui.el('form',{
                class:'grid gap-2 mt-2 m-0 max-w-none',
                onSubmit:async ev=>{
                    ev.preventDefault();
                    const list=builderTargets.peek().split(/[\n,]+/).map(s=>s.trim()).filter(Boolean);
                    if(!list.length){notice.set('Enter 1–12 asset targets or block IDs.');return;}
                    try{
                        const built=await request('/api/reviews/build',{
                            title:builderTitle.peek().trim()||`Dynamic 3D study (${list.length} assets)`,
                            targets:list.slice(0,12)
                        });
                        builderTargets.set('');
                        builderTitle.set('');
                        notice.set(`Built ${built.id} (${built.entries} assets) — opening ${built.url}`);
                        await loadCohorts();
                        location.assign(built.url);
                    }catch(e){notice.set(e.message);}
                }
            },
                ui.el('div',{class:'grid gap-2 sm:grid-cols-2'},
                    ui.input({
                        value:builderTitle,
                        placeholder:'Optional cohort title (e.g. Nether Nylium Study)…',
                        className:'py-1.5 px-2.5 text-xs'
                    }),
                    ui.input({
                        value:builderTargets,
                        placeholder:'minecraft:stone, assets/minecraft/models/block/bedrock.json…',
                        className:'py-1.5 px-2.5 text-xs font-mono'
                    })
                ),
                ui.el('div',{class:'flex items-center justify-end'},
                    ui.button({type:'submit',size:'sm',variant:'primary',label:'Build & Open 3D Sheet',busyLabel:'Building…'})
                )
            )
        );

        host.replaceChildren(
            kpis,
            dynamicComposer,
            ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                searchField,groupSelect,issuesToggle,refreshBtn
            ),
            ...(msg?[ui.el('p',{role:'status',class:'m-0 font-mono text-xs text-mint'},msg)]:[]),
            pager,
            ui.el('div',{class:'grid gap-2 sm:grid-cols-2 lg:grid-cols-3'},...cards),
            ui.el('p',{class:'m-0 text-xs text-muted'},
                'Studio 3D cohort sheets edit retained db/design-properties.json guidance and display matching .forge-workspace/validation Minosoft captures. Release approval remains separate.'
            )
        );
    });

    if(embedded){
        root.append(host);
        void loadCohorts();
        return;
    }

    const detailsEl=ui.el('details',{
        class:'rounded-lg border border-edge bg-surface p-4 mb-4',
        open:location.hash==='#cohorts'
    },
        ui.el('summary',{class:'cursor-pointer font-semibold text-mint'},'3D Cohort Review Sets · Three.js model turntables, design properties & Minosoft validation captures'),
        ui.el('div',{class:'mt-3'},host)
    );
    let loadedOnce=detailsEl.open;
    detailsEl.addEventListener('toggle',()=>{
        if(detailsEl.open){
            if(location.hash!=='#cohorts')history.replaceState(null,'','#cohorts');
            if(!loadedOnce){loadedOnce=true;void loadCohorts();}
        }else if(location.hash==='#cohorts'){
            history.replaceState(null,'',location.pathname);
        }
    });
    root.append(detailsEl);
    if(loadedOnce)void loadCohorts();
});
