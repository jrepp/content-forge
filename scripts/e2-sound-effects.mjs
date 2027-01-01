// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';

// Composed Minosoft profiles omit the client jar and asset index. Reuse only
// local game effects referenced by the Fabric 1.20.4 development cache.
export function effectIndex(events){
    const files=new Set(), index={};
    for(const [key,event] of Object.entries(events)){
        if(!/^(ambient|block|entity|item|ui|weather|enchant|event|particle)\./.test(key))continue;
        for(const sound of event.sounds){
            if(sound.type==='event')continue;
            const name=typeof sound==='string'?sound:sound.name;
            if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(name)||/^(music|records)\//.test(name))
                throw Error('Invalid sound effect in '+key);
            files.add('sounds/'+name+'.ogg');
        }
        index[key]=event;
    }
    return {index,files};
}

export function stageEffects(overlay,cache=join(process.env.GRADLE_USER_HOME||join(homedir(),'.gradle'),'caches/fabric-loom/assets')){
    const manifest=join(cache,'indexes/1.20.4-12.json');
    if(!existsSync(manifest))return 0;
    const objects=JSON.parse(readFileSync(manifest,'utf8')).objects;
    function local(name){
        const entry=objects['minecraft/'+name];
        if(!entry||!/^([a-f0-9]{40})$/.test(entry.hash))throw Error('Missing effect index entry '+name);
        const file=join(cache,'objects',entry.hash.slice(0,2),entry.hash);
        if(!existsSync(file))return null;
        const data=readFileSync(file);
        if(data.length!==entry.size||createHash('sha1').update(data).digest('hex')!==entry.hash)
            throw Error('Damaged local sound asset '+name);
        return data;
    }
    const source=local('sounds.json');
    if(!source)return 0;
    const {index,files}=effectIndex(JSON.parse(source));
    const base=join(overlay,'assets/minecraft');
    // A partially populated Loom cache is normal during bootstrap.
    for(const name of files){
        const hash=objects['minecraft/'+name]?.hash;
        if(!hash||!/^[a-f0-9]{40}$/.test(hash)||!existsSync(join(cache,'objects',hash.slice(0,2),hash)))return 0;
    }
    for(const name of files){
        const data=local(name);
        if(!data)return 0;
        const path=join(base,name);
        mkdirSync(dirname(path),{recursive:true});
        writeFileSync(path,data,{flag:'wx'});
    }
    writeFileSync(join(base,'sounds.json'),JSON.stringify(index),{flag:'wx'});
    return files.size;
}
