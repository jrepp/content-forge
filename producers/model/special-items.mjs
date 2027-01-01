// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Dedicated stateful predicate, multi-layer tintable, and 3D equipment models
// for the 21 special item targets intentionally excluded from static-remainder.mjs.
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadConfig,repoRoot} from '../../scripts/config.mjs';
import {containedPath,sha256} from '../../scripts/asset-files.mjs';
import {encodePNG} from '../raster/png.mjs';

const PRODUCER='special-items';

function makeCanvas(size=16){
    const data=new Uint8Array(size*size*4);
    const put=(x,y,r,g,b,a=255)=>{
        const ix=Math.round(x),iy=Math.round(y);
        if(ix<0||iy<0||ix>=size||iy>=size)return;
        const o=(iy*size+ix)*4;
        data[o]=r;data[o+1]=g;data[o+2]=b;data[o+3]=a;
    };
    const rect=(x0,y0,w,h,r,g,b,a=255)=>{
        for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)put(x,y,r,g,b,a);
    };
    const line=(x0,y0,x1,y1,r,g,b,a=255)=>{
        const steps=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1);
        for(let i=0;i<=steps;i++){
            const t=i/steps;
            put(x0+(x1-x0)*t,y0+(y1-y0)*t,r,g,b,a);
        }
    };
    return {size,data,put,rect,line,png:()=>encodePNG(size,size,data)};
}

function drawBowPull(stage){
    const c=makeCanvas(16);
    const bend=stage+1;
    // Wooden limbs
    c.line(4,12-bend,10,3,132,90,48);
    c.line(5,13-bend,12,4,168,118,64);
    c.line(10,3,13,6+bend,132,90,48);
    // Taut bowstring pulled back by stage
    const pullX=3-Math.min(2,stage),pullY=12-stage;
    c.line(4,12-bend,pullX,pullY,222,226,230);
    c.line(13,6+bend,pullX,pullY,222,226,230);
    // Nocked arrow shaft + iron tip + feather fletching
    c.line(pullX,pullY,12,3,154,114,68);
    c.put(13,2,214,220,228);c.put(12,2,180,188,198);c.put(13,3,180,188,198);
    c.put(pullX,pullY+1,238,240,244);c.put(pullX+1,pullY,238,240,244);
    return c.png();
}

function drawCrossbowState(mode,stage=0){
    const c=makeCanvas(16);
    // Stock
    c.line(2,13,11,4,122,82,44);
    c.line(3,13,12,4,152,104,58);
    // Prod limbs + iron stirrup
    c.line(6,3,13,10,92,98,108);
    c.line(7,2,14,9,146,154,166);
    const pull=mode==='standby'?0:mode==='pull'?stage+1:3;
    const sx=mode==='standby'?9:8-pull,sy=mode==='standby'?7:8+Math.min(2,pull);
    c.line(6,3,sx,sy,220,224,228);
    c.line(13,10,sx,sy,220,224,228);
    if(mode==='arrow'){
        c.line(sx,sy,13,3,164,120,70);
        c.put(14,2,222,228,236);c.put(13,2,188,196,204);
    }else if(mode==='firework'){
        c.line(sx,sy,13,3,196,58,52);
        c.put(12,4,242,236,226);c.put(14,2,236,184,72);
    }
    return c.png();
}

function drawFishingRodCast(){
    const c=makeCanvas(16);
    // Diagonal bamboo/wood rod + cork handle + reel + taut line off-frame
    c.line(2,13,4,11,96,62,34);
    c.line(4,11,13,2,162,114,62);
    c.put(5,11,182,190,198);c.put(6,11,138,146,156);
    c.line(13,2,15,7,220,228,235);
    c.line(15,7,15,14,220,228,235);
    return c.png();
}

function drawBundleEmpty(){
    const c=makeCanvas(16);
    // Slack hide pouch silhouette with brass cinch cord
    for(let y=6;y<=13;y++){
        for(let x=4;x<=11;x++){
            const dx=x-7.5,dy=y-9.5;
            if(dx*dx*1.2+dy*dy<=16){
                const shade=dx+dy<0?18:dx+dy>2?-18:0;
                c.put(x,y,154+shade,96+shade,56+shade);
            }
        }
    }
    c.rect(5,5,6,1,212,174,90);
    c.rect(6,3,4,2,172,112,66);
    return c.png();
}

