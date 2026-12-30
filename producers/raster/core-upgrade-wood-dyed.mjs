// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Wave 5 Core Texture Upgrade — Shard 2 (core-upgrade-wood-dyed):
// Replaces 285 wood, dyed, glass, candle, and ice textures with bespoke 16x16
// pixel art + synced LabPBR 1.3 (_n.png / _s.png) companions.
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {DYE_PALETTE,makeCanvas,makeRng,mixRgb,shadeRgb} from './pixel-canvas.mjs';
import {decodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
import {loadConfig,repoRoot} from '../../scripts/config.mjs';
import {containedPath} from '../../scripts/asset-files.mjs';

const WOOD_PALETTES=Object.freeze({
    oak:{hi:[188,150,94],mid:[158,120,72],dark:[116,84,48],barkHi:[128,98,64],barkMid:[104,76,48],barkDark:[72,52,32]},
    petrified_oak:{hi:[164,148,124],mid:[136,120,98],dark:[98,86,68],barkHi:[124,112,94],barkMid:[96,86,72],barkDark:[68,60,50]},
    spruce:{hi:[134,96,56],mid:[108,74,40],dark:[76,50,26],barkHi:[84,60,38],barkMid:[62,44,28],barkDark:[42,28,18]},
    birch:{hi:[224,208,162],mid:[198,180,132],dark:[164,146,102],barkHi:[236,232,222],barkMid:[212,208,196],barkDark:[56,54,48]},
    jungle:{hi:[184,132,96],mid:[156,106,72],dark:[118,76,48],barkHi:[112,92,56],barkMid:[88,70,40],barkDark:[58,44,24]},
    acacia:{hi:[194,108,58],mid:[168,88,44],dark:[126,62,28],barkHi:[124,114,102],barkMid:[96,88,78],barkDark:[64,58,52]},
    dark_oak:{hi:[96,64,36],mid:[72,46,24],dark:[48,30,16],barkHi:[78,56,34],barkMid:[58,40,24],barkDark:[38,26,14]},
    mangrove:{hi:[148,74,62],mid:[118,52,44],dark:[84,34,28],barkHi:[104,76,58],barkMid:[82,58,44],barkDark:[54,36,28]},
    cherry:{hi:[238,186,184],mid:[218,158,156],dark:[182,122,124],barkHi:[88,54,66],barkMid:[64,38,48],barkDark:[44,24,34]},
    bamboo:{hi:[212,188,82],mid:[188,162,58],dark:[148,122,38],barkHi:[142,194,54],barkMid:[106,154,42],barkDark:[72,112,28]},
    crimson:{hi:[148,58,92],mid:[116,42,72],dark:[82,26,50],barkHi:[174,48,78],barkMid:[122,32,56],barkDark:[74,18,36]},
    warped:{hi:[62,158,144],mid:[42,124,114],dark:[26,88,82],barkHi:[52,186,166],barkMid:[34,132,122],barkDark:[22,84,80]}
});

const DYE_NAMES=Object.keys(DYE_PALETTE).sort((a,b)=>b.length-a.length);
const WOOD_NAMES=Object.keys(WOOD_PALETTES).sort((a,b)=>b.length-a.length);

function matchDye(name){
    for(const d of DYE_NAMES){
        if(name.startsWith(`${d}_`))return d;
    }
    return null;
}

function matchWood(name){
    const clean=name.replace(/^stripped_/,'');
    for(const w of WOOD_NAMES){
        if(clean===w||clean.startsWith(`${w}_`))return w;
    }
    return null;
}

function renderWoodPlanks(target,wood,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const pal=WOOD_PALETTES[wood];
    const joints=[5,12,3,10];
    for(let row=0;row<4;row++){
        const y0=row*4;
        const jx=joints[row];
        for(let ly=0;ly<4;ly++){
            const y=y0+ly;
            for(let x=0;x<w;x++){
                let col=pal.mid;
                if(ly===3||x===jx)col=pal.dark;
                else if(ly===0)col=pal.hi;
                else if(rng()>0.68)col=shadeRgb(pal.mid,ly===1?10:-10);
                c.put(x,y,col);
            }
        }
    }
    return {bytes:c.toPNG(),recipe:'wood-planks-course-v1'};
}

function renderBambooSpecial(target,name,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const pal=WOOD_PALETTES.bamboo;

    if(name==='bamboo_mosaic'){
        for(let y=0;y<h;y++){
            for(let x=0;x<w;x++){
                const bx=Math.floor(x/4),by=Math.floor(y/4);
                const lx=x%4,ly=y%4;
                const horiz=((bx+by)&1)===0;
                const seam=horiz?(ly===3||lx===0):(lx===3||ly===0);
                const hi=horiz?(ly===0):(lx===0);
                let col=seam?pal.dark:hi?pal.hi:pal.mid;
                col=shadeRgb(col,Math.round((rng()-0.5)*10));
                c.put(x,y,col);
            }
        }
        return {bytes:c.toPNG(),recipe:'bamboo-woven-stalk-v1'};
    }

    const stripped=name==='stripped_bamboo_block';
    const hi=stripped?pal.hi:pal.barkHi;
    const mid=stripped?pal.mid:pal.barkMid;
    const dark=stripped?pal.dark:pal.barkDark;
    const cols=name==='bamboo'?8:4;
    const culmW=Math.floor(w/cols);
    const nodeOffsets=cols===8?[3,11,5,13,2,10,6,14]:[2,10,5,13];

    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const ci=Math.floor(x/culmW);
            const lx=x%culmW;
            const nodeY=nodeOffsets[ci%nodeOffsets.length];
            const isNode=y===nodeY||y===(nodeY+7)%16;
            let col=lx===culmW-1?dark:lx===0?hi:mid;
            if(isNode)col=shadeRgb(col,y===nodeY?26:-22);
            else col=shadeRgb(col,Math.round((rng()-0.5)*10));
            c.put(x,y,col);
        }
    }
    return {bytes:c.toPNG(),recipe:'bamboo-woven-stalk-v1'};
}

