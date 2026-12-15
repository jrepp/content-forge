// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {mkdirSync,writeFileSync,renameSync,mkdtempSync,rmSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {discoverContentPacks} from '../content-packs.mjs';
import {bounded} from './native-render.mjs';
import {CharacterReview} from './character-review.mjs';

// Only copy referenced images. A render folder can also contain private logs,
// raw captures and temporary editor files.
export function copyStudy(review,ctx,backend,path,output){
    const data=review.verifyStudy(ctx,backend,path);
    mkdirSync(dirname(output),{recursive:true});
    const stage=mkdtempSync(output+'.tmp-');
    try{
        for(const file of review.files(data)){
            const bytes=review.readImage({data,path},file.sheet,file.sha256);
            writeFileSync(join(stage,file.sheet),bytes,{flag:'wx'});
        }
        writeFileSync(join(stage,'manifest.json'),JSON.stringify(data,null,2)+'\n');
        renameSync(stage,output);
    }finally{rmSync(stage,{recursive:true,force:true});}
}
export function registerStudy(review,pack,id,path){
    const ctx=review.lookup(pack,id);
    const version='blockbench-'+randomUUID();
    copyStudy(review,ctx,'blockbench',path,join(ctx.root,version));
    review.activate(ctx,'blockbench',version);
}
export function publishStudies(review,destination){
    let count=0;
    for(const p of discoverContentPacks(review.config)){
        const ids=p.kind==='core'?['wizard']:p.sourceIndex?
            Object.keys(JSON.parse(bounded(p.sources,relative(p.sources,p.sourceIndex),262144)).entities??{}):[];
        for(const id of ids){
            const ctx=review.lookup(p.id,id);
            for(const backend of ['blockbench','minosoft']){
                const study=review.current(ctx,backend);
                if(!study)continue;
                copyStudy(review,ctx,backend,study.path,join(destination,p.id,id,backend));
                count++;
            }
        }
    }
    return count;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    if(!process.argv[2])throw Error('Expected an empty release directory');
    const review=new CharacterReview();
    try{console.log('Published',publishStudies(review,resolve(process.argv[2])),'verified character studies');}
    finally{review.close();}
}