function drawBundleFilled(){
    const c=makeCanvas(16);
    // Full rounded dyed-hide pouch with cinch cord and peek highlight
    for(let y=5;y<=13;y++){
        for(let x=3;x<=12;x++){
            const dx=x-7.5,dy=y-9;
            if(dx*dx+dy*dy<=22){
                const shade=dx+dy<0?22:dx+dy>3?-22:0;
                c.put(x,y,166+shade,104+shade,62+shade);
            }
        }
    }
    c.rect(5,4,6,2,216,178,94); // brass cord tie
    c.rect(6,2,4,2,184,124,74); // flared pouch top
    c.put(7,3,134,214,196);c.put(8,3,234,196,104); // protruding treasures
    return c.png();
}

function drawClockFrame(step,total=16){
    const c=makeCanvas(16);
    const angle=(step/total)*Math.PI*2;
    for(let y=1;y<=14;y++){
        for(let x=1;x<=14;x++){
            const dx=x-7.5,dy=y-7.5,r2=dx*dx+dy*dy;
            if(r2>42)continue;
            if(r2>=26){
                // Gold watch bezel
                const hi=dx+dy<0?26:-18;
                c.put(x,y,218+hi,174+hi,58+Math.max(-10,hi));
            }else{
                // Rotating day/night horizon disc
                const a=Math.atan2(dy,dx)-angle;
                const isDay=Math.sin(a)>=0;
                if(isDay)c.put(x,y,96,168,236);
                else c.put(x,y,26,32,64);
            }
        }
    }
    // Sun & moon pips on dial
    const sx=7.5+Math.cos(angle-Math.PI/2)*3.4,sy=7.5+Math.sin(angle-Math.PI/2)*3.4;
    const mx=7.5-Math.cos(angle-Math.PI/2)*3.4,my=7.5-Math.sin(angle-Math.PI/2)*3.4;
    c.put(sx,sy,252,226,92);
    c.put(mx,my,216,226,242);
    c.put(7,7,112,84,32);c.put(8,8,112,84,32);
    return c.png();
}

function drawCompassFrame(step,total=16,recovery=false){
    const c=makeCanvas(16);
    const angle=(step/total)*Math.PI*2-Math.PI/2;
    for(let y=2;y<=13;y++){
        for(let x=2;x<=13;x++){
            const dx=x-7.5,dy=y-7.5,r2=dx*dx+dy*dy;
            if(r2>36)continue;
            if(r2>=22){
                const hi=dx+dy<0?20:-16;
                if(recovery)c.put(x,y,42+hi,68+hi,76+hi);
                else c.put(x,y,156+hi,164+hi,174+hi);
            }else{
                if(recovery)c.put(x,y,14,24,30);
                else c.put(x,y,38,42,48);
            }
        }
    }
    // Tail & primary needle
    const tx=7.5-Math.cos(angle)*3.2,ty=7.5-Math.sin(angle)*3.2;
    const nx=7.5+Math.cos(angle)*3.8,ny=7.5+Math.sin(angle)*3.8;
    if(recovery){
        c.line(7.5,7.5,tx,ty,38,94,104);
        c.line(7.5,7.5,nx,ny,92,238,232);
    }else{
        c.line(7.5,7.5,tx,ty,188,194,202);
        c.line(7.5,7.5,nx,ny,234,62,54);
    }
    c.put(7,7,232,238,242);
    return c.png();
}

function drawPotionOverlay(){
    const c=makeCanvas(16);
    // Neutral bright grayscale inner flask liquid mask (tinted via tintindex 0)
    for(let y=7;y<=13;y++){
        for(let x=4;x<=11;x++){
            const dx=x-7.5,dy=y-10;
            if(dx*dx+dy*dy<=14){
                const v=dx+dy<-1?244:dx+dy>2?182:216;
                c.put(x,y,v,v,v,235);
            }
        }
    }
    return c.png();
}

function drawTippedArrowLayers(){
    const head=makeCanvas(16),base=makeCanvas(16);
    // Shaft & feathers on untinted base
    base.line(3,12,11,4,158,116,66);
    base.put(2,12,232,236,242);base.put(3,13,232,236,242);base.put(2,13,204,210,218);
    base.put(4,13,218,224,232);base.put(2,11,218,224,232);
    // Grayscale tintable arrowhead & potion droplets on layer0
    head.line(10,3,13,2,226,226,226);
    head.line(12,5,13,2,198,198,198);
    head.put(12,3,246,246,246);
    head.put(10,6,214,214,214,220);
    head.put(13,6,196,196,196,210);
    return {head:head.png(),base:base.png()};
}

