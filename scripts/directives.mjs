// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {userInfo} from 'node:os';
import {writeFileSync} from 'node:fs';
import {loadConfig} from './config.mjs';
import {WorkspaceStore} from './workspace/store.mjs';
import {buildDirectiveBrief,multiModOverview} from './workspace/multi-mod.mjs';

const {positionals:[command='list'],values}=parseArgs({
    allowPositionals:true,
    options:Object.fromEntries([
        'id','pack','scope','target','role','priority','status','finding','note',
        'resolution','assignee','fingerprint','stack','version','q','limit','offset','by','output'
    ].map(k=>[k,{type:'string'}]))
});

const config=loadConfig();
const store=new WorkspaceStore(config);
try{
    const actor=values.by||userInfo().username||'cli-operator';
    let out;
    if(command==='list'){
        out=store.queryDirectives(values);
    }else if(command==='brief'){
        out=buildDirectiveBrief(store,config,values);
    }else if(command==='overview'){
        out=multiModOverview(config,{store});
    }else if(command==='history'){
        out={schema:1,id:values.id,events:store.directiveHistory(values.id)};
    }else if(command==='add'){
        out=store.createDirective({
            pack:values.pack||'core',
            scope:values.scope||'asset',
            target:values.target,
            agentRole:values.role||'generation',
            priority:values.priority||'normal',
            finding:values.finding||'visual-defect',
            note:values.note,
            fingerprint:values.fingerprint,
            stack:values.stack
        },actor);
    }else if(command==='update'){
        out=store.updateDirective({
            id:values.id,
            version:Number(values.version),
            ...(values.status?{status:values.status}:{}),
            ...(values.priority?{priority:values.priority}:{}),
            ...(values.role?{agentRole:values.role}:{}),
            ...(values.note?{note:values.note}:{}),
            ...(values.resolution?{resolutionNote:values.resolution}:{}),
            ...(values.assignee!==undefined?{assignee:values.assignee}:{})
        },actor);
    }else{
        throw new Error('Usage: npm run directives -- list|brief|overview|history|add|update [options]');
    }
    if(values.output)writeFileSync(values.output,JSON.stringify(out,null,2)+'\n',{flag:'wx'});
    else console.log(JSON.stringify(out,null,2));
}catch(error){
    console.error(error.message);
    process.exitCode=1;
}finally{
    store.close();
}
