// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

const PACK_PALETTES={
    core:{
        label:'Core · Oak & Stone',
        swatches:['#b8945f','#9e7b47','#7c5e33','#594222','#8d8d8d','#6f6f6f','#545454','#3d3d3d','#4e7a3b','#355927','#d6c49a','#262b30']
    },
    seven_kettles:{
        label:'Seven Kettles · Swamp & Tallow',
        swatches:['#243831','#3b5949','#608878','#91d6ba','#f1c486','#d4924c','#8c4a27','#4a2518','#5e3a58','#9c6b8e','#192228','#eff5f2']
    },
    veilstone:{
        label:'Veilstone · Dressed Masonry',
        swatches:['#c9c2b2','#aba290','#8a8170','#696153','#494339','#2f2b24','#758a99','#506473','#d9b26f','#9e7538','#3a4742','#1d2421']
    },
    ashen_winter:{
        label:'Ashen Winter · Frost & Ember',
        swatches:['#d8eef5','#9fcbe0','#6699b8','#3d6480','#22394d','#14212e','#f29f67','#c95d38','#7a2922','#8a8f99','#4f5561','#2a2e36']
    },
    lantern_road:{
        label:'Lantern Road · Hearth & Moss',
        swatches:['#e9bb79','#c78d46','#8f5c28','#573719','#6e8c54','#4a6635','#2f4222','#9c8f7a','#6e6455','#474036','#a6c9c3','#222b29']
    }
};

function sampleImageColors(img,limit=12){
    const c=document.createElement('canvas');
    c.width=Math.min(img.naturalWidth||64,128);
    c.height=Math.min(img.naturalHeight||64,128);
    const ctx=c.getContext('2d');
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(img,0,0,c.width,c.height);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    const hist=new Map();
    let opaque=0;
    for(let i=0;i<data.length;i+=4){
        if(data[i+3]<24)continue;
        opaque++;
        const hex='#'+[data[i],data[i+1],data[i+2]].map(v=>v.toString(16).padStart(2,'0')).join('');
        hist.set(hex,(hist.get(hex)||0)+1);
    }
    const top=[...hist.entries()].sort((a,b)=>b[1]-a[1]).slice(0,limit).map(([hex,n])=>({
        hex,
        share:opaque?Math.max(1,Math.round(n*100/opaque)):0
    }));
    return {width:img.naturalWidth,height:img.naturalHeight,uniqueColors:hist.size,swatches:top};
}

