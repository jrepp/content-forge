// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {decodePNG,encodePNG} from '../../producers/raster/png.mjs';
import {sampleSprite} from '../import-artwork.mjs';

export const VERSION='texture-pilot-v1';
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function hashFile(path) {
    const digest=createHash('sha256');
    for await(const chunk of createReadStream(path,{highWaterMark:8*1024*1024}))digest.update(chunk);
    return digest.digest('hex');
}
export const fingerprint=value=>hash(JSON.stringify(value));
export const ROLES=['opaque-tile','cutout','tinted-cutout','item'];
export function validateCohort(c) {
    if(c.schema!==1||!Array.isArray(c.assets)||c.assets.length<1||c.assets.length>48)throw Error('Expected 1–48 assets and schema 1');
    const ids=new Set();
    for(const a of c.assets){
        if(!/^[a-z0-9-]+$/.test(a.id)||ids.has(a.id))throw Error('Invalid or duplicate asset id');ids.add(a.id);
        if(!ROLES.includes(a.role))throw Error('Unsupported texture role: '+a.role);
        if(!/^assets\/[a-z0-9_.-]+\/textures\/[a-z0-9_./-]+\.png$/.test(a.target)||a.target.split('/').includes('..'))throw Error('Invalid texture target');
        if(typeof a.brief!=='string'||!a.brief.trim()||typeof a.caption!=='string'||!a.caption.trim())throw Error('Brief and generation caption are required');
        if(!Number.isSafeInteger(a.seed)||a.seed<0||a.seed>2147483600)throw Error('Invalid seed');
    }
    return c;
}

export function metrics(bytes,role,size=16) {
    const image=decodePNG(bytes),{width,height,data}=image,issues=[];
    if(width!==size||height!==size)issues.push('wrong-dimensions');
    let opaque=0,partial=0,nonGray=0;const colours=new Set();
    for(let i=0;i<data.length;i+=4){
        const a=data[i+3];if(a>0){opaque++;colours.add(`${data[i]},${data[i+1]},${data[i+2]}`);if(Math.max(...data.subarray(i,i+3))-Math.min(...data.subarray(i,i+3))>3)nonGray++;}
        if(a!==0&&a!==255)partial++;
    }
    if(!opaque)issues.push('empty-silhouette');
    if(partial)issues.push('nonbinary-alpha');
    if(role==='opaque-tile'&&opaque!==width*height)issues.push('transparent-opaque-material');
    if(role==='tinted-cutout'&&nonGray)issues.push('colored-tint-carrier');
    // A sprite filling its entire bounding rectangle is suspicious, not automatically wrong.
    const warnings=[];if(role!=='opaque-tile'&&opaque===width*height)warnings.push('no-transparent-background');
    const difference=(x,y,X,Y)=>{
        const a=(y*width+x)*4,b=(Y*width+X)*4;
        return [0,1,2,3].reduce((n,k)=>n+Math.abs(data[a+k]-data[b+k]),0)/4;
    };
    let boundary=0,interior=0,interiorN=0;
    for(let y=0;y<height;y++)boundary+=difference(0,y,width-1,y);
    for(let x=0;x<width;x++)boundary+=difference(x,0,x,height-1);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        if(x+1<width){interior+=difference(x,y,x+1,y);interiorN++;}
        if(y+1<height){interior+=difference(x,y,x,y+1);interiorN++;}
    }
    return {width,height,issues,warnings,coverage:opaque/(width*height),partialAlpha:partial,paletteSize:colours.size,
        seamMean:boundary/(width+height),interiorGradientMean:interior/Math.max(1,interiorN),sha256:hash(bytes)};
}

// Explicit export methods: only inventory sprites may be cropped to fit.
export function export16(bytes,{method='nearest'}={}) {
    const source=decodePNG(bytes),size=16,data=new Uint8Array(size*size*4);
    if(source.width!==64||source.height!==64)throw Error('RD Flow candidate must be 64×64');
    if(method==='fit-sprite')return encodePNG(16,16,sampleSprite(source).data);
    if(!['nearest','palette-area'].includes(method))throw Error('Unknown export method');
    const palette=[...new Set(Array.from({length:64*64},(_,i)=>source.data[i*4+3]?Array.from(source.data.subarray(i*4,i*4+3)).join(','):null).filter(Boolean))].map(s=>s.split(',').map(Number));
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        if(method==='nearest'){
            const i=((y*4+2)*64+x*4+2)*4;data.set(source.data.subarray(i,i+4),(y*16+x)*4);
        }else{
            const rgb=[0,0,0];let alpha=0;
            for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++){
                const i=(((y*4+dy)*64)+x*4+dx)*4,a=source.data[i+3]/255;alpha+=a;
                for(let k=0;k<3;k++)rgb[k]+=source.data[i+k]*a;
            }
            if(alpha>=8){
                const mean=rgb.map(v=>v/alpha);let chosen=palette[0],best=Infinity;
                for(const colour of palette){const d=colour.reduce((n,v,k)=>n+(v-mean[k])**2,0);if(d<best){best=d;chosen=colour;}}
                data.set([...chosen,255],(y*16+x)*4);
            }
        }
    }
    return encodePNG(size,size,data);
}

