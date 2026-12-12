// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Local-only experiment driver: never writes catalog grades, out/, or approvals.
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,renameSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import {loadConfig,repoRoot} from './config.mjs';
import {containedPath} from './asset-files.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
import {VERSION,hash,hashFile,fingerprint,validateCohort,metrics,export16,evidencePanel,pairPanel,parseJudge,stablePreference} from './texture-validation/core.mjs';

const {values,positionals}=parseArgs({allowPositionals:true,options:{run:{type:'string'},cohort:{type:'string'},config:{type:'string'},variants:{type:'string',default:'4'},'timeout-ms':{type:'string',default:'1200000'},help:{type:'boolean'}}});
if(values.help){console.log('texture-validation init|generate|judge|report|run --run DIR [--cohort FILE] [--config FILE] [--variants 1..4]');process.exit(0);}
const command=positionals[0];if(!['init','generate','judge','report','run'].includes(command)||!values.run)throw Error('Use --help for required arguments');
const root=resolve(values.run),manifestPath=join(root,'manifest.json');
const get=path=>JSON.parse(readFileSync(path));
function put(path,value){mkdirSync(dirname(path),{recursive:true});const tmp=path+'.tmp';writeFileSync(tmp,JSON.stringify(value,null,2)+'\n');renameSync(tmp,path);}
function retain(path,bytes){mkdirSync(dirname(path),{recursive:true});if(existsSync(path)){if(hash(readFileSync(path))!==hash(bytes))throw Error('Retained bytes differ: '+path);}else writeFileSync(path,bytes,{flag:'wx'});return {path,sha256:hash(bytes)};}
const sourceFiles=['scripts/texture-validation.mjs','scripts/texture-validation/core.mjs','scripts/texture-validation/rdflow_worker.py','scripts/texture-validation/qwen_worker.py','scripts/import-artwork.mjs','producers/raster/png.mjs'];
const driverIdentity=()=>Object.fromEntries(sourceFiles.map(p=>[p,hash(readFileSync(join(repoRoot,p)))]));
function validateRun(){
    const m=get(manifestPath);
    if(fingerprint(m.driver)!==fingerprint(driverIdentity()))throw Error('Driver changed; start a new run');
    if(hash(readFileSync(m.cohort.path))!==m.cohort.sha256)throw Error('Cohort changed; start a new run');
    for(const asset of m.assets){
        if(hash(readFileSync(asset.source))!==asset.sha256||hash(readFileSync(asset.original))!==asset.sha256)throw Error('Input changed: '+asset.id);
    }
    return m;
}
async function configuration(){
    if(!values.config)throw Error('--config is required for model inference');
    const path=resolve(values.config),config=get(path);
    for(const key of ['rdflow','qwen'])for(const field of ['python','runtime','weights','model','manifest','environment'])if(config[key]?.[field])config[key][field]=resolve(dirname(path),config[key][field]);
    for(const key of ['rdflow','qwen']){
        if(!config[key]?.python||!config[key].manifest||!config[key].environment)throw Error('Missing runtime configuration: '+key);
        const manifest=get(config[key].manifest),base=key==='rdflow'?config[key].weights:config[key].model;
        for(const f of manifest.files)if(await hashFile(containedPath(base,f.path))!==f.sha256)throw Error('Model bytes changed: '+f.path);
        const env=JSON.parse(execFileSync(config[key].python,['-c','import importlib.metadata,json;print(json.dumps(dict(sorted((d.metadata["Name"].lower(),d.version) for d in importlib.metadata.distributions()))))'],{encoding:'utf8'}));
        if(fingerprint(env)!==fingerprint(get(config[key].environment)))throw Error('Python environment changed: '+key);
    }
    const identity={config,manifests:{rdflow:hash(readFileSync(config.rdflow.manifest)),qwen:hash(readFileSync(config.qwen.manifest))},environments:{rdflow:get(config.rdflow.environment),qwen:get(config.qwen.environment)},rdflowCommit:execFileSync('git',['-C',config.rdflow.runtime,'rev-parse','HEAD'],{encoding:'utf8'}).trim()};
    const pathSaved=join(root,'runtime.json');if(existsSync(pathSaved)&&fingerprint(get(pathSaved))!==fingerprint(identity))throw Error('Runtime changed; start a new run');
    if(!existsSync(pathSaved))put(pathSaved,identity);
    return {config,identity};
}
async function worker(python,script,job,path){
    put(path,job);const timeout=Number(values['timeout-ms']);if(!Number.isSafeInteger(timeout)||timeout<100||timeout>7200000)throw Error('Invalid worker timeout');
    const log=join(root,script.includes('rdflow')?'generation.log':'judge.log');
    await new Promise((resolveDone,reject)=>{
        const child=spawn(python,[join(repoRoot,script),'--job',path],{stdio:['ignore','pipe','pipe'],env:{...process.env,PYTHONUNBUFFERED:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}});
        let expired=false,killTimer;
        const timer=setTimeout(()=>{expired=true;child.kill('SIGTERM');killTimer=setTimeout(()=>child.kill('SIGKILL'),3000);},timeout);
        const output=data=>{writeFileSync(log,data,{flag:'a'});process.stdout.write(data);};child.stdout.on('data',output);child.stderr.on('data',data=>writeFileSync(log,data,{flag:'a'}));
        child.on('error',e=>{clearTimeout(timer);clearTimeout(killTimer);reject(e);});
        child.on('close',code=>{clearTimeout(timer);clearTimeout(killTimer);code===0&&!expired?resolveDone():reject(Error(`${script} ${expired?'timed out':'failed with exit '+code}; see ${log}`));});
    });
}
function init(){
    if(existsSync(manifestPath))throw Error('Run already exists');
    if(existsSync(root)&&readdirSync(root).length)throw Error('Run directory must be new or empty');
    if(!values.cohort)throw Error('--cohort is required');
    const cohortPath=resolve(values.cohort),cohortBytes=readFileSync(cohortPath),cohort=validateCohort(JSON.parse(cohortBytes));
    const variants=Number(values.variants);if(!Number.isInteger(variants)||variants<1||variants>4)throw Error('Variants must be 1–4');
    const pack=loadConfig().outDir;
    const assets=cohort.assets.map(a=>{
        const source=containedPath(pack,a.target),bytes=readFileSync(source),original=join(root,'originals',a.id+'.png');
        metrics(bytes,a.role);retain(original,bytes);
        return {...a,source,original,sha256:hash(bytes)};
    });
    const driver=driverIdentity();
    for(const path of sourceFiles)retain(join(root,'driver-source',path),readFileSync(join(repoRoot,path)));
    put(manifestPath,{schema:1,version:VERSION,createdAt:new Date().toISOString(),scope:'Local experimental texture generation and advisory visual assessment; no consumer evidence or approval',cohort:{path:cohortPath,sha256:hash(cohortBytes)},variants,driver,assets});
    console.log(JSON.stringify({initialized:root,assets:assets.length,variants}));
}
function prepare(m){
    const rows=[];
    for(const asset of m.assets){
        const nativePaths=[{id:'original',path:asset.original}];
        for(let i=0;i<m.variants;i++){const path=join(root,'native',asset.id,`seed-${asset.seed+i}.png`);if(existsSync(path))nativePaths.push({id:'seed-'+(asset.seed+i),path});}
        for(const candidate of nativePaths){
            const normalization=candidate.id==='original'?'unchanged':asset.role==='item'?'fit-sprite':'palette-area';
            const nativeBytes=readFileSync(candidate.path),bytes=candidate.id==='original'?nativeBytes:export16(nativeBytes,{method:normalization});
            const exported=join(root,'exported',asset.id,candidate.id+'.png');retain(exported,bytes);
            const panel=join(root,'panels',asset.id,candidate.id+'.png');retain(panel,evidencePanel(nativeBytes,bytes,asset.role));
            const row={asset:asset.id,candidate:candidate.id,role:asset.role,normalization,native:retain(candidate.path,nativeBytes),exported:retain(exported,bytes),panel:retain(panel,readFileSync(panel)),metrics:metrics(bytes,asset.role),nativeMetrics:metrics(nativeBytes,asset.role,candidate.id==='original'?16:64)};
            rows.push(row);
        }
    }
    put(join(root,'metrics.json'),{schema:1,version:VERSION,rows});return rows;
}
async function generate(){
    const m=validateRun(),{config,identity}=await configuration(),assets=[];
    for(const a of m.assets){
        const outputs=Array.from({length:m.variants},(_,i)=>join(root,'native',a.id,`seed-${a.seed+i}.png`)),receipt=join(root,'generation',a.id+'.json');
        const signature=fingerprint({a,variants:m.variants,identity});
        if(existsSync(receipt+'.hashes.json')){
            const saved=get(receipt+'.hashes.json');if(saved.signature!==signature||saved.files.some(f=>!existsSync(f.path)||hash(readFileSync(f.path))!==f.sha256))throw Error('Generation cache changed: '+a.id);
            continue;
        }
        mkdirSync(dirname(receipt),{recursive:true});assets.push({...a,outputs,receipt,signature});
    }
    if(assets.length)await worker(config.rdflow.python,'scripts/texture-validation/rdflow_worker.py',{schema:1,runtime:config.rdflow,variants:m.variants,assets},join(root,'generation-job.json'));
    for(const a of assets){if(!existsSync(a.receipt))throw Error('Missing generation receipt');put(a.receipt+'.hashes.json',{signature:a.signature,files:a.outputs.map(path=>({path,sha256:hash(readFileSync(path))}))});}
    prepare(m);
}
const assessPrompt=(asset)=>`You are an advisory critic for original voxel-game textures. The image is an evidence panel: top-left native artwork enlarged, top-middle FINAL 16x16 export on light gray, top-right FINAL export on dark gray; bottom-left 4x4 repetition of FINAL export, bottom-middle offset repetition, bottom-right FINAL export again. Assess the FINAL 16x16 texels, not detail visible only at native resolution. Role: ${asset.role}. Brief: ${asset.brief}. Grayscale tint carriers must stay grayscale. Tiling applies only to opaque-tile and foliage roles. Return ONLY JSON: {"assessment":"promising|needs-work|reject|needs-context","scores":{"recognition":0,"readability":0,"material":0,"consistency":0,"tiling":null},"issues":["specific visible defect"]}. Each score is an integer 0 poor through 4 strong; tiling may be null for items. Do not claim consumer rendering, human approval, or exact measured pixel counts.`;
async function judge(){
    const m=validateRun(),{config,identity}=await configuration(),rows=prepare(m),requests=[];
    const add=(id,kind,image,prompt,extra={})=>{
        const requestHash=fingerprint({version:VERSION,kind,prompt,imageSha256:hash(readFileSync(image)),identity});
        const output=join(root,'raw',id+'.json');const request={id,kind,image,prompt,requestHash,output,...extra};requests.push(request);
        if(existsSync(output)&&get(output).requestHash!==requestHash)throw Error('Judge cache changed: '+id);
        return request;
    };
    // Independent visual canary; metadata and prompt are identical, pixels are different.
    for(const colour of ['red','blue']){
        const data=new Uint8Array(64*64*4);for(let i=0;i<data.length;i+=4)data.set(colour==='red'?[240,10,10,255]:[10,10,240,255],i);
        const path=join(root,'controls',colour+'.png');retain(path,encodePNG(64,64,data));
        add('canary-'+colour,'recognize',path,'Describe the dominant visible color. Return ONLY JSON: {"description":"one short sentence"}.',{control:colour});
    }
    for(const reverse of [false,true]){
        const path=join(root,'controls',reverse?'columns-reverse.png':'columns-forward.png');
        retain(path,pairPanel(readFileSync(join(root,'controls',reverse?'blue.png':'red.png')),readFileSync(join(root,'controls',reverse?'red.png':'blue.png')),'item'));
        add(reverse?'canary-columns-reverse':'canary-columns-forward','compare',path,'The white A label marks the LEFT column. The white B label marks the RIGHT column. Which column contains the RED square? Return ONLY JSON: {"winner":"A|B","reason":"one short sentence"}.',{control:reverse?'B':'A'});
    }
    for(const row of rows){
        const a=m.assets.find(a=>a.id===row.asset),id=row.asset+'--'+row.candidate;
        if(row.candidate==='original')add('recognize--'+id,'recognize',row.panel.path,'Describe the visible object or material from its pixels. No filename or intended label is supplied. Return ONLY JSON: {"description":"one short sentence"}.',{asset:row.asset,candidate:row.candidate});
        add('assess--'+id,'assess',row.panel.path,assessPrompt(a),{asset:row.asset,candidate:row.candidate});
    }
    const controls=requests.filter(r=>r.control),pendingControls=controls.filter(r=>!existsSync(r.output));
    if(pendingControls.length)await worker(config.qwen.python,'scripts/texture-validation/qwen_worker.py',{schema:1,runtime:config.qwen,requests:pendingControls,maxTokens:128},join(root,'canary-job.json'));
    for(const r of controls){const answer=parseJudge(get(r.output).text,r.kind);if(r.kind==='compare'?answer.winner!==r.control:!new RegExp('\\b'+r.control+'\\b','i').test(answer.description))throw Error('Vision canary failed: '+r.id);}
    const pending=requests.filter(r=>!existsSync(r.output));
    if(pending.length)await worker(config.qwen.python,'scripts/texture-validation/qwen_worker.py',{schema:1,runtime:config.qwen,requests:pending,maxTokens:512},join(root,'assessment-job.json'));
    const assessments=[];
    for(const r of requests){try{assessments.push({...r,result:parseJudge(get(r.output).text,r.kind),status:'valid'});}catch(error){assessments.push({...r,status:'invalid',error:error.message});}}
    put(join(root,'assessments.json'),{schema:1,requests:assessments});
    const comparisons=[];
    for(const a of m.assets){
        const eligible=rows.filter(r=>r.asset===a.id&&r.candidate!=='original'&&!r.metrics.issues.length).map(r=>{
            const assessment=assessments.find(x=>x.asset===r.asset&&x.candidate===r.candidate&&x.kind==='assess');
            return {row:r,assessment,score:assessment?.status==='valid'?Object.values(assessment.result.scores).reduce((n,v)=>n+(v||0),0):-1};
        }).filter(r=>r.score>=0).sort((a,b)=>b.score-a.score||a.row.candidate.localeCompare(b.row.candidate));
        if(!eligible.length)continue;
        const best=eligible[0].row,original=rows.find(r=>r.asset===a.id&&r.candidate==='original');
        for(const reverse of [false,true]){
            const path=join(root,'pairs',a.id+(reverse?'-reverse':'-forward')+'.png');
            retain(path,pairPanel(readFileSync(reverse?best.exported.path:original.exported.path),readFileSync(reverse?original.exported.path:best.exported.path),a.role));
            const r=add('pair--'+a.id+(reverse?'--reverse':'--forward'),'compare',path,`Compare two anonymous FINAL 16x16 textures. The white A label marks the LEFT COLUMN; the white B label marks the RIGHT COLUMN. The TOP ROW shows one enlarged texture per column on the SAME light gray background. The BOTTOM ROW shows ${a.role==='item'?'the same icons on the SAME dark gray background':'4x4 repetition of the corresponding texture'}. Compare columns, not rows. Role: ${a.role}. Brief: ${a.brief}. Prefer readable silhouette/material structure and appropriate repetition. ${a.role==='tinted-cutout'?'This grayscale tint carrier must remain grayscale; green violates its contract.':''} Return ONLY JSON: {"winner":"A|B|tie|uncertain","reason":"specific visible reason"}. Do not prefer extra noise or detail merely because there is more of it.`,{asset:a.id,candidate:best.candidate,reverse});
            comparisons.push(r);
        }
    }
    const pendingPairs=comparisons.filter(r=>!existsSync(r.output));
    if(pendingPairs.length)await worker(config.qwen.python,'scripts/texture-validation/qwen_worker.py',{schema:1,runtime:config.qwen,requests:pendingPairs,maxTokens:256},join(root,'comparison-job.json'));
    const decisions=[];
    for(const a of m.assets){const pair=comparisons.filter(r=>r.asset===a.id);if(pair.length!==2){decisions.push({asset:a.id,decision:'no-valid-candidate'});continue;}
        try{const answers=pair.map(r=>parseJudge(get(r.output).text,'compare'));decisions.push({asset:a.id,candidate:pair[0].candidate,decision:stablePreference(...answers),answers});}catch(error){decisions.push({asset:a.id,decision:'invalid-response',error:error.message});}
    }
    put(join(root,'decisions.json'),{schema:1,scope:'Advisory model preference only; no automatic promotion or approval',decisions,comparisons});
    report();
}
function report(){
    const m=validateRun(),rows=prepare(m),assessmentPath=join(root,'assessments.json'),decisionPath=join(root,'decisions.json');
    const assessments=existsSync(assessmentPath)?get(assessmentPath).requests:[],decisions=existsSync(decisionPath)?get(decisionPath).decisions:[];
    const htmlEscape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
    const embed=path=>'data:image/png;base64,'+readFileSync(path).toString('base64');
    const html=`<!doctype html><meta charset="utf-8"><title>Local texture pilot</title><style>body{font:16px system-ui;background:#f5f4ef;color:#24332d;margin:32px}section{margin:30px 0}article{border:1px solid #aaa;padding:14px;margin:12px 0;background:white}img{max-width:100%;image-rendering:pixelated}pre{white-space:pre-wrap}h2{margin-bottom:8px}</style><h1>RD Flow / Qwen local texture pilot</h1><p>Experimental candidates and advisory model judgments. No consumer validation, catalog pass or human approval.</p><p>Panels: top = native, final 16px/light, final 16px/dark. Bottom = repeated final, offset repetition, final.</p>${m.assets.map(a=>`<section><h2>${htmlEscape(a.id)} · ${htmlEscape(a.role)}</h2><p>${htmlEscape(a.brief)}</p><pre>${htmlEscape(JSON.stringify(decisions.find(d=>d.asset===a.id)||{decision:'not-judged'},null,2))}</pre>${rows.filter(r=>r.asset===a.id).map(r=>`<article><h3>${htmlEscape(r.candidate)}</h3><img src="${embed(r.panel.path)}"><pre>${htmlEscape(JSON.stringify({checks:r.metrics,assessment:assessments.find(s=>s.asset===r.asset&&s.candidate===r.candidate&&s.kind==='assess')?.result||null},null,2))}</pre></article>`).join('')}</section>`).join('')}`;
    writeFileSync(join(root,'review.html'),html);
    put(join(root,'summary.json'),{schema:1,scope:m.scope,assets:m.assets.length,variants:m.variants,candidates:rows.filter(r=>r.candidate!=='original').length,failedHardChecks:rows.filter(r=>r.candidate!=='original'&&r.metrics.issues.length).length,originalHardFailures:rows.filter(r=>r.candidate==='original'&&r.metrics.issues.length).map(r=>({asset:r.asset,issues:r.metrics.issues})),validAssessments:assessments.filter(r=>r.kind==='assess'&&r.status==='valid').length,invalidResponses:assessments.filter(r=>r.status==='invalid').length,judgeQualification:{status:'advisory-only',orderDisagreements:decisions.filter(d=>d.decision==='disagreement').length,pairs:decisions.filter(d=>d.answers).length,humanCalibration:false},decisions,reportSha256:hash(html),consumerEvidence:false,humanApproval:false});
    console.log(JSON.stringify({report:join(root,'review.html'),decisions}));
}
if(command==='init')init();
if(command==='generate')await generate();
if(command==='judge')await judge();
if(command==='report')report();
if(command==='run'){if(!existsSync(manifestPath))init();await generate();await judge();}