function renderWoodBark(target,name,wood,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const pal=WOOD_PALETTES[wood];
    const stripped=name.startsWith('stripped_');

    if(stripped){
        for(let y=0;y<h;y++){
            for(let x=0;x<w;x++){
                const band=(x%4===0)?-10:(x%4===2)?10:0;
                const fiber=(Math.sin((y+x*2)*0.4)>0.55)?8:-4;
                c.put(x,y,shadeRgb(pal.mid,band+fiber+Math.round((rng()-0.5)*8)));
            }
        }
        return {bytes:c.toPNG(),recipe:'wood-bark-grain-v1'};
    }

    if(wood==='birch'){
        c.fill(pal.barkMid);
        c.jitter(rng,10);
        for(const [lx,ly,len] of [[1,2,4],[9,4,5],[3,7,6],[11,10,4],[0,13,3],[8,14,5]]){
            for(let i=0;i<len;i++){
                c.put((lx+i)%w,ly,pal.barkDark);
                if(ly+1<h&&i>0&&i<len-1)c.put((lx+i)%w,ly+1,shadeRgb(pal.barkMid,-24));
            }
        }
        return {bytes:c.toPNG(),recipe:'wood-bark-grain-v1'};
    }

    if(wood==='cherry'){
        for(let y=0;y<h;y++){
            for(let x=0;x<w;x++){
                const band=y%4===0;
                const lenticel=y%4===1&&((x+Math.floor(y/4)*5)%7<3);
                const col=band?pal.barkDark:lenticel?pal.barkHi:pal.barkMid;
                c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*10)));
            }
        }
        return {bytes:c.toPNG(),recipe:'wood-bark-grain-v1'};
    }

    if(wood==='crimson'||wood==='warped'){
        for(let y=0;y<h;y++){
            for(let x=0;x<w;x++){
                const wave=Math.sin((x*1.1)+Math.sin(y*0.45)*1.8);
                const col=wave>0.48?pal.barkHi:wave>-0.25?pal.barkMid:pal.barkDark;
                c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*12)));
            }
        }
        return {bytes:c.toPNG(),recipe:'wood-bark-grain-v1'};
    }

    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const ridge=(x+Math.floor(y/5))%4;
            let col=ridge===0?pal.barkDark:ridge===1?pal.barkHi:pal.barkMid;
            if((x*7+y*3)%19===0)col=pal.barkDark;
            c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*12)));
        }
    }
    return {bytes:c.toPNG(),recipe:'wood-bark-grain-v1'};
}

function renderStrippedLogTop(target,wood,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const pal=WOOD_PALETTES[wood];
    const cx=w/2-0.5,cy=h/2-0.5;
    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const d=Math.max(Math.abs(x-cx),Math.abs(y-cy))*0.65+Math.hypot(x-cx,y-cy)*0.35;
            let col=pal.hi;
            if(d>6.7)col=pal.dark;
            else if(d>5.6)col=pal.mid;
            else if(Math.floor(d*1.6)%2===0)col=pal.mid;
            if(d<1.6)col=pal.dark;
            c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*8)));
        }
    }
    return {bytes:c.toPNG(),recipe:'wood-ring-cross-section-v1'};
}