function canvas(width,height){const data=new Uint8Array(width*height*4);for(let i=0;i<data.length;i+=4)data.set([110,110,110,255],i);return {width,height,data};}
function blit(c,image,x0,y0,size,{background=230,tile=1,offset=0}={}) {
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const sx=(Math.floor(x*image.width*tile/size)+offset)%image.width,sy=(Math.floor(y*image.height*tile/size)+offset)%image.height;
        const s=(sy*image.width+sx)*4,d=((y0+y)*c.width+x0+x)*4,a=image.data[s+3]/255;
        for(let k=0;k<3;k++)c.data[d+k]=Math.round(image.data[s+k]*a+background*(1-a));
        c.data[d+3]=255;
    }
}
export function evidencePanel(nativeBytes,exportBytes,role) {
    const c=canvas(768,512),native=decodePNG(nativeBytes),small=decodePNG(exportBytes);
    blit(c,native,0,0,256);blit(c,small,256,0,256);blit(c,small,512,0,256,{background:35});
    blit(c,small,0,256,256,{tile:4});blit(c,small,256,256,256,{tile:4,offset:8});
    blit(c,small,512,256,256,{background:role==='opaque-tile'?230:35});
    return encodePNG(c.width,c.height,c.data);
}
export function pairPanel(aBytes,bBytes,role) {
    const c=canvas(512,544);
    // Pixel labels identify the halves to both the reviewer and the vision model.
    const letters={A:['010','101','111','101','101'],B:['110','101','110','101','110']};
    for(const [index,letter] of ['A','B'].entries())for(let y=0;y<5;y++)for(let x=0;x<3;x++)if(letters[letter][y][x]==='1')for(let dy=0;dy<4;dy++)for(let dx=0;dx<4;dx++){
        const i=((4+y*4+dy)*c.width+index*256+120+x*4+dx)*4;c.data.set([255,255,255,255],i);
    }
    for(const [i,bytes] of [aBytes,bBytes].entries()){
        const image=decodePNG(bytes);blit(c,image,i*256,32,256);
        blit(c,image,i*256,288,256,role==='item'?{background:35}:{tile:4});
    }
    return encodePNG(c.width,c.height,c.data);
}
export function parseJudge(text,kind) {
    const clean=text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');
    let r;try{r=JSON.parse(clean);}catch{throw Error('Judge returned invalid JSON');}
    if(!r||typeof r!=='object'||Array.isArray(r))throw Error('Judge result must be an object');
    if(kind==='compare'){
        if(!['A','B','tie','uncertain'].includes(r.winner)||typeof r.reason!=='string'||!r.reason.trim())throw Error('Invalid comparison result');
    }else if(kind==='recognize'){
        if(typeof r.description!=='string'||!r.description.trim())throw Error('Invalid recognition result');
    }else {
        if(!['promising','needs-work','reject','needs-context'].includes(r.assessment)||!Array.isArray(r.issues)||!r.scores||typeof r.scores!=='object')throw Error('Invalid assessment result');
        for(const key of ['recognition','readability','material','consistency','tiling'])if(r.scores[key]!==null&&(!Number.isInteger(r.scores[key])||r.scores[key]<0||r.scores[key]>4))throw Error('Invalid score: '+key);
        if(r.issues.some(v=>typeof v!=='string'))throw Error('Invalid issues');
    }
    return r;
}
export function stablePreference(forward,reverse) {
    if(forward.winner==='B'&&reverse.winner==='A')return 'candidate';
    if(forward.winner==='A'&&reverse.winner==='B')return 'original';
    if(forward.winner==='tie'&&reverse.winner==='tie')return 'tie';
    return 'disagreement';
}
