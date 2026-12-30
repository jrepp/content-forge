// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repoRoot} from './config.mjs';
import {compileWorkspaceDesignSystem} from './workspace/design-system.mjs';
import {syncDesign,checkCompiledControls} from './design-sync.mjs';

syncDesign();

function audit(path,name){
    let raw;
    try{
        raw=execFileSync('overtruss-web',['audit','--json',path],{cwd:repoRoot,encoding:'utf8'});
    }catch(error){
        if(!error.stdout)throw error;
        process.exitCode=1;
        raw=error.stdout;
    }
    const result=JSON.parse(raw);
    writeFileSync(join(dir,name),JSON.stringify(result,null,2)+'\n');
    return result;
}

const rules=['type-scale','type-weight-set','tokens-defined','spacing-scale','color-palette','border-radius','grid-ratio'];

function verifyAudit(report,label){
    if(report.schema!=='truss-result/v1'||report.producer.tool!=='overtruss-web'||!report.scope.whole)
        throw Error(`Expected a complete OverTruss Web audit (${label})`);
    for(const rule of rules){
        const code='css.design.'+rule;
        const outcome=report.outcomes.find(row=>row.truss_code===code);
        console.log(`${label} ${code}`,outcome?.status||'missing');
        if(outcome?.status!=='pass'||outcome.existing_count!==0){
            console.error(outcome?.detail||outcome?.sites||'Incomplete result');
            process.exitCode=1;
        }
    }
}

const dir=join(repoRoot,'.overtruss');
mkdirSync(dir,{recursive:true});
verifyAudit(audit('.','audit.json'),'source');

// Also compile the workspace Tailwind v4 design system against all HTML/JS
// candidates and audit the emitted CSS utilities with OverTruss Web.
const compiledCss=await compileWorkspaceDesignSystem();
checkCompiledControls(compiledCss);
console.log('Shared form controls and domain symbols pass');
writeFileSync(join(dir,'workspace-design-system.css'),compiledCss);
const stage=mkdtempSync(join(tmpdir(),'forge-overtruss-tw-'));
try{
    writeFileSync(join(stage,'overtruss-web.json'),readFileSync(join(repoRoot,'overtruss-web.json')));
    writeFileSync(join(stage,'workspace-design-system.css'),compiledCss);
    verifyAudit(audit(stage,'tailwind-audit.json'),'tailwind');
}finally{
    rmSync(stage,{recursive:true,force:true});
}
