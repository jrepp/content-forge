// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {discoverContentPacks} from './content-packs.mjs';
import {containedPath} from './asset-files.mjs';

const read=file=>JSON.parse(readFileSync(file,'utf8'));
const valid=id=>typeof id==='string'&&/^[a-z0-9_.-]{1,80}$/.test(id);
export function registryPlan(config){
    // Filesystem roots are operator configuration. HTTP callers can only request a rescan.
    const root=config.repoRoot, manifest=read(join(root,'modpacks.json'));
    const local=join(root,'.forge-workspace/modpacks.local.json');
    const overrides=existsSync(local)?read(local):{};
    const sources=new Map(), mods=[];
    for(const [id,s] of Object.entries({...manifest.sources,...overrides.sources})){
        if(!valid(id)||!['core','directory','mod','resources','mrpack','curseforge'].includes(s.kind)||!s.path)throw Error('Invalid source '+id);
        sources.set(id,{id,kind:s.kind,path:s.path.startsWith('~/')?resolve(homedir(),s.path.slice(2)):resolve(root,s.path)});
    }
    for(const p of discoverContentPacks(config)){
        if(sources.has(p.id))throw Error('Source shadows content pack '+p.id);
        if(p.kind==='core')sources.set(p.id,{kind:'resources',id:p.id,path:p.resources});
        else {
            mods.push(p.id);
            const artifact=read(join(p.root,'content-pack.json')).artifact;
            sources.set(p.id,artifact?{kind:'mod',id:p.id,path:containedPath(p.root,artifact)}:{kind:'resources',id:p.id,path:p.resources});
        }
    }
    const ids=new Set();
    if(manifest.schema!==1)throw Error('Unsupported modpack manifest');
    const packs=[...manifest.packs,...(overrides.packs||[])].map(p=>{
        if(!valid(p.id)||ids.has(p.id))throw Error('Invalid or duplicate pack '+p.id);
        ids.add(p.id);
        const members=p.sources.flatMap(id=>id==='*'?mods:[id]);
        if(!members.length||new Set(members).size!==members.length)throw Error('Empty or repeated sources in '+p.id);
        return {id:p.id,minecraft:p.minecraft??manifest.minecraft,loader:p.loader??manifest.loader,java:p.java??manifest.java,
            sources:members.map(id=>{if(!sources.has(id))throw Error('Unknown source '+id);return sources.get(id);})};
    });
    return {packs};
}
