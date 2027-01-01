// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {constants,copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {labRoot,loadLab,read,verifiedLabPairs} from './workspace/mod-lab.mjs';
import {stations} from './acceptance/stations.mjs';
import {p0Report} from './acceptance/p0.mjs';
import {checkMaterialPack} from './e2-rehearsal.mjs';
import {modelOverrides} from './e2-model-overrides.mjs';

const home='e2-1204-restored',server=home+'/server',world=server+'/e2-lab';
const companion='betterquesting-minosoft.jar';
const digest=data=>createHash('sha256').update(data).digest('hex');
const identity=lock=>digest(JSON.stringify(lock));
const required=['veilstone','lantern_road','seven_kettles','ashen_winter','forge_smeltery','forge_machinery',
    'forge_reactors','forge_agrarian','forge_logistics','forge_utilities','forge_cybernetics','forge_unification'];
// Explicit inputs only. Never traverse a world or copy the rehearsal directory.
const inputs={
    runtime:[server+'/fabric-server.jar',server+'/versions/1.20.4',server+'/libraries',server+'/.fabric/server',server+'/eula.txt'],
    modules:[server+'/mods','pack/mods','pack/metadata/fabric.mod.json',home+'/test-pairs.json'],
    registry:[home+'/registry.json',...['materials','traits','items'].map(k=>world+'/recovered-'+k+'.json')],
    materials:[home+'/material-pack/assets',home+'/material-pack/materials.json',home+'/material-pack/pack.mcmeta'],
    client:['merged/assets'],
    quests:[world+'/recovery/betterquesting/QuestDatabase.json',home+'/quest-mappings.json','quest-icons/assets','quest-icons/icons.txt','quest-icons/pack.mcmeta',companion]
};

export function groupHash(root,paths,output,external={}){
    root=realpathSync(root);
    const hash=createHash('sha256');
    let count=0;
    function walk(name){
        const file=Object.hasOwn(external,name)?external[name]:join(root,name);
        const stat=lstatSync(file);
        if(stat.isDirectory()&&!Object.hasOwn(external,name)){
            const entries=readdirSync(file).sort();
            if(!entries.length&&paths.includes(name))throw Error('Empty distribution input: '+name);
            for(const child of entries)walk(name+'/'+child);
            return;
        }
        if(!stat.isFile())
            throw Error('Expected regular distribution file: '+name);
        if(output){
            const dest=join(output,name);
            mkdirSync(dirname(dest),{recursive:true,mode:0o700});
            copyFileSync(file,dest,constants.COPYFILE_FICLONE|constants.COPYFILE_EXCL);
        }
        hash.update(JSON.stringify([name,digest(readFileSync(file))]));
        count++;
    }
    for(const name of [...paths].sort()){
        if(!name||isAbsolute(name)||name.split('/').some(segment=>!segment||segment==='.'||segment==='..'))
            throw Error('Invalid distribution input path.');
        if(!Object.hasOwn(external,name)&&realpathSync(join(root,name))!==join(root,name))
            throw Error('Linked distribution input: '+name);
        walk(name);
    }
    return {files:count,sha256:hash.digest('hex')};
}

function revision(dir){
    const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    return {head:git('rev-parse','HEAD'),trackedChanges:digest(git('diff','--binary','HEAD','--'))};
}
function environment(config,root){
    const scratch=mkdtempSync(join(root,'.repairs-'));
    try{
        const files=modelOverrides(join(root,'merged'),config.outDir,scratch);
        return {
            forge:revision(config.repoRoot),minosoft:revision(config.consumerRoot),
            betterQuesting:revision(resolve(config.repoRoot,'../BetterQuesting')),
            adapters:digest(readFileSync(join(config.repoRoot,'scripts/e2-adapters.json'))),
            installation:groupHash(realpathSync(config.consumerRoot),['build/install/minosoft/bin','build/install/minosoft/lib']),
            repairs:groupHash(scratch,files.map(f=>'assets/minecraft/'+f+'.json'))
        };
    }finally{rmSync(scratch,{recursive:true,force:true});}
}

function inspect(config,root,output,external={}){
    const groups={};
    for(const [key,paths] of Object.entries(inputs)){
        try{groups[key]=groupHash(root,paths,output,external);}
        catch(e){throw Error('Distribution group '+key+' failed: '+(e.code||e.message));}
    }
    const dir=join(root,home);
    const pairs=verifiedLabPairs(root,dir);
    if(pairs.length!==required.length||!required.every(id=>pairs.some(p=>p.id===id)))
        throw Error('Expected all twelve E2 module pairs.');
    const lab=loadLab(root);
    const materials=checkMaterialPack(dir,lab.registry);
    if(!materials)throw Error('No recovered E2 blocks.');
    const modules=pairs.map(({id,hash,version})=>({id,hash,version})).sort((a,b)=>a.id.localeCompare(b.id,'en'));
    return {schema:1,profile:'e2-fabric-1.20.4-lab',groups,modules,materials,inventory:lab.coverage.digest,environment:environment(config,root)};
}

export function checkLock(expected,actual){
    if(identity(expected)===identity(actual))return;
    const changes=[];
    for(const section of ['groups','environment'])
        for(const k of Object.keys(actual[section]))
            if(JSON.stringify(expected[section]?.[k])!==JSON.stringify(actual[section][k]))changes.push(k);
    throw Error('Distribution drift: '+(changes.join(', ')||'profile or inventory'));
}

