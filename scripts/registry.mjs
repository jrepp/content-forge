// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {userInfo} from 'node:os';
import {writeFileSync} from 'node:fs';
import {loadConfig} from './config.mjs';
import {Registry} from './workspace/registry.mjs';
const {positionals:[command='list'],values:{output,...filters}}=parseArgs({allowPositionals:true,
    options:Object.fromEntries('scan pack mod q offset limit output'.split(' ').map(k=>[k,{type:'string'}]))});
const registry=new Registry(loadConfig());
try{
    if(command==='scan')filters.scan=await registry.scan(userInfo().username);
    else if(!['list','export'].includes(command))throw Error('Expected scan, list or export');
    const report=registry.query(filters,command==='export');
    if(command==='export')writeFileSync(output,JSON.stringify(report)+'\n',{flag:'wx'});
    else if(command==='list')console.log(JSON.stringify(report,null,2));
    else console.log(JSON.stringify({scan:report.scan,packs:report.packs.map(p=>({id:p.id,mods:p.mods.length,
        files:p.mods.reduce((n,m)=>n+m.count,0),issues:p.issues.length}))},null,2));
}finally{registry.close();}
