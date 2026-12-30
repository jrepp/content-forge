// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bespoke 16x16 Minecraft-style block texture producer for shard-1-blocks.json.
import {basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {
    DYE_PALETTE,
    loadShardTargets,
    makeCanvas,
    makeRng,
    mixRgb,
    shadeRgb,
    writeShardOutputs
} from './pixel-canvas.mjs';

const OAK_LIGHT=[168,122,74];
const OAK_MID=[138,96,54];
const OAK_DARK=[98,66,36];
const IRON_HI=[212,218,224];
const IRON_MID=[154,160,168];
const IRON_DARK=[90,96,104];
const GOLD_HI=[248,208,68];
const GOLD_MID=[206,152,32];
const GOLD_DARK=[144,98,20];
const TERRACOTTA_HI=[190,108,74];
const TERRACOTTA_MID=[160,84,54];
const TERRACOTTA_DARK=[120,58,36];
const SOIL_DARK=[74,48,30];
const SOIL_MID=[94,64,40];

function renderDestroyStage(target,stage){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);
    const crackDark=[16,16,20];
    const crackRim=[44,44,50];
    const dirs=[
        [1,-0.45],[-1,0.35],[0.3,1],[-0.4,-1],
        [0.85,0.85],[-0.85,-0.75],[0.7,-0.9],[-0.9,0.75],
        [0.15,-0.95],[-0.2,0.95]
    ];
    const centerAlpha=Math.min(245,155+stage*10);
    const rimAlpha=Math.min(185,95+stage*9);
    const branchCount=stage===0?2:Math.min(dirs.length,2+stage);
    const maxLen=stage===0?2.5:2.8+stage*0.85;

    const plotCrack=(x,y,thick=false)=>{
        const ix=Math.round(x),iy=Math.round(y);
        if(ix<0||iy<0||ix>=16||iy>=16)return;
        c.put(ix,iy,crackDark,centerAlpha);
        if(thick){
            for(const [ox,oy] of [[1,0],[0,1]]){
                const nx=ix+ox,ny=iy+oy;
                if(nx>=0&&ny>=0&&nx<16&&ny<16&&c.get(nx,ny)[3]<centerAlpha){
                    c.put(nx,ny,crackRim,rimAlpha);
                }
            }
        }
    };

    if(stage===0){
        c.put(7,7,crackDark,190);
        c.put(8,7,crackDark,205);
        c.put(8,8,crackDark,195);
        c.put(9,8,crackRim,145);
        return {bytes:c.toPNG(),recipe:'block-crack-stage-v1'};
    }

    c.put(7,7,crackDark,centerAlpha);
    c.put(8,8,crackDark,centerAlpha);

    for(let b=0;b<branchCount;b++){
        let [dx,dy]=dirs[b];
        let x=7.5+(rng()-0.5)*0.8;
        let y=7.5+(rng()-0.5)*0.8;
        const steps=Math.max(3,Math.round(maxLen*(0.72+rng()*0.35)));
        for(let s=0;s<steps;s++){
            x+=dx+(rng()-0.5)*0.55;
            y+=dy+(rng()-0.5)*0.55;
            const thick=stage>=6&&s<steps*0.55;
            plotCrack(x,y,thick);
            if(stage>=3&&s>=2&&s%3===0&&b<stage){
                const sx=dx*-0.55+dy*0.75*(b%2===0?1:-1);
                const sy=dy*-0.55-dx*0.75*(b%2===0?1:-1);
                const subSteps=Math.max(2,Math.floor((stage-1)*0.65));
                let fx=x,fy=y;
                for(let k=0;k<subSteps;k++){
                    fx+=sx+(rng()-0.5)*0.35;
                    fy+=sy+(rng()-0.5)*0.35;
                    plotCrack(fx,fy,stage>=8&&k===0);
                }
            }
        }
    }
    return {bytes:c.toPNG(),recipe:'block-crack-stage-v1'};
}

function renderRail(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);
    const sleeperRows=[1,5,9,13];
    for(const ry of sleeperRows){
        for(let y=ry;y<=ry+1;y++){
            for(let x=1;x<=14;x++){
                const n=rng();
                const col=y===ry
                    ?(n>0.65?OAK_LIGHT:OAK_MID)
                    :(n>0.6?OAK_MID:OAK_DARK);
                c.put(x,y,col);
            }
        }
    }

    const isPowered=name==='powered_rail';
    const isDetector=name==='detector_rail';
    const isActivator=name==='activator_rail';

    if(isPowered){
        for(let y=0;y<16;y++){
            const glow=(y%4===0||y%4===3);
            c.put(7,y,glow?[232,48,40]:[138,24,22]);
            c.put(8,y,glow?[252,116,96]:[176,34,30]);
        }
        for(const ry of sleeperRows){
            c.put(6,ry,GOLD_DARK);
            c.put(9,ry,GOLD_DARK);
        }
    }else if(isActivator){
        for(let y=0;y<16;y++){
            const node=y%4===1||y%4===2;
            c.put(7,y,node?[224,46,38]:IRON_DARK);
            c.put(8,y,node?[172,30,26]:IRON_MID);
        }
        for(const ry of [2,5,10,13]){
            for(let x=5;x<=10;x++){
                c.put(x,ry,x===7||x===8?[238,68,54]:IRON_DARK);
            }
        }
    }

    for(const rx of [3,11]){
        for(let y=0;y<16;y++){
            const hi=isPowered?GOLD_HI:IRON_HI;
            const mid=isPowered?GOLD_MID:IRON_MID;
            const dark=isPowered?GOLD_DARK:IRON_DARK;
            const onSleeper=sleeperRows.some(ry=>y===ry||y===ry+1);
            c.put(rx,y,rx===3?hi:dark);
            c.put(rx+1,y,onSleeper?mid:(rx===3?mid:hi));
        }
    }

    if(isDetector){
        c.rect(5,5,6,6,IRON_DARK);
        c.rect(6,6,4,4,[168,172,176]);
        c.put(6,6,[204,208,212]);
        c.put(9,9,[124,128,134]);
        c.rect(7,7,2,2,[218,44,36]);
    }

    return {bytes:c.toPNG(),recipe:'rail-track-v1'};
}

