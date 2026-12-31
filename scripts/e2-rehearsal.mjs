// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {constants,readFileSync,cpSync,existsSync,lstatSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';

// Only the loopback recovery server uses this path. A killed process can leave
// an orphan directory, but no later launch can select it as a starting point.
export function withDisposableServer(server,run){
    const world=join(server,'e2-lab');
    if(existsSync(join(world,'session.lock'))||existsSync(join(world,'level.dat_old')))
        throw Error('Previously played world. Convert a fresh baseline from the private snapshot.');
    const scratch=mkdtempSync(join(server,'..','session-'));
    try{
        for(const name of ['server.properties','eula.txt','fabric-server.jar','libraries','versions',
            '.fabric/server','mods','e2-lab']){
            cpSync(join(server,name),join(scratch,name),{
                recursive:true,mode:constants.COPYFILE_FICLONE,
                filter(path){
                    const entry=lstatSync(path);
                    if(!entry.isFile()&&!entry.isDirectory())throw Error('Expected ordinary rehearsal files');
                    return true;
                },
            });
        }
        // Synchronous child execution keeps the scratch directory alive through shutdown.
        run(scratch);
    }finally{
        rmSync(scratch,{recursive:true,force:true});
    }
}

// Validate the same blockstate combinations exported by the live server.
// Family-level archive evidence does not imply an exact texture match.
export function checkMaterialPack(home,registry){
    const manifest=join(home,'server/e2-lab/recovered-materials.json');
    const actual=Object.keys(registry.blocks).filter(id=>id.startsWith('forge_unification:recovered_')).sort();
    if(!existsSync(manifest)&&!actual.length)return 0;
    const read=file=>JSON.parse(readFileSync(file,'utf8'));
    const ids=read(manifest);
    if(!ids.length||JSON.stringify(ids)!==JSON.stringify(actual))throw Error('Recovered registry differs from the preview');
    const pack=join(home,'material-pack'),assets=join(pack,'assets/forge_unification');
    const audit=read(join(pack,'materials.json'));
    for(const id of ids){
        if(!/^forge_unification:recovered_[a-z0-9_]+$/.test(id)||!audit.blocks[id]||!Object.hasOwn(registry.items,id))
            throw Error('Missing recovered material '+id);
        const name=id.split(':')[1],model='forge_unification:block/'+name;
        const entry=audit.blocks[id];
        if(id.startsWith('forge_unification:recovered_legacy_')){
            const block=registry.blocks[id];
            const geometry=entry.shape==='cube'
                ?(['water','liquid','plant'].includes(entry.family)?'passable':'generic'):entry.shape;
            if(block.geometry!==geometry||block.luminance!==entry.light||block.states.length!==1)
                throw Error('Recovered surface mismatch for '+id);
        }
        const states=read(join(assets,'blockstates',name+'.json')).variants;
        const item=read(join(assets,'models/item',name+'.json'));
        if(item.parent!==model||!existsSync(join(assets,'textures/block',name+'.png')))
            throw Error('Missing item or texture for '+id);
        const variants=Object.entries(states).map(([selector,result])=>{
            const parts=selector?selector.split(',').map(part=>part.split('=')):[];
            if(![model,model+'_inner',model+'_outer'].includes(result.model))
                throw Error('Unexpected model for '+id);
            return {parts,model:result.model};
        });
        for(const state of registry.blocks[id].states){
            if(variants.filter(v=>v.parts.every(([key,value])=>state[key]===value)).length!==1)
                throw Error('Missing or ambiguous state for '+id);
        }
        for(const ref of new Set(variants.map(v=>v.model))){
            const body=read(join(assets,'models',ref.split(':')[1]+'.json'));
            if(body.textures?.all!==model)throw Error('Unresolved material texture for '+id);
        }
    }
    return ids.length;
}
