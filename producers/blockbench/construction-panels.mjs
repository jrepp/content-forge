// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Retain editable panel sources and exact host exports; never overwrite a source.
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cdpEval} from './cdp.mjs';
import {runtimeExpression} from './item-family.mjs';
import {sha256} from '../../scripts/asset-files.mjs';
import {constructionDisplay} from '../model/wood-structure.mjs';
const root=resolve('producers/blockbench/construction/trapdoors');
if(existsSync(join(root,'source.bbmodel')))throw new Error('Retained panel source exists; export it instead of overwriting edits');
const frame=[[[0,0,0],[16,3,2]],[[0,0,14],[16,3,16]],[[0,0,2],[2,3,14]],[[14,0,2],[16,3,14]]];
const layouts={oak_lattice:[...frame,[[7,0,2],[9,3,14]],[[2,0,7],[7,3,9]],[[9,0,7],[14,3,9]]],spruce_panel:[...frame,[[2,0,2],[14,2,14]]]};
const textures=[],members=[],seeds=[];
for(const [group,boxes] of Object.entries(layouts)){
 const wood=group.split('_')[0],uuid=randomUUID();
 const path=`work/construction/candidates/f4bace86c4517e88a391252ccdaf370f362cbe911187f7b589ec9bfee8622b98/assets/minecraft/textures/block/${wood}_planks.png`,bytes=readFileSync(path);
 seeds.push({path,sha256:sha256(bytes)});
 textures.push({uuid,id:String(textures.length),name:`${wood}_planks`,folder:'block',namespace:'minecraft',width:16,height:16,uv_width:16,uv_height:16,source:'data:image/png;base64,'+bytes.toString('base64')});
 members.push({group,uuid,spans:boxes.map(([from,to])=>({from,to,uv:{up:[from[0],from[2],to[0],to[2]],down:[from[0],16-to[2],to[0],16-from[2]],north:[16-to[0],16-to[1],16-from[0],16-from[1]],south:[from[0],16-to[1],to[0],16-from[1]],west:[from[2],16-to[1],to[2],16-from[1]],east:[16-to[2],16-to[1],16-from[2],16-from[1]]}}))});
}
const family={id:'construction-trapdoors',members:members.map(m=>({group:m.group}))};
const source=JSON.stringify({meta:{format_version:'5.0',model_format:'java_block',box_uv:false},name:family.id,credit:'Copyright (C) 2026 Jacob Repp; GPL-3.0-or-later',resolution:{width:16,height:16},elements:[],outliner:[],textures,display:constructionDisplay});
const port=Number(process.argv[2]||9333);
const before=await cdpEval('JSON.stringify({version:Blockbench.version,project:typeof Project==="object"&&Project?{uuid:Project.uuid,name:Project.name}:null})',{port});
if(JSON.parse(before).project)throw new Error('Dedicated author window already has an active project');
const result=JSON.parse(await cdpEval(runtimeExpression('author',{family,source,members}),{port,timeoutMs:120000}));
if(result.models.length!==2||result.models.some(m=>!layouts[m.group]||!JSON.parse(m.content).elements?.length))throw new Error('Incomplete panel exports');
mkdirSync(root,{recursive:true});writeFileSync(join(root,'source.bbmodel'),result.source+'\n',{flag:'wx'});
const exports=[];
for(const model of result.models){const path=join(root,model.group+'.json');writeFileSync(path,model.content+'\n',{flag:'wx'});exports.push({group:model.group,path,sha256:sha256(readFileSync(path))});}
const provenance={schema:1,status:'unapproved',blockbenchVersion:result.version,blockbenchCommit:execFileSync('git',['rev-parse','HEAD'],{cwd:'/Users/jrepp/d/blockbench',encoding:'utf8'}).trim(),rendererBundleSha256:sha256(readFileSync('/Users/jrepp/d/blockbench/dist/bundle.js')),source:'producers/blockbench/construction/trapdoors/source.bbmodel',sourceSha256:sha256(readFileSync(join(root,'source.bbmodel'))),authorScriptSha256:sha256(readFileSync('producers/blockbench/construction-panels.mjs')),before:JSON.parse(before),seeds,exports,scope:'Editable Blockbench geometry and host export only; not consumer evidence or art approval'};
writeFileSync(join(root,'source-provenance.json'),JSON.stringify(provenance,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(provenance));
