// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cdpEval} from './cdp.mjs';
import {loadConfig} from '../../scripts/config.mjs';
import {sha256} from '../../scripts/asset-files.mjs';

const port=Number(process.argv.find(a=>a.startsWith('--port='))?.slice(7)||9334);
const texture=resolve(process.argv.find(a=>a.startsWith('--texture='))?.slice(10)||'out/assets/minecraft/textures/block/forge_torch_v1.png');
const root='producers/blockbench/torch-templates-v2';
if(existsSync(join(root,'source.bbmodel')))throw Error('Retained source exists; preserve edits');
const bytes=readFileSync(texture), textureUuid=randomUUID();
const shapes=[
    {name:'shaft',from:[7,0,7],to:[9,7,9],uv:{north:[7,6,9,15],south:[7,6,9,15],east:[7,6,9,15],west:[7,6,9,15],up:[7,6,9,8],down:[7,13,9,15]}},
    {name:'flame_ns',from:[6,6,8],to:[10,11,8],uv:{north:[6,1,10,7],south:[6,1,10,7]}},
    {name:'flame_ew',from:[8,6,6],to:[8,11,10],uv:{east:[6,1,10,7],west:[6,1,10,7]}}
];
const designs=['template_torch','template_torch_wall'].map(name=>({name,shapes:shapes.map(s=>({...s,...(name.endsWith('_wall')?{from:s.from.map((v,i)=>v+[-7,3,0][i]),to:s.to.map((v,i)=>v+[-7,3,0][i]),origin:[1,3,8],rotation:[0,0,-22.5]}:{})}))}));
const source=JSON.stringify({meta:{format_version:'5.0',model_format:'java_block',box_uv:false},name:'forge-torch-templates-v1',resolution:{width:16,height:16},elements:[],outliner:[],textures:[{uuid:textureUuid,id:'0',name:'forge_torch_v1',folder:'block',namespace:'minecraft',source:'data:image/png;base64,'+bytes.toString('base64')}]});
const expression=`(${async function(payload){
    if(!window.AutomationRuntime)throw Error('Missing automation runtime');
    if(typeof Project==='object'&&Project)throw Error('Dedicated editor must have no project');
    let owned=null,revision,seq=0,finished=false;
    const mutations=new Set(['add_group','add_cube','set_face_texture','set_uv']);
    const send=async(method,params={})=>{
        if(owned&&Project!==owned)throw Error('Active project changed');
        await new Promise(r=>setTimeout(r,150));
        const response=await window.AutomationRuntime.send({protocol_version:1,id:'torch-'+Date.now()+'-'+(++seq),method,params:{...params,...(mutations.has(method)?{expected_revision:revision}:{})}});
        if(!response.ok||response.result?.ok===false||['error','unavailable','too_large'].includes(response.result?.status))throw Error(method+': '+JSON.stringify(response.error||response.result));
        if(response.result?.revision)revision=response.result.revision;
        return response.result;
    };
    try {
        await send('load_project',{codec:'project',name:'forge-torch-templates-v1',content:payload.source});owned=Project;
        revision=(await send('observe_project')).revision;
        for(const design of payload.designs){
            const parent=(await send('add_group',{name:design.name,parent:'root'})).effects.created[0];
            for(const shape of design.shapes){
                const {uv,...spec}=shape;
                const uuid=(await send('add_cube',{...spec,parent,snap:false})).effects.created[0];
                await send('set_face_texture',{uuid,texture:Texture.all[0].uuid});
                for(const face of ['north','south','east','west','up','down'])await send('set_uv',{uuid,face,uv:uv[face]||[0,0,0,0]});
            }
        }
        const source=(await send('export_model',{codec:'project',max_bytes:8*1024*1024})).content;
        const models=(await send('export_models',{codec:'java_block',groups:payload.designs.map(d=>d.name),max_bytes:8*1024*1024})).models;
        const result={source,models,version:Blockbench.version,project:owned.uuid};
        finished=true;return JSON.stringify(result);
    }finally{if(finished&&Project===owned)await owned.close(true);}
}.toString()})(${JSON.stringify({source,designs})})`;
const result=JSON.parse(await cdpEval(expression,{port,timeoutMs:120000}));
if(result.models.length!==2||result.models.some(m=>JSON.parse(m.content).elements?.length!==3))throw Error('Incomplete host export');
mkdirSync(root,{recursive:true});
writeFileSync(join(root,'source.bbmodel'),result.source+'\n',{flag:'wx'});
writeFileSync(join(root,'designs.json'),JSON.stringify(designs,null,2)+'\n',{flag:'wx'});
const exports=[];
for(const m of result.models){const path=join(root,m.group+'.json');writeFileSync(path,m.content+'\n',{flag:'wx'});exports.push({path,sha256:sha256(readFileSync(path))});}
const config=loadConfig();
writeFileSync(join(root,'source-provenance.json'),JSON.stringify({schema:1,status:'unapproved',scope:'Original authored geometry and host exports; no consumer evidence or visual approval',version:result.version,project:result.project,port,blockbenchCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:config.producerRoot,encoding:'utf8'}).trim(),rendererSha256:sha256(readFileSync(join(config.producerRoot,'dist/bundle.js'))),driverSha256:sha256(readFileSync(new URL(import.meta.url))),source:join(root,'source.bbmodel'),sourceSha256:sha256(readFileSync(join(root,'source.bbmodel'))),texture,textureSha256:sha256(bytes),exports},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({root,exports}));