function privateDirectory(path){
    mkdirSync(path,{recursive:true,mode:0o700});
    if(realpathSync(path)!==path||lstatSync(path).mode&0o077)throw Error('Expected private distribution directory.');
}
export async function distribution(config,args){
    const [action,target,id,...mods]=args;
    if(!action||action==='--help')return console.log(
        './forge distribution doctor|build e2\n./forge distribution verify|test|qualify e2 <sha256>\n./forge distribution launch e2 <sha256> <mods...>\nOwner-only Fabric lab. Set E2_PRIVATE and, for doctor/build, E2_QUEST_CLIENT_JAR.');
    const create=['doctor','build'].includes(action);
    if(target!=='e2'||(create?args.length!==2:!['verify','test','qualify','launch'].includes(action)||!/^[a-f0-9]{64}$/.test(id||'')||
        (action==='launch'?!mods.length||mods.some(m=>!/^[a-z0-9_][a-z0-9_-]*$/.test(m)):mods.length)))
        throw Error('See ./forge distribution --help');
    const root=labRoot(config),base=join(root,'distributions');
    privateDirectory(base);
    const report=(lock,sha256)=>console.log(JSON.stringify({action,sha256,profile:lock.profile,inventory:lock.inventory,
        pairs:lock.modules.length,materials:lock.materials,groups:lock.groups,environment:lock.environment}));
    if(create){
        const jar=process.env.E2_QUEST_CLIENT_JAR;
        if(!jar||!isAbsolute(jar)||!jar.endsWith('/'+companion))throw Error('Set E2_QUEST_CLIENT_JAR to the absolute path of '+companion);
        const stage=action==='build'?mkdtempSync(join(base,'.stage-')):undefined;
        try{
            const lock=inspect(config,root,stage,{[companion]:jar}),sha=identity(lock);
            if(stage){
                checkLock(lock,inspect(config,stage));
                const dest=join(base,sha);
                if(existsSync(dest)){
                    privateDirectory(dest);
                    checkLock(lock,read(join(dest,'distribution.lock.json')));
                    checkLock(lock,inspect(config,dest));
                }else{
                    writeFileSync(join(stage,'distribution.lock.json'),JSON.stringify(lock,null,2)+'\n',{mode:0o600,flag:'wx'});
                    renameSync(stage,dest);
                }
            }
            return report(lock,sha);
        }finally{if(stage&&existsSync(stage))rmSync(stage,{recursive:true,force:true});}
    }
    const dir=join(base,id);
    if(!existsSync(dir))throw Error('Unknown private distribution.');
    privateDirectory(dir);
    const lock=read(join(dir,'distribution.lock.json'));
    if(identity(lock)!==id)throw Error('Invalid distribution lock identity.');
    checkLock(lock,inspect(config,dir));
    if(action==='verify')return report(lock,id);
    const previous={E2_PRIVATE:process.env.E2_PRIVATE,E2_QUEST_CLIENT_JAR:process.env.E2_QUEST_CLIENT_JAR};
    try{
        return await runVerified(config,{action,mods,id,base,dir,lock});
    }finally{
        for(const [key,value] of Object.entries(previous)){
            if(value===undefined)delete process.env[key];
            else process.env[key]=value;
        }
    }
}

async function runVerified(config,{action,mods,id,base,dir,lock}){
    process.env.E2_PRIVATE=dir;
    process.env.E2_QUEST_CLIENT_JAR=join(dir,companion);
    const {runLabCli}=await import('./lab-cli.mjs');
    if(action==='launch')return runLabCli(['launch',...mods]);
    const full=await runLabCli(['full'],{quiet:true});
    validateFull(full);
    const p0=action==='qualify'?await runLabCli(['p0','--run'],{quiet:true}):null;
    if(process.exitCode)throw Error('Lab run failed.');
    if(action==='qualify')validateP0(p0,lock.inventory);
    checkLock(lock,inspect(config,dir));
    const receipt={schema:1,action,sha256:id,inventory:lock.inventory,completed:new Date().toISOString(),
        placement:full.placement,stations:full.stations.map(({id,state})=>({id,state})),
        p0:p0&&{sources:p0.sources,withFixtures:p0.withFixtures,withProbes:p0.withProbes,
            placements:p0.placements,probes:p0.probes,uncovered:p0.rows.filter(r=>!r.placement?.total).map(r=>r.id)}};
    const evidence=join(base,'evidence');
    privateDirectory(evidence);
    const name=identity(receipt);
    writeFileSync(join(evidence,name+'.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(JSON.stringify({...receipt,receipt:name}));
}

export function validateFull(full){
    const p=full?.placement;
    const expected=stations(required);
    const passed=new Set(full?.stations?.filter(s=>s.state==='passed').map(s=>s.id));
    if(full?.phase!=='passed'||!Number.isSafeInteger(p?.total)||p.total<=0||
        p.checked!==p.total||p.placed!==p.total||p.failedCount!==0||
        full.stations?.length!==expected.length||expected.some(s=>!passed.has(s.id)))
        throw Error('Incomplete placement or station run.');
}

export function validateP0(p0,inventory){
    const rows=p0?.rows;
    const complete=r=>Number.isSafeInteger(r?.total)&&r.total>0&&r.failed===0&&r.passed===r.total;
    if(p0?.phase!=='probes-passed'||p0.inventory!==inventory||!Array.isArray(rows)||!rows.length||
        new Set(rows.map(row=>row.id)).size!==rows.length||rows.some(row=>!row.id||
            (row.placement!==null&&(!complete(row.placement)||row.placement.untested!==0))||
            !Array.isArray(row.probes)||row.probes.some(probe=>!complete(probe))))
        throw Error('Incomplete or stale P0 run.');
    const totals=p0Report(rows,inventory,true);
    if(!complete(p0.placements)||!complete(p0.probes)||p0.placements.untested!==0||
        ['sources','withFixtures','withProbes'].some(key=>p0[key]!==totals[key])||
        p0.placements.total!==totals.placements.total||p0.probes.total!==totals.probes.total)
        throw Error('P0 totals do not match the per-mod results.');
}