function renderDoorOrSign(target,name,wood,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const pal=WOOD_PALETTES[wood];

    if(name.endsWith('_door')){
        c.fill(pal.mid);
        c.jitter(rng,8);
        c.boxOutline(0,0,w,h,pal.dark);
        c.boxOutline(1,1,w-2,h-2,pal.hi);
        c.rect(2,7,w-4,2,pal.dark);
        // Upper recessed panel / window lattice
        c.rect(3,3,w-6,3,shadeRgb(pal.hi,14));
        c.rect(4,4,w-8,1,pal.dark);
        // Lower recessed plank panel
        c.rect(3,10,w-6,4,pal.dark);
        c.rect(4,11,w-8,2,pal.mid);
        // Metal handle & hinge hardware
        c.rect(12,8,2,2,[188,194,202]);
        c.put(12,8,[226,232,238]);
        c.rect(1,3,1,2,[134,140,148]);
        c.rect(1,12,1,2,[134,140,148]);
        return {bytes:c.toPNG(),recipe:'wood-joinery-panel-v1'};
    }

    const isHanging=name.includes('hanging_sign');
    c.fill(pal.mid);
    c.jitter(rng,8);
    if(isHanging){
        c.rect(0,0,w,3,[48,52,58]);
        c.rect(2,0,2,3,[124,130,138]);
        c.rect(12,0,2,3,[124,130,138]);
        c.rect(0,3,w,1,pal.dark);
    }
    const yStart=isHanging?4:0;
    for(let y=yStart;y<h;y++){
        if(y%4===0)c.rect(0,y,w,1,pal.dark);
        else if(y%4===1)c.rect(0,y,w,1,pal.hi);
    }
    c.boxOutline(0,yStart,w,h-yStart,pal.dark);
    return {bytes:c.toPNG(),recipe:'wood-joinery-panel-v1'};
}

function renderDyedWoolOrMoss(target,name,dye,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const isMoss=name.startsWith('moss_');
    const base=isMoss?[88,128,42]:DYE_PALETTE[dye];
    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const tx=x%4,ty=y%4;
            const corner=(tx===0&&ty===0)||(tx===3&&ty===3);
            const crest=(tx===1&&ty===1)||(tx===2&&ty===2);
            const shift=corner?-20:crest?16:0;
            const organic=isMoss?((Math.sin(x*0.9)+Math.cos(y*1.1))*12):0;
            c.put(x,y,shadeRgb(base,shift+organic+Math.round((rng()-0.5)*14)));
        }
    }
    return {bytes:c.toPNG(),recipe:isMoss?'moss-fleece-organic-v1':'dyed-fleece-weave-v1'};
}

function renderDyedTerracotta(target,dye,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const clay=[154,94,68];
    const base=dye?mixRgb(DYE_PALETTE[dye],clay,0.34):clay;
    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const strata=y%5===2?-7:y%5===0?5:0;
            c.put(x,y,shadeRgb(base,strata+Math.round((rng()-0.5)*10)));
        }
    }
    return {bytes:c.toPNG(),recipe:'dyed-terracotta-clay-v1'};
}

function renderConcrete(target,dye,isPowder,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const base=DYE_PALETTE[dye];
    const amp=isPowder?22:5;
    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            let delta=Math.round((rng()-0.5)*2*amp);
            if(isPowder){
                const r=rng();
                if(r>0.88)delta+=18;
                else if(r<0.12)delta-=18;
            }
            c.put(x,y,shadeRgb(base,delta));
        }
    }
    return {bytes:c.toPNG(),recipe:isPowder?'dyed-concrete-powder-v1':'dyed-concrete-smooth-v1'};
}

