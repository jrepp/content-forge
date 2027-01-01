// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Isolated Fabric lab and matching cache-only Minosoft profile.
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {closeSync,mkdtempSync,openSync,rmSync,copyFileSync,cpSync,existsSync,realpathSync,mkdirSync,readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {basename,join,relative,isAbsolute,sep} from 'node:path';
import {createConnection} from 'node:net';
import {uvCommand,uvPython} from './python.mjs';
import {enigmaticaWorkDir} from './workspace/enigmatica.mjs';
import {stageEffects} from './e2-sound-effects.mjs';
import {stageEnglish} from './e2-language.mjs';
import {modelOverrides} from './e2-model-overrides.mjs';
import {activeMaterials} from './e2-materials.mjs';
import {stageQuestHistory,rehearsalPort,checkMaterialPack,clientRegistry,storedItemSources,withDisposableServer} from './e2-rehearsal.mjs';
import {checkLiveMachines} from './e2-live-machines.mjs';
import {machineBench,machineCheck} from './e2-machine-check.mjs';
import {loadConfig} from './config.mjs';
import {resolveStackReadiness} from './packs.mjs';
import {selectContentPack} from './content-packs.mjs';
import {discoverJavaToolchains,RuntimeController,sendRconCommands} from './workspace/runtimes.mjs';
import {validatePackBlocks} from './validate-pack-blocks.mjs';

const config=loadConfig(), stack=resolveStackReadiness(config,'enigmatica_2_179');
const tech=process.argv.includes('--tech');
const staging=process.argv.includes('--staging');
const restored=process.argv.includes('--restored');
if([tech,staging,restored].filter(Boolean).length>1)throw Error('Choose one lab profile');
const instance=restored?'e2-1204-restored':tech?'e2-1204-tech':staging?'e2-1204-staging':'e2-1204';
const port=restored?rehearsalPort(process.env.E2_REHEARSAL_PORT):tech?25681:staging?25683:25679;
function privateRoot(){
    const dir=process.env.E2_PRIVATE;
    if(!dir||!isAbsolute(dir))throw Error('Set E2_PRIVATE to an existing private directory outside the checkout');
    const root=realpathSync(dir),rel=relative(realpathSync(config.repoRoot),root);
    if(!rel.startsWith('..'+sep)||(statSync(root).mode&0o077)!==0)throw Error('Use an external owner-only directory');
    for(const name of ['','server','server/e2-lab','profiles','cache']){
        const path=join(root,instance,name);
        if(existsSync(path)&&realpathSync(path)!==path)throw Error('Unexpected link in private destination');
    }
    return root;
}
const home=join(restored?privateRoot():join(config.repoRoot,'work'),instance),server=join(home,'server');
const seed=join(config.repoRoot,'work/seven-kettles-creative');
const profile='forge-'+instance, packsRoot=join(home,'profiles'),cache=join(home,'cache');
const java=discoverJavaToolchains(config);
const json=file=>JSON.parse(readFileSync(file,'utf8'));
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
const mods=stack.packs.filter(p=>p.kind==='mod'&&(!tech||p.id.startsWith('forge_'))).map(p=>selectContentPack(config,p.id));
const env={...process.env,MINOSOFT_MODPACKS_DIR:packsRoot,MINOSOFT_MODPACK_CACHE:cache,
    MINOSOFT_SERVER_MODPACK:profile,MINOSOFT_CONTENT_DIRECTORIES:stack.minosoftContentDirectoriesEnv,
    MINECRAFT_SERVER_ADDRESS:'127.0.0.1:'+port,MINOSOFT_TRAJECTORY:profile};
function run(bin,args,cwd,vars=env){
    const result=spawnSync(bin,args,{cwd,env:vars,stdio:'inherit'});
    if(result.error)throw result.error;
    if(result.status!==0)throw Error(basename(bin)+' failed ('+(result.signal||result.status)+')');
}
function artifacts(){
    const files=['fabric-api-0.97.3+1.20.4.jar','geckolib-fabric-1.20.4-4.4.4.jar'].slice(0,tech?1:2).map(f=>join(seed,'dependencies',f));
    if(restored&&process.argv.includes('--jei')){
        const jei=join(config.consumerRoot,'server','mods','jei-1.20.4-fabric-17.3.1.5.jar');
        if(!existsSync(jei))throw Error('Missing the supported JEI 17.3.1.5 Fabric artifact in the consumer server');
        files.push(jei);
    }
    if(restored && process.env.E2_QUEST_JAR){
        const jar=process.env.E2_QUEST_JAR;
        if(!isAbsolute(jar)||JSON.parse(execFileSync('unzip',['-p',jar,'fabric.mod.json'],{encoding:'utf8'})).id!=='betterquesting')
            throw Error('E2_QUEST_JAR requires an absolute path to the Better Questing Fabric jar');
        files.push(jar);
    }
    for(const p of mods){
        const meta=json(join(p.root,'content-pack.json'));
        const jar=join(p.root,meta.artifact||('build/libs/'+basename(p.root)+'-'+json(join(p.resources,'fabric.mod.json')).version+'.jar'));
        if(!existsSync(jar))throw Error('Build missing artifact '+jar);
        files.push(jar);
    }
    return files.map(file=>{
        const meta=JSON.parse(execFileSync('unzip',['-p',file,'fabric.mod.json'],{encoding:'utf8'}));
        return {file,id:meta.id,version:meta.version,filename:basename(file),hash:digest(file)};
    });
}
function checkDirectory(jars){
    const dir=join(server,'mods');
    if(!existsSync(dir))return;
    for(const file of readdirSync(dir)){
        if(file.endsWith('.jar')&&!jars.some(j=>j.filename===file))throw Error('Unexpected lab mod '+file);
    }
}
function checkLab(){
    const props=join(server,'server.properties');
    const values=new Map(readFileSync(props,'utf8').split(/\r?\n/).map(line=>line.split('=')));
    for(const [name,value] of Object.entries({'server-ip':'127.0.0.1','server-port':port,'rcon.port':port+1,'level-name':'e2-lab'})){
        if(values.get(name)!==String(value))throw Error('Unexpected '+name+' in '+props);
    }
}
function verify(){
    checkLab();
    const jars=json(join(home,'artifacts.json'));
    if(!mods.every(p=>jars.some(j=>j.id===p.id)))throw Error('Run prepare for the current pack list');
    checkDirectory(jars);
    for(const j of jars){
        for(const file of [join(server,'mods',j.filename),join(cache,'sha256',j.hash,j.filename)])
            if(digest(file)!==j.hash)throw Error('Artifact changed '+file);
    }
}
async function prepare(){
    await new Promise((resolve,reject)=>{
        const socket=createConnection(port,'127.0.0.1',()=>{
            socket.destroy();
            reject(Error('Stop lab server before preparing mods'));
        });
        socket.once('error',error=>error.code==='ECONNREFUSED'?resolve():reject(error));
    });
    if(existsSync(join(server,'server.properties')))checkLab();
    const jars=artifacts(),dir=join(packsRoot,profile);
    checkDirectory(jars);
    const ids=new Set(jars.map(j=>j.id));
    if(ids.size!==jars.length||!mods.every(p=>ids.has(p.id)))throw Error('Missing or duplicate mod identity');
    mkdirSync(join(dir,'mods'),{recursive:true});
    const index=['hash-format = "sha256"'];
    function add(name,text,meta=false){
        const file=join(dir,name);
        writeFileSync(file,text+'\n');
        index.push(`[[files]]\nfile = "${name}"\nhash = "${digest(file)}"`+(meta?'\nmetafile = true':''));
    }
    const depends={minecraft:'1.20.4',fabricloader:'0.15.11'};
    for(const j of jars){
        const serverOnly = ['forge_quests','betterquesting'].includes(j.id);
        if(!serverOnly)depends[j.id]=j.version;
        const path=join(cache,'sha256',j.hash);
        mkdirSync(path,{recursive:true});
        const cached=join(path,j.filename);
        if(!existsSync(cached)||digest(cached)!==j.hash)copyFileSync(j.file,cached);
        add('mods/'+j.id+'.pw.toml',`name = "${j.id}"
filename = "${j.filename}"
side = "${serverOnly?'server':'both'}"

[download]
hash-format = "sha256"
hash = "${j.hash}"
url = "minosoft-cache:${j.filename}"`,true);
    }
    add('fabric.mod.json',JSON.stringify({schemaVersion:1,id:'content_forge_e2',version:'0.1.0',
        name:'Content Forge E2 lab',environment:'client',depends},null,2));
    add('ladder.tsv','order\tarea\tgoal\tstatus\tevidence\n00\tregistry\tJoin the 1.20.4 lab\tpending\tRequire a live client probe');
    writeFileSync(join(dir,'index.toml'),index.join('\n\n')+'\n');
    writeFileSync(join(dir,'pack.toml'),`name = "Content Forge E2 lab"
version = "0.1.0"
pack-format = "packwiz:1.1.0"

[index]
file = "index.toml"
hash-format = "sha256"
hash = "${digest(join(dir,'index.toml'))}"

[versions]
fabric = "0.15.11"
minecraft = "1.20.4"
`);
    mkdirSync(join(server,'mods'),{recursive:true});
    const props=join(server,'server.properties');
    if(!existsSync(props)){
        const source=join(seed,'server');
        if(!/^eula=true\s*$/m.test(readFileSync(join(source,'eula.txt'),'utf8')))throw Error('Use an existing configured Fabric server with accepted EULA');
        for(const name of ['fabric-server.jar','eula.txt','libraries','versions','.fabric/server'])
            cpSync(join(source,name),join(server,name),{recursive:true});
        writeFileSync(props,`server-ip=127.0.0.1
server-port=${port}
level-name=e2-lab
gamemode=${restored?'survival':'creative'}
difficulty=${restored?'normal':'peaceful'}
online-mode=false
enforce-secure-profile=false
enable-rcon=true
rcon.port=${port+1}
rcon.password=${randomBytes(24).toString('hex')}
view-distance=5
simulation-distance=4
spawn-protection=0
motd=Content Forge E2 1.20.4 lab
`,{mode:0o600,flag:'wx'});
    }
    checkLab();
    for(const j of jars){
        const dst=join(server,'mods',j.filename);
        if(!existsSync(dst)||digest(dst)!==j.hash)copyFileSync(j.file,dst);
    }
    writeFileSync(join(home,'artifacts.json'),JSON.stringify(jars,null,2)+'\n');
    console.log('Prepared',jars.length,'paired mods in',home);
}
const runtime=new RuntimeController(config);
async function commands(list){
    if(restored){
        checkLab();
        const password=readFileSync(join(server,'server.properties'),'utf8').match(/^rcon\.password=(.+)$/m)?.[1];
        if(!password)throw Error('Missing private lab RCON credentials');
        return sendRconCommands({port:port+1,password,commands:list});
    }
    const out=[];
    for(let i=0;i<list.length;i+=16){
        const result=await runtime.rcon({id:'work:'+instance,commands:list.slice(i,i+16)});
        out.push(...result.replies);
    }
    return out;
}
function sample(bounds){
    const args=['debug','blocks',...bounds.split(' '),'--role','client','--trajectory',profile,'--json'];
    const data=JSON.parse(execFileSync(join(config.consumerRoot,'play.sh'),args,{cwd:config.consumerRoot,env,maxBuffer:4*1024*1024}));
    if(data.notLoaded!==0||data.order!=='y,z,x')throw Error('Load the lab chunks in Minosoft first');
    return data;
}
async function probe(){
    const snapshot=join(home,'registry.json');
    if(!existsSync(snapshot))throw Error('Waiting for first end-of-tick registry export');
    if(statSync(snapshot).mtimeMs<statSync(join(home,'artifacts.json')).mtimeMs)
        throw Error('Restart lab to refresh registry after preparing mods');
    const registry=json(snapshot);
    if(restored)checkMaterialPack(home,registry);
    const [enabled]=await commands(['datapack list enabled']);
    if(registry.minecraft!=='1.20.4'||mods.some(p=>!enabled.response.includes('['+p.id+' (')))throw Error('Missing lab data packs');
    const missing=[];
    for(const p of mods.filter(m=>m.registers&&m.id.startsWith('forge_'))){
        const result=validatePackBlocks(p);
        if(!result.ok)throw Error(result.errors.join('\n'));
        const spec=json(join(p.resources,p.id+'-registry.json'));
        for(const {id} of spec.blocks)if(!registry.blocks[p.id+':'+id])missing.push('block '+p.id+':'+id);
        for(const id of [...spec.items,...spec.blocks.map(b=>b.id)])if(!registry.items[p.id+':'+id])missing.push('item '+p.id+':'+id);
        for(const file of readdirSync(join(p.resources,'data',p.id,'recipes')).filter(f=>f.endsWith('.json'))){
            const id=p.id+':'+basename(file,'.json');
            if(!registry.recipes.includes(id))missing.push('recipe '+id);
        }
    }
    if(missing.length)throw Error(missing.join('\n'));
    console.log(JSON.stringify({instance,modules:mods.length,blocks:Object.keys(registry.blocks).length,
        states:Object.values(registry.blocks).reduce((n,b)=>n+b.states.length,0),items:Object.keys(registry.items).length,
        entities:Object.keys(registry.entities).length,recipes:registry.recipes.length,
        techRecipes:registry.recipes.filter(id=>id.startsWith('forge_')).length}));
    return registry;
}
async function gallery(build){
    const registry=await probe();
    const modules=mods.filter(m=>m.registers&&m.id.startsWith('forge_')).sort((a,b)=>a.id.localeCompare(b.id));
    const positions=[[-22,-22],[-5,-22],[12,-22],[-22,-5],[12,-5],[-22,12],[-5,12],[12,12]];
    const display=[], structures=[];
    let overflow=0;
    for(const [i,p] of modules.entries()){
        const [x,z]=positions[i];
        const [file]=readdirSync(join(p.resources,'data',p.id,'structures')).filter(f=>f.endsWith('.nbt'));
        structures.push('place template '+p.id+':'+basename(file,'.nbt')+' '+x+' 260 '+z);
        const ids=Object.keys(registry.blocks).filter(id=>id.startsWith(p.id+':'));
        const row=Math.floor(i/2);
        ids.forEach((id,j)=>{
            if(j<10)display.push({id,x:(i%2?1:-10)+j,y:260+row,z:-row*2});
            else display.push({id,x:-10+overflow++,y:260,z:3});
        });
    }
    if(overflow>21)throw Error('Expand gallery first');
    if(build){
        const bounds='-25 259 -25 25 269 25';
        const data=sample(bounds);
        const [empty]=await commands(['execute if blocks '+bounds+' -25 304 -25 all']);
        if(data.palette.join()!=='minecraft:air'||!empty.response.startsWith('Test passed'))throw Error('Gallery volume occupied');
        const floor=['fill -23 259 -23 23 259 23 minecraft:polished_deepslate keep'];
        for(let i=0;i<4;i++){
            if(i)floor.push('fill -10 260 '+(-2*i)+' 10 '+(259+i)+' '+(-2*i)+' minecraft:smooth_stone keep');
            floor.push('fill -10 '+(259+i)+' '+(1-2*i)+' 10 '+(259+i)+' '+(1-2*i)+' minecraft:sea_lantern replace minecraft:'+(i?'air':'polished_deepslate'));
        }
        const replies=await commands([...floor,...structures,...display.map(b=>'setblock '+[b.x,b.y,b.z,b.id,'keep'].join(' ')),'save-all flush']);
        writeFileSync(join(home,'gallery-build.json'),JSON.stringify(replies,null,2));
        if(replies.some(r=>r.command.startsWith('place ')&&!r.response.startsWith("Loaded template")))throw Error('Check structure placement in gallery-build.json');
    }

    const data=sample('-10 260 -6 10 263 3');
    const cells=data.runs.flatMap(([index,count])=>Array(count).fill(data.palette[index]));
    const states=display.map(({x,y,z})=>cells[((y-260)*10+z+6)*21+x+10]);
    const replies=await commands(display.map(({id,x,y,z},i)=>{
        const value=states[i];
        if(!/^forge_[a-z_]+:[a-z0-9_]+(\[[a-z0-9_=,]+\])?$/.test(value)||value.split('[')[0]!==id)
            throw Error('Unexpected client block at '+[x,y,z]+': '+value+' expected '+id);
        return 'execute if block '+[x,y,z,value].join(' ');
    }));
    const report=display.map(({id,x,y,z},i)=>{
        const client=states[i];
        return {id,x,y,z,client,ok:replies[i].response.startsWith('Test passed')&&client?.split('[')[0]===id};
    });
    writeFileSync(join(home,'gallery.json'),JSON.stringify(report,null,2));
    const failures=report.filter(r=>!r.ok);
    console.log({matched:report.length-failures.length,total:report.length});
    if(failures.length)throw Error('Gallery mismatch '+JSON.stringify(failures.slice(0,2)));
}
// Exercise rebuilt JARs in a disposable world without replacing the running lab or its profile.
async function verifyPorts(testMachines=false){
    const travel=testMachines&&process.argv.includes('--travel');
    const fixture=testMachines?await machineCheck(travel):null;
    // An independent fixture establishes its own registry on the first boot.
    // The regular paired-lab check still requires the previously exported baseline.
    const isolated=action==='test-machines';
    const baseline=join(home,'registry.json');
    if(!isolated&&!existsSync(baseline))throw Error('Boot the paired lab once to establish a registry baseline');
    const expected=isolated?{}:json(baseline), jars=artifacts();
    mkdirSync(home,{recursive:true});
    const temp=mkdtempSync(join(home,'port-test-'));
    const log=openSync(join(home,isolated?'test-machines.log':'port-check.log'),'w',0o600);
    try{
        for(const name of ['fabric-server.jar','eula.txt','libraries','versions','.fabric/server'])
            cpSync(join(isolated?join(seed,'server'):server,name),join(temp,name),{recursive:true});
        mkdirSync(join(temp,'mods'));
        for(const jar of jars)copyFileSync(jar.file,join(temp,'mods',jar.filename));
        writeFileSync(join(temp,'server.properties'),[
            'server-ip=127.0.0.1','server-port='+(fixture?.gamePort??0),...(fixture?.properties??['enable-rcon=false']),'online-mode=false',
            'view-distance=3','simulation-distance=3','level-name=probe',''
        ].join('\n'));
        for(let boot=0;boot<(fixture?2:1);boot++){
            const snapshot=join(temp,'registry-'+boot+'.json');
            await bootProbe(temp,snapshot,isolated&&boot===0?null:expected,log,fixture,boot);
            if(isolated&&boot===0)Object.assign(expected,json(snapshot));
        }
    }finally{
        closeSync(log);
        rmSync(temp,{recursive:true,force:true});
    }
    console.log(JSON.stringify({instance,matched:true,modules:mods.length,blocks:Object.keys(expected.blocks).length,
        items:Object.keys(expected.items).length,entities:Object.keys(expected.entities).length,recipes:expected.recipes.length,
        ...(travel?{jetpack:true,teleportationWand:true,bucketExchange:true,metalCasting:true,hydrogenFlight:true,foundry:true}:{}),
        ...(fixture?{machineRestart:true,hopperTransfer:true,cableTransfer:true,fluidTransfer:true,electrolysis:true,hydrogenGeneration:true}:{})}));
}

async function bootProbe(temp,snapshot,expected,log,fixture,boot){
    let child,closed;
    try{
        child=spawn(java.java21Bin,['-Xmx3G','-XX:ActiveProcessorCount=4','-jar','fabric-server.jar','nogui'],{
            cwd:temp,env:{...env,CONTENT_FORGE_REGISTRY_EXPORT:snapshot},stdio:['pipe',log,log]
        });
        closed=new Promise(resolve=>child.once('close',resolve));
        let failed;
        child.once('error',error=>{failed=error;});
        child.stdin.on('error',error=>{failed=error;});
        const deadline=Date.now()+180000;
        while(!existsSync(snapshot)){
            if(failed)throw failed;
            if(child.exitCode!==null||child.signalCode||Date.now()>deadline)throw Error('Test boot failed. Inspect port-check.log');
            await new Promise(resolve=>setTimeout(resolve,250));
        }
        const actual=json(snapshot);
        if(expected)for(const key of ['minecraft','blocks','items','recipes','entities'])
            if(!isDeepStrictEqual(expected[key],actual[key]))throw Error('Registry drift in '+key);
        if(fixture)await fixture.exercise(boot);
    }finally{
        if(child?.pid&&child.exitCode===null&&!child.signalCode){
            child.stdin.end('stop\n');
            const timer=setTimeout(()=>child.kill('SIGTERM'),60000);
            const force=setTimeout(()=>child.kill('SIGKILL'),90000);
            await closed;
            clearTimeout(timer);
            clearTimeout(force);
        }
    }
    if(child.exitCode!==0)throw Error('Test server did not shut down cleanly');
}

function playJson(args){
    return JSON.parse(execFileSync(join(config.consumerRoot,'play.sh'),[...args,'--json'],{cwd:config.consumerRoot,env}));
}
function status(){
    const info=playJson(['status','--trajectory',profile]);
    const endpoints=playJson(['debug','endpoints']);
    const client=endpoints.find(e=>e.role==='client'&&e.pid===info.clientPid);
    if(client&&client.trajectory!==profile){
        info.externalClientPids=[...new Set([...info.externalClientPids,info.clientPid])];
        info.clientPid=info.parentPid=null;
        info.clientDebugReady=info.clientJoined=info.clientRenderReady=false;
    }
    return {...info,trajectory:profile,endpoint:client?.trajectory===profile?client.id:null};
}
async function checkMigrations(){
    if(!restored)throw Error('Use --restored for a private conversion');
    const report=json(join(home,'conversion.json'));
    if(report.spawnOnly||!report.regionTrees)throw Error('Expected a full migration');
    const coverage=JSON.parse(execFileSync(uvCommand,[...uvPython,'scripts/e2-convert.py','--audit-coverage'],
        {cwd:config.repoRoot,env}));
    const custom=join(server,'e2-lab','dimensions','artemis');
    const names=existsSync(custom)?readdirSync(custom,{withFileTypes:true}).filter(f=>f.isDirectory()).map(f=>f.name):[];
    if(names.length+3!==coverage.regionTrees||names.some(name=>!/^[a-z0-9_]+$/.test(name)))
        throw Error('Unexpected set of recovered dimensions');
    const queries=names.map(name=>'execute in artemis:'+name+' run time query gametime');
    const [drives,...others]=await commands(['artemis-drives',...queries,...(report.claims?.teams?['artemis-claims']:[])]);
    if(drives.response.trim()!=='drives='+(report.archivedDrives||0)+' items='+(report.diskItems||0)+
        ' fluidUnits='+(report.diskFluidUnits||0))throw Error('Drive balances differ from the original migration');
    if(report.claims?.teams&&others.pop()?.response.trim()!=='claims='+report.claims.uniqueClaims)
        throw Error('Unexpected claim count');
    if(others.length!==names.length||others.some(r=>!r.response.startsWith('The time is ')))
        throw Error('Custom dimension unavailable');
    console.log(JSON.stringify({coverage,driveBalances:drives.response.trim(),claims:report.claims,
        customDimensions:names.length,plannedTankContents:report.plannedTankContents||0}));
}
async function checkRestored(){
    if(!restored)throw Error('Use --restored for a private conversion');
    const registry=await probe(),info=status();
    if(!info.clientJoined||!info.clientRenderReady||!info.endpoint)throw Error('Join the private server first');
    const state=playJson(['debug','state','client.player','--trajectory',profile,'--endpoint',info.endpoint]);
    if(state.world!=='minecraft:overworld'||state.sessionState!=='playing'||state.minecraftVersion!==registry.minecraft)
        throw Error('Expected the restored Overworld');
    const cx=Math.floor(state.player.x/16),cz=Math.floor(state.player.z/16);
    const nearby=existsSync(join(server,'e2-lab/legacy-states.json'))
        ?JSON.parse(execFileSync(uvCommand,[...uvPython,'scripts/e2-block-check.py','--near',String(cx),String(cz)],
            {cwd:config.repoRoot,maxBuffer:8*1024*1024})): {};
    const checked={},unexpected={},millibuckets={},checks=[],differences=[];
    let clientMismatch=0,serverMismatch=0;
    for(let dx=-4;dx<=4;dx++)for(let dz=-4;dz<=4;dz++){
        if(dx*dx+dz*dz>25)continue;
        const x=cx+dx,z=cz+dz;
        const path=join(server,'e2-lab','replacements',x+'.'+z+'.json');
        const rows=existsSync(path)?json(path):[];
        rows.push(...(nearby[x+'.'+z]||[]));
        if(!rows.length)continue;
        for(const [a,b,c,id] of rows){
            if(![a,b,c].every(Number.isSafeInteger)||Math.floor(a/16)!==x||Math.floor(c/16)!==z||
                b<0||b>255||!(Object.hasOwn(registry.blocks,id)||id==='minecraft:light'||id==='minecraft:bee_nest'))
                throw Error('Invalid restoration plan');
        }
        const bottom=Math.min(...rows.map(r=>r[1])),top=Math.max(...rows.map(r=>r[1]));
        const cells=[];
        // Minosoft limits a single sample to 32,768 blocks.
        for(let y=bottom;y<=top;y+=128){
            const data=sample([16*x,y,16*z,16*x+15,Math.min(y+127,top),16*z+15].join(' '));
            for(const [i,count] of data.runs)for(let k=0;k<count;k++)cells.push(data.palette[i]);
        }
        for(const [a,b,c,id,tank] of rows){
            const actual=cells[(b-bottom)*256+(c-16*z)*16+a-16*x];
            if(actual?.split("[",1)[0]!==id){
                differences.push({pos:[a,b,c],expected:id,actual});
                unexpected[actual]=(unexpected[actual]||0)+1;
                clientMismatch++;
            }
            checked[id]=(checked[id]||0)+1;
            let predicate=id;
            if(id.startsWith('forge_unification:recovered_shingle_')){
                const {facing,half}=tank||{};
                if(!['east','west','south','north'].includes(facing)||!['top','bottom'].includes(half))
                    throw Error('Invalid shingle plan');
                predicate+='[facing='+facing+',half='+half+']';
                const props=new Set(actual?.split(/[\[\],]/));
                const side=half==='top'?'upper':'lower';
                if(!props.has('facing='+facing)||(!props.has('half='+half)&&!props.has('half='+side)))clientMismatch++;
            }else if(id.startsWith('forge_utilities:')){
                if(tank?.facing!==undefined){
                    if(!['east','west','south','north','up','down'].includes(tank.facing))throw Error('Invalid machine plan');
                    // A die may have been rolled since.
                    if(id!=='forge_utilities:dice')predicate+='[facing='+tank.facing+']';
                }
            }else if(tank){
                const {Medium,Volume,Capacity}=tank;
                if(typeof Medium!=='string'||!/^[a-z_]{1,40}$/.test(Medium)||
                    !Number.isSafeInteger(Volume)||!Number.isSafeInteger(Capacity)||Volume<=0||Volume>Capacity)
                    throw Error('Invalid tank plan');
                predicate+=JSON.stringify({Medium,Volume,Capacity});
                millibuckets[Medium]=(millibuckets[Medium]||0)+Volume;
            }
            checks.push('execute if block '+[a,b,c,predicate].join(' '));
        }
    }
    if(!Object.keys(checked).some(k=>k.startsWith('forge_')))throw Error('No restored mod blocks near this player');
    for(let i=0;i<checks.length;i+=16){
        const batch=checks.slice(i,i+16),replies=await commands(batch);
        for(const [index,command] of batch.entries()){
            if(replies[index]?.response.startsWith('Test passed'))continue;
            serverMismatch++;
            differences.push({failedServerCheck:command});
        }
    }
    writeFileSync(join(home,'restoration-differences.json'),JSON.stringify(differences),{mode:0o600});
    console.log(JSON.stringify({checked,millibuckets,unexpected,clientMismatch,serverMismatch,gamemode:state.player.gamemode}));
    if(clientMismatch||serverMismatch)throw Error('Restored cells differ from the original conversion plan');
}
async function verifyEvents(){
    const info=status();
    const name=process.argv.find(s=>s.startsWith('--player='))?.slice(9);
    if(!/^[a-zA-Z0-9_]{1,16}$/.test(name??'')||!info.clientRenderReady||!info.endpoint)
        throw Error('Requires a joined Minosoft lab client and --player=NAME');
    const state=()=>playJson(['debug','state','client.player','--trajectory',profile,'--endpoint',info.endpoint]);
    const {player,world}=state();
    const trace=()=>readFileSync(join(home,'port-events.log'),'utf8').trim().split('\n');
    const [online,tags,air,floor]=await commands(['list','tag '+name+' list','execute if block 0 261 7 minecraft:air',
        'execute if block 0 259 10 minecraft:polished_deepslate']);
    const lifecycle=trace().filter(line=>/^(ready|(?:forge|neo)\.(?:join|leave))$/.test(line));
    if(world!=='minecraft:overworld'||player.gamemode!=='creative'||!online.response.endsWith(': '+name)
        ||tags.response.includes('cf_probe_')||!air.response.startsWith('Test passed')
        ||!floor.response.startsWith('Test passed')||lifecycle.slice(-2).join()!=='forge.join,neo.join')
        throw Error('Expected a single creative lab player, both join callbacks and an empty gallery test point');
    const id='forge_smeltery:seared_bricks';
    const target=join(home,'port-input.json');
    const key=action=>({name:action,type:'request',role:'client',operation:'input.inject',
        body:{events:[{type:'key',code:'MOUSE_BUTTON_LEFT',action}]}});
    writeFileSync(target,JSON.stringify({name:'port-break',steps:[
        {name:'Clear overlays',type:'request',role:'client',operation:'visual.prepare-reference',body:{hideHud:false,hideArm:false}},
        {name:'Aim',type:'sleep',duration:'400ms'},key('PRESS'),{name:'Click',type:'sleep',duration:'80ms'},key('RELEASE')
    ]}));
    const tag=(op,suffix)=>'tag '+name+' '+op+' cf_probe_'+suffix;
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const report=[];
    let placed=false;
    try{
        const [block]=await commands(['setblock 0 261 7 '+id+' keep']);
        if(!block.response.startsWith('Changed'))throw Error('Test block placement failed');
        placed=true;
        await commands([tag('add','active'),'tp '+name+' 0.5 260 10.5 180 0']);
        await delay(800);
        for(const mode of ['forge','neo','allow']){
            if(mode!=='allow')await commands([tag('add',mode)]);
            const pos=state().player;
            if(Math.abs(pos.x-.5)>.01||Math.abs(pos.z-10.5)>.01||Math.abs(pos.y-260)>.01||
                Math.abs(Math.abs(pos.yaw)-180)>.1||Math.abs(pos.pitch)>.1)throw Error('Unexpected test pose');
            const start=trace().length;
            try{
                const run=playJson(['scenario','run',target,'--trajectory',profile]);
                if(!run.passed)throw Error('Minosoft input failed');
            }catch(error){
                playJson(['debug','input','key','MOUSE_BUTTON_LEFT','RELEASE','--trajectory',profile,'--endpoint',info.endpoint]);
                throw error;
            }
            await delay(700);
            const expected=mode==='allow'?'minecraft:air':id;
            const [server]=await commands(['execute if block 0 261 7 '+expected]);
            const client=sample('0 261 7 0 261 7').palette[0];
            const events=trace().slice(start);
            const ok=server.response.startsWith('Test passed')&&client===expected&&
                events.join()===[mode==='forge'?'forge.veto':'forge.allow',mode==='allow'?'neo.allow':'neo.veto'].join();
            report.push({mode,events,expected,client,serverMatched:server.response.startsWith('Test passed'),ok});
            if(mode!=='allow')await commands([tag('remove',mode)]);
            if(!ok)throw Error('Port event mismatch '+JSON.stringify(report.at(-1)));
        }
    }finally{
        if(placed)await commands([tag('remove','forge'),tag('remove','neo'),tag('remove','active'),
            'execute if block 0 261 7 '+id+' run setblock 0 261 7 minecraft:air',
            'tp '+name+' '+[player.x,player.y,player.z,player.yaw,player.pitch].join(' ')]);
        writeFileSync(join(home,'port-results.json'),JSON.stringify(report,null,2));
    }
    console.log(JSON.stringify(report));
}
const play=args=>run(join(config.consumerRoot,'play.sh'),args,config.consumerRoot);
const action=process.argv[2];
if(restored){
    process.umask(0o077);
    if(!['prepare','pair','resolve','compose','probe','status','server','client','save-stop','upgrade','check-migrations','check-restored','check-inventories'].includes(action))
        throw Error('Use a disposable lab for gallery or machine fixtures');
    if(action==='server'&&(!existsSync(join(server,'e2-lab','level.dat'))||!existsSync(join(home,'conversion.json'))))
        throw Error('First convert a private clone. Refusing to generate a blank world.');
    const world=join(server,'e2-lab');
    if(action==='server'&&existsSync(join(world,'dimensions/artemis'))&&!existsSync(join(world,'custom-upgrade.json')))
        throw Error('Run upgrade --restored before loading custom dimensions');
}
if(['server','client','pair','resolve','probe','gallery','check-gallery','verify-ports','verify-events','verify-machines','machine-bench','check-machine-bench'].includes(action))verify();
switch(action){
    case 'upgrade':{
        if(!restored)throw Error('Only a private rehearsal can be upgraded');
        const world=join(server,'e2-lab'),pack=mods.find(p=>p.id==='forge_unification');
        if(!json(join(home,'conversion.json')).preview||existsSync(join(world,'session.lock')))
            throw Error('Expected a fresh preview');
        run(java.gradle,['-p',pack.root,'--offline','--max-workers=4','upgradeRecovery'],config.repoRoot,
            {...process.env,JAVA_HOME:java.java21Home,CONTENT_FORGE_UPGRADE:world});
        break;
    }
    case 'check-inventories':{
        if(!restored)throw Error('Use --restored for saved inventories');
        verify();
        await probe();
        run(uvCommand,[...uvPython,'scripts/e2-machine-audit.py','--live-plan'],config.repoRoot);
        console.log(JSON.stringify(await checkLiveMachines(json(join(home,'machine-checks.json')),commands)));
        break;
    }
    case 'check-migrations':await checkMigrations();break;
    case 'check-restored':await checkRestored();break;
    case 'save-stop':{
        if(!restored)throw Error('Use the runtime controller for workspace servers');
        const [online]=await commands(['list']);
        if(!online.response.startsWith('There are 0 '))throw Error('Players still connected');
        await commands(['save-all flush','stop']);
        break;
    }
    case 'verify-events':await verifyEvents();break;
    case 'machine-bench':case 'check-machine-bench':
        if(!tech)throw Error('Use --tech to install the bench in the isolated tech lab');
        await probe();
        await machineBench(commands,action==='machine-bench');
        break;
    case 'test-machines':
        if(!tech)throw Error('Use test-machines --tech for an isolated two-boot test');
        await verifyPorts(true);break;
    case 'verify-machines':await verifyPorts(true);break;
    case 'verify-ports':await verifyPorts();break;
    case 'events':
        run(uvCommand,[...uvPython,'scripts/e2-event-demand.py',join(enigmaticaWorkDir(config),'mods')],config.repoRoot);
        break;
    case 'recovery':{
        const {id,goal,gates}=stack.recovery;
        const next=gates.find(g=>g.status!=='verified')?.id??null;
        console.log(JSON.stringify({id,goal,next,gates},null,2));
        break;
    }
    case 'probe':await probe();break;
    case 'gallery':case 'check-gallery':await gallery(action==='gallery');break;
    case 'compose':{
        const result=await runtime.control({kind:'minosoft',action:'compose',trajectory:profile,packStack:'enigmatica_2_179'});
        if(!result.composition?.path)throw Error('Missing content stack');
        mkdirSync(home,{recursive:true});
        writeFileSync(join(home,'compose.json'),JSON.stringify(result,null,2));
        console.log(result.composition.path);
        break;
    }
    case 'build':
        for(const p of mods.filter(p=>p.id.startsWith('forge_')))
            run(java.gradle,['-p',p.root,'--offline','--max-workers=4','build'],config.repoRoot,{...process.env,JAVA_HOME:java.java21Home});
        break;
    case 'prepare':await prepare();break;
    case 'pair':play(['modpack','verify-pair',profile,profile,'--json']);break;
    case 'resolve':play(['modpack','prepare',profile,'--trajectory',profile]);break;
    case 'server':{
        const launch=directory=>run(java.java21Bin,['-Xmx3G','-jar','fabric-server.jar','nogui'],directory,
            {...env,CONTENT_FORGE_RECOVERY:restored?join(directory,'e2-lab'):'',
                CONTENT_FORGE_REGISTRY_EXPORT:join(home,'registry.json'),CONTENT_FORGE_PORT_TRACE:join(home,'port-events.log')});
        if(restored)withDisposableServer(server,directory=>{
            if(json(join(home,'artifacts.json')).some(j=>j.id==='betterquesting')){
                stageQuestHistory(join(directory,"e2-lab"),existsSync(join(home,"quest-link.json"))?json(join(home,"quest-link.json")):null);
                const dir=join(directory,'config/betterquesting');
                mkdirSync(dir,{recursive:true});
                copyFileSync(join(home,'quest-mappings.json'),join(dir,'item_mappings.json'));
            }
            launch(directory);
        });
        else launch(server);
        break;
    }
    case 'client':{
        const registry=await probe();
        const manifest=restored&&existsSync(join(server,'e2-lab/recovered-materials.json'))
            ?json(join(home,'material-pack/materials.json')):{blocks:{}};
        const modules=json(join(home,'artifacts.json')).filter(j=>mods.some(p=>p.registers&&p.id===j.id));
        const view=clientRegistry(registry,manifest,modules,restored?storedItemSources(home):{});
        env.MINOSOFT_LAB_REGISTRY=join(home,'client-registry.json');
        writeFileSync(env.MINOSOFT_LAB_REGISTRY,JSON.stringify(view),{mode:0o600});
        env.MINOSOFT_LAB_ADDRESS=env.MINECRAFT_SERVER_ADDRESS;
        const content=json(join(home,'compose.json')).composition.path;
        const sources=['--content-source','directory='+content];
        if(restored&&existsSync(join(server,'e2-lab/recovered-materials.json')))
            sources.push('--content-source','directory='+join(home,'material-pack'));
        delete env.BQ_ICON_ROOT;
        if(restored){
            const icons=join(privateRoot(),'quest-icons');
            if(existsSync(join(icons,'icons.txt'))){
                if(realpathSync(icons)!==icons||statSync(icons).mode&0o077)throw Error('Expected private quest icons');
                env.BQ_ICON_ROOT=icons;
                sources.push('--content-source','directory='+icons);
            }
        }
        const overlay=mkdtempSync(join(home,'model-overrides-'));
        try{
            const repairs=modelOverrides(content,join(config.repoRoot,'out'),overlay);
            if(repairs.length)console.log('Using authored core assets for',repairs.join(', '));
            const effects=restored?stageEffects(overlay):0;
            if(restored)console.log(effects?'Local sound effects staged '+effects:'Local 1.20.4 sound effects unavailable');
            const labels=restored?stageEnglish(content,overlay):0;
            if(restored)console.log(labels?'Local English labels staged '+labels:'Local 1.20.4 English labels unavailable');
            if(repairs.length||effects||labels)sources.push('--content-source','directory='+overlay);
            if(restored && process.argv.includes('--review-materials')){
                const review=activeMaterials(config.repoRoot,config.outDir);
                if(!review)throw Error('Enable the E2 materials layer before requesting a client review');
                sources.push('--content-source','directory='+review);
            }
            play(['start','client','--modpack',profile,'--trajectory',profile,'--standalone-content',...sources]);
        }finally{rmSync(overlay,{recursive:true,force:true})}
        break;
    }
    case 'status':console.log(JSON.stringify(status()));break;
    default:throw Error('Usage: node scripts/e2-runtime.mjs build|prepare|compose|pair|resolve|server|client|status|recovery|events|verify-ports|verify-machines|test-machines|machine-bench|check-machine-bench|verify-events|probe|gallery|check-gallery|upgrade|check-migrations|check-inventories|check-restored|save-stop [--tech|--staging|--restored] [--travel]');
}
