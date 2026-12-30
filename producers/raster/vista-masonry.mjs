// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Mill and karst material study, layered on the Stage 6 preview.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {repoRoot} from '../../scripts/config.mjs';
import {decodePNG,encodePNG} from './png.mjs';
import {loadTextureCore} from '../lib/texture-core.mjs';
import {buildPbrCompanions} from './core-pbr-and-lang.mjs';
const {core}=await loadTextureCore();
const root=join(repoRoot,'work/vista-stage7/overlay'),manifest={};
function emit(file,bytes,recipe){
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),bytes);
    manifest[file]={producer:'vista-masonry',recipe,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const clamp=v=>Math.max(0,Math.min(255,Math.round(v)));
const ns='assets/lantern_road/',dir=join(repoRoot,'packs/lantern-road/src/main/resources');
const atlas=ns+'textures/block/croft';
const source=decodePNG(readFileSync(join(dir,atlas+'.png')));
assert.equal(source.width,80);
assert.equal(source.height,80);
// Shift individual swatches without changing the UVs or the relief of the source material.
for(const [id,shift] of Object.entries({
    fieldstone:[-43,-31,-4],turf_cap:[13,38,10],
    wheel_hub:[45,34,14],clay_eave:[55,26,9]
})){
    const modelFile=ns+'models/block/'+id+'.json';
    const staged=join(repoRoot,'work/vista-stage3/overlay',modelFile);
    const model=JSON.parse(readFileSync(existsSync(staged)?staged:join(dir,modelFile)));
    assert.equal(model.textures['0'],'lantern_road:block/croft');
    const rgb=source.data.slice();
    for(let i=0;i<rgb.length;i+=4){
        const slot=Math.floor(i/4/80/16)*5+Math.floor((i/4%80)/16);
        const weight=id==='clay_eave'&&slot===9 ? 0.2:id==='turf_cap'&&slot===8 ? 0.4:1;
        for(let c=0;c<3;c++)rgb[i+c]=clamp(rgb[i+c]+weight*shift[c]);
    }
    const path=atlas+'_'+id;
    emit(path+'.png',encodePNG(80,80,rgb),id);
    for(const suffix of ['_n.png','_s.png'])
        emit(path+suffix,readFileSync(join(repoRoot,'work/vista-stage1/overlay',atlas+suffix)),id);
    model.textures['0']+='_'+id;
    emit(modelFile,JSON.stringify(model)+'\n',id);
}
function tile(id,draw){
    const data=new Uint8Array(1024);
    const rng=core.rng('karst-'+id).nextInt;
    for(let y=0;y<16;y++)for(let x=0;x<16;x++)
        data.set([...draw(x,y,rng).map(clamp),255],4*(y*16+x));
    const maps=buildPbrCompanions(id,{width:16,height:16,data});
    for(const [suffix,bytes] of [['',encodePNG(16,16,data)],['_n',maps.normalBytes],['_s',maps.specularBytes]])
        emit('assets/minecraft/textures/block/'+id+suffix+'.png',bytes,id);
}
const turn=Math.PI/8;
for(const [id,tone] of Object.entries({
    stone_bricks:155,stone_brick_slab:151,mossy_stone_bricks:96,
    mossy_stone_brick_slab:96,mossy_stone_brick_stairs:97
})){
    const moss=id.startsWith('mossy');
    tile(id,(x,y,r)=>{
        const row=y>>2,u=(x+4*(row%2))%8,v=y%4;
        const joint=u===0||v===0;
        const patina=Math.sin(turn*(x+y))+.65*Math.cos(turn*(2*y-x))+.42*Math.cos(turn*(x+3*y));
        const offset=(joint?-25:v===1?15:u===1?8:0)+r(10)-4;
        if(moss&&patina+r(6)*.08>(joint ? 0.42:1.05)){
            const d=offset*.66;
            return [74+d,110+d,58+d];
        }
        const b=tone+offset+((x+4*(row%2))%16<8?4:-4);
        return moss?[b-5,b+5,b+4]:[b+1,b+2,b];
    });
}
// Periodic crystal cells with directional facets and sparse bright edges.
const seeds=[[1,4],[8,1],[6,9],[13,7],[12,14],[1,14]];
const delta=(x,a)=>((x-a+24)%16)-8;
for(const id of ['amethyst_block','budding_amethyst']){
    const budding=id==='budding_amethyst';
    tile(id,(x,y,r)=>{
        const [a,b]=seeds.map(([u,v],i)=>{
            const dx=delta(x,u),dy=delta(y,v);
            return {dx,dy,i,d:dx*dx+dy*dy};
        }).sort((p,q)=>p.d-q.d);
        const glint=b.d-a.d<5&&a.dy<0;
        const shade=(glint?40:a.dx<-1?12:a.dy>1?-14:0)+a.i*3-8+r(5);
        const color=budding?[165,119,202]:[105,71,151];
        return color.map(c=>c+shade);
    });
}
writeFileSync(join(root,'.producers.json'),JSON.stringify(manifest,null,2)+'\n');