function drawTerracottaPot(c,topY=9){
    c.rect(5,topY,6,1,SOIL_DARK);
    c.put(6,topY,SOIL_MID);
    c.put(9,topY,SOIL_MID);
    for(let x=4;x<=11;x++){
        c.put(x,topY+1,x<7?TERRACOTTA_HI:x<10?TERRACOTTA_MID:TERRACOTTA_DARK);
    }
    c.put(4,topY,TERRACOTTA_HI);
    c.put(11,topY,TERRACOTTA_DARK);
    for(let y=topY+2;y<=15;y++){
        for(let x=5;x<=10;x++){
            const edge=y===15||x===10;
            c.put(x,y,edge?TERRACOTTA_DARK:x<=6?TERRACOTTA_HI:TERRACOTTA_MID);
        }
    }
}

function renderPottedPlant(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);
    if(name==='flower_pot'){
        drawTerracottaPot(c,8);
        c.rect(5,8,6,2,SOIL_DARK);
        c.put(7,8,SOIL_MID);
        c.put(4,8,TERRACOTTA_HI);
        c.put(11,8,TERRACOTTA_DARK);
        return {bytes:c.toPNG(),recipe:'potted-plant-v1'};
    }

    drawTerracottaPot(c,9);
    const stemGreen=[68,124,42];
    const leafBright=[108,176,56];
    const leafDark=[52,98,34];
    const plant=name.replace(/^potted_/,'');

    const drawStem=(x=7,yTop=5,yBot=9)=>{
        for(let y=yTop;y<=yBot;y++)c.put(x,y,stemGreen);
    };

    if(plant==='allium'){
        drawStem(7,6,9);
        c.put(6,8,leafBright);c.put(8,8,leafDark);
        c.disc(7.5,3.5,2.4,DYE_PALETTE.purple);
        c.disc(7.5,3.2,1.6,DYE_PALETTE.magenta);
        c.put(6,2,DYE_PALETTE.pink);c.put(8,2,DYE_PALETTE.pink);
    }else if(plant==='azure_bluet'){
        drawStem(7,5,9);
        c.put(6,7,leafBright);c.put(9,7,leafBright);
        for(const [cx,cy] of [[7,3],[5,5],[9,5]]){
            c.put(cx,cy,DYE_PALETTE.yellow);
            c.put(cx-1,cy,[212,232,250]);
            c.put(cx+1,cy,[212,232,250]);
            c.put(cx,cy-1,[174,210,244]);
            c.put(cx,cy+1,[238,246,254]);
        }
    }else if(plant==='blue_orchid'){
        drawStem(7,5,9);
        c.put(6,8,leafBright);c.put(8,7,leafDark);
        c.put(7,3,DYE_PALETTE.light_blue);
        c.put(6,2,DYE_PALETTE.light_blue);c.put(8,2,DYE_PALETTE.light_blue);
        c.put(5,4,[112,216,246]);c.put(9,4,[112,216,246]);
        c.put(7,4,[230,248,255]);c.put(6,5,DYE_PALETTE.cyan);c.put(8,5,DYE_PALETTE.cyan);
    }else if(plant==='cornflower'){
        drawStem(7,5,9);
        c.put(6,7,leafBright);
        for(const [px,py] of [[7,2],[5,4],[9,4],[6,5],[8,5],[6,3],[8,3]]){
            c.put(px,py,(px+py)%2===0?DYE_PALETTE.blue:[88,112,226]);
        }
        c.put(7,4,[34,40,118]);
    }else if(plant==='dandelion'){
        drawStem(7,6,9);
        c.put(6,8,leafBright);c.put(8,8,leafDark);
        c.disc(7.5,4,2.1,DYE_PALETTE.yellow);
        c.put(7,4,DYE_PALETTE.orange);
        c.put(6,2,[254,232,102]);c.put(9,3,[254,232,102]);
    }else if(plant==='oxeye_daisy'){
        drawStem(7,5,9);
        c.put(8,7,leafBright);
        for(const [px,py] of [[7,1],[7,2],[5,3],[9,3],[5,4],[9,4],[6,2],[8,2],[6,5],[8,5]]){
            c.put(px,py,DYE_PALETTE.white);
        }
        c.rect(7,3,2,2,DYE_PALETTE.yellow);
    }else if(plant==='poppy'){
        drawStem(7,5,9);
        c.put(6,7,leafBright);c.put(8,8,leafDark);
        c.rect(6,2,4,3,DYE_PALETTE.red);
        c.put(5,3,DYE_PALETTE.red);c.put(10,3,DYE_PALETTE.red);
        c.put(7,2,[222,74,62]);c.put(7,3,[36,28,32]);c.put(8,3,[36,28,32]);
    }else if(plant.endsWith('_tulip')){
        const colorMap={
            red_tulip:[DYE_PALETTE.red,[218,86,74],[132,28,24]],
            orange_tulip:[DYE_PALETTE.orange,[252,168,72],[184,82,20]],
            pink_tulip:[DYE_PALETTE.pink,[252,188,208],[192,98,132]],
            white_tulip:[DYE_PALETTE.white,[252,254,255],[188,196,204]]
        };
        const [mid,hi,dark]=colorMap[plant];
        drawStem(7,5,9);
        c.put(6,8,leafBright);c.put(8,7,leafBright);
        c.rect(6,3,3,3,mid);
        c.put(6,2,hi);c.put(8,2,hi);
        c.put(7,4,dark);c.put(8,5,dark);
    }else if(plant==='lily_of_the_valley'){
        drawStem(7,4,9);
        c.line(7,3,9,3,stemGreen);
        c.line(6,8,5,5,leafBright);
        for(const [bx,by] of [[8,4],[10,5],[6,5]]){
            c.rect(bx,by,2,2,DYE_PALETTE.white);
            c.put(bx,by+1,[206,218,224]);
        }
    }else if(plant==='wither_rose'){
        for(let y=5;y<=9;y++)c.put(7,y,[38,36,40]);
        c.put(6,7,[56,54,60]);
        c.rect(6,2,4,3,[34,32,38]);
        c.put(5,3,[52,50,58]);c.put(10,3,[52,50,58]);
        c.put(7,2,[84,82,92]);c.put(7,3,[18,16,22]);
    }else if(plant==='torchflower'){
        for(let y=5;y<=9;y++)c.put(7,y,[38,108,88]);
        c.put(6,7,[52,148,118]);c.put(8,7,[52,148,118]);
        c.rect(6,3,4,3,[234,112,24]);
        c.put(7,1,[254,232,102]);c.put(7,2,[250,186,44]);c.put(8,2,[250,186,44]);
        c.put(5,4,[196,62,22]);c.put(10,4,[196,62,22]);
    }else if(plant==='cactus'){
        for(let y=2;y<=9;y++){
            for(let x=6;x<=9;x++){
                c.put(x,y,x===6||x===9?leafDark:x===7?leafBright:stemGreen);
            }
        }
        c.put(5,4,[212,224,186]);c.put(10,6,[212,224,186]);c.put(5,7,[212,224,186]);
    }else if(plant==='bamboo'){
        for(let y=1;y<=9;y++){
            const node=y===3||y===6;
            c.put(7,y,node?[92,134,38]:DYE_PALETTE.lime);
            c.put(8,y,node?[72,108,28]:stemGreen);
        }
        c.line(6,4,5,3,leafBright);
        c.line(9,2,10,1,leafBright);
    }else if(plant==='dead_bush'){
        const twig=[138,98,58];
        const twigDark=[98,68,38];
        c.line(7,9,7,5,twigDark);
        c.line(7,7,5,4,twig);
        c.line(7,6,10,3,twig);
        c.line(6,5,4,2,twigDark);
        c.line(9,5,11,5,twigDark);
    }else if(plant==='azalea_bush'||plant==='flowering_azalea_bush'){
        c.put(7,9,OAK_DARK);c.put(8,9,OAK_DARK);
        c.disc(7.5,5.5,3.2,leafDark);
        c.disc(7.5,5,2.5,stemGreen);
        for(let y=2;y<=8;y++){
            for(let x=4;x<=11;x++){
                if(c.get(x,y)[3]>0&&rng()>0.62)c.put(x,y,leafBright);
            }
        }
        if(plant==='flowering_azalea_bush'){
            for(const [fx,fy] of [[6,4],[9,4],[7,6],[5,6],[9,6]]){
                c.put(fx,fy,DYE_PALETTE.pink);
                c.put(fx+1,fy,DYE_PALETTE.magenta);
            }
        }
    }else if(plant==='crimson_roots'){
        const crHi=[218,64,74],crMid=[164,34,46],crDark=[108,22,32];
        c.line(7,9,5,4,crMid);c.line(8,9,10,4,crDark);c.line(7,8,7,2,crHi);
        c.put(4,3,crHi);c.put(11,5,crMid);c.put(6,5,crHi);
    }else if(plant==='warped_roots'){
        const wrHi=[76,222,196],wrMid=[26,162,148],wrDark=[18,106,104];
        c.line(7,9,5,4,wrMid);c.line(8,9,10,4,wrDark);c.line(7,8,8,2,wrHi);
        c.put(4,3,wrHi);c.put(11,5,wrMid);c.put(6,5,wrHi);
    }else if(plant==='mangrove_propagule'){
        c.put(7,9,[112,86,48]);c.put(7,8,[92,132,54]);c.put(7,7,leafBright);
        c.line(7,6,5,4,leafBright);c.line(7,6,9,4,stemGreen);
        c.put(7,5,leafDark);c.put(7,4,leafBright);
    }

    return {bytes:c.toPNG(),recipe:'potted-plant-v1'};
}

