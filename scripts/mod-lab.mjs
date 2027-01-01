// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {modelOverrides} from './e2-model-overrides.mjs';
import {installLightPredicates,measureLight} from './acceptance/light.mjs';
import {runRecoveryUse} from './acceptance/recovery-use.mjs';
import {withPlayer,hasPlayer} from './acceptance/player.mjs';
import {behaviorCases,runBehavior} from './acceptance/behavior.mjs';
import {agentBrief} from './acceptance/brief.mjs';
import {conveyor} from './acceptance/conveyor.mjs';
import {fluids} from './acceptance/fluids.mjs';
import {routing} from './acceptance/routing.mjs';
import {foundryPlayer,hasFoundryPlayer} from './acceptance/foundry-player.mjs';
import {smeltery} from './acceptance/smeltery.mjs';
import {crusher} from './acceptance/crusher.mjs';
import {visitStation,runStations} from './acceptance/stations.mjs';
import {lanes,verifyPages} from './acceptance/sweep.mjs';
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {closeSync,constants,copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,openSync,rmSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {isAbsolute,join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {loadConfig} from './config.mjs';
import {checkMaterialPack,clientRegistry,storedItemSources} from './e2-rehearsal.mjs';
import {discoverJavaToolchains,sendRconCommands} from './workspace/runtimes.mjs';
import {labRoot,loadLab,plan,read,sweepPlan,verifiedLabPairs} from './workspace/mod-lab.mjs';

const config=loadConfig();
const [action='list',selection='',page='0']=process.argv.slice(2);
let stopping=false,server,client,work;
const stop=()=>{stopping=true;};
for(const event of ['disconnect','SIGTERM','SIGINT'])process.on(event,stop);
function report(phase,info={}){
    const msg={phase,...info};
    if(process.connected)process.send(msg);
    else console.log(JSON.stringify(msg));
}
async function port(){
    const socket=createServer();
    await new Promise((resolve,reject)=>socket.once('error',reject).listen(0,'127.0.0.1',resolve));
    const n=socket.address().port;
    await new Promise(resolve=>socket.close(resolve));
    return n;
}
function start(name,bin,args,env){
    const fd=openSync(join(work,name+'.log'),'w',0o600);
    const child=spawn(bin,args,{cwd:work,stdio:['ignore',fd,fd],env:{...process.env,...env}});
    closeSync(fd);
    child.done=new Promise(resolve=>child.once('close',resolve));
    child.on('error',()=>{child.failed=true;});
    return child;
}
const alive=c=>c&&!c.failed&&c.exitCode===null&&!c.signalCode;
async function end(c){
    if(!alive(c))return;
    c.kill();
    const timer=setTimeout(()=>c.kill('SIGKILL'),12000);
    await c.done;
    clearTimeout(timer);
}
async function main(){
    const root=labRoot(config),home=join(root,'e2-1204-restored'),{groups,coverage,crops,registry:staged}=loadLab(root);
    if(action==='brief'){
        const shard=process.argv[4]??'1/1';
        if(!/^\d+\/\d+$/.test(shard)||process.argv.length>5)throw Error('Specify an agent number and total as part/parts.');
        const [part,parts]=shard.split('/').map(Number);
        const mods=!selection||selection==='all'?[]:selection.split(',');
        return report('brief',agentBrief({groups,coverage,crops,registry:staged},{mods,part,parts}));
    }
    if(action==='coverage')return report('coverage',coverage.summary());
    if(action==='list')return report('catalog',{mods:Object.fromEntries([...groups].map(([m,v])=>[m,v.length]))});
    const lighting=action==='light',exact=lighting||action==='place';
    const entries=exact?selection.split(',').map(source=>{
        const entry=groups.get(source.split(':')[0])?.find(row=>row.source===source);
        if(!entry||!entry.states)throw Error('Expected an exact registered block source for '+source);
        if(!lighting&&!Object.hasOwn(staged.items,entry.id))throw Error('No matching block item for '+source);
        return entry;
    }):[];
    const player=action==='interact';
    const behavior=action==='behavior'||player;
    if((player||action==='place')&&!hasPlayer())throw Error('Install the Mod Lab protocol player before running interaction tests.');
    const selected=behavior&&(!selection||selection==='all')?[...groups.keys()]:selection.split(',');
    if(behavior&&process.argv.length>4)throw Error('Behavior tests use whole namespaces.');
    if(behavior&&!behaviorCases(groups,staged,selected,{player,crops}).length)
        throw Error('No supported behavior cases for this selection.');
    const sweeping=['full','sweep','resume'].includes(action);
    const suites=behavior||exact?[{mods:selected,checks:[]}]:sweeping?sweepPlan(groups,action,row=>coverage.state(row)):[plan(groups,selection.split(','),Number(page))];
    if(!suites.length)return report('complete',{checked:0,remaining:0});
    const [suite]=suites;
    if(action==='preview')return report('preview',suite);
    if(!exact&&!behavior&&!sweeping&&!['test','launch'].includes(action))throw Error('Use list, brief, place, light, behavior, interact, coverage, preview, sweep, full, resume, test or launch.');
    if(suites.some(s=>s.checks.some(r=>r.missing)))throw Error('Missing registry states.');
    const pairs=action==='launch'?verifiedLabPairs(root,home):[];
    report('preparing',{suites:suites.length});
    const java=discoverJavaToolchains(config);
    work=mkdtempSync(join(root,'acceptance-'));
    const source=join(home,'server'),world=join(work,'e2-lab');
    mkdirSync(world);
    // Never mount a world, player data or a legacy mod archive.
    for(const name of ['fabric-server.jar','eula.txt','libraries','versions','mods','.fabric/server',
        'e2-lab/recovered-materials.json','e2-lab/recovered-traits.json','e2-lab/recovered-items.json']){
        cpSync(join(source,name),join(work,name),{recursive:true,mode:constants.COPYFILE_FICLONE});
    }
    // Explicit local companion build only. Copy definitions, never progress.
    const questClient=action==='launch'&&process.env.E2_QUEST_CLIENT_JAR;
    if(questClient){
        if(!isAbsolute(questClient)||!questClient.endsWith('betterquesting-minosoft.jar'))
            throw Error('E2_QUEST_CLIENT_JAR requires an absolute Better Questing Minosoft build path.');
        mkdirSync(join(world,'betterquesting'),{recursive:true});
        copyFileSync(join(source,'e2-lab/recovery/betterquesting/QuestDatabase.json'),join(world,'betterquesting/QuestDatabase.json'));
        mkdirSync(join(work,'config/betterquesting'),{recursive:true});
        copyFileSync(join(home,'quest-mappings.json'),join(work,'config/betterquesting/item_mappings.json'));
    }
    if(lighting)installLightPredicates(world);
    const game=await port(),rcon=await port(),password=randomBytes(24).toString('hex');
    if(game===rcon)throw Error('Port allocation conflict. Retry.');
    const address='127.0.0.1:'+game,registryFile=join(work,'registry.json');
    writeFileSync(join(work,'server.properties'),`server-ip=127.0.0.1
server-port=${game}
level-name=e2-lab
level-type=minecraft:flat
generator-settings={"layers":[{"block":"minecraft:bedrock","height":1},{"block":"minecraft:dirt","height":2},{"block":"minecraft:grass_block","height":1}],"biome":"minecraft:plains"}
generate-structures=false
spawn-protection=0
gamemode=creative
online-mode=false
max-players=1
view-distance=5
simulation-distance=4
enable-rcon=true
rcon.port=${rcon}
rcon.password=${password}
`);
    if(stopping)return;
    server=start('server',java.java21Bin,['-Xmx3G','-XX:ActiveProcessorCount=4','-jar','fabric-server.jar','nogui'],{
        CONTENT_FORGE_RECOVERY:world,CONTENT_FORGE_REGISTRY_EXPORT:registryFile,CONTENT_FORGE_PORT_TRACE:join(work,'events.log')});
    const run=commands=>sendRconCommands({port:rcon,password,commands});
    report('booting');
    for(let i=0;;i++){
        if(stopping)return;
        if(!alive(server)||i>240)throw Error('Fabric startup failed.');
        if(existsSync(registryFile)&&await run(['list']).catch(()=>null))break;
        await sleep(500);
    }
    const registry=read(registryFile);
    report('validating');
    const bindings=checkMaterialPack(home,registry);
    await run(['forceload add 0 0','gamerule doDaylightCycle false','time set noon','weather clear','gamerule doMobSpawning false']);
    await sleep(1000);
    await run(['fill 0 89 0 14 89 15 minecraft:smooth_stone','setworldspawn 7 90 14 180','gamerule spawnRadius 0']);
    if(exact){
        const {total,passed,failed}=lighting?
            await measureLight(entries,registry,run,row=>report('light-case',row),()=>stopping):
            await runRecoveryUse(entries,{port:game,run,cancelled:()=>stopping,
            report:row=>report('place-case',row)});
        if(stopping)return;
        report(action+'-result',{total,passed,failed});
        if(failed||passed!==total)throw Error(lighting?'Light check failed.':'Player placement or removal failed.');
        return;
    }
    if(behavior){
        const cases=behaviorCases(groups,registry,selected,{player,crops});
        const covered=new Set(cases.map(c=>c.mod));
        const unsupported=selected.filter(m=>!covered.has(m));
        report('behavior-plan',{cases:cases.length,covered:[...covered],unsupported});
        const check=click=>runBehavior(cases,run,row=>report('behavior-case',row),()=>stopping,click);
        const result=player?await withPlayer({port:game,run},'ForgeDoorProbe',async({commands,click})=>{
            await commands('gamerule randomTickSpeed 0','gamemode survival ForgeDoorProbe','tp ForgeDoorProbe 6.5 90 8.5 180 0');
            await sleep(250);
            return check(click);
        }):await check();
        if(!result)return;
        report('behavior-result',result);
        if(result.failed)throw Error('Block behavior checks failed.');
        return;
    }
    const total=suites.reduce((n,s)=>n+s.samples.length,0);
    const mods=[...new Set(suites.flatMap(s=>s.mods))];
    for(const mod of mods)for(const row of groups.get(mod))
        if(registry.blocks[row.id]?.states.length!==row.states)throw Error('Runtime state mismatch for '+row.source);
    let placed=0,checked=0;
    const failed=[];
    for(let i=0;i<suites.length;i+=lanes){
        if(stopping)return;
        const pages=suites.slice(i,i+lanes);
        const passes=await verifyPages(run,pages);
        coverage.record(pages.flatMap(p=>p.samples),passes.flat());
        for(const [j,page] of pages.entries()){
            const failures=page.samples.filter((_,k)=>!passes[j][k]).map(r=>r.source);
            failed.push(...failures);
            checked+=page.samples.length;
            placed+=page.samples.length-failures.length;
            report('checked',{mods:page.mods,checkedPage:page.page,bindings,placed,checked,total,failures,failedCount:failed.length});
        }
    }
    if(failed.length){report('failed',{failures:failed});throw Error('Block readback failed.');}
    const cargo=suite.mods.length>1?suite.samples.find(r=>!r.id.startsWith('forge_utilities:')&&Object.hasOwn(registry.items,r.id)):null;
    const results=await runStations({
        mods,run,cargo,cancelled:()=>stopping,
        probes:{conveyor,fluids,routing,smeltery,crusher},
        progress:stations=>report('testing',{stations})
    });
    const foundry=results.find(r=>r.id==='smeltery'&&r.state==='passed');
    if(foundry&&!stopping){
        if(hasFoundryPlayer()){
            foundry.state='running';
            foundry.goal='Testing fuel loading, smelting and two pours with a temporary player.';
            report('testing',{stations:results});
            try{
                await foundryPlayer({port:game,run});
                foundry.state='passed';
                foundry.goal='Verified kiln structure, lava fueling, iron smelting and two ingot pours.';
            }catch(error){
                foundry.state='failed';
                foundry.error=error.message.includes('/')?'Player fixture failed.':error.message;
            }
        }else foundry.goal='Structure and stored contents only. Install the optional protocol fixture to test casting.';
        report('testing',{stations:results});
    }
    if(results.some(r=>r.state==='failed'))throw Error('Station checks failed.');
    if(stopping||action!=='launch')return;
    const profile=join(work,'profiles'),clientFile=join(work,'client-registry.json');
    const view=clientRegistry(registry,read(join(home,'material-pack/materials.json')),pairs,storedItemSources(home));
    writeFileSync(clientFile,JSON.stringify(view));
    const res=join(profile,'minosoft/resources');
    mkdirSync(res,{recursive:true});
    writeFileSync(join(res,'selected'),'Default');
    const path=join(root,'merged');
    const packs=[path],icons=join(root,'quest-icons');
    const repairs=join(work,'model-overrides');
    if(modelOverrides(path,config.outDir,repairs).length){
        writeFileSync(join(repairs,'pack.mcmeta'),JSON.stringify({pack:{pack_format:22,description:'Lab model repairs'}}));
        packs.push(repairs);
    }
    const hasIcons=questClient&&existsSync(join(icons,'icons.txt'));
    if(hasIcons)packs.push(icons);
    writeFileSync(join(res,'Default.json'),JSON.stringify({version:2,assets:{resource_packs:packs.map(path=>({type:'DIRECTORY',path})),
        play_managed_resource_packs:packs,disable_index_assets:true,disable_jar_assets:true,play_content_provider:'composed',data_packs:[]}}));
    mkdirSync(join(work,'home'));
    if(questClient){
        const pre=join(work,'home/mods/pre');
        mkdirSync(pre,{recursive:true});
        copyFileSync(questClient,join(pre,'betterquesting-minosoft.jar'));
    }
    report('joining');
    client=start('client',join(config.consumerRoot,'build/install/minosoft/bin/minosoft'),[
        '--no-eros','--connect','--address='+address,'--protocol-version=1.20.4','--mod-trajectory=forge-acceptance',
        '--hot-reload-generation=1','--fabric-pack='+join(root,'pack'),'--home='+join(work,'home'),'--profiles='+profile,
        '--assets='+join(homedir(),'Library/Caches/Minosoft/modpacks/shared/assets')],{
        BQ_ICON_ROOT:hasIcons?icons:'',JAVA_HOME:java.java25Home,MINOSOFT_TRAJECTORY:'forge-acceptance',MINOSOFT_LAB_REGISTRY:clientFile,MINOSOFT_LAB_ADDRESS:address});
    for(let i=0;!stopping;i++){
        if(!alive(client)||!alive(server)||i>120)throw Error('Minosoft did not join.');
        if((await run(['list']))[0].response.startsWith('There are 1 ')){
            const ids=results.map(r=>r.id);
            let visit='samples';
            process.on('message',msg=>{
                if(msg?.visit==='samples'||ids.includes(msg?.visit))visit=msg.visit;
            });
            while(!stopping&&alive(client)&&alive(server)){
                if(visit){
                    const station=visit;
                    visit=null;
                    report('moving');
                    await visitStation(run,ids,station);
                    report('connected',{address,station});
                }
                await sleep(250);
            }
            if(!stopping&&(!alive(server)||client.exitCode!==0))throw Error('Unexpected session exit.');
            return;
        }
        await sleep(1000);
    }
}
try{
    await main();
}catch(e){
    if(!stopping){
        console.error(e);
        report('failed',{error:e.message.includes('/')?'Check private staging and launcher configuration.':e.message});
        process.exitCode=1;
    }
}finally{
    if(work){
        await end(client);
        await end(server);
        if(process.exitCode)for(const file of ['client.log','server.log']){
            if(existsSync(join(work,file)))copyFileSync(join(work,file),join(labRoot(config),'acceptance-last-'+file));
        }
        rmSync(work,{recursive:true,force:true});
        if(!process.exitCode)report(stopping||action==='launch'?'stopped':'passed');
    }
    if(process.connected)process.disconnect();
}
