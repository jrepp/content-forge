// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {RuntimeController,discoverMinecraftInstances,sendRconCommands} from './workspace/runtimes.mjs';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const {positionals:[command='status'],values}=parseArgs({
    allowPositionals:true,
    options:Object.fromEntries([
        'kind','id','trajectory','target','modpack','manifest','stack','cmd','lines'
    ].map(k=>[k,{type:'string'}]))
});

const config=loadConfig();
const controller=new RuntimeController(config);

try{
    let out;
    if(command==='status'){
        out=await controller.status({trajectory:values.trajectory||'default'});
    }else if(command==='instances'){
        out={schema:1,instances:discoverMinecraftInstances(config)};
    }else if(command==='logs'){
        out=controller.readLogs(values.id,values.lines);
    }else if(command==='rcon'){
        out=await controller.rcon({id:values.id,command:values.cmd});
    }else if(command==='stop-server'){
        // Standalone CLI RCON graceful save+stop for any discovered Minecraft server instance
        const inst=discoverMinecraftInstances(config).find(x=>x.id===values.id||x.name===values.id);
        if(!inst)throw new Error(`Unknown server instance: ${values.id}`);
        const propsFile=join(inst.serverDir,'server.properties');
        const props=existsSync(propsFile)?Object.fromEntries(
            readFileSync(propsFile,'utf8').split(/\r?\n/).filter(l=>l&&!l.startsWith('#')&&l.includes('='))
                .map(l=>[l.slice(0,l.indexOf('=')).trim(),l.slice(l.indexOf('=')+1).trim()])
        ):{};
        if(!inst.rconEnabled||!inst.rconPort||!props['rcon.password'])throw new Error(`RCON is not enabled on ${inst.name}`);
        const replies=await sendRconCommands({port:inst.rconPort,password:props['rcon.password'],commands:['save-all flush','stop']});
        out={ok:true,id:inst.id,method:'rcon-save-and-stop',replies};
    }else if(['compose','queue','diagnose','stop-minosoft'].includes(command)){
        const action=command==='stop-minosoft'?'stop':command;
        out=await controller.control({
            kind:'minosoft',
            action,
            trajectory:values.trajectory||'default',
            target:values.target||'both',
            modpack:values.modpack,
            manifest:values.manifest,
            packStack:values.stack
        });
    }else{
        throw new Error('Usage: npm run runtimes -- status|instances|logs|rcon|stop-server|compose|queue|diagnose|stop-minosoft [options]');
    }
    console.log(JSON.stringify(out,null,2));
}catch(error){
    console.error(error.message);
    process.exitCode=1;
}