function renderTorch(target,name){
    const c=makeCanvas(16,16);
    const isWall=name.includes('wall_');
    const isRedstone=name.startsWith('redstone_');
    const isSoul=name.startsWith('soul_');

    for(let y=6;y<=15;y++){
        c.put(7,y,y===6?[64,52,44]:OAK_LIGHT);
        c.put(8,y,y===6?[48,38,32]:OAK_DARK);
    }
    if(isWall){
        c.rect(5,11,2,2,IRON_DARK);
        c.put(5,11,IRON_MID);
    }

    if(isRedstone){
        c.rect(6,3,4,3,[168,26,22]);
        c.rect(7,3,2,3,[238,54,44]);
        c.put(7,4,[255,202,192]);
        c.put(8,4,[255,148,136]);
        c.put(7,2,[212,42,36]);
    }else if(isSoul){
        c.rect(6,3,4,3,[26,144,162]);
        c.rect(7,2,2,4,[64,222,232]);
        c.put(7,4,[206,254,255]);
        c.put(8,5,[132,246,248]);
        c.put(7,1,[44,196,210]);
    }else{
        c.rect(6,3,4,3,[236,124,26]);
        c.rect(7,2,2,4,[250,198,48]);
        c.put(7,4,[255,248,198]);
        c.put(8,5,[255,232,126]);
        c.put(7,1,[246,162,38]);
    }

    return {bytes:c.toPNG(),recipe:'torch-cutout-v1'};
}

function renderLadder(){
    const c=makeCanvas(16,16);
    for(let y=0;y<16;y++){
        c.put(2,y,OAK_LIGHT);c.put(3,y,OAK_DARK);
        c.put(12,y,OAK_LIGHT);c.put(13,y,OAK_DARK);
    }
    for(const ry of [1,5,9,13]){
        for(let x=1;x<=14;x++){
            const joint=(x===2||x===3||x===12||x===13);
            c.put(x,ry,joint?OAK_MID:OAK_LIGHT);
            c.put(x,ry+1,OAK_DARK);
        }
    }
    return {bytes:c.toPNG(),recipe:'ladder-cutout-v1'};
}

function renderCobweb(){
    const c=makeCanvas(16,16);
    const s0=[242,244,248];
    const s1=[206,210,218];
    const s2=[168,174,184];
    const s3=[134,140,150];

    const hub=[7,7];
    const anchors=[
        [1,0],[8,0],[15,2],[15,9],[12,15],[4,15],[0,10]
    ];

    const lerpPt=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    const drawSagArc=(p0,p1,sag,colA,colB)=>{
        const mid=[(p0[0]+p1[0])*0.5,(p0[1]+p1[1])*0.5];
        const ctrl=[mid[0]+(hub[0]-mid[0])*sag,mid[1]+(hub[1]-mid[1])*sag];
        const steps=12;
        for(let i=0;i<=steps;i++){
            const t=i/steps,u=1-t;
            const x=u*u*p0[0]+2*u*t*ctrl[0]+t*t*p1[0];
            const y=u*u*p0[1]+2*u*t*ctrl[1]+t*t*p1[1];
            const col=(i<=2||i>=steps-2)?colA:colB;
            c.put(x,y,col);
        }
    };

    const tiers=[
        {t:0.30,sag:0.32,cEnd:s0,cMid:s1},
        {t:0.58,sag:0.34,cEnd:s1,cMid:s2},
        {t:0.86,sag:0.30,cEnd:s2,cMid:s3}
    ];
    for(const tier of tiers){
        for(let i=0;i<anchors.length;i++){
            const a0=lerpPt(hub,anchors[i],tier.t);
            const a1=lerpPt(hub,anchors[(i+1)%anchors.length],tier.t);
            drawSagArc(a0,a1,tier.sag,tier.cEnd,tier.cMid);
        }
    }

    for(let i=0;i<anchors.length;i++){
        const end=anchors[i];
        const steps=14;
        for(let k=0;k<=steps;k++){
            const t=k/steps;
            const pt=lerpPt(hub,end,t);
            const col=t<0.28?s0:t<0.58?s1:t<0.82?s2:s3;
            c.put(pt[0],pt[1],col);
        }
    }
    c.put(hub[0],hub[1],s0);
    c.put(hub[0]+1,hub[1],s1);
    c.put(hub[0],hub[1]+1,s1);
    return {bytes:c.toPNG(),recipe:'cobweb-cutout-v1'};
}

