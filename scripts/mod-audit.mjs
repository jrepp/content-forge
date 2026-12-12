// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {userInfo} from 'node:os';
import {writeFileSync} from 'node:fs';
import {loadConfig} from './config.mjs';
import {ModAudit,csv} from './workspace/mod-audit.mjs';

const options=Object.fromEntries('scan base pack scope kind grade q flag collection tag owner status producer change label output offset limit'.split(' ').map(k=>[k,{type:'string'}]));
const {positionals,values}=parseArgs({options,allowPositionals:true});
const audit=new ModAudit(loadConfig());
try {
    const [command='list']=positionals;
    if(positionals.length>1||!['scan','list','history','export'].includes(command))
        throw Error('Expected scan [--label NAME], list [filters], history, or export --output NEW.csv|NEW.json');
    const {output,label,...filters}=values;
    if(command==='history')console.log(JSON.stringify(audit.snapshots(),null,2));
    else {
        if(command==='scan')filters.scan=audit.scan(userInfo().username,label);
        const report=audit.query(filters,command==='export');
        if(command==='export') {
            if(!output||!/[.](csv|json)$/.test(output))throw Error('Choose a new .csv or .json output file');
            writeFileSync(output,output.endsWith('.csv')?csv(report.rows):JSON.stringify(report,null,2)+'\n',{flag:'wx'});
        }
        if(command==='list')console.log(JSON.stringify(report,null,2));
        else console.log(JSON.stringify({scan:report.scan,base:report.base,summary:report.summary,output},null,2));
    }
}finally{audit.close();}
