// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Tonal adjustments for an isolated Minosoft preview. Preserve cutouts, UVs and PBR maps.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {repoRoot} from '../../scripts/config.mjs';
import {decodePNG,encodePNG} from './png.mjs';
import {finishModels} from './vista-joinery.mjs';
const fingerprint=JSON.parse(readFileSync(join(repoRoot,'work/vista-stage7/composition.json'))).fingerprint;
const root=join(repoRoot,'work/vista-stage8/overlay'),manifest={};
const base=join(homedir(),'Library/Caches/Minosoft/modpacks/content-stacks/standalone',fingerprint,'assets');
function emit(relative,bytes,recipe){
    const file='assets/'+relative;
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),bytes);
    manifest[file]={producer:'vista-values',recipe,sha256:createHash('sha256').update(bytes).digest('hex')};
}
const palette={
    tuff:[-24,-23,-21],andesite:21,moss_block:[-10,1,58],moss_carpet:[43,53,58],
    flowering_azalea_top:[11,15,4],flowering_azalea_side:[11,15,4],
    bamboo_block:[-19,-17,-3],bamboo_block_top:-13,bee_nest_front:-21,
    bee_nest_front_honey:-21,bee_nest_bottom:-21,bee_nest_top:-21,bee_nest_side:-21,
    lantern:[60,43,5],mossy_stone_brick_stairs:[-13,-17,-10],amethyst_cluster:[39,39,27],
    packed_mud:[-40,-47,-28],muddy_mangrove_roots:-23,spruce_planks:[22,16,9],
    'seven_kettles:hearth_lashed_stilt':[28,11,0],
    'lantern_road:croft_turf_cap':[9,12,5],'lantern_road:croft_fieldstone':[-14,-12,-6],'lantern_road:croft_clay_eave':[16,13,7],
    birch_leaves:[43,41,24],birch_leaves_spray:[43,41,24],deepslate_tile_stairs:21,
    magma_block:[34,17,2],basalt_top:20,basalt_side:20,polished_basalt_top:38,polished_basalt_side:38,netherrack:[-31,-14,-8],
    polished_blackstone_bricks:[10,9,32],crying_obsidian:[16,12,33],
    weeping_vines:[31,25,8],snow_block:[-23,-17,-7],podzol:[-23,-14,-7],deepslate_tile_slab:16
};
for(const [id,tone] of Object.entries(palette)){
    const [ns,name]=id.includes(':')?id.split(':'):['minecraft',id];
    const file=ns+'/textures/block/'+name+'.png';
    const {width,height,data}=decodePNG(readFileSync(join(base,file)));
    for(let i=0;i<data.length;i+=4){
        if(!data[i+3])continue;
        for(let c=0;c<3;c++){
            const v=data[i+c],offset=typeof tone==='number'?tone:tone[c];
            const weight=Math.min(1,(offset>0?255-v:v)/38);
            data[i+c]=Math.max(0,Math.min(255,Math.round(v+weight*offset)));
        }
    }
    emit(file,encodePNG(width,height,data),name);
}
finishModels(base,emit);
writeFileSync(join(root,'.producers.json'),JSON.stringify(manifest,null,2)+'\n');
