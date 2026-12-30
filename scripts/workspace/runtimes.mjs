// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readdirSync,readFileSync,mkdirSync,createWriteStream,lstatSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import net from 'node:net';
import {containedPath} from '../asset-files.mjs';
import {resolveStackReadiness} from '../packs.mjs';

const execFileAsync=promisify(execFile);
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const slugPattern=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/;

function probePort(port,host='127.0.0.1',timeoutMs=350){
    if(!Number.isInteger(port)||port<1||port>65535)return Promise.resolve(false);
    return new Promise(done=>{
        const sock=net.createConnection({host,port});
        let settled=false;
        const finish=open=>{
            if(settled)return;
            settled=true;
            sock.destroy();
            done(open);
        };
        sock.setTimeout(timeoutMs);
        sock.once('connect',()=>finish(true));
        sock.once('timeout',()=>finish(false));
        sock.once('error',()=>finish(false));
    });
}

function parseProperties(file){
    if(!existsSync(file))return {};
    const out={};
    for(const line of readFileSync(file,'utf8').split(/\r?\n/)){
        if(!line||line.startsWith('#')||!line.includes('='))continue;
        const idx=line.indexOf('=');
        out[line.slice(0,idx).trim()]=line.slice(idx+1).trim();
    }
    return out;
}

export function sendRconCommands({host='127.0.0.1',port,password,commands,timeoutMs=8000}){
    check(host==='127.0.0.1','RCON is restricted to loopback 127.0.0.1');
    check(Number.isInteger(port)&&port>=1&&port<=65535,'Invalid RCON port');
    check(typeof password==='string'&&password.length>=1,'RCON password is not configured in server.properties');
    check(Array.isArray(commands)&&commands.length>=1&&commands.length<=16,'Provide 1–16 RCON commands');
    for(const cmd of commands){
        check(typeof cmd==='string'&&cmd.trim().length>=1&&cmd.length<=512&&!/[\r\n\0]/.test(cmd),'Invalid RCON command');
    }
    return new Promise((resolvePromise,rejectPromise)=>{
        const socket=net.createConnection({host,port});
        let buffer=Buffer.alloc(0),settled=false;
        const fail=err=>{
            if(settled)return;
            settled=true;
            socket.destroy();
            rejectPromise(err instanceof Error?err:new Error(String(err)));
        };
        const succeed=val=>{
            if(settled)return;
            settled=true;
            socket.end();
            resolvePromise(val);
        };
        socket.setTimeout(timeoutMs,()=>fail(new Error('RCON timed out')));
        socket.once('error',fail);

        const writePacket=(id,kind,body)=>{
            const bodyBuf=Buffer.from(body,'utf8');
            const len=4+4+bodyBuf.length+2;
            const pkt=Buffer.alloc(4+len);
            pkt.writeInt32LE(len,0);
            pkt.writeInt32LE(id,4);
            pkt.writeInt32LE(kind,8);
            bodyBuf.copy(pkt,12);
            pkt[12+bodyBuf.length]=0;
            pkt[13+bodyBuf.length]=0;
            socket.write(pkt);
        };

        const waiters=[];
        const readNext=expectedId=>new Promise((res,rej)=>waiters.push({expectedId,res,rej}));

        socket.on('data',chunk=>{
            buffer=Buffer.concat([buffer,chunk]);
            while(buffer.length>=4){
                const size=buffer.readInt32LE(0);
                if(size<10||size>1048576){fail(new Error(`Invalid RCON frame size ${size}`));return;}
                if(buffer.length<4+size)break;
                const frame=buffer.subarray(4,4+size);
                buffer=buffer.subarray(4+size);
                const reqId=frame.readInt32LE(0);
                const kind=frame.readInt32LE(4);
                const payload=frame.subarray(8,size-2).toString('utf8');
                if(reqId===-1){
                    const w=waiters.shift();
                    if(w)w.rej(new Error('RCON authentication failed'));
                    else fail(new Error('RCON authentication failed'));
                    return;
                }
                const w=waiters[0];
                if(w&&(w.expectedId===reqId||w.expectedId===null)){
                    waiters.shift();
                    w.res({reqId,kind,payload});
                }
            }
        });

        socket.once('connect',async()=>{
            try{
                writePacket(1,3,password);
                await readNext(1);
                const replies=[];
                for(let i=0;i<commands.length;i++){
                    const id=i+2;
                    writePacket(id,2,commands[i]);
                    const reply=await readNext(id);
                    replies.push({command:commands[i],response:reply.payload});
                }
                succeed(replies);
            }catch(error){fail(error);}
        });
    });
}

