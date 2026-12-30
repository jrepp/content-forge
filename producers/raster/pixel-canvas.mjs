// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Shared deterministic pixel-art canvas, 16-dye palette, and collision-free shard writer
// for bespoke raster family producers.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {encodePNG,decodePNG} from './png.mjs';
import {seedFromPath} from '../lib/texture-core.mjs';
import {loadConfig,repoRoot} from '../../scripts/config.mjs';
import {containedPath,sha256} from '../../scripts/asset-files.mjs';

export const DYE_PALETTE=Object.freeze({
    white:[238,242,244],
    light_gray:[156,158,152],
    gray:[72,78,82],
    black:[30,32,38],
    brown:[126,82,48],
    red:[176,46,38],
    orange:[236,126,34],
    yellow:[244,198,46],
    lime:[126,196,34],
    green:[88,124,36],
    cyan:[24,154,156],
    light_blue:[62,178,218],
    blue:[58,68,172],
    purple:[136,52,182],
    magenta:[196,76,188],
    pink:[238,142,172]
});

const clamp=v=>Math.max(0,Math.min(255,Math.round(v)));

export function shadeRgb([r,g,b],delta){
    return [clamp(r+delta),clamp(g+delta),clamp(b+delta)];
}

export function mixRgb([r1,g1,b1],[r2,g2,b2],t=0.5){
    return [clamp(r1+(r2-r1)*t),clamp(g1+(g2-g1)*t),clamp(b1+(b2-b1)*t)];
}

export function makeRng(target){
    let s=(Number(seedFromPath(target))>>>0)||0x9e3779b9;
    return ()=>{
        s=(s+0x6d2b79f5)>>>0;
        let t=Math.imul(s^(s>>>15),1|s);
        t=(t+Math.imul(t^(t>>>7),61|t))^t;
        return ((t^(t>>>14))>>>0)/4294967296;
    };
}

export function makeCanvas(width=16,height=16){
    const data=new Uint8Array(width*height*4);
    const put=(x,y,rgb,a=255)=>{
        const ix=Math.round(x),iy=Math.round(y);
        if(ix<0||iy<0||ix>=width||iy>=height)return;
        const o=(iy*width+ix)*4;
        data[o]=clamp(rgb[0]);
        data[o+1]=clamp(rgb[1]);
        data[o+2]=clamp(rgb[2]);
        data[o+3]=clamp(a);
    };
    const get=(x,y)=>{
        const ix=Math.round(x),iy=Math.round(y);
        if(ix<0||iy<0||ix>=width||iy>=height)return [0,0,0,0];
        const o=(iy*width+ix)*4;
        return [data[o],data[o+1],data[o+2],data[o+3]];
    };
    const fill=(rgb,a=255)=>{
        for(let y=0;y<height;y++)for(let x=0;x<width;x++)put(x,y,rgb,a);
    };
    const rect=(x0,y0,w,h,rgb,a=255)=>{
        for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)put(x,y,rgb,a);
    };
    const boxOutline=(x0,y0,w,h,rgb,a=255)=>{
        for(let x=x0;x<x0+w;x++){put(x,y0,rgb,a);put(x,y0+h-1,rgb,a);}
        for(let y=y0;y<y0+h;y++){put(x0,y,rgb,a);put(x0+w-1,y,rgb,a);}
    };
    const line=(x0,y0,x1,y1,rgb,a=255)=>{
        const steps=Math.max(Math.abs(x1-x0),Math.abs(y1-y0),1);
        for(let i=0;i<=steps;i++){
            const t=i/steps;
            put(x0+(x1-x0)*t,y0+(y1-y0)*t,rgb,a);
        }
    };
    const disc=(cx,cy,radius,rgb,a=255)=>{
        const r2=radius*radius;
        for(let y=Math.floor(cy-radius-1);y<=Math.ceil(cy+radius+1);y++){
            for(let x=Math.floor(cx-radius-1);x<=Math.ceil(cx+radius+1);x++){
                const dx=x-cx,dy=y-cy;
                if(dx*dx+dy*dy<=r2)put(x,y,rgb,a);
            }
        }
    };
    const jitter=(rng,amplitude=10)=>{
        for(let y=0;y<height;y++){
            for(let x=0;x<width;x++){
                const o=(y*width+x)*4;
                if(data[o+3]===0)continue;
                const d=Math.round((rng()-0.5)*2*amplitude);
                data[o]=clamp(data[o]+d);
                data[o+1]=clamp(data[o+1]+d);
                data[o+2]=clamp(data[o+2]+d);
            }
        }
    };
    const toPNG=()=>encodePNG(width,height,data);
    return {width,height,data,put,get,fill,rect,boxOutline,line,disc,jitter,toPNG};
}

