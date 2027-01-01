// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

ContentForge.register('enigmatica-explorer',async (tool,{embedded=false,initialMod='',initialPack='',initialPriority='',initialSlot='',onQueueDirective=null}={})=>{
    const {root,ui,request}=tool;
    root.replaceChildren();

    const activeTab=ui.signal('mods');
    const priorityFilter=ui.signal(initialPriority);
    const packFilter=ui.signal(initialPack);
    const slotFilter=ui.signal(initialSlot);
    const queryText=ui.signal('');
    const systemFilter=ui.signal('');
    const roleFilter=ui.signal('');
    const statusFilter=ui.signal('');
    const sortOrder=ui.signal('dependents');
    const overview=ui.signal(null);
    const loadingList=ui.signal(true);
    const errorMsg=ui.signal('');
    const selectedId=ui.signal(initialMod||'');
    const selectedMod=ui.signal(null);
    const loadingMod=ui.signal(false);
    const queueNotice=ui.signal('');
    const selectionTick=ui.signal(0);
    tool.on('selection:changed',()=>selectionTick.update(n=>n+1));

    let searchTimer=null,listTicket=0,modTicket=0;
    tool.cleanup(()=>clearTimeout(searchTimer));

    async function fetchList(){
        const ticket=++listTicket;
        loadingList.set(true);
        errorMsg.set('');
        try{
            const params=new URLSearchParams({
                priority:priorityFilter.peek(),pack:packFilter.peek(),slot:slotFilter.peek(),
                q:queryText.peek(),
                system:systemFilter.peek(),
                role:roleFilter.peek(),
                status:statusFilter.peek(),
                sort:sortOrder.peek(),
                limit:'250'
            });
            const data=await request('/api/enigmatica?'+params.toString());
            if(ticket!==listTicket||tool.signal.aborted)return;
            overview.set(data);
            if(data.available&&!data.mods.length){
                ++modTicket;
                selectedMod.set(null);
                loadingMod.set(false);
            }else if(data.available&&(!selectedMod.peek()||!data.mods.some(m=>m.id===selectedId.peek()))){
                const initialTarget=selectedId.peek()&&data.mods.some(m=>m.id===selectedId.peek())?selectedId.peek():data.mods[0].id;
                void inspectMod(initialTarget);
            }
        }catch(err){
            if(ticket===listTicket&&!tool.signal.aborted)errorMsg.set(err.message);
        }finally{
            if(ticket===listTicket)loadingList.set(false);
        }
    }

    async function inspectMod(id){
        if(!id)return;
        const ticket=++modTicket;
        selectedId.set(id);
        loadingMod.set(true);
        queueNotice.set('');
        try{
            const detail=await request('/api/enigmatica/mod?'+new URLSearchParams({id}));
            if(ticket!==modTicket||tool.signal.aborted)return;
            selectedMod.set(detail);
            if(detail.sampleTextures?.[0]){
                const src='/api/enigmatica/asset?'+new URLSearchParams({jar:detail.jarFile,entry:detail.sampleTextures[0]});
                tool.emit('palette:inspect',{pack:'core',target:detail.sampleTextures[0],src});
            }
        }catch(err){
            if(ticket===modTicket&&!tool.signal.aborted)errorMsg.set(err.message);
        }finally{
            if(ticket===modTicket)loadingMod.set(false);
        }
    }

    function filterBySystem(sysId){
        systemFilter.set(sysId);
        activeTab.set('mods');
        void fetchList();
    }

    function parityTone(st){
        if(st==='integrated'||st==='verified')return 'mint';
        if(st==='in-progress'||st==='cached-1.20.4')return 'gold';
        return 'neutral';
    }

    const bodyHost=ui.el('div',{class:'grid gap-4'});

    function renderModsTab(data){
        const prioritySelect=ui.select({domain:'reference',value:priorityFilter,'aria-label':'Filter by save audit priority',
            options:[['','All priorities'],['P0','P0'],['P1','P1'],['P2','P2']],onChange:()=>fetchList()});
        const packSelect=ui.select({domain:'pack',value:packFilter,'aria-label':'Filter by E2 target pack',
            options:[['','All target packs'],...(data.targets||[]).map(id=>[id,id])],onChange:()=>fetchList()});
        const sysSelect=ui.select({domain:'reference',
            value:systemFilter,
            'aria-label':'Filter by underlying mod support system',
            className:'py-1.5 px-2.5 text-xs',
            options:[
                ['','All support systems ('+data.supportSystems.length+')'],
                ...data.supportSystems.map(s=>[s.id,`${s.label} (${s.modCount})`])
            ],
            onChange:()=>fetchList()
        });
        const roleSelect=ui.select({domain:'actor',
            value:roleFilter,
            'aria-label':'Filter by architectural role',
            className:'py-1.5 px-2.5 text-xs',
            options:[
                ['','All mod roles'],
                ['content-mod','Content mods (blocks/items/assets)'],
                ['code-library-or-server-logic','Code libraries, APIs & server logic'],
                ['coremod-transformer','Coremod ASM transformers'],
                ['client-ui-or-overlay','Client UI & HUD overlays']
            ],
            onChange:()=>fetchList()
        });
        const paritySelect=ui.select({domain:'stack-slot',
            value:statusFilter,
            'aria-label':'Filter by replacement status',
            className:'py-1.5 px-2.5 text-xs',
            options:[
                ['','All parity states'],
                ['in-progress','In progress'],
                ['integrated','Integrated (Fabric / runtime)'],
                ['cached-1.20.4','Cached 1.20.4 JAR available'],
                ['planned','Planned destination'],
                ['unmapped','Unmapped']
            ],
            onChange:()=>fetchList()
        });
        const sortSelect=ui.select({domain:'filter',
            value:sortOrder,
            'aria-label':'Sort Enigmatica 2 mods',
            className:'py-1.5 px-2.5 text-xs',
            options:[
                ['dependents','Most downstream dependents'],
                ['priority','Save audit priority'],
                ['blocks','Most blocks'],
                ['items','Most items'],
                ['assets','Most textures & models'],
                ['meshes','Most 3D OBJ/B3D & Forge blockstates'],
                ['quests','Most quest references'],
                ['size','Largest JAR size'],
                ['name','Name (A–Z)']
            ],
            onChange:()=>fetchList()
        });
        const searchField=ui.input({
            type:'search',
            value:queryText,
            placeholder:`Search ${data.totals.modsIndexed} mods, namespaces or quest chapters…`,
            'aria-label':'Search Enigmatica 2 1.79 mods',
            className:'py-1.5 px-2.5 text-xs w-full',
            onInput:()=>{
                clearTimeout(searchTimer);
                searchTimer=setTimeout(fetchList,160);
            }
        });
        const resetBtn=ui.button({
            size:'sm',
            label:'Reset',
            onClick:()=>{
                queryText.set('');
                priorityFilter.set('');
                packFilter.set('');
                slotFilter.set('');
                systemFilter.set('');
                roleFilter.set('');
                statusFilter.set('');
                sortOrder.set('dependents');
                void fetchList();
            }
        });

        const tableRows=data.mods.map(m=>{
            const active=selectedId.get()===m.id;
            const c=m.counts;
            return ui.el('tr',{
                class:`border-b border-edge cursor-pointer ${active?'bg-cue':'hover:bg-elevated'}`,
                onClick:()=>inspectMod(m.id)
            },
                ui.el('td',{class:'p-2 align-top'},
                    ui.el('button',{
                        type:'button',
                        class:'bg-transparent border-0 p-0 text-left font-semibold text-xs text-mint hover:underline cursor-pointer',
                        onClick:e=>{e.stopPropagation();void inspectMod(m.id);}
                    },m.name),
                    ui.el('div',{class:'font-mono text-2xs text-muted'},`${m.id} · ${m.version}`)
                ),
                ui.el('td',{class:'p-2 align-top font-mono text-2xs text-muted'},
                    `${m.archRole.replaceAll('-',' ')}`,
                    m.coremodPlugin?ui.el('div',{class:'text-gold'},'ASM Coremod'):null,
                    ui.el('div',{},`${m.supportSystems.length} sys`)
                ),
                ui.el('td',{class:'p-2 align-top font-mono text-xs text-ink'},
                    `↑${m.dependencyCount} · ↓${m.requiredByCount}${m.optionalForCount?` (+${m.optionalForCount})`:''}`
                ),
                ui.el('td',{class:'p-2 align-top font-mono text-2xs text-ink'},
                    `${c.blocks} blk · ${c.items} itm`,
                    (c.entities||c.fluids)?ui.el('div',{class:'text-muted'},`${c.entities} ent · ${c.fluids} fl`):null
                ),
                ui.el('td',{class:'p-2 align-top font-mono text-2xs text-ink'},
                    `${c.textures} tex · ${c.recipes} rec`,
                    (c.meshes||c.forgeBlockstates)?ui.el('div',{class:'text-gold'},`${c.meshes} 3D · ${c.forgeBlockstates} fbs`):null
                ),
                ui.el('td',{class:'p-2 align-top'},
                    ui.badge({label:m.replacement.status,tone:parityTone(m.replacement.status)}),
                    ui.el('div',{class:'text-xs text-muted'},[m.port?.audit?.priority,m.port?.target||'Unassigned'].filter(Boolean).join(' · ')),
                    m.port?.lab?ui.el('div',{class:'text-xs text-muted'},m.port.lab.placement?
                        'Placed '+m.port.lab.placement.passed+'/'+m.port.lab.placement.total:'No block fixture'):null
                )
            );
        });

        const listPane=ui.el('div',{class:'grid gap-2 min-w-0'},
            ui.el('div',{class:'flex items-center justify-between gap-2'},
                ui.el('span',{role:'status',class:'font-mono text-xs text-muted'},
                    loadingList.get()?'Filtering Enigmatica 2 index…':`Showing ${data.mods.length} of ${data.query.total} mods · ${data.coverage?.mapped} mapped · ${data.coverage?.audited} audited across E2`
                )
            ),
            ui.el('div',{
                class:'overflow-auto max-h-96 rounded-md border border-edge bg-bg',
                tabindex:'0',
                role:'region',
                'aria-label':'Enigmatica 2 1.79 indexed mods table'
            },
                ui.el('table',{class:'w-full border-collapse text-left text-xs'},
                    ui.el('thead',{},
                        ui.el('tr',{class:'border-b border-edge bg-surface text-2xs font-mono text-muted'},
                            ui.el('th',{class:'p-2 sticky top-0 bg-surface'},'Mod / ID'),
                            ui.el('th',{class:'p-2 sticky top-0 bg-surface'},'Role / Hooks'),
                            ui.el('th',{class:'p-2 sticky top-0 bg-surface'},'Deps ↑ / Blast ↓'),
                            ui.el('th',{class:'p-2 sticky top-0 bg-surface'},'Objects'),
                            ui.el('th',{class:'p-2 sticky top-0 bg-surface'},'Assets'),
                            ui.el('th',{class:'p-2 sticky top-0 bg-surface'},'Parity')
                        )
                    ),
                    ui.el('tbody',{},...tableRows)
                )
            )
        );

        const detailHost=ui.el('div',{class:'rounded-lg border border-edge bg-surface p-4 grid gap-3 min-w-0'});
        if(loadingMod.get()){
            detailHost.append(...ui.skeletonCards(2,{lines:4,withMedia:true}));
        }else if(selectedMod.get()){
            detailHost.append(renderModDetail(selectedMod.get()));
        }else{
            detailHost.append(ui.el('p',{class:'m-0 text-sm text-muted'},'Select any Enigmatica 2 1.79 mod to inspect its support systems, dependencies, objects, and JAR textures.'));
        }

        return ui.el('div',{class:'grid gap-3'},
            ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                ui.el('div',{class:'flex-1 min-w-48'},searchField),prioritySelect,packSelect,sysSelect,
                roleSelect,paritySelect,sortSelect,resetBtn
            ),
            slotFilter.get()?ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                ui.badge({label:slotFilter.get(),tone:'mint'}),
                ui.button({size:'sm',label:'Clear stack slot',onClick:()=>{slotFilter.set('');void fetchList();}})):null,
            listPane,
            detailHost
        );
    }

    function renderModDetail(mod){
        const o=mod.objects||{};
        const a=mod.assets||{};
        const samples=o.samples||{};
        const tc=mod.textureCategories||{};
        const integ=mod.packIntegration||{craftTweakerScripts:[],questItemRefs:0,questChapters:[]};

        const queueBtn=ui.button({
            size:'sm',
            variant:'primary',
            label:'Queue replacement task',
            busyLabel:'Queuing…',
            onClick:async()=>{
                const summaryNote=[
                    `Port / replace Enigmatica 2 1.79 mod ${mod.name} (${mod.id} v${mod.version}, ${mod.jarFile}).`,
                    `Support systems: ${(mod.supportSystemDetails||[]).map(s=>s.label).join(', ')||'Standard FML @Mod'}.`,
                    `Objects: ${o.blockCount} blocks (${o.forgeBlockstateCount} forge_marker v1), ${o.itemCount} items, ${o.entityCount} entities, ${o.fluidCount} fluids, ${o.recipeCount} recipes, ${(a.objMeshes||0)+(a.b3dMeshes||0)} 3D meshes, ${a.textures} textures.`,
                    `Dependencies: ${(mod.dependencies||[]).map(d=>d.id).join(', ')||'none'}. Required by ${mod.requiredBy?.length||0} downstream mods.`
                ].join(' ');
                if(onQueueDirective){
                    onQueueDirective({
                        pack:mod.replacement?.packages?.[0]||'core',
                        scope:'stack-target',
                        target:mod.replacement?.slot||`e2:${mod.id}`,
                        agentRole:'generation',
                        finding:'missing-replacement',
                        note:summaryNote
                    });
                    return;
                }
                try{
                    const saved=await request('/api/directives',{
                        pack:mod.replacement?.packages?.[0]||'core',
                        scope:'stack-target',
                        target:mod.replacement?.slot||`e2:${mod.id}`,
                        agentRole:'generation',
                        priority:mod.requiredBy?.length>=3?'high':'normal',
                        finding:'missing-replacement',
                        note:summaryNote,
                        returnUrl:'/assets#enigmatica'
                    });
                    queueNotice.set(`Queued ${saved.id} (${saved.agentRole}) for ${mod.name}`);
                }catch(err){
                    queueNotice.set(`Error: ${err.message}`);
                }
            }
        });

        const depChip=(id,extra='')=>ui.button({
            size:'sm',
            label:extra?`${id} ${extra}`:id,
            className:'font-mono text-2xs py-0.5 px-2',
            onClick:()=>inspectMod(id)
        });

        const texTiles=(mod.sampleTextures||[]).slice(0,18).map(entry=>{
            const src='/api/enigmatica/asset?'+new URLSearchParams({jar:mod.jarFile,entry});
            const shortName=entry.split('/').at(-1);
            const media=ui.mediaFrame({
                src,
                alt:`${mod.id} ${shortName}`,
                loading:'eager',
                variant:'square',
                fallbackLabel:'Unavailable'
            });
            return ui.el('button',{
                type:'button',
                title:entry,
                class:'grid gap-1 rounded-md border border-edge bg-bg p-1.5 text-left hover:border-mint cursor-pointer min-w-0',
                onClick:()=>tool.emit('palette:inspect',{pack:'core',target:entry,src})
            },
                media.frame,
                ui.el('span',{class:'font-mono text-2xs text-muted truncate block w-full'},shortName.replace(/\.png$/,''))
            );
        });

        const link=(label,href)=>ui.el('a',{href,target:'_blank',rel:'noopener noreferrer',class:'text-mint'},label);
        const spaced=items=>items.flatMap((item,i)=>i?[' · ',item]:[item]);
        const terms=id=>({null:'No license found','LicenseRef-AllRightsReserved':'All rights reserved','LicenseRef-Custom':'Own terms'})[id]??id.replace('LicenseRef-','');
        const sourceRow=s=>ui.el('span',{},
            s.gone?ui.el('span',{class:'text-muted'},s.url):link(s.url.replace('https://github.com/',''),s.url),
            ' · '+s.relation.replace('-',' ')+(s.gone?' · no longer online':'')+(s.archived?' · archived':''),
            ...(s.commit?[
                ' · ',link(s.branch+' at '+s.commit.slice(0,8),s.url+'/tree/'+s.commit),
                ' · '+terms(s.license)+(s.licenseFrom?' ('+s.licenseFrom+')':'')+(s.licenseNow?', now '+terms(s.licenseNow):''),
                s.note?' · '+s.note:''
            ]:[])
        );
        const origin=mod.upstream?ui.el('div',{class:'grid gap-1 text-xs'},
            ui.el('strong',{},'Origin'),
            ui.el('span',{},'By ',...spaced(mod.upstream.authors.map(a=>a.url?link(a.name,a.url):a.name))),
            ...mod.upstream.sources.map(sourceRow),
            mod.upstream.sources.length?null:ui.el('span',{class:'text-muted'},'No public source found'),
            ui.el('span',{},...spaced(mod.upstream.contacts.map(c=>link(c.kind[0].toUpperCase()+c.kind.slice(1),c.url))))
        ):null;

        const sampleSection=(label,items,fmt)=>items?.length?ui.el('details',{class:'m-0 border-t border-edge pt-2'},
            ui.el('summary',{class:'text-xs font-semibold text-mint cursor-pointer'},`${label} (${items.length} shown)`),
            ui.el('div',{class:'mt-2 flex flex-wrap gap-1.5'},
                ...items.map(item=>ui.badge({label:fmt(item),tone:'neutral'}))
            )
        ):null;

        return ui.el('div',{class:'grid gap-3'},
            ui.el('div',{class:'flex flex-wrap items-start justify-between gap-3 border-b border-edge pb-3'},
                ui.el('div',{class:'grid gap-1 min-w-0'},
                    ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                        ui.el('h3',{class:'m-0 text-lg font-semibold text-ink'},mod.name),
                        ui.badge({label:`${mod.id} · ${mod.version}`,tone:'mint'}),
                        ui.badge({label:mod.archRole,tone:'neutral'}),
                        ui.badge({label:`Parity: ${mod.replacement?.status||'unmapped'}`,tone:parityTone(mod.replacement?.status)})
                    ),
                    mod.port?ui.el('div',{class:'grid gap-1 text-xs'},
                        ui.el('strong',{},mod.port.target||'Unassigned'),
                        ui.el('span',{},mod.port.reasons.join(' · ')),
                        mod.port.audit?ui.el('span',{class:'text-muted'},
                            `${mod.port.audit.priority} · ${mod.port.audit.cells.toLocaleString()} saved blocks · ${mod.port.audit.tiles.toLocaleString()} block entities · ${mod.port.audit.stacks} player stacks · audited ${mod.port.audit.generatedAt.slice(0,10)}`):null,
                        mod.port.lab?ui.el('div',{class:'grid gap-1'},
                            ui.el('strong',{},'Fabric lab · '+mod.port.lab.generatedAt.slice(0,10)),
                            ui.el('span',{},mod.port.lab.placement?
                                [`Placement ${mod.port.lab.placement.passed}/${mod.port.lab.placement.total}`,
                                    ...mod.port.lab.probes.map(p=>p.probe+' '+p.passed+'/'+p.total+(p.failed?' ('+p.failed+' failed)':''))].join(' · ')
                                :'No block fixture. Verify the client or service separately.')):null,
                        ui.el('strong',{},'Acceptance check'),
                        ui.el('span',{},mod.port.next),
                        ...(mod.port.exercises||[]).map(c=>ui.el('a',{href:c.url,class:'text-mint'},'Test corner · '+c.label+' →'))):null,
                    origin,
                    mod.description?ui.el('p',{class:'m-0 text-xs text-muted'},mod.description):null,
                    ui.el('div',{class:'font-mono text-2xs text-muted'},
                        `JAR: ${mod.jarFile} (${(mod.sizeBytes/1024).toFixed(1)} KiB · ${mod.classCount.toLocaleString()} classes) · Namespaces: ${(mod.namespaces||[]).join(', ')||'none'}${mod.overridesMinecraft?' · OVERRIDES MINECRAFT':''}`
                    )
                ),
                ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                    mod.port?.assetPacks?.[0]?ui.el('a',{
                        href:`/assets#pack=${encodeURIComponent(mod.port.assetPacks[0])}`,
                        class:'inline-flex items-center rounded-sm border border-edge bg-bg px-2.5 py-1 text-xs font-semibold text-mint hover:border-mint'
                    },`Open ${mod.port.assetPacks[0]} →`):null,
                    queueBtn,
                    ui.button({
                        size:'sm',
                        variant:'secondary',
                        label:'Journey',
                        onClick:()=>globalThis.ContentForgeInteraction?.openInspector(`forge:reference/enigmatica2/${mod.id}`)
                    }),
                    ui.button({
                        size:'sm',
                        variant:tool.selection.has(`forge:reference/enigmatica2/${mod.id}`)?'warn':'secondary',
                        label:tool.selection.has(`forge:reference/enigmatica2/${mod.id}`)?'Selected ✓':'+ Select',
                        onClick:()=>tool.selection.toggle(`forge:reference/enigmatica2/${mod.id}`)
                    })
                )
            ),
            queueNotice.get()?ui.el('p',{role:'status',class:'m-0 font-mono text-xs text-mint'},queueNotice.get()):null,
            (mod.coremodPlugin||mod.accessTransformer||mod.mixinConfigs)?ui.el('div',{class:'rounded-md border border-gold bg-bg p-2.5 font-mono text-2xs text-gold grid gap-1'},
                mod.coremodPlugin?ui.el('div',{},`FMLCorePlugin (ASM Bytecode Transformer): ${mod.coremodPlugin}`):null,
                mod.accessTransformer?ui.el('div',{},`Access Transformer (AT): ${mod.accessTransformer}`):null,
                mod.mixinConfigs?ui.el('div',{},`Mixin Configs: ${mod.mixinConfigs}`):null
            ):null,
            ui.el('div',{class:'grid gap-1.5'},
                ui.el('span',{class:'font-mono text-2xs uppercase text-muted'},'Underlying Mod Support Systems & Runtime Hooks'),
                ui.el('div',{class:'flex flex-wrap gap-1.5'},
                    ...(mod.supportSystemDetails?.length?mod.supportSystemDetails.map(s=>ui.button({
                        size:'sm',
                        label:`${s.label} (${s.modCount})`,
                        className:'text-2xs py-0.5 px-2',
                        onClick:()=>filterBySystem(s.id)
                    })):[ui.badge({label:'Standard Forge 1.12.2 FML @Mod (declarative)',tone:'neutral'})])
                )
            ),
            ui.el('div',{class:'grid gap-3 sm:grid-cols-2'},
                ui.el('div',{class:'rounded-md border border-edge bg-bg p-3 grid gap-1.5 content-start'},
                    ui.el('span',{class:'font-mono text-2xs uppercase text-mint'},`Upstream Dependencies (${mod.dependencies?.length||0})`),
                    ui.el('div',{class:'flex flex-wrap gap-1.5'},
                        ...(mod.dependencies?.length?mod.dependencies.map(d=>depChip(d.id,d.kind==='required'?'req':'opt')):[ui.el('span',{class:'text-xs text-muted'},'No mod dependencies (Forge base only)')])
                    )
                ),
                ui.el('div',{class:'rounded-md border border-edge bg-bg p-3 grid gap-1.5 content-start'},
                    ui.el('span',{class:'font-mono text-2xs uppercase text-mint'},`Downstream Dependents (${(mod.requiredBy?.length||0)+(mod.optionalFor?.length||0)})`),
                    ui.el('div',{class:'flex flex-wrap gap-1.5'},
                        ...((mod.requiredBy?.length||mod.optionalFor?.length)?[
                            ...(mod.requiredBy||[]).map(id=>depChip(id,'req')),
                            ...(mod.optionalFor||[]).slice(0,18).map(id=>depChip(id,'opt'))
                        ]:[ui.el('span',{class:'text-xs text-muted'},'Leaf content mod (no downstream mods depend on it)')])
                    )
                )
            ),
            ui.el('div',{class:'grid gap-2 sm:grid-cols-2'},
                ui.el('div',{class:'rounded-md border border-edge bg-bg p-3 grid gap-1'},
                    ui.el('span',{class:'font-mono text-2xs uppercase text-muted'},'Registered Objects & Data'),
                    ui.el('div',{class:'font-mono text-xs text-ink'},
                        `Blocks: ${o.blockCount} (${o.blockstateCount} blockstates · ${o.forgeBlockstateCount} forge_marker v1) · Items: ${o.itemCount} (${o.itemModelCount} models)`
                    ),
                    ui.el('div',{class:'font-mono text-2xs text-muted'},
                        `Entities: ${o.entityCount} · Fluids/Gases: ${o.fluidCount} · Recipes: ${o.recipeCount} · Loot tables: ${o.lootTableCount} · Advancements: ${o.advancementCount} · Enchantments: ${o.enchantmentCount} · Effects: ${o.effectCount} · Tabs: ${o.creativeTabCount}`
                    )
                ),
                ui.el('div',{class:'rounded-md border border-edge bg-bg p-3 grid gap-1'},
                    ui.el('span',{class:'font-mono text-2xs uppercase text-muted'},'Assets, 3D Geometry & Pack Overrides'),
                    ui.el('div',{class:'font-mono text-xs text-ink'},
                        `Textures: ${a.textures} (blk ${tc.blocks||0} · itm ${tc.items||0} · ent ${tc.entity||0} · gui ${tc.gui||0} · mdl ${tc.models||0}) · Animated/CTM .mcmeta: ${a.textureMcmeta||0}`
                    ),
                    ui.el('div',{class:'font-mono text-2xs text-muted'},
                        `3D Meshes: ${a.objMeshes||0} OBJ + ${a.b3dMeshes||0} B3D · Shaders: ${a.shaders||0} · Sounds: ${o.soundEventCount||0} events (${a.soundsOgg||0} .ogg) · Quests: ${integ.questItemRefs} refs (${integ.questChapters.length} chapters) · Scripts: ${integ.craftTweakerScripts.length} .zs`
                    )
                )
            ),
            (integ.questChapters.length||integ.craftTweakerScripts.length)?ui.el('div',{class:'flex flex-wrap items-center gap-1.5 font-mono text-2xs'},
                ...integ.questChapters.map(ch=>ui.badge({label:`Quest: ${ch}`,tone:'gold'})),
                ...integ.craftTweakerScripts.map(sc=>ui.badge({label:`Script: ${sc}`,tone:'mint'}))
            ):null,
            texTiles.length?ui.el('div',{class:'grid gap-2'},
                ui.el('span',{class:'font-mono text-2xs uppercase text-muted'},'Live JAR Textures (click any tile to extract dominant pixel swatches into Palette dock)'),
                ui.el('div',{class:'cf-tex-grid'},...texTiles)
            ):null,
            sampleSection('Named Blocks',samples.blocks,x=>`${x.name} (${x.key})`),
            sampleSection('Named Items',samples.items,x=>`${x.name} (${x.key})`),
            sampleSection('Entities & Mobs',samples.entities,x=>`${x.name} (${x.key})`),
            sampleSection('Fluids & Gases',samples.fluids,x=>`${x.name} (${x.key})`),
            sampleSection('3D OBJ / B3D Mesh Files',mod.meshFiles,x=>x.replace(/^assets\//,'')),
            sampleSection('JSON Recipes',samples.recipes,x=>x),
            sampleSection('Sound Events',samples.soundEvents,x=>x)
        );
    }

    function renderSystemsTab(data){
        const groups=['loader','language','framework','rendering','capability','worldgen'];
        const groupTitles={
            loader:'Loader & Bytecode Hooking Systems',
            language:'JVM Language Adapters',
            framework:'Shared Mod Frameworks & Base Libraries',
            rendering:'Rendering, Geometry & Blockstate Pipelines',
            capability:'Energy, Fluid, Network & Gameplay APIs',
            worldgen:'World Generation & Dimension Subsystems'
        };
        return ui.el('div',{class:'grid gap-4'},
            ...groups.map(g=>{
                const items=data.supportSystems.filter(s=>s.group===g);
                if(!items.length)return null;
                return ui.el('div',{class:'grid gap-2'},
                    ui.el('h3',{class:'m-0 text-sm font-semibold text-mint'},groupTitles[g]||g),
                    ui.el('div',{class:'grid gap-2 sm:grid-cols-2'},
                        ...items.map(s=>ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-1.5 content-start'},
                            ui.el('div',{class:'flex items-center justify-between gap-2'},
                                ui.el('strong',{class:'text-xs font-semibold text-ink'},s.label),
                                ui.button({
                                    size:'sm',
                                    label:`${s.modCount} mods →`,
                                    className:'text-2xs py-0.5 px-2',
                                    onClick:()=>filterBySystem(s.id)
                                })
                            ),
                            ui.el('div',{class:'font-mono text-2xs text-muted'},s.mods.slice(0,14).join(', ')+(s.mods.length>14?` +${s.mods.length-14} more`:''))
                        ))
                    )
                );
            }),
            ui.el('div',{class:'grid gap-2'},
                ui.el('h3',{class:'m-0 text-sm font-semibold text-mint'},'Top Foundation Libraries Ranked by Downstream Blast Radius'),
                ui.el('div',{class:'grid gap-2 sm:grid-cols-2'},
                    ...data.foundationLibraries.slice(0,24).map(lib=>ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 flex items-center justify-between gap-2'},
                        ui.el('div',{class:'grid gap-0.5 min-w-0'},
                            ui.el('strong',{class:'text-xs font-semibold text-ink'},`${lib.name} (${lib.id})`),
                            ui.el('span',{class:'font-mono text-2xs text-muted'},`Required by ${lib.requiredByCount} mods · Optional for ${lib.optionalForCount} mods`)
                        ),
                        ui.button({
                            size:'sm',
                            label:'Inspect',
                            className:'text-2xs py-0.5 px-2',
                            onClick:()=>{activeTab.set('mods');void inspectMod(lib.id);}
                        })
                    ))
                )
            )
        );
    }

    function renderOverridesTab(data){
        const ov=data.overrides;
        return ui.el('div',{class:'grid gap-4'},
            ui.el('div',{class:'grid gap-2'},
                ui.el('h3',{class:'m-0 text-sm font-semibold text-mint'},`BetterQuesting Progression Chapters (${ov.questChapters.length})`),
                ui.el('div',{class:'grid gap-2 sm:grid-cols-2'},
                    ...ov.questChapters.map(ch=>ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-1.5 content-start'},
                        ui.el('div',{class:'flex items-center justify-between gap-2'},
                            ui.el('strong',{class:'text-xs font-semibold text-ink'},ch.name),
                            ui.badge({label:`${ch.questCount} quests`,tone:'gold'})
                        ),
                        ch.description?ui.el('p',{class:'m-0 text-2xs text-muted'},ch.description.slice(0,140)):null,
                        ui.el('div',{class:'flex flex-wrap gap-1'},
                            ...ch.primaryMods.map(m=>ui.button({
                                size:'sm',
                                label:m,
                                className:'font-mono text-2xs py-0.5 px-1.5',
                                onClick:()=>{activeTab.set('mods');void inspectMod(m);}
                            }))
                        )
                    ))
                )
            ),
            ui.el('div',{class:'grid gap-2'},
                ui.el('h3',{class:'m-0 text-sm font-semibold text-mint'},`CraftTweaker & ModTweaker Unification Scripts (${ov.scriptCount} .zs files · ${ov.oreDictTagCount} OreDict tags · ${ov.fluidHookCount} fluid hooks)`),
                ui.el('div',{class:'flex flex-wrap gap-1.5'},
                    ...ov.modtweakerHandlers.map(h=>ui.badge({label:`mods.${h}.*`,tone:'mint'}))
                ),
                ui.el('div',{
                    class:'overflow-auto max-h-64 rounded-md border border-edge bg-bg',
                    tabindex:'0',
                    role:'region',
                    'aria-label':'CraftTweaker ZenScript files'
                },
                    ui.el('table',{class:'w-full border-collapse text-left text-xs'},
                        ui.el('thead',{},
                            ui.el('tr',{class:'border-b border-edge bg-surface font-mono text-2xs text-muted'},
                                ui.el('th',{class:'p-2'},'Script'),
                                ui.el('th',{class:'p-2'},'Lines'),
                                ui.el('th',{class:'p-2'},'Item Refs'),
                                ui.el('th',{class:'p-2'},'Mods Touched')
                            )
                        ),
                        ui.el('tbody',{},
                            ...ov.scripts.map(s=>ui.el('tr',{class:'border-b border-edge'},
                                ui.el('td',{class:'p-2 font-mono text-xs text-ink'},s.file),
                                ui.el('td',{class:'p-2 font-mono text-2xs text-muted'},String(s.lines)),
                                ui.el('td',{class:'p-2 font-mono text-2xs text-ink'},String(s.itemRefs)),
                                ui.el('td',{class:'p-2 font-mono text-2xs text-muted'},s.modsTouched.slice(0,10).join(', ')+(s.modsTouched.length>10?` +${s.modsTouched.length-10}`:''))
                            ))
                        )
                    )
                )
            ),
            ui.el('div',{class:'grid gap-3 sm:grid-cols-2'},
                ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-2 content-start'},
                    ui.el('h3',{class:'m-0 text-sm font-semibold text-mint'},`Multiblock & Guide Schematics (${ov.schematicCount})`),
                    ui.el('div',{
                        class:'overflow-auto max-h-56 grid gap-1 pr-1',
                        tabindex:'0',
                        role:'region',
                        'aria-label':'Enigmatica 2 schematics'
                    },
                        ...ov.schematics.map(sc=>ui.el('div',{class:'flex items-center justify-between gap-2 border-b border-edge pb-1 font-mono text-2xs'},
                            ui.el('span',{class:'text-ink truncate'},`${sc.group} / ${sc.name}`),
                            ui.el('span',{class:'text-muted'},sc.width?`${sc.width}×${sc.height}×${sc.length}`:`${Math.max(1,Math.round(sc.sizeBytes/1024))} KiB`)
                        ))
                    )
                ),
                ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-2 content-start'},
                    ui.el('h3',{class:'m-0 text-sm font-semibold text-mint'},`CoFH World Custom Ore Distribution (${ov.cofhOres.length} veins)`),
                    ui.el('div',{
                        class:'overflow-auto max-h-56 grid gap-1 pr-1',
                        tabindex:'0',
                        role:'region',
                        'aria-label':'CoFH World custom ore veins'
                    },
                        ...ov.cofhOres.map(ore=>ui.el('div',{class:'flex items-center justify-between gap-2 border-b border-edge pb-1 font-mono text-2xs'},
                            ui.el('span',{class:'text-ink truncate'},`${ore.id} (${ore.file})`),
                            ui.el('span',{class:'text-muted'},`Y ${ore.minHeight??'?'}..${ore.maxHeight??'?'} · size ${ore.clusterSize??'?'}`)
                        ))
                    )
                )
            )
        );
    }

    ui.effect(()=>{
        const err=errorMsg.get();
        const data=overview.get();
        const tab=activeTab.get();
        // Subscribe to selectedId, selectedMod, loadingMod, loadingList, queueNotice, selectionTick
        selectedId.get();selectedMod.get();loadingMod.get();loadingList.get();queueNotice.get();selectionTick.get();

        if(err){
            bodyHost.replaceChildren(ui.loadState({
                state:'error',
                title:'Could not load Enigmatica 2 1.79 index',
                detail:err,
                onRetry:fetchList
            }));
            return;
        }
        if(!data){
            bodyHost.replaceChildren(...ui.skeletonCards(3,{lines:4}));
            return;
        }
        if(!data.available){
            bodyHost.replaceChildren(ui.loadState({
                state:'empty',
                title:'Enigmatica 2 1.79 index not generated yet',
                detail:'Run `npm run enigmatica -- sync` to resolve, download, and index all 239 Enigmatica 2 1.79 JARs and overrides.',
                retryLabel:'Check again',
                onRetry:fetchList
            }));
            return;
        }

        const t=data.totals;
        const kpis=ui.el('div',{class:'grid gap-2 sm:grid-cols-4'},
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${data.pack.minecraft} · ${data.pack.loader}`),
                ui.el('strong',{class:'text-lg font-bold text-ink'},`${t.modsIndexed} Mods`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${Math.round(t.totalJarBytes/1024/1024)} MiB · ${t.namespaces} namespaces`)
            ),
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Runtime & Support Systems'),
                ui.el('strong',{class:'text-lg font-bold text-mint'},`${data.supportSystems.length} Systems`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${t.coremods} ASM coremods · ${t.accessTransformers} ATs`)
            ),
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Registered Content Objects'),
                ui.el('strong',{class:'text-lg font-bold text-ink'},`${t.blocks.toLocaleString()} Blk · ${t.items.toLocaleString()} Itm`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${t.entities} entities · ${t.fluids} fluids · ${t.recipes.toLocaleString()} recipes`)
            ),
            ui.el('div',{class:'rounded-md border border-edge bg-surface p-3 grid gap-0.5'},
                ui.el('span',{class:'font-mono text-2xs text-muted'},'Assets & Pack Glue'),
                ui.el('strong',{class:'text-lg font-bold text-gold'},`${t.textures.toLocaleString()} Textures`),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${t.objMeshes+t.b3dMeshes} 3D meshes · ${data.overrides.questChapters.length} quest chapters · ${data.overrides.scriptCount} .zs`)
            )
        );

        const tabBtn=(id,label)=>ui.button({
            size:'sm',
            variant:tab===id?'primary':'secondary',
            label,
            'aria-pressed':String(tab===id),
            onClick:()=>activeTab.set(id)
        });

        bodyHost.replaceChildren(
            kpis,
            ui.el('div',{class:'flex flex-wrap items-center gap-2 border-b border-edge pb-2'},
                tabBtn('mods',`Mods, Objects & JAR Textures (${t.modsIndexed})`),
                tabBtn('systems',`Mod Support Systems & Base Libraries (${data.supportSystems.length})`),
                tabBtn('overrides',`Quests, Scripts, Schematics & OreGen (${data.overrides.questChapters.length} ch / ${data.overrides.scriptCount} .zs)`)
            ),
            tab==='systems'?renderSystemsTab(data):tab==='overrides'?renderOverridesTab(data):renderModsTab(data)
        );
    });

    if(embedded){
        root.append(bodyHost);
        void fetchList();
        return;
    }

    const detailsEl=ui.el('details',{
        class:'rounded-lg border border-edge bg-surface p-4 mb-4',
        open:location.hash==='#enigmatica'
    },
        ui.el('summary',{class:'cursor-pointer font-semibold text-mint'},'Enigmatica 2 1.79 Reference Index · 239 mods, support systems, dependencies, objects & JAR assets'),
        ui.el('div',{class:'mt-3'},bodyHost)
    );
    let loadedOnce=detailsEl.open;
    detailsEl.addEventListener('toggle',()=>{
        if(detailsEl.open){
            if(location.hash!=='#enigmatica')history.replaceState(null,'','#enigmatica');
            if(!loadedOnce){loadedOnce=true;void fetchList();}
        }else if(location.hash==='#enigmatica'){
            history.replaceState(null,'',location.pathname);
        }
    });
    root.append(detailsEl);
    if(loadedOnce)void fetchList();
});