export function discoverJavaToolchains(config){
    const pick=(envVar,candidates)=>{
        if(process.env[envVar]&&existsSync(process.env[envVar]))return process.env[envVar];
        for(const p of candidates)if(existsSync(p))return p;
        return null;
    };
    const java21Home=pick('JAVA_21_HOME',[
        '/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home',
        '/opt/homebrew/opt/openjdk@21'
    ]);
    const java25Home=pick('JAVA_25_HOME',[
        '/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home',
        '/opt/homebrew/opt/openjdk@25',
        '/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home'
    ]);
    const java21Bin=process.env.DOJO_GAME_JAVA||(java21Home?join(java21Home,'bin/java'):'java');
    const java25Bin=java25Home?join(java25Home,'bin/java'):'java';
    const gradle=process.env.DOJO_GRADLE||(config.consumerRoot&&existsSync(join(config.consumerRoot,'gradlew'))?join(config.consumerRoot,'gradlew'):null);
    return {
        java21Home,java21Bin,java21Ready:java21Bin!=='java'&&existsSync(java21Bin),
        java25Home,java25Bin,java25Ready:java25Bin!=='java'&&existsSync(java25Bin),
        gradle,gradleReady:!!(gradle&&existsSync(gradle))
    };
}

function findServerLauncher(serverDir){
    if(!existsSync(serverDir))return null;
    if(existsSync(join(serverDir,'fabric-server.jar')))return {kind:'jar',target:'fabric-server.jar'};
    const match=readdirSync(serverDir).find(n=>/^fabric-server.*\.jar$/.test(n)||/^server.*\.jar$/.test(n));
    if(match)return {kind:'jar',target:match};
    const nfBase=join(serverDir,'libraries/net/neoforged/neoforge');
    if(existsSync(nfBase)){
        for(const ver of readdirSync(nfBase).sort()){
            const rel=`libraries/net/neoforged/neoforge/${ver}/unix_args.txt`;
            if(existsSync(join(serverDir,rel)))return {kind:'argfile',target:'@'+rel};
        }
    }
    return null;
}

