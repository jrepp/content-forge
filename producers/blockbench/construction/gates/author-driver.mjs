// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Parameterized custom families retain both the editable host project and exports.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cdpEval} from './cdp.mjs';
import {runtimeExpression} from './item-family.mjs';
import {loadConfig,repoRoot} from '../../scripts/config.mjs';
import {sha256,containedPath} from '../../scripts/asset-files.mjs';
import {constructionDisplay} from '../model/wood-structure.mjs';
export async function authorConstruction({id,designs,seedTexture,port=9333}) {
    if(!/^[a-z0-9_-]+$/.test(id)||Object.keys(designs).length<1||Object.keys(designs).length>24)throw new Error('Invalid authored family');
    const relativeRoot=`producers/blockbench/construction/${id}`,root=join(repoRoot,relativeRoot);
    if(existsSync(join(root,'source.bbmodel')))throw new Error('Retained source exists; refusing to overwrite edits');
    const config=loadConfig(),seed=readFileSync(containedPath(repoRoot,seedTexture)),uuid=randomUUID();
    const members=Object.entries(designs).map(([group,boxes])=>{
        if(!/^[a-z0-9_]+$/.test(group)||!boxes.length||boxes.length>128)throw new Error('Invalid design group');
        return {group,uuid,spans:boxes.map(({from,to})=>{
            if(from.length!==3||to.length!==3||from.some((v,i)=>!Number.isFinite(v)||v<0||to[i]>16||v>=to[i]))throw new Error('Invalid authored bounds');
            return {from,to,uv:{up:[from[0],from[2],to[0],to[2]],down:[from[0],16-to[2],to[0],16-from[2]],north:[16-to[0],16-to[1],16-from[0],16-from[1]],south:[from[0],16-to[1],to[0],16-from[1]],west:[from[2],16-to[1],to[2],16-from[1]],east:[16-to[2],16-to[1],16-from[2],16-from[1]]}};
        })};
    });
    const before=JSON.parse(await cdpEval('JSON.stringify({version:Blockbench.version,project:typeof Project==="object"&&Project?{uuid:Project.uuid,name:Project.name}:null})',{port}));
    if(before.project)throw new Error('Dedicated author window already has an active project');
    const family={id,members:members.map(m=>({group:m.group}))};
    const source=JSON.stringify({meta:{format_version:'5.0',model_format:'java_block',box_uv:false},name:id,credit:'Copyright (C) 2026 Jacob Repp; GPL-3.0-or-later',resolution:{width:16,height:16},elements:[],outliner:[],textures:[{uuid,id:'0',name:'oak_planks',folder:'block',namespace:'minecraft',width:16,height:16,uv_width:16,uv_height:16,source:'data:image/png;base64,'+seed.toString('base64')}],display:constructionDisplay});
    const result=JSON.parse(await cdpEval(runtimeExpression('author',{family,source,members}),{port,timeoutMs:120000}));
    if(result.models.length!==members.length||result.models.some(m=>!designs[m.group]||JSON.parse(m.content).elements?.length!==designs[m.group].length))throw new Error('Incomplete authored exports');
    mkdirSync(root,{recursive:true});writeFileSync(join(root,'source.bbmodel'),result.source+'\n',{flag:'wx'});
    writeFileSync(join(root,'designs.json'),JSON.stringify(designs,null,2)+'\n',{flag:'wx'});
    const exports=[];
    for(const model of result.models){const path=relativeRoot+'/'+model.group+'.json';writeFileSync(join(repoRoot,path),model.content+'\n',{flag:'wx'});exports.push({group:model.group,path,sha256:sha256(readFileSync(join(repoRoot,path)))});}
    const provenance={schema:1,status:'unapproved',blockbenchVersion:result.version,blockbenchCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:config.producerRoot,encoding:'utf8'}).trim(),rendererBundleSha256:sha256(readFileSync(join(config.producerRoot,'dist/bundle.js'))),source:relativeRoot+'/source.bbmodel',sourceSha256:sha256(readFileSync(join(root,'source.bbmodel'))),recipe:relativeRoot+'/designs.json',recipeSha256:sha256(readFileSync(join(root,'designs.json'))),authorScriptSha256:sha256(readFileSync(new URL(import.meta.url))),before,seeds:[{path:seedTexture,sha256:sha256(seed)}],exports,scope:'Editable custom geometry and host export; not consumer or human approval'};
    writeFileSync(join(root,'source-provenance.json'),JSON.stringify(provenance,null,2)+'\n',{flag:'wx'});
    return {id,source:provenance.source,sourceSha256:provenance.sourceSha256,exports:exports.length};
}
