// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Retain the solid leaf core for culling. Two cutout planes soften exposed corners.
import {writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {repoRoot} from '../../scripts/config.mjs';
import {encodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
import {loadTextureCore} from '../lib/texture-core.mjs';
const {core}=await loadTextureCore();
const root=join(repoRoot,'work/vista-stage5/overlay'),manifest={};
function emit(name,path,bytes){
    const file='assets/minecraft/'+path;
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),bytes);
    manifest[file]={producer:'vista-canopies',recipe:name,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const palettes={
    cherry:'994966 bc617f df899a f2acb4 ffcac8 ffe3d7',
    azalea:'244527 31572a 437237 538334 759d42 9eb858',
    flowering_azalea:'304821 445b2c 669139 a8477c d179a4 fcb4cf',
    spruce:'464646 535353 646464 838383 a2a2a2 c0c0c0',
    mangrove:'474747 525252 656565 808080 999999 b2b2b2',
    oak:'505050 606060 848484 979797 bababa dadada',
    birch:'616161 727272 8d8d8d aaaaaa c6c6c6 e6e6e6'
};
for(const [species,palette] of Object.entries(palettes)){
    const id=species+'_leaves',fringe=id+'_spray',r=core.rng(fringe).nextInt;
    const ink=palette.split(' ').map(x=>[...Buffer.from(x,'hex'),255]);
    const data=new Uint8Array(32*32*4);
    const put=(x,y,c)=>{if(x>=0&&x<32&&y>=0&&y<32)data.set(ink[c],4*(32*y+x));};
    const needle=species==='spruce',droop=species==='mangrove'||species==='cherry';
    for(const side of [1,-1])for(let i=0;i<4;i++){
        const start=3+i*4+r(2),len=7+r(5),slope=i===0?-.2:(droop?.66:.35);
        for(let k=0;k<len;k++){
            const x=(side===1?11:20)-side*k,y=start+Math.round(k*slope);
            put(x,y,1);
            if(needle){
                for(let j=1;j<=2+r(2);j++)put(x-side*j,y+j,1+r(4));
            }else if(k%2===0){
                const v=species==='flowering_azalea'?(r(5)?1:4):2+r(3);
                const h=k%4?1:-1;
                put(x,y+h,v);put(x-side,y+h,v);put(x-side,y+h*2,v+1);put(x-2*side,y+h*2,v);
                put(x,y+h*2,v-1);
            }
        }
    }
    const {normalBytes,specularBytes}=buildPbrCompanions(id,{width:32,height:32,data});
    for(const [suffix,bytes] of [['',encodePNG(32,32,data)],['_n',normalBytes],['_s',specularBytes]])
        emit(id,'textures/block/'+fringe+suffix+'.png',bytes);
    const tint=['oak','birch','spruce','mangrove'].includes(species)?{tintindex:0}:{};
    const faces=Object.fromEntries(['north','south','west','east','up','down'].map(d=>[d,{texture:'#core',cullface:d,...tint}]));
    const elements=[{from:[0,0,0],to:[16,16,16],faces}];
    for(const angle of [-45,45]){
        const face={texture:'#spray',uv:angle<0?[0,0,16,12]:[16,0,0,12],...tint};
        const y=droop?-5:-4;
        elements.push({from:[-8,y,8],to:[24,y+24,8],rotation:{origin:[8,8,8],axis:'y',angle},
            shade:false,faces:{north:face,south:face}});
    }
    emit(id,'models/block/'+id+'.json',JSON.stringify({
        textures:{core:'minecraft:block/'+id,particle:'#core',spray:'minecraft:block/'+fringe},elements
    },null,2));
}
writeFileSync(join(root,'.producers.json'),JSON.stringify(manifest,null,2));