function renderHardwareCutout(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);

    if(name==='melon_stem'||name==='pumpkin_stem'){
        const thick=name==='pumpkin_stem';
        for(let y=3;y<=15;y++){
            const x=7+Math.round(Math.sin((15-y)*0.45)*0.7);
            const v=202+Math.round((15-y)*2.5);
            c.put(x,y,[v,v,v]);
            if(thick||y>10)c.put(x+1,y,[v-28,v-28,v-28]);
        }
        c.line(6,10,4,8,[226,226,226]);
        c.line(9,7,11,5,[210,210,210]);
    }else if(name==='attached_melon_stem'||name==='attached_pumpkin_stem'){
        const thick=name==='attached_pumpkin_stem';
        for(let t=0;t<=12;t++){
            const u=t/12;
            const x=Math.round(7+u*8);
            const y=Math.round(15-Math.sin(u*Math.PI*0.65)*8);
            const v=Math.round(196+u*40);
            c.put(x,y,[v,v,v]);
            if(thick||t<5)c.put(x,y+1,[v-26,v-26,v-26]);
        }
        c.line(8,10,5,8,[220,220,220]);
        c.line(11,8,10,5,[228,228,228]);
    }else if(name==='big_dripleaf_stem'){
        for(let y=0;y<16;y++){
            c.put(6,y,[54,104,38]);
            c.put(7,y,[102,174,56]);
            c.put(8,y,[78,142,46]);
            c.put(9,y,[48,92,34]);
        }
        for(const [lx,ly] of [[5,3],[10,6],[5,10],[10,13]])c.put(lx,ly,[116,188,64]);
    }else if(name==='mangrove_propagule'){
        c.put(7,1,[88,64,38]);c.put(7,2,[98,146,52]);
        c.line(7,3,4,4,[118,186,58]);c.line(8,3,11,4,[78,136,44]);
        for(let y=4;y<=14;y++){
            const col=y<8?[96,154,52]:y<11?[136,124,48]:[148,76,42];
            c.put(7,y,col);
            if(y>=6&&y<=12)c.put(8,y,shadeRgb(col,-24));
        }
    }else if(name==='cocoa'){
        c.line(8,1,7,4,[74,116,42]);
        for(let y=4;y<=13;y++){
            const w=y===4||y===13?2:y===5||y===12?3:4;
            for(let x=8-w;x<8+w;x++){
                const groove=(x===5||x===8||x===10);
                c.put(x,y,groove?[114,56,22]:x<7?[196,112,44]:[158,82,32]);
            }
        }
    }else if(name==='frogspawn'){
        for(const [cx,cy] of [[4,4],[11,3],[7,8],[3,11],[11,11],[8,13]]){
            c.disc(cx,cy,1.8,[182,208,162],168);
            c.put(cx,cy,[32,38,30],255);
            c.put(cx-1,cy-1,[222,238,204],195);
        }
    }else if(name==='turtle_egg'){
        for(let y=4;y<=14;y++){
            const hw=y===4||y===14?1:y===5||y===13?2:3;
            for(let x=7-hw;x<=7+hw;x++){
                const spot=((x===5&&y===8)||(x===9&&y===6)||(x===7&&y===11));
                c.put(x,y,spot?[76,164,142]:x<=6?[242,236,216]:[214,206,184]);
            }
        }
        c.rect(10,8,3,6,[226,218,196]);
        c.put(11,10,[76,164,142]);
    }else if(name==='lever'){
        c.rect(4,11,8,5,[116,120,126]);
        c.rect(5,12,6,3,[152,156,162]);
        c.boxOutline(4,11,8,5,[72,76,82]);
        c.line(7,11,11,3,OAK_MID);
        c.line(8,11,12,4,OAK_DARK);
        c.rect(10,2,3,2,OAK_LIGHT);
    }else if(name==='tripwire'){
        for(let x=0;x<16;x++){
            c.put(x,7,[226,232,238],240);
            c.put(x,8,[156,164,174],185);
        }
    }else if(name==='tripwire_hook'){
        c.rect(5,5,6,9,OAK_MID);
        c.boxOutline(5,5,6,9,OAK_DARK);
        c.rect(6,9,4,4,[132,136,142]);
        c.rect(6,2,4,6,IRON_MID);
        c.rect(7,3,2,3,[0,0,0],0);
        c.put(6,2,IRON_HI);c.put(9,5,IRON_DARK);
    }else if(name==='redstone_wire'){
        for(let i=0;i<16;i++){
            for(const o of [6,7,8,9]){
                const center=o===7||o===8;
                const v=center?236:194+Math.round(rng()*28);
                c.put(o,i,[v,v,v]);
                c.put(i,o,[v,v,v]);
            }
        }
        c.rect(7,7,2,2,[252,252,252]);
    }else if(name==='lightning_rod'){
        const cuSpec=[248,196,152],cuHi=[228,138,94],cuMid=[198,108,68],cuDark=[118,58,36],patina=[88,166,142];
        // Rounded 3D spherical/beveled copper terminal cap (x=5..10, y=1..5)
        for(let y=1;y<=5;y++){
            for(let x=5;x<=10;x++){
                const isCorner=(x===5||x===10)&&(y===1||y===5);
                if(isCorner)continue;
                const dx=x-7.1,dy=y-2.6;
                const d=Math.hypot(dx,dy);
                let col=cuMid;
                if(x<=7&&y<=3&&d<1.6)col=cuSpec;
                else if(dx+dy<-0.8)col=cuHi;
                else if(y===5||x===10||(x===9&&y===4))col=cuDark;
                c.put(x,y,col);
            }
        }
        // Subtle oxidized patina flecks on collar/shaft/base
        c.put(9,6,patina);
        // Stepped copper shaft (y=7..13)
        c.rect(6,6,4,1,cuDark);
        c.put(6,6,cuMid);c.put(7,6,cuHi);
        for(let y=7;y<=13;y++){
            c.put(7,y,cuHi);
            c.put(8,y,y%3===0?cuDark:cuMid);
        }
        c.put(8,10,patina);
        // Stepped 4px base flange (x=6..9, y=14..15)
        c.rect(6,14,4,2,cuMid);
        c.put(6,14,cuSpec);c.put(7,14,cuHi);
        c.rect(6,15,4,1,cuDark);
        c.put(9,14,patina);
    }else if(name==='end_rod'){
        for(let y=0;y<=12;y++){
            c.put(7,y,[246,242,252]);
            c.put(8,y,[216,204,232]);
        }
        c.rect(5,13,6,3,[138,94,142]);
        c.rect(5,15,6,1,[92,60,96]);
        c.put(5,13,[174,126,178]);
    }

    return {bytes:c.toPNG(),recipe:'block-hardware-cutout-v1'};
}

