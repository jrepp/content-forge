// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// A demand-pinned development candidate, never an automatic release/approval.
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,rmSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {repoRoot} from './config.mjs';
import {loadTextureCore,seedFromPath} from '../producers/lib/texture-core.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
import {WOOD_STRUCTURE_MEMBERS,woodStructureModels} from '../producers/model/wood-structure.mjs';
import {auditPack} from './audit.mjs';
const json = value=>JSON.stringify(value,null,2)+'\n';
const hash = bytes=>createHash('sha256').update(bytes).digest('hex');

export async function buildWoodStructure({queuePath,outputRoot}) {
    const queueBytes=readFileSync(queuePath),queue=JSON.parse(queueBytes);
    if (!queue.fingerprint || !Array.isArray(queue.entries)) throw new Error('A fingerprinted consumer queue is required');
    for (const member of WOOD_STRUCTURE_MEMBERS) {
        const target=`assets/minecraft/blockstates/${member}.json`;
        if (!queue.entries.some(e=>e.target===target && ['generate','select'].includes(e.disposition))) {
            throw new Error(`Cohort member lacks actionable consumer demand: ${member}`);
        }
    }
    const files=new Map(),targets=[];
    const write=(target,bytes,recipe)=>{
        bytes=typeof bytes==='string'?Buffer.from(bytes):bytes;
        files.set(target,bytes);targets.push({target,producer:'content-forge',recipe,sha256:hash(bytes)});
    };
    const {models,states,items}=woodStructureModels();
    for(const [name,value] of models)write(`assets/minecraft/models/block/${name}.json`,json(value),'wood-structure:model-v1');
    for(const [name,value] of states)write(`assets/minecraft/blockstates/${name}.json`,json(value),'wood-structure:blockstate-v1');
    for(const [name,value] of items)write(`assets/minecraft/models/item/${name}.json`,json(value),'wood-structure:block-item-v1');
    const {core}=await loadTextureCore();
    for(const name of ['oak_planks','spruce_planks']) {
        const target=`assets/minecraft/textures/block/${name}.png`;
        if(core.classify(target)!=='planks')throw new Error(`Expected authored planks recipe for ${target}`);
        const texture=core.generateTexture({family:'planks',target,seed:seedFromPath(target),size:16});
        write(target,encodePNG(texture.width,texture.height,texture.data),'wood-structure:planks');
        for(const [suffix,rgba] of [['_n',[128,128,255,255]],['_s',[0,0,0,255]]]) {
            const data=new Uint8Array(16*16*4);for(let i=0;i<data.length;i+=4)data.set(rgba,i);
            write(target.replace('.png',suffix+'.png'),encodePNG(16,16,data),'wood-structure:neutral-material');
        }
    }
    write('pack.mcmeta',json({pack:{pack_format:22,description:'Content-forge wooden structure candidate; unapproved'}}),'wood-structure:pack');
    const inputs={};
    for(const name of ['scripts/wood-structure-pack.mjs','producers/model/wood-structure.mjs','producers/model/semantics.mjs','producers/lib/texture-core.mjs','producers/raster/png.mjs'])inputs[name]=hash(readFileSync(join(repoRoot,name)));
    const textureCore=process.env.FORGE_TEXTURE_CORE?resolve(process.env.FORGE_TEXTURE_CORE):fileURLToPath(new URL('../producers/vendor/blockbench/texture_gen.js',import.meta.url));
    inputs.textureCore=hash(readFileSync(textureCore));
    const provenance={schema:1,producer:'content-forge',cohort:'wood-structure-v1',status:'candidate',
        toolchain:{node:process.version,modelProducer:'standard-java-block-templates'},
        queueFingerprint:queue.fingerprint,queueSha256:hash(queueBytes),inputs,
        qualification:'Structural candidate; requires native and shader consumer captures plus explicit current-byte visual approval',
        targets:targets.sort((a,b)=>a.target.localeCompare(b.target))};
    files.set('provenance.json',Buffer.from(json(provenance)));
    const fingerprint=hash(Buffer.from(json([...files].sort(([a],[b])=>a.localeCompare(b)).map(([target,bytes])=>[target,hash(bytes)]))));
    const output=join(resolve(outputRoot),fingerprint),pending=output+`.candidate-${process.pid}`;
    if(existsSync(output)) {
        for(const [target,bytes] of files)if(hash(readFileSync(join(output,target)))!==hash(bytes))throw new Error(`Immutable candidate changed: ${target}`);
        return {output,fingerprint,targets:targets.length,queueFingerprint:queue.fingerprint};
    }
    mkdirSync(pending,{recursive:true});
    try {
        for(const [target,bytes] of files){const path=join(pending,target);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);}
        const audit=auditPack(pending);if(audit.issues.length)throw new Error(json(audit.issues));
        renameSync(pending,output);
    } finally {if(existsSync(pending))rmSync(pending,{recursive:true,force:true});}
    return {output,fingerprint,targets:targets.length,queueFingerprint:queue.fingerprint};
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
    const args=process.argv.slice(2),opt=(key,fallback)=>{const i=args.indexOf(key);return i<0?fallback:args[i+1];};
    console.log(json(await buildWoodStructure({queuePath:resolve(opt('--queue','work/queue.json')),outputRoot:resolve(opt('--output-root','work/coverage-20261208/candidates'))})));
}
