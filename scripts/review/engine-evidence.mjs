// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

// Only link captures when every studio dependency was a selected candidate byte.
// Matching does not establish that the old composition is the current game stack.
export function findEngineCaptures(entry,validationRoot){
    let dirs;try{dirs=readdirSync(validationRoot,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return [];throw error;}
    const found=[];
    for(const dir of dirs){
        if(!dir.isDirectory()||!/^[a-f0-9]{64}$/.test(dir.name))continue;
        try{
            const bundle=JSON.parse(readFileSync(join(validationRoot,dir.name,'evidence.json'),'utf8')),m=bundle.manifest;
            if(m?.schema!==1||m.kind!=='content-forge-minosoft-evidence'||m.candidate!==dir.name||!Array.isArray(m.selectedTargets)||!Array.isArray(m.captures)||!Array.isArray(m.files)||!Array.isArray(bundle.files)||!entry.dependencies?.length)continue;
            const targets=new Map(m.selectedTargets.map(t=>[t.path,t.sha256]));
            if(!entry.dependencies.every(d=>targets.get(d.target)===d.sha256))continue;
            for(const capture of m.captures){
                if(capture.member!==entry.id||!entry.dependencies.some(d=>d.target===capture.target))continue;
                const f=m.files.find(f=>f.path===capture.image),data=bundle.files.find(f=>f.path===capture.image);
                if(!f||!data||!/^[-a-zA-Z0-9_.]+\.png$/.test(capture.image))continue;
                const bytes=Buffer.from(data.base64,'base64');if(digest(bytes)!==f.sha256||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))continue;
                if(found.some(item=>item.imageSha256===f.sha256&&item.compositionFingerprint===m.compositionFingerprint))continue;
                found.push({candidate:m.candidate,compositionFingerprint:m.compositionFingerprint,consumerCommit:m.consumer?.baseCommit||null,imageSha256:f.sha256,image:`data:image/png;base64,${bytes.toString('base64')}`});
            }
        }catch{ /* Incomplete and malformed evidence is not reviewable. */ }
    }
    return found.slice(0,3);
}