function drawFlames(c,rng,palette,phase=0,maxY=1,baseY=15){
    const [deep,mid,bright,core]=palette;
    const tongues=[
        {cx:3,h:9+((phase+1)%3)},
        {cx:6,h:12+(phase%2)},
        {cx:10,h:11+((phase+2)%2)},
        {cx:13,h:8+(phase%3)}
    ];
    for(const t of tongues){
        for(let y=baseY;y>=Math.max(maxY,baseY-t.h);y--){
            const frac=(baseY-y)/t.h;
            const sway=Math.round(Math.sin(y*0.65+phase*1.7)*(frac*1.3));
            const halfW=Math.max(0.6,(1-frac)*2.3);
            for(let dx=-Math.ceil(halfW);dx<=Math.ceil(halfW);dx++){
                const x=t.cx+sway+dx;
                if(x<0||x>=16)continue;
                const dist=Math.abs(dx)/halfW;
                const col=frac<0.3&&dist<0.45?core
                    :frac<0.6&&dist<0.7?bright
                    :dist<0.85?mid:deep;
                c.put(x,y,col);
            }
        }
    }
    for(let i=0;i<3;i++){
        const sx=Math.floor(rng()*14)+1;
        const sy=Math.max(0,maxY+Math.floor(rng()*3));
        if(c.get(sx,sy)[3]===0)c.put(sx,sy,bright);
    }
}

function renderFireAndFluid(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);
    const warmPal=[[196,52,18],[238,122,24],[252,198,46],[255,248,188]];
    const soulPal=[[20,118,138],[38,194,212],[104,238,246],[214,254,255]];

    if(name==='fire'||name==='fire_1'){
        drawFlames(c,rng,warmPal,name==='fire_1'?1:0,1,15);
    }else if(name==='soul_fire'){
        drawFlames(c,rng,soulPal,2,1,15);
    }else if(name==='flame_in_hand'){
        for(let y=2;y<=14;y++){
            const frac=(14-y)/12;
            const w=frac<0.25?3.2:(1-frac)*4.2;
            for(let dx=-Math.ceil(w);dx<=Math.ceil(w);dx++){
                if(Math.abs(dx)>w)continue;
                const d=Math.abs(dx)/(w+0.1);
                const col=d<0.32&&frac<0.55?warmPal[3]:d<0.65?warmPal[2]:d<0.88?warmPal[1]:warmPal[0];
                c.put(7.5+dx,y,col);
            }
        }
    }else if(name==='campfire'||name==='soul_campfire'){
        const pal=name==='soul_campfire'?soulPal:warmPal;
        drawFlames(c,rng,pal,name==='soul_campfire'?1:0,1,11);
        c.line(1,14,14,11,OAK_DARK);
        c.line(1,15,14,12,[44,32,24]);
        c.line(1,11,14,14,OAK_MID);
        c.line(1,12,14,15,[44,32,24]);
        for(const [ex,ey] of [[5,12],[7,13],[9,12],[8,11],[10,13]]){
            c.put(ex,ey,pal[2]);
        }
    }else if(name==='bubble_column'){
        for(let x=0;x<16;x++){
            for(let y=0;y<16;y++){
                if((x+y)%3===0)c.put(x,y,[46,136,226],85);
            }
        }
        for(const [bx,by,r] of [[4,4,2.1],[11,6,2.2],[7,11,2.4],[12,13,1.6]]){
            c.disc(bx,by,r,[84,186,246],145);
            c.put(bx-1,by-1,[228,248,255],235);
            c.put(bx+1,by+1,[44,142,218],185);
        }
    }

    return {bytes:c.toPNG(),recipe:'fire-and-fluid-fx-v1'};
}

function renderPortalVortex(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);

    if(name==='nether_portal'){
        for(let y=0;y<16;y++){
            for(let x=0;x<16;x++){
                const dx=x-7.5,dy=y-7.5;
                const dist=Math.hypot(dx,dy);
                const angle=Math.atan2(dy,dx);
                const wave=Math.sin(dist*0.95-angle*2.0);
                let col=[74,20,126];
                if(wave>0.45)col=[194,96,246];
                else if(wave>0.0)col=[142,50,206];
                else if(wave>-0.45)col=[104,32,164];
                if(dist<2.4)col=mixRgb(col,[238,186,255],0.45);
                c.put(x,y,shadeRgb(col,Math.round((rng()-0.5)*14)));
            }
        }
    }else{
        const isGateway=name==='end_gateway';
        for(let y=0;y<16;y++){
            for(let x=0;x<16;x++){
                const dx=x-7.5,dy=y-7.5;
                const dist=Math.hypot(dx,dy);
                const nebula=Math.sin(x*0.55+y*0.4)*Math.cos(y*0.5-x*0.35);
                let col=[7,10,20];
                if(isGateway&&dist<4.5){
                    col=dist<2.2?[168,94,238]:[36,154,168];
                }else if(nebula>0.35){
                    col=[20,66,86];
                }else if(nebula<-0.35){
                    col=[28,22,64];
                }
                c.put(x,y,col);
                if(rng()>0.91){
                    const star=rng()>0.5?[124,238,236]:[198,176,252];
                    c.put(x,y,star);
                }
            }
        }
        if(isGateway){
            c.put(7,7,[236,248,255]);
            c.put(8,8,[214,244,252]);
        }
    }

    return {bytes:c.toPNG(),recipe:'portal-vortex-v1'};
}