function drawFireworkStarCore(){
    const c=makeCanvas(16);
    for(let y=3;y<=12;y++){
        for(let x=3;x<=12;x++){
            const dx=x-7.5,dy=y-7.5;
            if(dx*dx+dy*dy<=20){
                const v=dx+dy<0?126:dx+dy>2?78:102;
                c.put(x,y,v,v+2,v+6);
            }
        }
    }
    return c.png();
}

function drawFireworkStarOverlay(){
    const c=makeCanvas(16);
    // Grayscale burst core for firework charge tinting
    c.line(4,7,11,7,232,232,232);
    c.line(7,4,7,11,232,232,232);
    c.line(5,5,10,10,206,206,206);
    c.line(10,5,5,10,206,206,206);
    c.rect(6,6,3,3,248,248,248);
    return c.png();
}

function drawFilledMapMarkings(){
    const c=makeCanvas(16);
    // Grayscale route & waypoint overlay markings
    c.line(4,10,7,7,228,228,228,230);
    c.line(7,7,11,8,214,214,214,230);
    c.put(11,5,246,246,246);
    c.put(5,5,204,204,204);
    return c.png();
}

function drawLeatherBase(part){
    const c=makeCanvas(16);
    // Neutral grayscale shaded armor silhouettes for tintindex 0 leather dyeing
    if(part==='helmet'){
        c.rect(4,3,8,5,212,212,212);
        c.rect(3,5,2,6,186,186,186);
        c.rect(11,5,2,6,186,186,186);
        c.rect(5,4,6,3,234,234,234);
    }else if(part==='chestplate'){
        c.rect(3,3,10,4,206,206,206);
        c.rect(4,7,8,7,192,192,192);
        c.rect(5,5,6,7,226,226,226);
        c.rect(6,3,4,2,0,0,0,0); // neck cutout
    }else if(part==='leggings'){
        c.rect(4,3,8,3,210,210,210);
        c.rect(4,6,3,8,194,194,194);
        c.rect(9,6,3,8,194,194,194);
        c.rect(5,6,2,6,224,224,224);
        c.rect(9,6,2,6,224,224,224);
    }else if(part==='boots'){
        c.rect(3,6,4,6,204,204,204);
        c.rect(9,6,4,6,204,204,204);
        c.rect(2,10,5,3,186,186,186);
        c.rect(9,10,5,3,186,186,186);
    }
    return c.png();
}

function drawLeatherOverlay(part){
    const c=makeCanvas(16);
    // Untinted iron/brass trim, stitching, and buckles over dyed leather layer0
    if(part==='helmet'){
        c.rect(4,7,8,1,216,196,158);
        c.put(7,6,236,216,174);c.put(8,6,236,216,174);
    }else if(part==='chestplate'){
        c.rect(7,5,2,6,204,186,152);
        c.put(5,5,228,210,170);c.put(10,5,228,210,170);
    }else if(part==='leggings'){
        c.rect(5,4,6,1,216,194,152);
        c.put(7,4,242,218,162);c.put(8,4,242,218,162);
    }else if(part==='boots'){
        c.rect(3,11,4,1,196,178,144);
        c.rect(9,11,4,1,196,178,144);
    }
    return c.png();
}

function drawLeatherHorseArmor(){
    const base=makeCanvas(16),overlay=makeCanvas(16);
    // Grayscale shaded barding silhouette (tinted via tintindex 0)
    base.rect(9,3,4,5,216,216,216); // head/neck barding
    base.rect(3,7,9,5,198,198,198); // body saddle blanket
    base.rect(4,8,7,3,228,228,228);
    base.rect(3,12,2,2,172,172,172);
    base.rect(10,12,2,2,172,172,172);
    // Untinted brass buckle, reins, and saddle pad border
    overlay.rect(6,8,3,2,118,86,52);
    overlay.put(7,9,238,202,96);
    overlay.line(9,6,12,5,224,188,88);
    return {base:base.png(),overlay:overlay.png()};
}