ContentForge.register('palette-dock',(api,{scope=''}={})=>{
    const {ui}=api;
    const initialPack=Object.hasOwn(PACK_PALETTES,scope)?scope:'core';
    const activePack=ui.signal(initialPack);
    const activeHex=ui.signal(PACK_PALETTES[initialPack].swatches[0]);
    const harmonyMode=ui.signal('analogous');
    const copyNotice=ui.signal('');
    const sampled=ui.signal(null);
    const ct=globalThis.ContentForge?.colorTheory;

    let initialPinned=['#9de6c6','#f1c486','#608878','#e9bb79'];
    try{
        const stored=JSON.parse(api.read('pinned')||'null');
        if(Array.isArray(stored)&&stored.every(h=>/^#[0-9a-f]{6}$/i.test(h)))initialPinned=stored.slice(0,18);
    }catch{}
    const pinned=ui.signal(initialPinned);

    function savePinned(next){
        pinned.set(next);
        try{api.write('pinned',JSON.stringify(next));}catch{}
    }

    function selectHex(hex){
        activeHex.set(hex.toLowerCase());
        copyNotice.set('');
    }

    function inspectTexture({pack='core',target,src}){
        if(!target&&!src)return;
        if(Object.hasOwn(PACK_PALETTES,pack))activePack.set(pack);
        const imageSrc=src||(target?.endsWith('.png')?api.assetURL({pack,target}):'/api/asset-thumbnail?'+new URLSearchParams({pack,target}));
        const label=(target||'texture').split('/').at(-1);
        sampled.set({status:'loading',pack,target,label,swatches:[]});
        const img=new Image();
        img.onload=()=>{
            if(api.signal.aborted)return;
            try{
                const info=sampleImageColors(img,12);
                sampled.set({status:'ready',pack,target,label,...info});
                if(info.swatches[0])selectHex(info.swatches[0].hex);
            }catch{
                sampled.set({status:'error',pack,target,label,swatches:[]});
            }
        };
        img.onerror=()=>{
            if(!api.signal.aborted)sampled.set({status:'unavailable',pack,target,label,swatches:[]});
        };
        img.src=imageSrc;
    }

    api.on('palette:inspect',inspectTexture);
    api.on('pack:changed',({pack})=>{
        if(Object.hasOwn(PACK_PALETTES,pack))activePack.set(pack);
    });

    function swatchGrid(host,getList){
        ui.effect(()=>{
            const current=activeHex.get();
            const items=getList();
            host.replaceChildren(...items.map(item=>{
                const hex=typeof item==='string'?item:item.hex;
                const title=typeof item==='string'?hex:`${hex} (${item.share}%)`;
                const btn=document.createElement('button');
                btn.type='button';
                btn.className='cf-swatch';
                btn.style.backgroundColor=hex;
                btn.title=title;
                btn.setAttribute('aria-label','Select color '+title);
                btn.setAttribute('aria-pressed',String(current===hex.toLowerCase()));
                btn.onclick=()=>selectHex(hex);
                return btn;
            }));
        });
        return host;
    }

    const chipPreview=ui.el('span',{class:'inline-block h-6 w-6 rounded-xs border border-edge-strong'});
    ui.effect(()=>{chipPreview.style.backgroundColor=activeHex.get();});

    const sampledHost=ui.el('div',{class:'grid gap-1.5'});
    ui.effect(()=>{
        const s=sampled.get();
        if(!s){
            sampledHost.replaceChildren(
                ui.el('p',{class:'m-0 text-xs text-muted'},'Select any texture or asset tile to extract its dominant pixel swatches.')
            );
            return;
        }
        if(s.status==='loading'){
            const skelGrid=ui.el('div',{class:'cf-swatch-grid','aria-hidden':'true'});
            for(let i=0;i<6;i++)skelGrid.append(ui.el('span',{class:'cf-skeleton-block cf-skeleton-swatch'}));
            sampledHost.replaceChildren(
                ui.el('p',{class:'m-0 font-mono text-2xs text-mint',role:'status'},`Sampling ${s.label}…`),
                skelGrid
            );
            return;
        }
        if(s.status!=='ready'){
            sampledHost.replaceChildren(ui.el('p',{class:'m-0 text-xs text-muted'},`No raster preview to sample for ${s.label}.`));
            return;
        }
        const grid=ui.el('div',{class:'cf-swatch-grid'});
        const current=activeHex.get();
        for(const item of s.swatches){
            const btn=document.createElement('button');
            btn.type='button';
            btn.className='cf-swatch';
            btn.style.backgroundColor=item.hex;
            btn.title=`${item.hex} · ${item.share}%`;
            btn.setAttribute('aria-label',`Sampled swatch ${item.hex}`);
            btn.setAttribute('aria-pressed',String(current===item.hex.toLowerCase()));
            btn.onclick=()=>selectHex(item.hex);
            grid.append(btn);
        }
        sampledHost.replaceChildren(
            ui.el('div',{class:'flex items-center justify-between gap-1'},
                ui.el('strong',{class:'text-xs font-semibold text-ink truncate'},s.label),
                ui.el('span',{class:'font-mono text-2xs text-muted'},`${s.width}×${s.height}`)
            ),
            ui.el('span',{class:'font-mono text-2xs text-muted'},`${s.uniqueColors} unique opaque colors`),
            grid,
            s.target?.endsWith('.png')?ui.el('a',{
                href:api.paintURL({pack:s.pack,target:s.target}),
                class:'inline-flex items-center justify-center rounded-sm border border-edge bg-bg px-2.5 py-1 text-xs font-semibold text-mint hover:border-mint'
            },'Open in Pixel painter ↗'):null
        );
    });

    const refGrid=swatchGrid(ui.el('div',{class:'cf-swatch-grid'}),()=>(PACK_PALETTES[activePack.get()]||PACK_PALETTES.core).swatches);
    const pinnedGrid=swatchGrid(ui.el('div',{class:'cf-swatch-grid'}),()=>pinned.get());
    const harmonyGrid=swatchGrid(ui.el('div',{class:'cf-swatch-grid'}),()=>{
        if(!ct)return [];
        return ct.generateHarmonySwatches(activeHex.get(),harmonyMode.get()).map(s=>s.hex);
    });
    const oklchReadout=ui.el('span',{class:'font-mono text-2xs text-muted'},()=>{
        if(!ct)return '';
        const info=ct.hexToOklch(activeHex.get());
        return `OKLCH L=${info.L.toFixed(2)} C=${info.C.toFixed(3)} H=${Math.round(info.H)}° (${info.temperature>0.12?'warm':info.temperature<-0.12?'cool':'neutral'})`;
    });

    const layout=ui.el('div',{class:'grid gap-3'},
        ui.el('div',{class:'grid gap-1.5 border-b border-edge pb-2.5'},
            ui.el('span',{class:'cf-nav-label'},'Active swatch'),
            ui.el('div',{class:'flex items-center justify-between gap-2'},
                ui.el('div',{class:'flex items-center gap-2'},
                    chipPreview,
                    ui.el('code',{class:'font-mono text-xs font-semibold text-ink'},activeHex)
                ),
                ui.el('div',{class:'flex items-center gap-1'},
                    ui.button({
                        size:'sm',
                        label:'Copy',
                        onClick:async()=>{
                            try{await navigator.clipboard.writeText(activeHex.peek());copyNotice.set('Copied');}
                            catch{copyNotice.set(activeHex.peek());}
                        }
                    }),
                    ui.button({
                        size:'sm',
                        label:'Pin',
                        onClick:()=>{
                            const h=activeHex.peek();
                            const cur=pinned.peek();
                            if(!cur.includes(h))savePinned([h,...cur].slice(0,18));
                            copyNotice.set('Pinned');
                        }
                    })
                )
            ),
            oklchReadout,
            ui.el('span',{role:'status',hidden:()=>!copyNotice.get(),class:'font-mono text-2xs text-mint'},copyNotice)
        ),
        ui.el('div',{class:'grid gap-1.5 border-b border-edge pb-2.5'},
            ui.el('span',{class:'cf-nav-label'},'Color theory harmony'),
            ui.select({domain:'palette',
                value:harmonyMode,
                'aria-label':'Color harmony rule',
                className:'w-full py-1 px-2 text-xs',
                options:[
                    ['analogous','Analogous progression'],
                    ['complementary','60-30-10 Complementary'],
                    ['split-complementary','Split-complementary'],
                    ['triadic','Triadic accent'],
                    ['value-ramp','5-step OKLCH value ramp']
                ]
            }),
            harmonyGrid
        ),
        ui.el('div',{class:'grid gap-1.5 border-b border-edge pb-2.5'},
            ui.el('span',{class:'cf-nav-label'},'Sampled texture'),
            sampledHost
        ),
        ui.el('div',{class:'grid gap-1.5 border-b border-edge pb-2.5'},
            ui.el('span',{class:'cf-nav-label'},'Pack reference palette'),
            ui.select({domain:'pack',
                value:activePack,
                'aria-label':'Reference palette',
                className:'w-full py-1 px-2 text-xs',
                options:Object.entries(PACK_PALETTES).map(([id,p])=>[id,p.label])
            }),
            refGrid
        ),
        ui.el('div',{class:'grid gap-1.5'},
            ui.el('div',{class:'flex items-center justify-between'},
                ui.el('span',{class:'cf-nav-label'},'Pinned swatches'),
                ui.button({
                    size:'sm',
                    variant:'ghost',
                    label:'Reset',
                    className:'px-1.5 py-0.5 text-2xs',
                    onClick:()=>savePinned(['#9de6c6','#f1c486','#608878','#e9bb79'])
                })
            ),
            pinnedGrid
        )
    );

    api.root.replaceChildren(layout);
});
