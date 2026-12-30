// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isolated 16px material studies for the fourth lighting pass.
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {repoRoot} from '../../scripts/config.mjs';
import {loadTextureCore} from '../lib/texture-core.mjs';
import {encodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
const {core}=await loadTextureCore();
const root=join(repoRoot,'work/vista-stage4/overlay');
const dir='assets/minecraft/textures/block/';
mkdirSync(join(root,dir),{recursive:true});
const manifest={};
function tile(name,palette,draw){
    const data=new Uint8Array(1024);
    const ink=palette.split(' ').map(hex=>[...Buffer.from(hex,'hex'),255]);
    function put(x,y,k){
        data.set(k<0?[0,0,0,0]:ink[k],4*((x&15)+16*(y&15)));
    }
    draw(put,core.rng(name+'-finish').nextInt);
    const {normalBytes,specularBytes}=buildPbrCompanions(name,{width:16,height:16,data});
    for(const [suffix,bytes] of [['',encodePNG(16,16,data)],['_n',normalBytes],['_s',specularBytes]]){
        const file=dir+name+suffix+'.png';
        writeFileSync(join(root,file),bytes);
        manifest[file]={producer:'vista-finish',recipe:name,sha256:createHash('sha256').update(bytes).digest('hex')};
    }
}
for(const [id,palette] of Object.entries({
    cherry_leaves:'8f556a b36a87 cd8296 e89caa f3b4bd fad1cd ffe6db',
    flowering_azalea_leaves:'26452c 345935 456c39 53833f 689443 87ab52 b5c268 9b4478 dd83ae fdc2c9',
    mangrove_leaves:'404040 545454 686868 858585 9d9d9d b9b9b9 d2d2d2'
}))tile(id,palette,(put,r)=>{
    for(let y=0;y<16;y++)for(let x=0;x<16;x++)put(x,y,r(3));
    for(let i=0;i<45;i++){
        const x=r(16),y=r(16),v=2+r(3);
        put(x,y,v+1);put(x+1,y,v);put(x-1,y+1,v);put(x,y+1,v-1);
        if(!r(3))put(x+1,y-1,v+2);
        if(!r(3))put(x,y+2,-1);
        if(id==='flowering_azalea_leaves'&&i>39){put(x,y,9);put(x+1,y,8);put(x,y+1,7);}
    }
});
for(const [id,colors] of Object.entries({
    crimson_roots:'501333 80203b b73646 de544b ff9372',
    hanging_roots:'513725 785039 97663f b88a52 e0af6a',
    pink_petals_stem:'314624 465e29 5d8434 80a745 a5c65b'
}))tile(id,colors,(put,r)=>{
    const down=id==='hanging_roots',short=id==='pink_petals_stem';
    for(const start of short?[5,9,11]:[2,5,8,11,14]){
        const length=(short?4:8)+r(short?5:8);
        let x=start;
        for(let i=0;i<length;i++){
            const y=down?i:15-i;
            if(i%3===2)x=Math.max(1,Math.min(14,x+r(3)-1));
            put(x,y,i===length-1?4:2+r(2));
            if(i<length/2)put(x-1,y,r(2));
            if(i%4===2)put(x+1,y,3);
        }
    }
});
tile('sniffer_egg_not_cracked_top','405533 516d38 638541 7c9847 a8ae5d 84422e b96540',(put,r)=>{
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const edge=Math.min(x,y,15-x,15-y);
        put(x,y,Math.min(2,edge)+r(2));
    }
    for(let i=0;i<16;i++){
        const x=1+r(13),y=1+r(13);
        put(x,y,i%3?1:5);put(x+1,y,i%3?4:6);
    }
});
for(const [id,palette] of Object.entries({
    blue_ice:'447bac 5188b9 5999c9 66a2d1 71acda 80b9df a6d5ef',
    packed_ice:'7fa5ca 8fb5d6 9dc3de a9cce5 b0d4eb c3dff3 ddf5ff'
}))tile(id,palette,(put,r)=>{
    const tau=Math.PI/8;
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const h=Math.sin(tau*(x+2*y))+.7*Math.cos(tau*(2*x-y))+.5*Math.cos(tau*(3*x+y));
        put(x,y,Math.round(3+.83*h+.16*(r(3)-1)));
    }
    for(let i=0;i<8;i++){
        let x=r(16),y=r(16);
        for(let j=0;j<4;j++){put(x++,y,j===0?5:4);if(r(2))y--;}
    }
});
tile('bamboo_mosaic','79512b 946436 aa7843 bf904d d2a655 e3bc70 f3d98b',(put,r)=>{
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const cross=(x<8)!==(y<8),u=cross?x:y,v=cross?y:x;
        const joint=(u+5*(v>>2))%16===0;
        put(x,y,joint?2:v%4===0?1:v%4===1?5:3+r(2));
    }
});
// Narrow stalks keep the bamboo silhouette distinct from a solid hedge.
tile('bamboo_stalk','314527 516735 769042 96a047 b9bd68 d2c675',(put,r)=>{
    for(let x=0;x<16;x++)for(let y=0;y<16;y++)
        put(x,y,y===1?1:y===2?5:[1,2,3,4][x%4]+(r(8)===0?1:0));
});
for(const size of ['large','small'])tile('bamboo_'+size+'_leaves','2d4e26 48672c 708936 8eab4b a8b960',(put,r)=>{
    for(const [dx,dy] of [[-1,-1],[1,1],[-1,1],[1,-1]]){
        const y0=dy<0?9:5;
        for(let i=0;i<(size==='large'?8:5);i++){
            const x=dx<0?7-i:8+i,y=y0+dy*Math.floor(i/2);
            put(x,y,1+r(2));if(i>1&&i<6)put(x,y-1,3+r(2));
        }
    }
});
for(const age of [0,1]){
    const a=age?6.5:7,b=16-a;
    function segment(lo,hi,wide){
        const l=a-wide,h=b+wide;
        const faces=Object.fromEntries(['north','south','east','west','up','down'].map(side=>{
            const cap=side==='up'||side==='down';
            return [side,{texture:'#stalk',uv:cap?[0,3,h-l,3+h-l]:[0,16-hi,h-l,16-lo]}];
        }));
        return {from:[l,lo,l],to:[h,hi,h],faces};
    }
    const model={textures:{stalk:'minecraft:block/bamboo_stalk',particle:'#stalk'},
        elements:[segment(0,13,0),segment(13,15,.25),segment(15,16,0)]};
    const file='assets/minecraft/models/block/bamboo1_age'+age+'.json';
    const bytes=JSON.stringify(model,null,2);
    mkdirSync(join(root,'assets/minecraft/models/block'),{recursive:true});
    writeFileSync(join(root,file),bytes);
    manifest[file]={producer:'vista-finish',recipe:'bamboo-stalk',sha256:createHash('sha256').update(bytes).digest('hex')};
}
writeFileSync(join(root,'.producers.json'),JSON.stringify(manifest,null,2));