function drawShieldPlate(){
    const c=makeCanvas(16);
    // Wrought-iron rim
    c.rect(2,1,12,14,132,140,150);
    c.rect(3,2,10,12,158,112,62); // oak plank face
    for(const x of [5,8,11])c.line(x,2,x,13,124,84,44); // plank seams
    // Iron corner studs & central boss
    for(const [x,y] of [[3,2],[12,2],[3,13],[12,13]])c.put(x,y,214,222,230);
    c.rect(7,7,2,2,196,204,214);
    return c.png();
}

function drawTridentPrismarine(){
    const c=makeCanvas(16);
    // Prismarine tines & sea-teal shaft for fallback when trident_artwork_v1 is absent
    c.rect(7,4,2,11,54,126,122);
    c.rect(5,3,6,2,88,184,174);
    c.rect(5,1,1,3,196,238,232);
    c.rect(7,0,2,4,212,246,240);
    c.rect(10,1,1,3,196,238,232);
    return c.png();
}

function shieldElements(){
    return [
        {
            from:[3,1,7],
            to:[13,15,8],
            faces:{
                north:{uv:[3,1,13,15],texture:'#plate'},
                south:{uv:[3,1,13,15],texture:'#plate'},
                west:{uv:[2,1,3,15],texture:'#plate'},
                east:{uv:[13,1,14,15],texture:'#plate'},
                up:{uv:[3,1,13,2],texture:'#plate'},
                down:{uv:[3,14,13,15],texture:'#plate'}
            }
        },
        {
            from:[7,5,8],
            to:[9,11,11],
            faces:{
                north:{uv:[7,5,9,11],texture:'#plate'},
                south:{uv:[7,5,9,11],texture:'#plate'},
                west:{uv:[6,5,9,11],texture:'#plate'},
                east:{uv:[7,5,10,11],texture:'#plate'},
                up:{uv:[7,5,9,8],texture:'#plate'},
                down:{uv:[7,9,9,12],texture:'#plate'}
            }
        }
    ];
}

function tridentElements(){
    return [
        {
            from:[7.25,1,7.25],
            to:[8.75,12,8.75],
            faces:{
                north:{uv:[7,4,9,15],texture:'#trident'},
                south:{uv:[7,4,9,15],texture:'#trident'},
                west:{uv:[7,4,9,15],texture:'#trident'},
                east:{uv:[7,4,9,15],texture:'#trident'},
                up:{uv:[7,4,9,6],texture:'#trident'},
                down:{uv:[7,13,9,15],texture:'#trident'}
            }
        },
        // Split the crossguard around the shaft. A single full-width cuboid
        // made its north/south faces coplanar with the shaft faces, producing
        // Z-fighting along the shared center. Keep the two original UV spans
        // on the outside arms and omit their buried inner end faces.
        {
            from:[5,11,7.25],
            to:[7.25,12.5,8.75],
            faces:{
                north:{uv:[8.75,3,11,5],texture:'#trident'},
                south:{uv:[5,3,7.25,5],texture:'#trident'},
                west:{uv:[5,3,7,5],texture:'#trident'},
                up:{uv:[5,3,7.25,5],texture:'#trident'},
                down:{uv:[5,3,7.25,5],texture:'#trident'}
            }
        },
        {
            from:[8.75,11,7.25],
            to:[11,12.5,8.75],
            faces:{
                north:{uv:[5,3,7.25,5],texture:'#trident'},
                south:{uv:[8.75,3,11,5],texture:'#trident'},
                east:{uv:[9,3,11,5],texture:'#trident'},
                up:{uv:[8.75,3,11,5],texture:'#trident'},
                down:{uv:[8.75,3,11,5],texture:'#trident'}
            }
        },
        {
            from:[7.25,12.5,7.25],
            to:[8.75,15.75,8.75],
            faces:{
                north:{uv:[7,0,9,4],texture:'#trident'},
                south:{uv:[7,0,9,4],texture:'#trident'},
                west:{uv:[7,0,9,4],texture:'#trident'},
                east:{uv:[7,0,9,4],texture:'#trident'},
                up:{uv:[7,0,9,2],texture:'#trident'},
                down:{uv:[7,2,9,4],texture:'#trident'}
            }
        },
        {
            from:[5,12.5,7.25],
            to:[6.25,15,8.75],
            faces:{
                north:{uv:[5,1,6,4],texture:'#trident'},
                south:{uv:[5,1,6,4],texture:'#trident'},
                west:{uv:[5,1,6,4],texture:'#trident'},
                east:{uv:[5,1,6,4],texture:'#trident'},
                up:{uv:[5,1,6,2],texture:'#trident'},
                down:{uv:[5,2,6,4],texture:'#trident'}
            }
        },
        {
            from:[9.75,12.5,7.25],
            to:[11,15,8.75],
            faces:{
                north:{uv:[10,1,11,4],texture:'#trident'},
                south:{uv:[10,1,11,4],texture:'#trident'},
                west:{uv:[10,1,11,4],texture:'#trident'},
                east:{uv:[10,1,11,4],texture:'#trident'},
                up:{uv:[10,1,11,2],texture:'#trident'},
                down:{uv:[10,2,11,4],texture:'#trident'}
            }
        }
    ];
}