export function loadShardTargets(shardFile){
    const raw=JSON.parse(readFileSync(join(repoRoot,shardFile),'utf8'));
    return raw.targets||[];
}

export function writeShardOutputs({shard,producer='bespoke-raster',entries,outDir=loadConfig().outDir}){
    const lineage={};
    const summary=[];
    for(const item of entries){
        const {target,bytes,recipe}=item;
        if(!target||!bytes||!recipe)throw new Error(`Incomplete shard output for ${target}`);
        if(/generic_|placeholder/i.test(recipe))throw new Error(`Recipe '${recipe}' must not match placeholder pattern`);
        const decoded=decodePNG(bytes);
        if(decoded.width<1||decoded.height<1)throw new Error(`Invalid dimensions on ${target}`);
        const dest=containedPath(outDir,target);
        mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,bytes);
        lineage[target]={producer,recipe};
        summary.push({target,recipe,width:decoded.width,height:decoded.height,sha256:sha256(bytes)});
    }
    const receiptPath=join(repoRoot,'work/placeholder-shards',`result-${shard}.json`);
    mkdirSync(dirname(receiptPath),{recursive:true});
    writeFileSync(receiptPath,JSON.stringify({schema:1,shard,producer,count:summary.length,lineage,entries:summary},null,2)+'\n');
    return {shard,count:summary.length,receiptPath};
}

export function writeExpansionOutputs({shard,producer='core-expansion',entries,outDir=loadConfig().outDir,receiptDir='work/core-expansion-20261226'}){
    const lineage={};
    const summary=[];
    for(const item of entries){
        const {target,bytes:rawBytes,json,recipe,itemProducer}=item;
        const bytes=rawBytes||(json!==undefined?Buffer.from(JSON.stringify(json,null,2)+'\n','utf8'):null);
        if(!target||!bytes||!recipe)throw new Error(`Incomplete expansion output for ${target}`);
        if(/generic_|placeholder/i.test(recipe))throw new Error(`Recipe '${recipe}' must not match placeholder pattern`);
        let width=null,height=null;
        if(target.endsWith('.png')){
            const decoded=decodePNG(bytes);
            if(decoded.width<1||decoded.height<1)throw new Error(`Invalid PNG dimensions on ${target}`);
            width=decoded.width;height=decoded.height;
        }else if(target.endsWith('.json')){
            const parsed=JSON.parse(bytes.toString('utf8'));
            if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error(`Invalid JSON object on ${target}`);
        }
        const dest=containedPath(outDir,target);
        mkdirSync(dirname(dest),{recursive:true});
        writeFileSync(dest,bytes);
        const effProducer=itemProducer||producer;
        lineage[target]={producer:effProducer,recipe};
        summary.push({target,producer:effProducer,recipe,width,height,sha256:sha256(bytes)});
    }
    const receiptPath=join(repoRoot,receiptDir,`result-${shard}.json`);
    mkdirSync(dirname(receiptPath),{recursive:true});
    writeFileSync(receiptPath,JSON.stringify({schema:1,shard,producer,count:summary.length,lineage,entries:summary},null,2)+'\n');
    return {shard,count:summary.length,receiptPath};
}