const GLAZED_ACCENTS=Object.freeze({
    white:[DYE_PALETTE.light_blue,DYE_PALETTE.yellow,[212,226,236]],
    light_gray:[DYE_PALETTE.cyan,DYE_PALETTE.white,[96,108,116]],
    gray:[DYE_PALETTE.cyan,DYE_PALETTE.light_gray,[42,48,56]],
    black:[DYE_PALETTE.red,DYE_PALETTE.yellow,[54,54,66]],
    brown:[DYE_PALETTE.cyan,DYE_PALETTE.orange,[216,184,132]],
    red:[DYE_PALETTE.yellow,DYE_PALETTE.white,[124,24,22]],
    orange:[DYE_PALETTE.cyan,DYE_PALETTE.yellow,[252,198,98]],
    yellow:[DYE_PALETTE.orange,DYE_PALETTE.white,[186,132,26]],
    lime:[DYE_PALETTE.yellow,DYE_PALETTE.cyan,[54,124,32]],
    green:[DYE_PALETTE.lime,DYE_PALETTE.white,[44,82,28]],
    cyan:[DYE_PALETTE.yellow,DYE_PALETTE.white,[18,98,108]],
    light_blue:[DYE_PALETTE.white,DYE_PALETTE.blue,[118,214,244]],
    blue:[DYE_PALETTE.light_blue,DYE_PALETTE.white,[32,42,126]],
    purple:[DYE_PALETTE.magenta,DYE_PALETTE.yellow,[76,26,118]],
    magenta:[DYE_PALETTE.pink,DYE_PALETTE.purple,[248,186,236]],
    pink:[DYE_PALETTE.white,DYE_PALETTE.magenta,[188,82,126]]
});

function renderGlazedTerracotta(target,dye,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const base=DYE_PALETTE[dye];
    const [acc1,acc2,acc3]=GLAZED_ACCENTS[dye];
    const motifIdx=DYE_NAMES.indexOf(dye)%4;
    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const dCorner=Math.hypot(x,y);
            const dOpp=Math.hypot(w-1-x,h-1-y);
            const diag=Math.abs(x-y);
            let col=base;
            if(motifIdx===0){
                if(dCorner<5.2)col=dCorner<2.8?acc2:acc1;
                else if(dCorner<7.5)col=acc3;
                else if(dOpp<4.2)col=acc1;
                else if(diag<=1)col=acc2;
            }else if(motifIdx===1){
                const ring=Math.hypot(x-7.5,y-7.5);
                if(ring<3.2)col=acc2;
                else if(ring<5.4)col=acc1;
                else if(x<2||y<2)col=acc3;
                else if(dOpp<4.6)col=acc1;
            }else if(motifIdx===2){
                if((x+y)<7)col=(x+y)<4?acc1:acc2;
                else if((x+y)>22)col=acc3;
                else if(Math.abs(x+y-15)<=1)col=acc1;
            }else{
                if(dCorner<6.2)col=Math.floor(dCorner)%2===0?acc1:acc2;
                else if(x===w-1||y===h-1)col=acc3;
                else if(dOpp<5.2)col=acc2;
            }
            c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*6)));
        }
    }
    return {bytes:c.toPNG(),recipe:'dyed-glazed-mosaic-v1'};
}

function renderBanner(target,name,dye,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const base=DYE_PALETTE[dye];
    const isWall=name.includes('wall_banner');
    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const warp=x%2===0?6:-6;
            const fold=Math.round(Math.sin(y*0.65)*8);
            c.put(x,y,shadeRgb(base,warp+fold+Math.round((rng()-0.5)*6)));
        }
    }
    c.boxOutline(0,0,w,h,shadeRgb(base,-22));
    if(isWall){
        c.rect(0,0,w,2,WOOD_PALETTES.oak.dark);
        c.rect(0,1,w,1,WOOD_PALETTES.oak.mid);
    }
    return {bytes:c.toPNG(),recipe:'dyed-banner-cloth-v1'};
}

function renderGlass(name,dye,w,h){
    const c=makeCanvas(w,h);
    const isClear=name==='glass'||name==='glass_pane';
    const isTinted=name==='tinted_glass';
    const isPane=name.endsWith('_pane');

    if(isClear){
        const frame=[184,228,240];
        const frameHi=[236,250,255];
        const frameLo=[128,186,204];
        c.boxOutline(0,0,w,h,frame);
        for(let i=0;i<w-1;i++){
            c.put(i,0,frameHi);
            c.put(0,i,frameHi);
        }
        c.put(1,1,frameHi);c.put(w-1,h-1,frameLo);
        for(const [gx,gy] of [[2,4],[3,3],[4,2],[10,12],[11,11],[12,10],[3,11],[4,10]]){
            c.put(gx,gy,frameHi,255);
        }
        if(isPane){
            c.put(w-2,2,frame,255);
            c.put(2,h-2,frame,255);
        }
        return {bytes:c.toPNG(),recipe:'glass-bevel-glint-v1'};
    }

    const base=isTinted?[28,22,36]:DYE_PALETTE[dye];
    const fillA=isTinted?152:112;
    const frameA=isTinted?235:222;
    const glintA=isTinted?180:192;
    const frameCol=isTinted?[52,40,68]:shadeRgb(base,28);
    const glintCol=isTinted?[128,108,154]:mixRgb(base,[255,255,255],0.68);

    c.fill(base,fillA);
    c.boxOutline(0,0,w,h,frameCol,frameA);
    for(const [gx,gy] of [[2,4],[3,3],[4,2],[10,12],[11,11],[12,10]]){
        c.put(gx,gy,glintCol,glintA);
    }
    if(isPane){
        c.put(3,11,glintCol,glintA);
        c.put(4,10,glintCol,glintA);
    }
    return {bytes:c.toPNG(),recipe:'glass-bevel-glint-v1'};
}

