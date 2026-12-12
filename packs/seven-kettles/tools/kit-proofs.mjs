// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Rebuild the studio sheets, individual site previews and worldgen review cache.
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadConfig} from '../../../scripts/config.mjs';
import {AssetCatalog} from '../../../scripts/workspace/asset-catalog.mjs';
import {catalogOptions} from '../../../scripts/content-packs.mjs';
import {blockSheet} from '../../../scripts/review/block-sheet.mjs';
import {decodePNG,encodePNG} from '../../../producers/raster/png.mjs';

const options=catalogOptions(loadConfig(),'seven_kettles');
const root=join(options.contentPack.sources,'cabin');
const out=(file,bytes)=>writeFileSync(join(root,file),bytes);
const catalog=new AssetCatalog(options);
try{
    for(const [name,options] of [['blood',{filter:'blood_',columns:4}],['hall',{includeItems:true,columns:8}],['studio',{columns:7}]]){
        const {png,manifest}=blockSheet(catalog.contentPack,options);
        out(name+'.png',png);
        out(name+'.json',JSON.stringify({studio:'packs/seven-kettles/source/cabin/'+name+'.png',pack:'seven_kettles',models:manifest},null,2)+'\n');
    }
    const views=new Map();
    for(const asset of catalog.query({limit:1000}).assets){
        if(!asset.views?.length||asset.kind==='models'&&asset.category==='item'&&!asset.authoring)continue;
        const evidence=catalog.evidence(asset.target,false);
        for(const view of asset.views){
            const {bytes}=catalog.studio(evidence,view);
            if(asset.kind==='structures'&&['blood','huts'].includes(asset.category)&&view==='exterior'){
                views.set(asset.family,decodePNG(bytes));
                out(asset.family+'.png',bytes);
            }
        }
    }
    function sheet(file,ids,columns){
        const {width:w,height:h}=views.get(ids[0]);
        const width=w*columns,height=h*Math.ceil(ids.length/columns),pixels=Buffer.alloc(width*height*4);
        ids.forEach((id,i)=>{
            const image=views.get(id);
            for(let y=0;y<h;y++)pixels.set(image.data.subarray(y*w*4,(y+1)*w*4),
                ((Math.floor(i/columns)*h+y)*width+i%columns*w)*4);
        });
        out(file,encodePNG(width,height,pixels));
    }
    sheet('blood-sites.png',['red_tide_court','vesper_cloister','sanguine_belfry'],3);
    sheet('habitats.png',['mother_midnight','housewalker','bellweather'],3);
    sheet('huts.png',['reedwife','tallow_aunt','briar_midwife','glass_widow'],2);
}finally{catalog.close();}