function spyglassElements(){
    return [
        {
            from:[6.5,2,6.5],
            to:[9.5,8,9.5],
            faces:{
                north:{uv:[6,8,10,14],texture:'#spyglass'},
                south:{uv:[6,8,10,14],texture:'#spyglass'},
                west:{uv:[6,8,10,14],texture:'#spyglass'},
                east:{uv:[6,8,10,14],texture:'#spyglass'},
                up:{uv:[6,8,10,10],texture:'#spyglass'},
                down:{uv:[6,12,10,14],texture:'#spyglass'}
            }
        },
        {
            from:[6,8,6],
            to:[10,14,10],
            faces:{
                north:{uv:[5,2,10,8],texture:'#spyglass'},
                south:{uv:[5,2,10,8],texture:'#spyglass'},
                west:{uv:[5,2,10,8],texture:'#spyglass'},
                east:{uv:[5,2,10,8],texture:'#spyglass'},
                up:{uv:[6,2,10,6],texture:'#spyglass'},
                down:{uv:[6,6,10,8],texture:'#spyglass'}
            }
        }
    ];
}

export function buildSpecialItems({
    outDir=loadConfig().outDir,
    overwrite=false
}={}){
    const displayPath=join(repoRoot,'producers/blockbench/items/ingots/family.json');
    const generatedDisplay=existsSync(displayPath)
        ?JSON.parse(readFileSync(displayPath,'utf8')).display
        :{gui:{rotation:[0,0,0],translation:[0,0,0],scale:[1,1,1]}};

    const files=new Map();
    const addTexture=(name,bytes,recipe)=>{
        const target=`assets/minecraft/textures/item/${name}.png`;
        files.set(target,{target,bytes,recipe});
    };
    const addModel=(name,model,recipe)=>{
        const target=`assets/minecraft/models/item/${name}.json`;
        files.set(target,{target,bytes:Buffer.from(JSON.stringify(model,null,2)+'\n','utf8'),recipe});
    };
    const genSprite=(textures,overrides=undefined)=>({
        parent:'minecraft:builtin/generated',
        textures,
        display:generatedDisplay,
        ...(overrides?{overrides}:{})
    });

    // 1. Bow + 3 pull states
    for(let i=0;i<3;i++){
        addTexture(`bow_pulling_${i}`,drawBowPull(i),'stateful-bow-sprite-v1');
        addModel(`bow_pulling_${i}`,genSprite({layer0:`minecraft:item/bow_pulling_${i}`}),'stateful-bow-override-v1');
    }
    addModel('bow',genSprite({layer0:'minecraft:item/bow'},[
        {predicate:{pulling:1},model:'minecraft:item/bow_pulling_0'},
        {predicate:{pulling:1,pull:0.65},model:'minecraft:item/bow_pulling_1'},
        {predicate:{pulling:1,pull:0.9},model:'minecraft:item/bow_pulling_2'}
    ]),'stateful-bow-v1');

    // 2. Crossbow + standby + 3 pull states + arrow + firework
    addTexture('crossbow_standby',drawCrossbowState('standby'),'stateful-crossbow-sprite-v1');
    for(let i=0;i<3;i++){
        addTexture(`crossbow_pulling_${i}`,drawCrossbowState('pull',i),'stateful-crossbow-sprite-v1');
        addModel(`crossbow_pulling_${i}`,genSprite({layer0:`minecraft:item/crossbow_pulling_${i}`}),'stateful-crossbow-override-v1');
    }
    addTexture('crossbow_arrow',drawCrossbowState('arrow'),'stateful-crossbow-sprite-v1');
    addModel('crossbow_arrow',genSprite({layer0:'minecraft:item/crossbow_arrow'}),'stateful-crossbow-override-v1');
    addTexture('crossbow_firework',drawCrossbowState('firework'),'stateful-crossbow-sprite-v1');
    addModel('crossbow_firework',genSprite({layer0:'minecraft:item/crossbow_firework'}),'stateful-crossbow-override-v1');
    addModel('crossbow',genSprite({layer0:'minecraft:item/crossbow_standby'},[
        {predicate:{pulling:1},model:'minecraft:item/crossbow_pulling_0'},
        {predicate:{pulling:1,pull:0.58},model:'minecraft:item/crossbow_pulling_1'},
        {predicate:{pulling:1,pull:1},model:'minecraft:item/crossbow_pulling_2'},
        {predicate:{charged:1},model:'minecraft:item/crossbow_arrow'},
        {predicate:{charged:1,firework:1},model:'minecraft:item/crossbow_firework'}
    ]),'stateful-crossbow-v1');

    // 3. Fishing rod + cast override
    addTexture('fishing_rod_cast',drawFishingRodCast(),'stateful-fishing-rod-sprite-v1');
    addModel('fishing_rod_cast',genSprite({layer0:'minecraft:item/fishing_rod_cast'}),'stateful-fishing-rod-override-v1');
    addModel('fishing_rod',genSprite({layer0:'minecraft:item/fishing_rod'},[
        {predicate:{cast:1},model:'minecraft:item/fishing_rod_cast'}
    ]),'stateful-fishing-rod-v1');

    // 4. Bundle + empty & filled override
    addTexture('bundle_empty',drawBundleEmpty(),'stateful-bundle-sprite-v1');
    addTexture('bundle_filled',drawBundleFilled(),'stateful-bundle-sprite-v1');
    addModel('bundle_filled',genSprite({layer0:'minecraft:item/bundle_filled'}),'stateful-bundle-override-v1');
    addModel('bundle',genSprite({layer0:'minecraft:item/bundle_empty'},[
        {predicate:{filled:0.0000001},model:'minecraft:item/bundle_filled'}
    ]),'stateful-bundle-v1');

    // 5. Clock + 16 dial frames
    const clockOverrides=[];
    for(let i=0;i<16;i++){
        const suffix=String(i).padStart(2,'0');
        addTexture(`clock_${suffix}`,drawClockFrame(i,16),'stateful-clock-dial-v1');
        addModel(`clock_${suffix}`,genSprite({layer0:`minecraft:item/clock_${suffix}`}),'stateful-clock-override-v1');
        clockOverrides.push({predicate:{time:Number((i/16).toFixed(4))},model:`minecraft:item/clock_${suffix}`});
    }
    addModel('clock',genSprite({layer0:'minecraft:item/clock_00'},clockOverrides),'stateful-clock-v1');

    // 6 & 7. Compass + Recovery Compass (16 needle frames each)
    for(const [baseName,isRec] of [['compass',false],['recovery_compass',true]]){
        const overrides=[];
        for(let i=0;i<16;i++){
            const suffix=String(i).padStart(2,'0');
            addTexture(`${baseName}_${suffix}`,drawCompassFrame(i,16,isRec),`stateful-${baseName}-needle-v1`);
            addModel(`${baseName}_${suffix}`,genSprite({layer0:`minecraft:item/${baseName}_${suffix}`}),`stateful-${baseName}-override-v1`);
            overrides.push({predicate:{angle:Number((i/16).toFixed(4))},model:`minecraft:item/${baseName}_${suffix}`});
        }
        addModel(baseName,genSprite({layer0:`minecraft:item/${baseName}_00`},overrides),`stateful-${baseName}-v1`);
    }

    // 8–10. Potion, Splash Potion, Lingering Potion (tintable layer0 liquid + untinted layer1 bottle)
    addTexture('potion_overlay',drawPotionOverlay(),'tint-layer-potion-overlay-v1');
    for(const bottle of ['potion','splash_potion','lingering_potion']){
        addModel(bottle,genSprite({
            layer0:'minecraft:item/potion_overlay',
            layer1:`minecraft:item/${bottle}`
        }),'tint-layer-potion-v1');
    }

    // 11. Tipped arrow (tintable head + untinted shaft)
    const tipped=drawTippedArrowLayers();
    addTexture('tipped_arrow_head',tipped.head,'tint-layer-tipped-arrow-v1');
    addTexture('tipped_arrow_base',tipped.base,'tint-layer-tipped-arrow-v1');
    addModel('tipped_arrow',genSprite({
        layer0:'minecraft:item/tipped_arrow_head',
        layer1:'minecraft:item/tipped_arrow_base'
    }),'tint-layer-tipped-arrow-v1');

    // 12. Firework star (charge core + tintable star burst overlay)
    addTexture('firework_star_core',drawFireworkStarCore(),'tint-layer-firework-star-v1');
    addTexture('firework_star_overlay',drawFireworkStarOverlay(),'tint-layer-firework-star-v1');
    addModel('firework_star',genSprite({
        layer0:'minecraft:item/firework_star_core',
        layer1:'minecraft:item/firework_star_overlay'
    }),'tint-layer-firework-star-v1');

    // 13. Filled map (parchment base + tintable route markings)
    addTexture('filled_map_markings',drawFilledMapMarkings(),'tint-layer-filled-map-v1');
    addModel('filled_map',genSprite({
        layer0:'minecraft:item/filled_map',
        layer1:'minecraft:item/filled_map_markings'
    }),'tint-layer-filled-map-v1');

    // 14–17. Dyed leather armor pieces (tintable layer0 leather silhouette + untinted layer1 trim)
    for(const part of ['helmet','chestplate','leggings','boots']){
        addTexture(`leather_${part}_base`,drawLeatherBase(part),'tint-layer-leather-base-v1');
        addTexture(`leather_${part}_overlay`,drawLeatherOverlay(part),'tint-layer-leather-overlay-v1');
        addModel(`leather_${part}`,genSprite({
            layer0:`minecraft:item/leather_${part}_base`,
            layer1:`minecraft:item/leather_${part}_overlay`
        }),'tint-layer-leather-armor-v1');
    }

    // 18. Dyed leather horse armor (tintable grayscale layer0 + untinted brass saddle buckle layer1)
    const horse=drawLeatherHorseArmor();
    addTexture('leather_horse_armor',horse.base,'tint-layer-leather-horse-v1');
    addTexture('leather_horse_armor_overlay',horse.overlay,'tint-layer-leather-horse-v1');
    addModel('leather_horse_armor',genSprite({
        layer0:'minecraft:item/leather_horse_armor',
        layer1:'minecraft:item/leather_horse_armor_overlay'
    }),'tint-layer-leather-horse-v1');

    // 19. 3D Shield + blocking posture override
    addTexture('shield_plate',drawShieldPlate(),'equipment-3d-shield-plate-v1');
    const shieldGui={rotation:[18,155,0],translation:[0,0,0],scale:[0.82,0.82,0.82]};
    addModel('shield_blocking',{
        textures:{plate:'minecraft:item/shield_plate',particle:'minecraft:item/shield_plate'},
        elements:shieldElements(),
        display:{
            gui:shieldGui,
            thirdperson_righthand:{rotation:[45,135,0],translation:[2,3,0],scale:[1,1,1]},
            firstperson_righthand:{rotation:[0,180,-5],translation:[-2,4,0],scale:[1,1,1]},
            ground:{rotation:[0,0,0],translation:[0,3,0],scale:[0.4,0.4,0.4]},
            fixed:{rotation:[0,180,0],translation:[0,0,0],scale:[0.75,0.75,0.75]}
        }
    },'equipment-3d-shield-blocking-v1');
    addModel('shield',{
        textures:{plate:'minecraft:item/shield_plate',particle:'minecraft:item/shield_plate'},
        elements:shieldElements(),
        display:{
            gui:shieldGui,
            thirdperson_righthand:{rotation:[0,90,0],translation:[2,-1,2],scale:[1,1,1]},
            firstperson_righthand:{rotation:[0,180,5],translation:[2,-2,0],scale:[1,1,1]},
            ground:{rotation:[0,0,0],translation:[0,3,0],scale:[0.4,0.4,0.4]},
            fixed:{rotation:[0,180,0],translation:[0,0,0],scale:[0.75,0.75,0.75]}
        },
        overrides:[{predicate:{blocking:1},model:'minecraft:item/shield_blocking'}]
    },'equipment-3d-shield-v1');

    // 20. 3D Trident + throwing posture override (prefer retained trident_artwork_v1 when present)
    const hasRetainedTrident=existsSync(containedPath(outDir,'assets/minecraft/textures/item/trident_artwork_v1.png'));
    if(!hasRetainedTrident){
        addTexture('trident_prismarine',drawTridentPrismarine(),'equipment-3d-trident-plate-v1');
    }
    const tridentTex=hasRetainedTrident?'minecraft:item/trident_artwork_v1':'minecraft:item/trident_prismarine';
    const tridentGui={rotation:[22,35,-35],translation:[0,0,0],scale:[0.85,0.85,0.85]};
    addModel('trident_throwing',{
        textures:{trident:tridentTex,particle:tridentTex},
        elements:tridentElements(),
        display:{
            gui:tridentGui,
            thirdperson_righthand:{rotation:[0,90,155],translation:[0,4,1],scale:[1.1,1.1,1.1]},
            firstperson_righthand:{rotation:[0,-90,-45],translation:[1,3,1],scale:[1,1,1]},
            ground:{rotation:[0,0,0],translation:[0,3,0],scale:[0.45,0.45,0.45]},
            fixed:{rotation:[0,0,0],translation:[0,0,0],scale:[0.8,0.8,0.8]}
        }
    },'equipment-3d-trident-throwing-v2');
    addModel('trident',{
        textures:{trident:tridentTex,particle:tridentTex},
        elements:tridentElements(),
        display:{
            gui:tridentGui,
            thirdperson_righthand:{rotation:[0,60,0],translation:[0,2,1],scale:[1.1,1.1,1.1]},
            firstperson_righthand:{rotation:[0,-90,25],translation:[1,2,1],scale:[1,1,1]},
            ground:{rotation:[0,0,0],translation:[0,3,0],scale:[0.45,0.45,0.45]},
            fixed:{rotation:[0,0,0],translation:[0,0,0],scale:[0.8,0.8,0.8]}
        },
        overrides:[{predicate:{throwing:1},model:'minecraft:item/trident_throwing'}]
    },'equipment-3d-trident-v2');

    // 21. 3D Spyglass
    addModel('spyglass',{
        textures:{spyglass:'minecraft:item/spyglass',particle:'minecraft:item/spyglass'},
        elements:spyglassElements(),
        display:{
            gui:{rotation:[30,45,-35],translation:[0,0,0],scale:[0.9,0.9,0.9]},
            thirdperson_righthand:{rotation:[65,0,0],translation:[0,2,2],scale:[0.8,0.8,0.8]},
            firstperson_righthand:{rotation:[75,0,0],translation:[1,2,0],scale:[0.8,0.8,0.8]},
            ground:{rotation:[0,0,0],translation:[0,3,0],scale:[0.45,0.45,0.45]},
            fixed:{rotation:[0,0,0],translation:[0,0,0],scale:[0.8,0.8,0.8]}
        }
    },'equipment-3d-spyglass-v1');

    const producersPath=join(outDir,'.producers.json');
    const producers=existsSync(producersPath)?JSON.parse(readFileSync(producersPath,'utf8')):{};

    let created=0,updated=0,preserved=0;
    for(const item of files.values()){
        const dest=containedPath(outDir,item.target);
        if(existsSync(dest)&&!overwrite){
            if(sha256(readFileSync(dest))===sha256(item.bytes)){
                preserved++;
            }else{
                preserved++;
                continue;
            }
        }else if(existsSync(dest)){
            writeFileSync(dest,item.bytes);
            updated++;
        }else{
            mkdirSync(dirname(dest),{recursive:true});
            writeFileSync(dest,item.bytes);
            created++;
        }
        producers[item.target]={producer:PRODUCER,recipe:item.recipe};
    }
    writeFileSync(producersPath,JSON.stringify(producers)+'\n');
    return {
        schema:1,
        producer:PRODUCER,
        planned:files.size,
        created,
        updated,
        preserved
    };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const overwrite=process.argv.includes('--overwrite');
    const report=buildSpecialItems({overwrite});
    console.log(JSON.stringify(report,null,2));
}