function renderCandle(target,name,dye,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);
    const waxBase=dye?mixRgb(DYE_PALETTE[dye],[240,234,218],0.18):[226,210,172];

    if(name==='candle_cake'||name.endsWith('_candle_cake')){
        c.fill([202,146,84]);
        c.jitter(rng,10);
        c.rect(0,0,w,5,[246,244,240]);
        for(let x=0;x<w;x++){
            const drip=x%4===1?2:x%4===2?1:0;
            if(drip>0)c.rect(x,5,1,drip,[236,232,226]);
        }
        c.rect(6,0,4,3,waxBase);
        c.rect(7,0,2,1,[44,38,34]);
        for(const [cx,cy] of [[2,2],[12,2]]){
            c.rect(cx,cy,2,2,DYE_PALETTE.red);
        }
        return {bytes:c.toPNG(),recipe:'candle-cake-top-v1'};
    }

    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const shade=x<4?14:x>11?-16:0;
            const drip=(y<=2&&x%3===1)?12:0;
            c.put(x,y,shadeRgb(waxBase,shade+drip+Math.round((rng()-0.5)*8)));
        }
    }
    c.rect(0,0,w,1,shadeRgb(waxBase,-22));
    c.rect(7,0,2,2,[42,36,32]);
    c.put(7,0,[94,82,74]);
    return {bytes:c.toPNG(),recipe:'wax-candle-sheet-v1'};
}

function renderIce(target,name,w,h){
    const c=makeCanvas(w,h);
    const rng=makeRng(target);

    if(name==='ice'){
        c.fill([144,188,248],195);
        for(let y=0;y<h;y++){
            for(let x=0;x<w;x++){
                if((x+y)%7===0)c.put(x,y,[216,238,255],225);
                else if(rng()>0.8)c.put(x,y,[172,210,252],205);
            }
        }
        return {bytes:c.toPNG(),recipe:'glacial-ice-crystal-v1'};
    }

    const isBlue=name==='blue_ice';
    const isFrosted=name==='frosted_ice';
    const base=isBlue?[86,144,238]:isFrosted?[164,206,252]:[134,178,242];
    const hi=isBlue?[154,206,255]:isFrosted?[228,244,255]:[184,218,255];
    const lo=isBlue?[56,108,204]:isFrosted?[118,168,232]:[98,142,212];

    for(let y=0;y<h;y++){
        for(let x=0;x<w;x++){
            const facet=((x*3+y*5)%11);
            const col=facet<2?hi:facet>8?lo:base;
            c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*10)));
        }
    }
    if(isFrosted){
        c.line(2,1,7,7,lo);c.line(7,7,14,4,lo);
        c.line(7,7,5,14,lo);c.line(7,7,12,13,hi);
        c.line(1,10,6,8,hi);
    }else{
        c.line(2,3,6,7,hi);
        c.line(9,10,13,14,hi);
    }
    return {bytes:c.toPNG(),recipe:'glacial-ice-crystal-v1'};
}