export function discoverMinecraftInstances(config){
    const instances=[];
    const workDir=join(config.repoRoot,'work');
    if(existsSync(workDir)){
        for(const entry of readdirSync(workDir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
            if(!entry.isDirectory()||!slugPattern.test(entry.name))continue;
            const root=join(workDir,entry.name);
            const serverDir=join(root,'server');
            const propsFile=join(serverDir,'server.properties');
            if(!existsSync(propsFile))continue;
            const props=parseProperties(propsFile);
            const runFile=join(root,'run.json');
            const runInfo=existsSync(runFile)?JSON.parse(readFileSync(runFile,'utf8')):{};
            const launchFile=join(root,'launch.json');
            const launcher=findServerLauncher(serverDir);
            const serverPort=Number(props['server-port'])||Number(String(runInfo.server||'').split(':')[1])||25565;
            const rconEnabled=props['enable-rcon']==='true';
            const rconPort=rconEnabled?(Number(props['rcon.port'])||Number(runInfo.rconPort)||null):null;
            const hasReferenceClient=existsSync(join(root,'dependencies'))&&existsSync(join(root,'run.json'));
            instances.push({
                id:'work:'+entry.name,
                name:entry.name,
                source:'workspace-work',
                profile:runInfo.profile||props.motd||'Fabric server',
                loader:'fabric',
                root,serverDir,launcher,jar:launcher?.target||null,canStartServer:Boolean(launcher),
                serverPort,rconEnabled,rconPort,
                hasRconPassword:Boolean(props['rcon.password']),
                levelName:props['level-name']||'world',
                motd:props.motd||'',
                hasReferenceClient,
                hasLaunchSpec:existsSync(launchFile)
            });
        }
    }
    const cacheInstances=join(homedir(),'Library/Caches/Minosoft/modpacks/server-instances');
    if(existsSync(cacheInstances)){
        for(const entry of readdirSync(cacheInstances,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
            if(!entry.isDirectory()||!slugPattern.test(entry.name))continue;
            const serverDir=join(cacheInstances,entry.name);
            const propsFile=join(serverDir,'server.properties');
            if(!existsSync(propsFile))continue;
            const props=parseProperties(propsFile);
            const launcher=findServerLauncher(serverDir);
            const isNeoForge=launcher?.kind==='argfile'||entry.name.includes('neoforge')||existsSync(join(serverDir,'libraries/net/neoforged'));
            const serverPort=Number(props['server-port'])||25565;
            const rconEnabled=props['enable-rcon']==='true';
            const rconPort=rconEnabled?(Number(props['rcon.port'])||null):null;
            instances.push({
                id:'cache:'+entry.name,
                name:entry.name,
                source:'minosoft-cache',
                profile:props.motd||entry.name,
                loader:isNeoForge?'neoforge':'fabric',
                root:serverDir,serverDir,launcher,jar:launcher?.target||null,canStartServer:Boolean(launcher),
                serverPort,rconEnabled,rconPort,
                hasRconPassword:Boolean(props['rcon.password']),
                levelName:props['level-name']||'world',
                motd:props.motd||'',
                hasReferenceClient:false,
                hasLaunchSpec:false
            });
        }
    }
    return instances;
}

export class RuntimeController {
    constructor(config){
        this.config=config;
        this.logDir=join(config.repoRoot,'.forge-workspace/runtimes');
        mkdirSync(this.logDir,{recursive:true});
        this.processes=new Map();
        this.workspacePort=null;
    }

    setWorkspacePort(port){
        this.workspacePort=port;
    }

    logFileFor(key){
        const safe=String(key??'').replace(/[^a-zA-Z0-9_.-]/g,'_');
        check(safe.length>=1&&safe.length<=100,'Invalid runtime log identifier');
        return containedPath(this.logDir,safe+'.log');
    }

    readLogs(key,maxLines=120){
        const file=this.logFileFor(key);
        if(!existsSync(file))return {id:key,exists:false,lines:[]};
        const raw=readFileSync(file,'utf8');
        const lines=raw.split(/\r?\n/);
        return {id:key,exists:true,lines:lines.slice(-Math.min(500,Math.max(10,Number(maxLines)||120)))};
    }

    spawnManaged(key,cmd,args,{cwd,env=process.env}={}){
        const existing=this.processes.get(key);
        if(existing&&existing.running)throw new Error(`Runtime ${key} is already running (PID ${existing.pid})`);
        const logPath=this.logFileFor(key);
        const stream=createWriteStream(logPath,{flags:'a'});
        stream.write(`\n--- [${new Date().toISOString()}] START ${cmd} ${args.join(' ')} ---\n`);
        const child=spawn(cmd,args,{cwd,env,stdio:['ignore','pipe','pipe']});
        child.stdout.pipe(stream,{end:false});
        child.stderr.pipe(stream,{end:false});
        const entry={
            key,pid:child.pid,startedAt:new Date().toISOString(),
            command:[cmd,...args].join(' '),running:true,exitCode:null,child,stream
        };
        child.once('exit',(code,signal)=>{
            entry.running=false;
            entry.exitCode=code;
            entry.signal=signal;
            entry.stoppedAt=new Date().toISOString();
            stream.write(`\n--- [${entry.stoppedAt}] EXIT code=${code} signal=${signal} ---\n`);
            stream.end();
        });
        child.once('error',err=>{
            entry.running=false;
            entry.error=err.message;
            stream.write(`\n--- ERROR ${err.message} ---\n`);
            stream.end();
        });
        this.processes.set(key,entry);
        return {key,pid:child.pid,startedAt:entry.startedAt,logId:key};
    }

    async stopManaged(key,timeoutMs=6000){
        const entry=this.processes.get(key);
        if(!entry||!entry.running)return {key,stopped:false,reason:'not-managed-or-already-stopped'};
        await new Promise(done=>{
            const timer=setTimeout(()=>{
                try{entry.child.kill('SIGKILL');}catch{}
                done();
            },timeoutMs);
            entry.child.once('exit',()=>{clearTimeout(timer);done();});
            try{entry.child.kill('SIGTERM');}catch{clearTimeout(timer);done();}
        });
        return {key,stopped:true,pid:entry.pid};
    }

    async minosoftCommand(args,timeout=30000,extraEnv={}){
        const playSh=join(this.config.consumerRoot,'play.sh');
        check(existsSync(playSh),`Minosoft launcher not found at ${playSh}`);
        const toolchains=discoverJavaToolchains(this.config);
        const env={...process.env,...extraEnv};
        if(toolchains.java25Home)env.JAVA_HOME=toolchains.java25Home;
        const {stdout,stderr}=await execFileAsync(playSh,args,{
            cwd:this.config.consumerRoot,env,timeout,maxBuffer:16*1024*1024
        });
        return {stdout:stdout.trim(),stderr:stderr.trim()};
    }

    parseTrailingJson(text){
        const lines=text.split('\n');
        for(let i=lines.length-1;i>=0;i--){
            if(lines[i].trim().startsWith('{')){
                try{return JSON.parse(lines.slice(i).join('\n'));}catch{}
            }
        }
        return null;
    }

    async status({trajectory='default'}={}){
        check(slugPattern.test(trajectory),'Invalid trajectory name');
        const toolchains=discoverJavaToolchains(this.config);
        const instances=discoverMinecraftInstances(this.config);

        const serverStates=await Promise.all(instances.map(async inst=>{
            const key='server:'+inst.id;
            const managed=this.processes.get(key);
            const [portOpen,rconOpen]=await Promise.all([
                probePort(inst.serverPort),
                inst.rconPort?probePort(inst.rconPort):Promise.resolve(false)
            ]);
            const clientKey='mc-java:'+inst.id;
            const clientManaged=this.processes.get(clientKey);
            return {
                id:inst.id,name:inst.name,source:inst.source,profile:inst.profile,loader:inst.loader,
                serverPort:inst.serverPort,rconEnabled:inst.rconEnabled,rconPort:inst.rconPort,
                levelName:inst.levelName,motd:inst.motd,
                canStartServer:Boolean(inst.jar),
                hasReferenceClient:inst.hasReferenceClient,
                running:portOpen||Boolean(managed?.running),
                portOpen,rconOpen,
                managedPid:managed?.running?managed.pid:null,
                logId:key,
                referenceClientRunning:Boolean(clientManaged?.running),
                referenceClientPid:clientManaged?.running?clientManaged.pid:null,
                referenceClientLogId:clientKey
            };
        }));

        const playSh=join(this.config.consumerRoot,'play.sh');
        const minosoftAvailable=existsSync(playSh);
        let minosoftState=null,minosoftModpacks=[],minosoftError=null;
        if(minosoftAvailable){
            try{
                const [st,mp]=await Promise.all([
                    this.minosoftCommand(['status','--trajectory',trajectory,'--json'],12000),
                    this.minosoftCommand(['modpack','list'],12000)
                ]);
                minosoftState=this.parseTrailingJson(st.stdout);
                minosoftModpacks=mp.stdout.split(/\r?\n/).map(s=>s.trim()).filter(s=>slugPattern.test(s));
            }catch(error){minosoftError=error.message;}
        }

        const cdpOpen=await probePort(this.config.cdpPort||9223);
        const editorCurrent=join(this.config.repoRoot,'.forge-workspace/editor/current.json');
        const editorReady=existsSync(editorCurrent);
        const blockbenchCheckout=Boolean(this.config.producerRoot&&existsSync(join(this.config.producerRoot,'package.json')));

        return {
            schema:1,
            checkedAt:new Date().toISOString(),
            toolchains:{
                java21Ready:toolchains.java21Ready,
                java25Ready:toolchains.java25Ready,
                gradleReady:toolchains.gradleReady
            },
            support:{
                workspace:{running:true,port:this.workspacePort,editorReady},
                cohortReviews:{
                    integrated:true,
                    studioUrl:'/#area=quality',
                    assetsUrl:'/assets#cohorts'
                },
                reviewServer:{
                    id:'integrated:cohort-reviews',port:this.workspacePort,url:'/#area=quality',
                    integrated:true,running:true,portOpen:true,managedPid:null,logId:null
                },
                blockbench:{
                    checkoutPresent:blockbenchCheckout,
                    hostedEditorReady:editorReady,
                    cdpPort:this.config.cdpPort||9223,
                    cdpPortOpen:cdpOpen
                }
            },
            minosoft:{
                available:minosoftAvailable,
                trajectory,
                stack:this.config.stack,
                modpacks:minosoftModpacks,
                status:minosoftState,
                error:minosoftError,
                managedPid:this.processes.get('minosoft:'+trajectory)?.running?this.processes.get('minosoft:'+trajectory).pid:null,
                logId:'minosoft:'+trajectory
            },
            servers:serverStates
        };
    }

    async control(input){
        const kind=String(input?.kind??'');
        const action=String(input?.action??'');

        if(kind==='review-server'){
            return {ok:true,status:'integrated-in-workspace',url:'/#area=quality'};
        }

        if(kind==='minecraft-server'){
            const id=String(input?.id??'');
            const inst=discoverMinecraftInstances(this.config).find(x=>x.id===id);
            check(inst,'Unknown Minecraft server instance: '+id);
            const key='server:'+inst.id;
            if(action==='start'){
                check(inst.launcher,'No server launcher found in '+inst.name);
                check(!(await probePort(inst.serverPort)),`Port ${inst.serverPort} is already in use`);
                if(inst.rconPort)check(!(await probePort(inst.rconPort)),`RCON port ${inst.rconPort} is already in use`);
                const toolchains=discoverJavaToolchains(this.config);
                const args=[inst.launcher.kind==='argfile'?'-Xmx4G':'-Xmx2G'];
                if(inst.profile==='Seven Kettles Dojo')args.push('-Dseven_kettles.lab=true');
                if(inst.launcher.kind==='argfile')args.push(inst.launcher.target,'nogui');
                else args.push('-jar',inst.launcher.target,'nogui');
                const env={...process.env};
                if(toolchains.java21Home)env.JAVA_HOME=toolchains.java21Home;
                const started=this.spawnManaged(key,toolchains.java21Bin,args,{cwd:inst.serverDir,env});
                return {ok:true,status:'starting',serverPort:inst.serverPort,rconPort:inst.rconPort,...started};
            }
            if(action==='stop'){
                let rconResult=null;
                if(inst.rconEnabled&&inst.rconPort&&(await probePort(inst.rconPort))){
                    const props=parseProperties(join(inst.serverDir,'server.properties'));
                    if(props['rcon.password']){
                        try{
                            rconResult=await sendRconCommands({
                                port:inst.rconPort,
                                password:props['rcon.password'],
                                commands:['save-all flush','stop']
                            });
                        }catch(error){rconResult=[{command:'stop',error:error.message}];}
                    }
                }
                const stopped=await this.stopManaged(key,8000);
                return {ok:true,method:rconResult?'rcon-save-and-stop':'process-signal',rcon:rconResult,...stopped};
            }
            throw new Error('Unsupported minecraft-server action');
        }

        if(kind==='minecraft-java'){
            const id=String(input?.id??'');
            const inst=discoverMinecraftInstances(this.config).find(x=>x.id===id);
            check(inst&&inst.hasReferenceClient,'Select a prepared workspace Dojo/Creative run with dependencies');
            const key='mc-java:'+inst.id;
            if(action==='start'){
                const toolchains=discoverJavaToolchains(this.config);
                check(toolchains.gradleReady,'Minosoft Gradle wrapper (DOJO_GRADLE) is required to launch the reference client');
                const dojoSh=join(this.config.repoRoot,'packs/seven-kettles/tools/dojo.sh');
                check(existsSync(dojoSh),'Reference launcher script packs/seven-kettles/tools/dojo.sh not found');
                const env={
                    ...process.env,
                    DOJO_GRADLE:toolchains.gradle,
                    DOJO_GAME_JAVA:toolchains.java21Bin,
                    ...(toolchains.java25Home?{JAVA_HOME:toolchains.java25Home}:{})
                };
                const lanternJar=join(this.config.repoRoot,'packs/lantern-road/build/libs/lantern-road-0.1.0.jar');
                if(existsSync(lanternJar))env.LANTERN_ROAD_JAR=lanternJar;
                const started=this.spawnManaged(key,dojoSh,['reference',inst.root],{cwd:this.config.repoRoot,env});
                return {ok:true,status:'starting',targetServer:`127.0.0.1:${inst.serverPort}`,...started};
            }
            if(action==='stop'){
                return {ok:true,...(await this.stopManaged(key,6000))};
            }
            throw new Error('Unsupported minecraft-java action');
        }

        if(kind==='minosoft'){
            const trajectory=String(input?.trajectory||'default');
            const target=String(input?.target||'both');
            const modpack=input?.modpack?String(input.modpack).trim():'';
            check(slugPattern.test(trajectory),'Invalid Minosoft trajectory');
            check(['both','server','client'].includes(target),'Target must be both, server, or client');
            if(modpack)check(slugPattern.test(modpack),'Invalid Minosoft modpack name');
            const playSh=join(this.config.consumerRoot,'play.sh');
            check(existsSync(playSh),'Minosoft play.sh not found');
            const key='minosoft:'+trajectory;

            const stackEnv={};
            let mountedStack=null;
            if(input?.packStack){
                const readiness=resolveStackReadiness(this.config,String(input.packStack));
                stackEnv.MINOSOFT_CONTENT_DIRECTORIES=readiness.minosoftContentDirectoriesEnv;
                mountedStack={stack:readiness.stack,packCount:readiness.packCount,directories:readiness.contentDirectories};
            }

            if(action==='start'){
                const args=['start'];
                if(target!=='both')args.push(target);
                if(modpack)args.push('--modpack',modpack);
                args.push('--trajectory',trajectory);
                if(input?.contentStack){
                    const cs=String(input.contentStack).trim();
                    check(slugPattern.test(cs),'Invalid content stack name');
                    args.push('--content-stack',cs);
                }
                const toolchains=discoverJavaToolchains(this.config);
                const env={...process.env,...stackEnv,...(toolchains.java25Home?{JAVA_HOME:toolchains.java25Home}:{})};
                const started=this.spawnManaged(key,playSh,args,{cwd:this.config.consumerRoot,env});
                return {ok:true,status:'starting',trajectory,target,modpack:modpack||null,...(mountedStack?{mountedStack}:{}),...started};
            }
            if(action==='stop'){
                const args=['stop'];
                if(target!=='both')args.push(target);
                args.push('--trajectory',trajectory);
                let cliResult=null;
                try{cliResult=await this.minosoftCommand(args,30000);}catch(e){cliResult={error:e.message};}
                await this.stopManaged(key,4000);
                return {ok:true,status:'stopped',trajectory,target,output:cliResult};
            }

            if(action==='compose'){
                const manifest=String(input?.manifest||this.config.stack||'standalone');
                check(slugPattern.test(manifest),'Invalid stack manifest name');
                const res=await this.minosoftCommand(['content','compose','--manifest',manifest,'--json'],60000,stackEnv);
                return {ok:true,composition:this.parseTrailingJson(res.stdout)||res.stdout,...(mountedStack?{mountedStack}:{})};
            }
            if(action==='queue'){
                const manifest=String(input?.manifest||this.config.stack||'standalone');
                check(slugPattern.test(manifest),'Invalid stack manifest name');
                const res=await this.minosoftCommand(['content','queue','--manifest',manifest,'--json'],60000,stackEnv);
                return {ok:true,queue:this.parseTrailingJson(res.stdout)||res.stdout,...(mountedStack?{mountedStack}:{})};
            }
            if(action==='diagnose'){
                const res=await this.minosoftCommand(['diagnose','capture','--trajectory',trajectory,'--json'],60000);
                return {ok:true,diagnostic:this.parseTrailingJson(res.stdout)||res.stdout};
            }
            throw new Error('Unsupported minosoft action');
        }

        throw new Error('Unknown runtime kind: '+kind);
    }

    async rcon({id,command,commands}){
        const inst=discoverMinecraftInstances(this.config).find(x=>x.id===String(id??''));
        check(inst,'Unknown Minecraft server instance');
        check(inst.rconEnabled&&inst.rconPort,'RCON is not enabled on '+inst.name);
        const props=parseProperties(join(inst.serverDir,'server.properties'));
        check(props['rcon.password'],'No rcon.password configured in '+inst.name);
        const list=Array.isArray(commands)?commands:[String(command??'')];
        const replies=await sendRconCommands({
            port:inst.rconPort,
            password:props['rcon.password'],
            commands:list
        });
        return {ok:true,id:inst.id,serverPort:inst.serverPort,rconPort:inst.rconPort,replies};
    }

    async close(){
        const keys=[...this.processes.keys()];
        await Promise.all(keys.map(k=>this.stopManaged(k,2000)));
    }
}