function renderBespokeOpaqueBlock(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);

    if(name==='beacon'){
        const glassDeep=[14,52,66];
        const glassMid=[24,84,102];
        const glassHi=[88,220,228];
        const glassGlint=[168,248,252];
        c.fill(glassDeep);
        // Subtle interior glass depth patches
        for(const [gx,gy] of [[3,3],[4,3],[3,4],[12,10],[11,11],[12,11]])c.put(gx,gy,glassMid);
        // Diagonal cyan-glass specular highlight streaks on outer shell
        for(const [sx,sy] of [[2,5],[3,4],[4,3],[5,2],[10,13],[11,12],[12,11],[13,10]]){
            c.put(sx,sy,glassHi);
        }
        for(const [sx,sy] of [[2,10],[3,9],[4,8],[11,4],[12,3]]){
            c.put(sx,sy,[52,164,178]);
        }
        // Beveled cyan glass outer shell
        c.boxOutline(0,0,16,16,[42,166,178]);
        for(let i=0;i<15;i++){
            c.put(i,0,glassHi);
            c.put(0,i,glassHi);
        }
        c.put(1,1,glassGlint);c.put(2,1,glassHi);c.put(1,2,glassHi);
        c.put(14,14,[28,118,132]);

        // Multi-tone purple-black obsidian brick clusters at base (x=2..13, y=12..14)
        const obsDark=[16,12,24],obsMid=[28,20,44],obsLit=[54,38,82],obsRim=[74,52,108];
        for(let y=12;y<=14;y++){
            for(let x=2;x<=13;x++){
                const brickRow=y===12?0:y===13?1:2;
                const seam=(y===13&&x%4===2)||(y!==13&&x%4===0);
                let col=obsMid;
                if(seam||y===14)col=obsDark;
                else if((x+brickRow)%5===1)col=obsLit;
                c.put(x,y,col);
            }
        }
        for(const [ox,oy] of [[3,12],[8,12],[11,12],[5,13],[10,13]])c.put(ox,oy,obsRim);

        // Faceted crystal / nether-star core (centered around 7.5, 6.5)
        const halo=[46,184,196];
        const facetMid=[126,236,240];
        const facetBright=[204,252,248];
        const starCore=[254,252,226];
        const starGold=[246,228,154];
        for(let y=2;y<=11;y++){
            for(let x=3;x<=12;x++){
                const dx=Math.abs(x-7.5),dy=Math.abs(y-6.5);
                const manhattan=dx+dy;
                const cross=dx<1.1||dy<1.1;
                if(manhattan<=4.5){
                    c.put(x,y,manhattan>3.3?halo:cross?facetBright:facetMid);
                }
            }
        }
        // Star tips & faceted inner diamond
        for(const [px,py] of [[7,2],[8,2],[7,11],[8,11],[3,6],[3,7],[12,6],[12,7]])c.put(px,py,facetBright);
        for(const [px,py] of [[6,5],[9,5],[6,8],[9,8]])c.put(px,py,starGold);
        for(const [px,py] of [[7,5],[8,5],[7,8],[8,8],[6,6],[6,7],[9,6],[9,7]])c.put(px,py,facetBright);
        c.rect(7,6,2,2,starCore);
        return {bytes:c.toPNG(),recipe:'beacon-core-v1'};
    }

    if(name==='shroomlight'){
        // Quantized 10-color periodic toroidal pore + warty crust pattern
        const pores=[
            [252,242,172], // 0: bright cream core
            [250,228,134], // 1: pale yellow pore
            [246,208,104], // 2: warm yellow pore
            [238,174,72],  // 3: golden rim
            [228,146,52],  // 4: amber glow
            [218,122,42],  // 5: bright crust
            [198,102,34],  // 6: mid orange crust
            [176,82,28],   // 7: warty amber crust
            [150,64,22],   // 8: deep crust crevice
            [126,50,18]    // 9: dark crust shadow
        ];
        const poreCenters=[
            [3.5,3.5,2.3],[11.5,3.5,2.1],[7.5,8.0,2.4],[3.5,12.0,2.0],[12.0,12.0,2.2],
            [-0.5,7.5,1.8],[7.5,-0.5,1.8]
        ];
        const wartCenters=[
            [7.5,3.5],[3.5,8.0],[12.0,7.5],[7.5,12.5],[-0.5,2.5],[12.5,-0.5]
        ];
        const torusDist=(ax,ay,bx,by)=>{
            const wx=((bx%16)+16)%16;
            const wy=((by%16)+16)%16;
            const dx=Math.min(Math.abs(ax-wx),16-Math.abs(ax-wx));
            const dy=Math.min(Math.abs(ay-wy),16-Math.abs(ay-wy));
            return Math.hypot(dx,dy);
        };
        for(let y=0;y<16;y++){
            for(let x=0;x<16;x++){
                let minNorm=99;
                for(const [cx,cy,rad] of poreCenters){
                    const n=torusDist(x,y,cx,cy)/rad;
                    if(n<minNorm)minNorm=n;
                }
                let minWart=99;
                for(const [wx,wy] of wartCenters){
                    const d=torusDist(x,y,wx,wy);
                    if(d<minWart)minWart=d;
                }
                const checker=((x+y)&1)===0;
                let idx;
                if(minNorm<=0.48)idx=0;
                else if(minNorm<=0.76)idx=1;
                else if(minNorm<=1.02)idx=2;
                else if(minNorm<=1.22)idx=checker?3:4;
                else if(minWart<=1.35)idx=checker?8:9;
                else if(minWart<=2.20)idx=checker?6:7;
                else idx=checker?5:6;
                c.put(x,y,pores[idx]);
            }
        }
        return {bytes:c.toPNG(),recipe:'shroomlight-glow-v1'};
    }

    if(name==='tnt'){
        c.rect(0,0,16,2,[52,46,44]);
        c.rect(0,14,16,2,[52,46,44]);
        for(const y of [2,3,4,11,12,13]){
            for(let x=0;x<16;x++){
                const col=x%3===0?[148,30,26]:x%3===1?[206,56,46]:[176,38,32];
                c.put(x,y,col);
            }
        }
        c.rect(0,5,16,6,DYE_PALETTE.white);
        c.rect(0,5,16,1,[216,220,224]);
        c.rect(0,10,16,1,[216,220,224]);
        const ink=DYE_PALETTE.black;
        // "T"
        c.rect(2,6,3,1,ink);c.rect(3,7,1,3,ink);
        // "N"
        c.rect(6,6,1,4,ink);c.put(7,7,ink);c.put(8,8,ink);c.rect(9,6,1,4,ink);
        // "T"
        c.rect(11,6,3,1,ink);c.rect(12,7,1,3,ink);
        return {bytes:c.toPNG(),recipe:'tnt-block-v1'};
    }

    if(name==='carved_pumpkin'||name==='jack_o_lantern'){
        const lit=name==='jack_o_lantern';
        for(let y=0;y<16;y++){
            for(let x=0;x<16;x++){
                const groove=x%4===0;
                const base=groove?[176,84,16]:x%4===1?[242,148,46]:[222,120,26];
                c.put(x,y,shadeRgb(base,Math.round((rng()-0.5)*12)));
            }
        }
        const carve=lit?[254,232,108]:[34,18,10];
        const carveHi=lit?[255,252,202]:[20,10,6];
        // Eyes
        c.rect(3,4,3,3,carve);c.put(4,5,carveHi);
        c.rect(10,4,3,3,carve);c.put(11,5,carveHi);
        // Nose
        c.rect(7,8,2,1,carve);
        // Toothy grin
        c.rect(3,10,10,3,carve);
        c.put(5,10,[222,120,26]);c.put(10,10,[222,120,26]);
        c.put(7,12,[222,120,26]);c.put(8,12,[222,120,26]);
        if(lit)c.rect(5,11,6,1,carveHi);
        return {bytes:c.toPNG(),recipe:'carved-pumpkin-v1'};
    }

    if(name==='cake'){
        c.fill([202,146,84]);
        c.jitter(rng,10);
        c.rect(0,0,16,5,[246,244,240]);
        for(let x=0;x<16;x++){
            const drip=x%4===1?2:x%4===2?1:0;
            if(drip>0)c.rect(x,5,1,drip,[236,232,226]);
        }
        for(const [cx,cy] of [[3,2],[8,1],[12,3]]){
            c.rect(cx,cy,2,2,DYE_PALETTE.red);
            c.put(cx,cy,[244,98,92]);
        }
        return {bytes:c.toPNG(),recipe:'cake-block-v1'};
    }

    if(name==='chest'||name==='trapped_chest'||name==='ender_chest'){
        const isEnder=name==='ender_chest';
        const isTrapped=name==='trapped_chest';
        const body=isEnder?[22,30,36]:OAK_MID;
        const rim=isEnder?[12,16,22]:OAK_DARK;
        const hi=isEnder?[38,52,60]:OAK_LIGHT;
        c.fill(body);
        c.jitter(rng,8);
        c.boxOutline(0,0,16,16,rim);
        c.boxOutline(1,1,14,14,hi);
        c.rect(1,5,14,1,rim);
        if(isTrapped){
            c.rect(5,3,6,5,[188,38,34]);
        }
        if(isEnder){
            c.rect(6,4,4,4,[62,216,196]);
            c.rect(7,5,2,2,[188,254,246]);
        }else{
            c.rect(6,4,4,4,IRON_HI);
            c.rect(6,7,4,1,IRON_DARK);
            c.put(7,5,IRON_MID);
        }
        return {bytes:c.toPNG(),recipe:'chest-front-v1'};
    }

    if(name==='end_portal_frame'){
        c.fill([220,222,160]);
        c.jitter(rng,10);
        c.rect(2,2,12,12,[44,108,92]);
        c.boxOutline(2,2,12,12,[28,74,64]);
        c.rect(5,5,6,6,[14,20,28]);
        c.put(5,5,[36,64,72]);
        return {bytes:c.toPNG(),recipe:'end-portal-frame-v1'};
    }

    // dragon_egg
    c.fill([18,14,26]);
    for(let y=0;y<16;y++){
        for(let x=0;x<16;x++){
            const r=rng();
            if(r>0.86)c.put(x,y,[118,46,158]);
            else if(r>0.74)c.put(x,y,[64,28,94]);
            else if(r>0.55)c.put(x,y,[30,22,42]);
        }
    }
    return {bytes:c.toPNG(),recipe:'dragon-egg-v1'};
}