function renderShardEntry(entry){
    const {target,width:w,height:h}=entry;
    const name=basename(target,'.png');
    const wood=matchWood(name);
    const dye=matchDye(name);

    if(name==='bamboo'||name==='bamboo_block'||name==='bamboo_mosaic'||name==='stripped_bamboo_block'){
        return renderBambooSpecial(target,name,w,h);
    }
    if(name==='petrified_oak'||name==='petrified_oak_slab'){
        return renderWoodPlanks(target,'petrified_oak',w,h);
    }
    if(wood&&name.endsWith('_log_top')){
        return renderStrippedLogTop(target,wood,w,h);
    }
    if(wood&&(name.endsWith('_door')||name.endsWith('_sign'))){
        return renderDoorOrSign(target,name,wood,w,h);
    }
    if(wood&&(name.endsWith('_log')||name.endsWith('_wood')||name.endsWith('_stem')||name.endsWith('_hyphae'))){
        return renderWoodBark(target,name,wood,w,h);
    }
    if(name==='glass'||name==='glass_pane'||name==='tinted_glass'||name.endsWith('_stained_glass')||name.endsWith('_stained_glass_pane')){
        return renderGlass(name,dye,w,h);
    }
    if(name==='candle'||name==='candle_cake'||name.endsWith('_candle')||name.endsWith('_candle_cake')){
        return renderCandle(target,name,dye,w,h);
    }
    if(name==='ice'||name==='packed_ice'||name==='blue_ice'||name==='frosted_ice'){
        return renderIce(target,name,w,h);
    }
    if(name==='moss_wool'||name==='moss_carpet'||(dye&&(name.endsWith('_wool')||name.endsWith('_carpet')))){
        return renderDyedWoolOrMoss(target,name,dye,w,h);
    }
    if(dye&&name.endsWith('_glazed_terracotta')){
        return renderGlazedTerracotta(target,dye,w,h);
    }
    if(name==='terracotta'||(dye&&name.endsWith('_terracotta'))){
        return renderDyedTerracotta(target,dye,w,h);
    }
    if(dye&&(name.endsWith('_concrete')||name.endsWith('_concrete_powder'))){
        return renderConcrete(target,dye,name.endsWith('_concrete_powder'),w,h);
    }
    if(dye&&(name.endsWith('_banner')||name.endsWith('_wall_banner'))){
        return renderBanner(target,name,dye,w,h);
    }
    throw new Error(`Unhandled shard-2 target: ${target}`);
}

export function buildCoreUpgradeWoodDyed({outDir=loadConfig().outDir}={}){
    const shardPath=join(repoRoot,'work/wave-5-20261226/shard-2-wood-dyed.json');
    const shard=JSON.parse(readFileSync(shardPath,'utf8'));
    const protectedSet=new Set(shard.protectedTargets||[]);
    const lineage={};
    let diffuseCount=0;
    let pbrCount=0;

    for(const entry of shard.entries){
        if(protectedSet.has(entry.target)){
            throw new Error(`Refusing to touch protected target: ${entry.target}`);
        }
        const {bytes,recipe}=renderShardEntry(entry);
        if(/generic_|placeholder/i.test(recipe)){
            throw new Error(`Forbidden recipe name: ${recipe}`);
        }
        const decoded=decodePNG(bytes);
        if(decoded.width!==entry.width||decoded.height!==entry.height){
            throw new Error(`Dimension mismatch on ${entry.target}: got ${decoded.width}x${decoded.height}, expected ${entry.width}x${entry.height}`);
        }

        const dest=containedPath(outDir,entry.target);
        mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,bytes);
        lineage[entry.target]={producer:'core-upgrade-wood-dyed',recipe};
        diffuseCount++;

        const base=basename(entry.target,'.png');
        const pbr=buildPbrCompanions(base,decoded);
        const nRel=`assets/minecraft/textures/block/${base}_n.png`;
        const sRel=`assets/minecraft/textures/block/${base}_s.png`;
        writeFileSync(containedPath(outDir,nRel),pbr.normalBytes);
        writeFileSync(containedPath(outDir,sRel),pbr.specularBytes);
        lineage[nRel]={producer:'core-upgrade-wood-dyed',recipe:`labpbr-normal-${pbr.material}-v1`};
        lineage[sRel]={producer:'core-upgrade-wood-dyed',recipe:`labpbr-specular-${pbr.material}-v1`};
        pbrCount+=2;
    }

    const count=diffuseCount+pbrCount;
    const receiptPath=join(repoRoot,'work/wave-5-20261226/result-shard-2.json');
    mkdirSync(dirname(receiptPath),{recursive:true});
    writeFileSync(receiptPath,JSON.stringify({
        shard:'core-upgrade-wood-dyed',
        diffuseCount,
        pbrCount,
        count,
        lineage
    },null,2)+'\n');

    return {shard:'core-upgrade-wood-dyed',diffuseCount,pbrCount,count,receiptPath};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const res=buildCoreUpgradeWoodDyed();
    console.log(JSON.stringify(res));
}
