// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isolated Minosoft candidate. Never publish over the catalog or a pack's source atlas.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {repoRoot} from '../../scripts/config.mjs';
import {loadTextureCore} from '../lib/texture-core.mjs';
import {decodePNG,encodePNG} from './png.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';

const {core}=await loadTextureCore();
const output=join(repoRoot,'work/vista-stage1/overlay');
const files={};
function emit(target,bytes,recipe){
    const path=join(output,target);
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,bytes);
    files[target]={producer:'vista-materials',recipe,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const at=(x,y)=>((x&15)+16*(y&15))*4;
function tile(name,palette,draw){
    const data=new Uint8Array(1024);
    const ink=palette.split(' ').map(hex=>[...Buffer.from(hex,'hex'),255]);
    const set=(x,y,i)=>data.set(ink[i],at(x,y));
    draw(set,core.rng(name).nextInt);
    const path='assets/minecraft/textures/block/'+name;
    const {normalBytes,specularBytes}=buildPbrCompanions(name,{width:16,height:16,data});
    emit(path+'.png',encodePNG(16,16,data),name);
    emit(path+'_n.png',normalBytes,name+'-normal');
    emit(path+'_s.png',specularBytes,name+'-specular');
}

// Scatter overlapping humus clumps, needles and flecks through the wrap boundary.
tile('podzol_top','473628 553e2a 64462f 715237 815a34 966c3d 676035',(set,r)=>{
    for(let i=0;i<256;i++)set(i,i>>4,2+r(2));
    for(let i=0;i<62;i++){
        const x=r(16),y=r(16),c=[1,2,3,4,6][r(5)];
        set(x,y,c);set(x+1,y,c);set(x+r(2),y+1,c);if(!r(3))set(x-1,y,1);
    }
    for(let i=0;i<19;i++){
        const x=r(16),y=r(16),c=r(3)?4:5;
        set(x,y,c);set(x+1,y-r(2),c);set(x,y+1,1);
    }
});

// Fracture planes with staggered, broken highlights. No bevel along tile borders.
for(const [name,palette] of Object.entries({
    packed_ice:'729bc8 83aed9 92bbe3 a2c8e9 b3d6f1 c7e3f5 d9edff',
    blue_ice:'3464aa 4077bf 518bcc 609bd6 71acdf 8dc4ee b6e4fc'
}))tile(name,palette,(set,r)=>{
    const tau=Math.PI/8,phase=r(16);
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const band=Math.sin(tau*(x-y+phase))+.48*Math.cos(tau*(2*y+x))+.35*Math.sin(tau*(x+3*y));
        set(x,y,Math.max(1,Math.min(5,Math.round(3+band*.95+(r(3)-1)*.22))));
    }
    for(let i=0;i<5;i++){
        let x=r(16),y=r(16);
        const length=3+r(5);
        for(let j=0;j<length;j++,x++){
            if(!r(3))y--;
            set(x,y,i<2?5:2);
            if(i===0&&j<3)set(x,y+1,3);
        }
    }
});

// Rounded irregular stones share a continuous mortar network on a torus.
for(const moss of [false,true])tile(moss?'mossy_cobblestone':'cobblestone',
    '494c50 5c6062 6b7072 777c7c 858884 959790 3f5239 536b3e 70854b 86965a',(set,r)=>{
    const seeds=[[0,1],[5,0],[10,2],[14,4],[3,5],[8,6],[12,8],[0,10],[5,10],[8,13],[13,13],[3,14]];
    const delta=(v)=>((v+24)%16)-8;
    const field=(x,y)=>seeds.map(([a,b],i)=>({i,d:Math.hypot(delta(x-a)*.88,delta(y-b))})).sort((a,b)=>a.d-b.d);
    const stone=(x,y)=>field(x,y)[0].i;
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        const [{i,d},near]=field(x,y);
        const crack=near.d-d<.5;
        const shade=stone(x,y+1)!==i||stone(x+1,y)!==i;
        const rim=stone(x,y-1)!==i||stone(x-1,y)!==i;
        let c=crack?0:shade?1:rim?4:2+(i%3);
        if(c>1&&!r(5))c++;
        const growth=Math.cos((x+2*y)*Math.PI/8)+Math.sin((2*x-y)*Math.PI/8);
        if(moss&&growth>(crack ? .05 : .88))c=crack?6:shade?7:rim?9:8;
        set(x,y,c);
    }
});

// Author atlas companions per swatch. No normal gradients cross a UV island.
// Emission is opt-in on dedicated model textures so shared materials stay dark.
for(const [ns,atlas,grid,glow,models] of [
    ['lantern_road','croft',5,[17,18],['brass_lantern']],
    ['seven_kettles','hearth',4,[11],['bog_cauldron','spirit_lantern','reed_still']],
    ['veilstone','strata',4,[9],['beacon']]
]){
    const base='assets/'+ns, root=join(repoRoot,'packs',ns.replace('_','-'),'src/main/resources');
    const path=base+'/textures/block/'+atlas;
    const bytes=readFileSync(join(root,path+'.png'));
    const {data,width:w,height:h}=decodePNG(bytes);
    const cell=w/grid;
    if(w!==h||![16,32].includes(cell))throw Error('Unexpected atlas '+path);
    const normal=new Uint8Array(data.length),spec=new Uint8Array(data.length);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const o=4*(y*w+x),slot=Math.floor(y/cell)*grid+Math.floor(x/cell);
        const l=(dx,dy)=>{
            const q=4*((y+dy)*w+x+dx);
            return (data[q]+2*data[q+1]+data[q+2])/4;
        };
        const gradient=(n,dx,dy)=>n%cell===0||n%cell===cell-1?128:Math.round(128+(l(-dx,-dy)-l(dx,dy))*.45);
        normal.set([gradient(x,1,0),gradient(y,0,1),250,255],o);
        spec.set([glow.includes(slot)?165:48,12,42,255],o);
    }
    const n=encodePNG(w,h,normal);
    emit(path+'_n.png',n,atlas+'-normal');
    emit(path+'_s.png',encodePNG(w,h,spec),atlas+'-specular');
    for(const name of models){
        const modelPath=base+'/models/block/'+name+'.json';
        const model=JSON.parse(readFileSync(join(root,modelPath)));
        if(model.textures['0']!==ns+':block/'+atlas)throw Error('Unexpected model '+name);
        const variant=atlas+'_lit_'+name;
        const target=base+'/textures/block/'+variant;
        const lit=spec.slice();
        const strength={brass_lantern:218,spirit_lantern:210,beacon:196,reed_still:88,bog_cauldron:155}[name];
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            if(glow.includes(Math.floor(y/cell)*grid+Math.floor(x/cell)))lit[(y*w+x)*4+3]=strength;
        }
        emit(target+'.png',bytes,name+'-retained');
        emit(target+'_n.png',n,name+'-normal');
        emit(target+'_s.png',encodePNG(w,h,lit),name+'-emission');
        model.textures['0']=ns+':block/'+variant;
        emit(modelPath,JSON.stringify(model),name+'-material-routing');
    }
}
writeFileSync(join(output,'.producers.json'),JSON.stringify(files,null,2));
console.log(JSON.stringify({output,files:Object.keys(files).length}));
