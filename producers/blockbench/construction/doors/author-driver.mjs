// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Parameterized custom families retain both the editable host project and exports.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cdpEval} from './cdp.mjs';
import {loadConfig,repoRoot} from '../../scripts/config.mjs';
import {sha256,containedPath} from '../../scripts/asset-files.mjs';
import {constructionDisplay} from '../model/wood-structure.mjs';
export function constructionAuthorRuntimeExpression(payload) {
    return `(${async function(payload){
        const runtime=window.AutomationRuntime;if(!runtime)throw new Error('Automation runtime unavailable');
        if(payload.resumeProject){if(!Project||Project.uuid!==payload.resumeProject||Project.name!==payload.family.id)throw new Error('Partial project identity changed');}
        else if(typeof Project==='object'&&Project)throw new Error('Use an isolated window with no project');
        let owned=payload.resumeProject?Project:null,revision,sequence=0,finished=false,beforeResume=null;
        const send=async(method,params={})=>{
            for(let retry=0;retry<65;retry++){
                if(owned&&Project!==owned)throw new Error('Active project changed');
                await new Promise(resolve=>setTimeout(resolve,125));
                const mutating=['add_group','add_cube','set_face_texture','set_uv'].includes(method);
                const response=await runtime.send({protocol_version:1,id:'construction-'+Date.now()+'-'+(++sequence),method,params:{...params,...(mutating&&revision?{expected_revision:revision}:{})}});
                if(!response.ok&&response.error?.code==='rate_limited'){await new Promise(resolve=>setTimeout(resolve,1000));continue;}
                if(!response.ok||response.result?.ok===false||['error','unavailable','too_large'].includes(response.result?.status))throw new Error(method+': '+JSON.stringify(response.error||response.result));
                if(response.result?.revision)revision=response.result.revision;return response.result;
            }
            throw new Error('Automation grant remained rate limited');
        };
        try {
            if(!owned){await send('load_project',{codec:'project',name:payload.family.id,content:payload.source});owned=Project;}
            else beforeResume=(await send('export_model',{codec:'project',max_bytes:8*1024*1024})).content;
            revision=(await send('observe_project')).revision;
            if(Outliner.root.some(g=>!payload.members.some(m=>m.group===g.name)))throw new Error('Unrecognized groups in partial project');
            for(const member of payload.members){
                let group=Outliner.root.find(g=>g.name===member.group);
                const parent=group?.uuid||(await send('add_group',{name:member.group,parent:'root'})).effects.created[0];
                group=Outliner.root.find(g=>g.uuid===parent);
                if(group.children.some(e=>!member.spans.some((_,i)=>e.name===member.group+'_row_'+i)))throw new Error('Unrecognized elements in partial project');
                for(const [i,span] of member.spans.entries()){
                    const name=member.group+'_row_'+i,existing=group.children.find(e=>e.name===name);
                    if(existing&&(JSON.stringify(existing.from)!==JSON.stringify(span.from)||JSON.stringify(existing.to)!==JSON.stringify(span.to)))throw new Error('Partial geometry changed');
                    const uuid=existing?.uuid||(await send('add_cube',{name,parent,from:span.from,to:span.to,snap:false})).effects.created[0];
                    const texture=Texture.all[0]?.uuid;if(!texture)throw new Error('Missing preview texture');
                    await send('set_face_texture',{uuid,texture});for(const [face,uv] of Object.entries(span.uv))await send('set_uv',{uuid,face,uv});
                }
            }
            const source=await send('export_model',{codec:'project',max_bytes:8*1024*1024});
            const models=await send('export_models',{codec:'java_block',groups:payload.family.members.map(m=>m.group),max_bytes:8*1024*1024});
            finished=true;return JSON.stringify({source:source.content,models:models.models,version:Blockbench.version,beforeResume});
        } finally {if(finished&&Project===owned)await owned.close(true);}
    }.toString()})(${JSON.stringify(payload)})`;
}

export async function authorConstruction({id,designs,seedTexture,port=9333,resumeProject=null}) {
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
    if(before.project&&(!resumeProject||before.project.uuid!==resumeProject||before.project.name!==id))throw new Error('Dedicated author window already has an unrelated project');
    const family={id,members:members.map(m=>({group:m.group}))};
    const source=JSON.stringify({meta:{format_version:'5.0',model_format:'java_block',box_uv:false},name:id,credit:'Copyright (C) 2026 Jacob Repp; GPL-3.0-or-later',resolution:{width:16,height:16},elements:[],outliner:[],textures:[{uuid,id:'0',name:'oak_planks',folder:'block',namespace:'minecraft',width:16,height:16,uv_width:16,uv_height:16,source:'data:image/png;base64,'+seed.toString('base64')}],display:constructionDisplay});
    const result=JSON.parse(await cdpEval(constructionAuthorRuntimeExpression({family,source,members,resumeProject}),{port,timeoutMs:300000}));
    if(result.models.length!==members.length||result.models.some(m=>!designs[m.group]||JSON.parse(m.content).elements?.length!==designs[m.group].length))throw new Error('Incomplete authored exports');
    mkdirSync(root,{recursive:true});writeFileSync(join(root,'source.bbmodel'),result.source+'\n',{flag:'wx'});
    writeFileSync(join(root,'designs.json'),JSON.stringify(designs,null,2)+'\n',{flag:'wx'});
    writeFileSync(join(root,'author-driver.mjs'),readFileSync(new URL(import.meta.url)),{flag:'wx'});
    if(result.beforeResume)writeFileSync(join(root,'source-before-resume.bbmodel'),result.beforeResume+'\n',{flag:'wx'});
    const exports=[];
    for(const model of result.models){const path=relativeRoot+'/'+model.group+'.json';writeFileSync(join(repoRoot,path),model.content+'\n',{flag:'wx'});exports.push({group:model.group,path,sha256:sha256(readFileSync(join(repoRoot,path)))});}
    const provenance={schema:1,status:'unapproved',blockbenchVersion:result.version,blockbenchCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:config.producerRoot,encoding:'utf8'}).trim(),rendererBundleSha256:sha256(readFileSync(join(config.producerRoot,'dist/bundle.js'))),source:relativeRoot+'/source.bbmodel',sourceSha256:sha256(readFileSync(join(root,'source.bbmodel'))),recipe:relativeRoot+'/designs.json',recipeSha256:sha256(readFileSync(join(root,'designs.json'))),authorScriptSha256:sha256(readFileSync(new URL(import.meta.url))),before,resumeProject,beforeResumeSha256:result.beforeResume?sha256(result.beforeResume):null,seeds:[{path:seedTexture,sha256:sha256(seed)}],exports,scope:'Editable custom geometry and host export; not consumer or human approval'};
    writeFileSync(join(root,'source-provenance.json'),JSON.stringify(provenance,null,2)+'\n',{flag:'wx'});
    return {id,source:provenance.source,sourceSha256:provenance.sourceSha256,exports:exports.length};
}
