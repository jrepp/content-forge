// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Species morphology is explicit recipe data, not a color derived from a name.
import {createHash} from 'node:crypto';
export const isConstructionRaster=profile=>['construction-bark-v1','construction-paper-v1'].includes(profile?.recipe);
export function validateConstructionRaster(profile) {
    if(profile.recipe==='construction-paper-v1'){if(profile.surface?.pattern!=='paper_fibres')throw new Error('Unsupported paper surface');}
    else if(!isConstructionRaster(profile)||!['birch_lenticels','cherry_bands','jungle_scales','mangrove_fibres','dark_oak_furrows'].includes(profile.surface?.pattern))throw new Error('Unsupported construction surface recipe');
    if(!Array.isArray(profile.paletteRgb)||profile.paletteRgb.length!==3||profile.paletteRgb.some(v=>!Number.isInteger(v)||v<0||v>255))throw new Error('Invalid surface palette');
}
export function generateConstructionRaster(profile,{size=16,seed=profile.texture}={}) {
    validateConstructionRaster(profile);if(size!==16)throw new Error('Construction surfaces use 16px tiles');
    const bytes=createHash('sha256').update(String(seed)).digest(),noise=(x,y)=>bytes[(x*7+y*13)%bytes.length]/255;
    const data=new Uint8Array(size*size*4),pattern=profile.surface.pattern;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        let delta=Math.round((noise(x,y)-0.5)*10),rgb=profile.paletteRgb;
        if(pattern==='paper_fibres'){delta=Math.round((noise(x,y)-0.5)*6)+(y%5===2&&x%7<3?5:0);}
        else if(pattern==='birch_lenticels'){
            const stripe=y%5===1&&((x+Math.floor(y/5)*5)%11<4);
            if(stripe)rgb=[53,50,45];else if(y%5===2&&(x+Math.floor(y/5)*5)%11<3)delta-=26;
        } else if(pattern==='cherry_bands'){
            if(y%4===0)delta-=24;else if(y%4===1&&x%7<4)delta+=21;
            if((x+Math.floor(y/4)*3)%13===0)delta-=18;
        } else if(pattern==='jungle_scales'){
            const offset=Math.floor(y/4)%2*3,tile=(x+offset)%6;
            if(tile===0||y%4===0)delta-=28;else if(tile===1||y%4===1)delta+=12;
            if(noise(x+4,y+7)>0.88)delta-=16;
        } else {
            const ridge=(x+Math.floor(y/7))%5;
            delta+=ridge===0?-32:ridge===1?12:ridge===4?-9:3;
            if(pattern==='mangrove_fibres'&&y%6===2&&x%7<3)delta-=19;
            if(pattern==='dark_oak_furrows'&&x%7===2&&y%5!==0)delta-=16;
        }
        const i=(y*size+x)*4;data.set([...rgb.map(c=>Math.max(0,Math.min(255,c+delta))),255],i);
    }
    return {width:size,height:size,data};
}
