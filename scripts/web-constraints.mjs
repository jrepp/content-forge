// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {repoRoot} from './config.mjs';
import {join} from 'node:path';

const rules=['type-scale','type-weight-set','tokens-defined','spacing-scale','color-palette','border-radius','grid-ratio'];
const dir=join(repoRoot,'.overtruss');
mkdirSync(dir,{recursive:true});
const report=JSON.parse(execFileSync('overtruss-web',['audit','--json','.'],{cwd:repoRoot,encoding:'utf8'}));
writeFileSync(join(dir,'audit.json'),JSON.stringify(report,null,2)+'\n');
if(report.schema!=='truss-result/v1'||report.producer.tool!=='overtruss-web'||!report.scope.whole)
    throw Error('Expected a complete OverTruss Web audit');
for(const rule of rules){
    const code='css.design.'+rule;
    const outcome=report.outcomes.find(row=>row.truss_code===code);
    console.log(code,outcome?.status||'missing');
    if(outcome?.status!=='pass'||outcome.existing_count!==0){
        console.error(outcome?.sites||'Incomplete result');
        process.exitCode=1;
    }
}