function renderMobHead(target,name){
    const c=makeCanvas(16,16);
    const rng=makeRng(target);
    const isWall=name.includes('_wall_');
    const kind=name.replace(/_wall_(head|skull)$/,'_$1');

    if(kind==='skeleton_skull'){
        c.fill([226,226,218]);
        c.jitter(rng,8);
        c.rect(3,6,3,3,[36,36,40]);
        c.rect(10,6,3,3,[36,36,40]);
        c.rect(7,9,2,2,[66,66,72]);
        c.rect(4,13,8,2,[72,72,78]);
        for(const tx of [5,7,9,11])c.put(tx,13,[218,218,210]);
    }else if(kind==='wither_skeleton_skull'){
        c.fill([46,44,48]);
        c.jitter(rng,8);
        c.rect(3,6,3,3,[18,18,22]);
        c.rect(10,6,3,3,[18,18,22]);
        c.rect(7,9,2,2,[26,26,30]);
        c.rect(4,13,8,2,[22,22,26]);
        for(const tx of [5,7,9,11])c.put(tx,13,[76,74,80]);
    }else if(kind==='zombie_head'){
        c.fill([92,138,68]);
        c.jitter(rng,9);
        c.rect(0,0,16,3,[56,88,42]);
        c.rect(3,7,3,2,[26,38,24]);
        c.rect(10,7,3,2,[26,38,24]);
        c.rect(7,10,2,1,[58,92,42]);
        c.rect(5,12,6,2,[44,72,34]);
    }else if(kind==='creeper_head'){
        for(let y=0;y<16;y++){
            for(let x=0;x<16;x++){
                const r=rng();
                c.put(x,y,r>0.68?[124,212,96]:r>0.32?[86,184,64]:[62,144,46]);
            }
        }
        c.rect(3,5,3,3,[18,22,18]);
        c.rect(10,5,3,3,[18,22,18]);
        c.rect(7,8,2,2,[18,22,18]);
        c.rect(5,10,6,3,[18,22,18]);
        c.rect(5,12,2,2,[18,22,18]);
        c.rect(9,12,2,2,[18,22,18]);
        c.rect(7,13,2,1,[86,184,64]);
    }else if(kind==='player_head'){
        c.fill([216,164,126]);
        c.jitter(rng,6);
        c.rect(0,0,16,4,[94,58,34]);
        c.rect(0,4,2,3,[78,46,26]);
        c.rect(14,4,2,3,[78,46,26]);
        c.put(3,7,DYE_PALETTE.white);c.put(4,7,[64,98,176]);
        c.put(11,7,[64,98,176]);c.put(12,7,DYE_PALETTE.white);
        c.rect(7,9,2,2,[184,126,92]);
        c.rect(6,12,4,1,[142,84,58]);
    }else if(kind==='piglin_head'){
        c.fill([232,156,144]);
        c.jitter(rng,8);
        c.rect(0,3,2,6,[194,116,108]);
        c.rect(14,3,2,6,[194,116,108]);
        c.rect(3,6,2,2,DYE_PALETTE.white);c.put(4,6,[34,26,28]);
        c.rect(11,6,2,2,DYE_PALETTE.white);c.put(11,6,[34,26,28]);
        c.rect(5,9,6,4,[242,178,166]);
        c.put(6,10,[54,32,34]);c.put(9,10,[54,32,34]);
        c.rect(4,11,1,2,DYE_PALETTE.white);
        c.rect(11,11,1,2,DYE_PALETTE.white);
    }else{
        // dragon_head
        c.fill([30,26,38]);
        c.jitter(rng,6);
        c.rect(3,5,3,2,[206,82,228]);c.put(4,5,[248,196,255]);
        c.rect(10,5,3,2,[206,82,228]);c.put(11,5,[248,196,255]);
        c.rect(4,9,8,3,[44,38,54]);
        c.put(5,9,[18,14,22]);c.put(10,9,[18,14,22]);
        for(const tx of [4,6,8,10,12])c.put(tx,13,[212,210,218]);
    }

    if(isWall){
        for(let x=0;x<16;x++){
            c.put(x,15,shadeRgb(c.get(x,15),-24));
        }
    }
    return {bytes:c.toPNG(),recipe:'mob-head-icon-v1'};
}

