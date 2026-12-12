// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {decodeStructure,isAir,resource} from '../worldgen.mjs';
import {decodePNG,encodePNG} from '../../producers/raster/png.mjs';
import {renderScene} from './block-sheet.mjs';
import {resourceTarget} from './resolve.mjs';
import {readFileSync} from 'node:fs';
import {sha256} from '../asset-files.mjs';
import {renderVanillaState} from './studio-vanilla.mjs';

export const rendererId=sha256(Buffer.concat(['catalog-preview.mjs','studio-vanilla.mjs','block-sheet.mjs','uv-lock.mjs','../worldgen.mjs',
    '../../producers/raster/png.mjs'].map(file=>readFileSync(new URL(file,import.meta.url)))));

export function previewViews(asset) {
    if(asset.kind==='geometries' && asset.authoring?.studio)return ['studio'];
    if(asset.kind==='structures')return ['exterior','cutaway'];
    if(asset.kind==='blockstates'||asset.kind==='models')return ['model'];
    return [];
}

export function renderCatalogPreview({asset,files},view) {
    if(!previewViews(asset).includes(view))throw Error('Unknown preview view');
    const textures=new Map(), jsons=new Map(), instances=[];
    const read=path=>{
        if(!files.has(path))throw Error('Unavailable for preview: '+path);
        if(!jsons.has(path))jsons.set(path,JSON.parse(files.get(path)));
        return jsons.get(path);
    };
    let faces=0,pixels=0;
    function model(path,apply={}) {
        let elements, aliases={},node;
        const seen=new Set();
        while(path) {
            if(seen.has(path)||seen.size>32)throw Error('Model inheritance cycle');
            seen.add(path);node=read(path);
            elements??=node.elements;
            aliases={...node.textures,...aliases};
            path=node.parent && resourceTarget(node.parent,'models');
        }
        if(!elements?.length || elements.length>1000)throw Error('No supported cuboid geometry');
        return elements.map(element=>{
            const resolved={};
            for(const [key,face] of Object.entries(element.faces)) {
                let ref=face.texture;
                for(let i=0;i<32 && ref?.startsWith('#');i++)ref=aliases[ref.slice(1)];
                if(!ref||ref.startsWith('#'))throw Error('Unresolved preview texture');
                const texture=resourceTarget(ref,'textures');
                if(!textures.has(texture)) {
                    const bytes=files.get(texture);
                    if(!bytes)throw Error('Missing preview texture '+texture);
                    pixels+=bytes.readUInt32BE(16)*bytes.readUInt32BE(20);
                    if(pixels>4194304)throw Error('Preview textures exceed 4M pixels');
                    textures.set(texture,decodePNG(bytes));
                }
                resolved[key]={...face,texture};
            }
            return {...element,faces:resolved,apply};
        });
    }
    function state(path,properties) {
        const variants=read(path).variants;
        if(!variants)throw Error('Multipart preview unsupported');
        const variant=Object.entries(variants).find(([key])=>!properties || !key ||
            key.split(',').every(pair=>{const [k,v]=pair.split('=');return properties[k]===v;}));
        let apply=variant?.[1];
        if(Array.isArray(apply))apply=apply[0];
        if(!apply)throw Error('No matching variant in '+path);
        return model(resourceTarget(apply.model,'models'),apply);
    }
    if(asset.kind==='structures') {
        const {palette,blocks,metrics}=decodeStructure(files.get(asset.target)),cache=new Map();
        const [w,h,d]=metrics.size;
        for(const {pos,state:index} of blocks) {
            const entry=palette[index];
            if(isAir(entry.Name))continue;
            if(view==='cutaway' && (pos[1]>=Math.ceil(h*.52) || (pos[1]>0 && (pos[0]<w*.13 || pos[2]<d*.18))))continue;
            if(!cache.has(index))cache.set(index,entry.Name.startsWith('minecraft:')&&!files.has(resource(entry.Name,'blockstates'))?renderVanillaState(entry,textures):state(resource(entry.Name,'blockstates'),entry.Properties||{}));
            const elements=cache.get(index);
            faces+=elements.length*6;
            if(faces>1800000)throw Error('Structure exceeds studio preview budget');
            instances.push({pos,elements});
        }
    } else instances.push({pos:[0,0,0],elements:asset.kind==='blockstates'?state(asset.target):model(asset.target)});
    const tile=renderScene(instances,textures,view==='cutaway'?.86:.42,view==='model'?256:576);
    return encodePNG(tile.width,tile.height,tile.data);
}
