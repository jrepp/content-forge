// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Preview-only atlas and ice recipes. Keep each 4x4 atlas island isolated.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {repoRoot} from '../../scripts/config.mjs';
import {sampleMaterialAtlas} from './publish-atlas.mjs';
import {decodePNG,encodePNG} from './png.mjs';
import {loadTextureCore} from '../lib/texture-core.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
const {core}=await loadTextureCore();
const root=join(repoRoot,'work/vista-stage6/overlay'),manifest={};
function emit(file,bytes,recipe){
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),bytes);
    manifest[file]={producer:'vista-grain',recipe,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const clamp=v=>Math.max(0,Math.min(255,Math.round(v)));
for(const [ns,id,light,variants] of [
    ['seven_kettles','hearth',11,{spirit_lantern:210,bog_cauldron:155,reed_still:88}],
    ['veilstone','strata',9,{beacon:196}]
]){
    const base='assets/'+ns,dir=join(repoRoot,'packs',ns.replace('_','-'),'src/main/resources');
    const atlas=base+'/textures/block/'+id;
    const source=decodePNG(readFileSync(join(dir,atlas+'.png')));
    const src=source.width===128?sampleMaterialAtlas(source,ns+':'+id):source;
    assert.equal(src.width,64);assert.equal(src.height,64);
    const rgb=new Uint8Array(64*64*4),n=rgb.slice(),s=rgb.slice();
    const rng=core.rng('grain-'+id).nextInt;
    const slot=(x,y)=>4*(y>>4)+(x>>4);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
        const i=4*(y*64+x),k=slot(x,y);
        const wood=id==='hearth'&&[1,2,3,4,8].includes(k);
        const grain=wood?Math.round(4*Math.sin(Math.PI*y*.75+.6*Math.sin(Math.PI*x/8)))+rng(5)-2:rng(5)-2;
        for(let c=0;c<3;c++){
            rgb[i+c]=clamp(src.data[i+c]+grain);
        }
        rgb[i+3]=255;
        s.set([k===light?165:wood?36:48,12,42,255],i);
    }
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
        const i=4*(y*64+x);
        const l=p=>(rgb[p]+2*rgb[p+1]+rgb[p+2])/4;
        const slope=(v,d)=>(v%16===0||v%16===15)?128:clamp(128+(l(i-d)-l(i+d))*.55);
        n.set([slope(x,4),slope(y,256),250,255],i);
    }
    function material(path,color,spec){
        for(const [suffix,map] of [['',color],['_n',n],['_s',spec]])emit(path+suffix+'.png',encodePNG(64,64,map),id);
    }
    material(atlas,rgb,s);
    for(const [name,strength] of Object.entries(variants)){
        const spec=s.slice();
        for(let y=0;y<64;y++)for(let x=0;x<64;x++)if(slot(x,y)===light)spec[4*(y*64+x)+3]=strength;
        material(atlas+'_lit_'+name,rgb,spec);
    }
    // Separate the work surface from its fittings and the carved relief from its plinth.
    for(const [name,delta] of (id==='hearth'?[['marsh_deck',37],['lashed_stilt',-24]]:[['watcher',18]])){
        const path=base+'/models/block/'+name+'.json';
        const model=JSON.parse(readFileSync(join(dir,path)));
        assert.equal(model.textures['0'],ns+':block/'+id);
        const color=rgb.map((v,i)=>i%4===3?v:clamp(v+delta));
        material(atlas+'_'+name,color,s);
        model.textures['0']+='_'+name;
        emit(path,JSON.stringify(model)+'\n',name);
    }
}
// Toroidal frost pockets with small trapped bubbles. Avoid parallel streaks.
for(const [name,base,opacity] of [
    ['ice',[142,190,229],171],['packed_ice',[184,216,239],255],['blue_ice',[108,157,191],255]
]){
    const r=core.rng('frost-'+name).nextInt,data=new Uint8Array(1024);
    const pockets=Array.from({length:17},()=>[r(16),r(16),2+r(4),r(24)-11]);
    const dist=(x,a)=>Math.min(Math.abs(x-a),16-Math.abs(x-a));
    for(let y=0;y<16;y++)for(let x=0;x<16;x++){
        let v=r(5)-2;
        for(const [u,w,radius,h] of pockets){
            const d=dist(x,u)**2+dist(y,w)**2;
            v+=h*Math.max(0,1-d/(radius*radius))**2;
        }
        if(!r(51))v+=16;
        data.set([...base.map((b,c)=>clamp(b+v*(1-.23*c))),opacity],4*(y*16+x));
    }
    const maps=buildPbrCompanions(name,{width:16,height:16,data});
    for(const [suffix,bytes] of [['',encodePNG(16,16,data)],['_n',maps.normalBytes],['_s',maps.specularBytes]])
        emit('assets/minecraft/textures/block/'+name+suffix+'.png',bytes,name);
}
writeFileSync(join(root,'.producers.json'),JSON.stringify(manifest,null,2)+'\n');