function renderTechnicalMarker(name){
    const c=makeCanvas(16,16);
    if(name==='barrier'){
        const red=[216,38,34];
        const rim=[148,20,18];
        for(let y=0;y<16;y++){
            for(let x=0;x<16;x++){
                const d=Math.hypot(x-7.5,y-7.5);
                if(d>=5.1&&d<=7.3){
                    c.put(x,y,d>6.4||d<5.6?rim:red);
                }
            }
        }
        c.line(3,3,12,12,red);
        c.line(3,4,11,12,rim);
        c.line(4,3,12,11,rim);
    }else if(name==='light'){
        c.disc(7.5,6.5,4.2,[248,194,44]);
        c.disc(7.5,6.2,3.1,[254,234,106]);
        c.rect(6,4,3,3,[255,252,224]);
        c.rect(6,11,4,3,IRON_MID);
        c.rect(6,14,4,1,IRON_DARK);
        c.put(6,11,IRON_HI);
    }else{
        const col=name==='void_air'?[160,120,210]:[140,170,210];
        for(const [x,y] of [[1,1],[2,1],[1,2],[14,1],[13,1],[14,2],[1,14],[2,14],[1,13],[14,14],[13,14],[14,13]]){
            c.put(x,y,col,48);
        }
    }
    return {bytes:c.toPNG(),recipe:'technical-marker-v1'};
}

const RAIL_SET=new Set(['rail','powered_rail','detector_rail','activator_rail']);
const TORCH_SET=new Set(['wall_torch','redstone_torch','redstone_wall_torch','soul_torch','soul_wall_torch']);
const HARDWARE_SET=new Set([
    'melon_stem','pumpkin_stem','attached_melon_stem','attached_pumpkin_stem',
    'big_dripleaf_stem','mangrove_propagule','cocoa','frogspawn','turtle_egg',
    'lever','tripwire','tripwire_hook','redstone_wire','lightning_rod','end_rod'
]);
const FIRE_FLUID_SET=new Set(['fire','fire_1','flame_in_hand','soul_fire','campfire','soul_campfire','bubble_column']);
const PORTAL_SET=new Set(['nether_portal','end_portal','end_gateway']);
const BESPOKE_OPAQUE_SET=new Set([
    'beacon','shroomlight','tnt','carved_pumpkin','jack_o_lantern','cake',
    'chest','trapped_chest','ender_chest','end_portal_frame','dragon_egg'
]);
const TECH_MARKER_SET=new Set(['barrier','light','cave_air','void_air']);

function renderTarget(target){
    const name=basename(target,'.png');
    if(name.startsWith('destroy_stage_')){
        return renderDestroyStage(target,Number(name.replace('destroy_stage_','')));
    }
    if(RAIL_SET.has(name))return renderRail(target,name);
    if(name==='flower_pot'||name.startsWith('potted_'))return renderPottedPlant(target,name);
    if(TORCH_SET.has(name))return renderTorch(target,name);
    if(name==='ladder')return renderLadder();
    if(name==='cobweb')return renderCobweb();
    if(HARDWARE_SET.has(name))return renderHardwareCutout(target,name);
    if(FIRE_FLUID_SET.has(name))return renderFireAndFluid(target,name);
    if(PORTAL_SET.has(name))return renderPortalVortex(target,name);
    if(BESPOKE_OPAQUE_SET.has(name))return renderBespokeOpaqueBlock(target,name);
    if(name.endsWith('_head')||name.endsWith('_skull'))return renderMobHead(target,name);
    if(TECH_MARKER_SET.has(name))return renderTechnicalMarker(name);
    throw new Error(`Unhandled block shard target: ${target}`);
}

export function buildBespokeBlocks({outDir}={}){
    const targets=loadShardTargets('work/placeholder-shards/shard-1-blocks.json');
    const entries=targets.map(target=>{
        const {bytes,recipe}=renderTarget(target);
        return {target,bytes,recipe};
    });
    return writeShardOutputs({
        shard:'blocks',
        producer:'bespoke-raster',
        entries,
        ...(outDir?{outDir}:{})
    });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const res=buildBespokeBlocks();
    console.log(JSON.stringify(res));
}
