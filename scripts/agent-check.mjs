// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readdirSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadConfig,repoRoot} from './config.mjs';

export function inputs(root,out=join(root,'out')){
    const missing=[];
    const file=(name,path=join(root,name))=>{
        const stat=statSync(path,{throwIfNoEntry:false});
        return stat?.isFile()&&stat.size>0;
    };
    for(const name of ['.producers.json','provenance.json','pack.mcmeta','assets/minecraft/lang/en_us.json'])
        if(!file(name,join(out,name)))missing.push('out/'+name);
    for(const name of ['work/queue.json','work/mega-wave-20261226/shard-1-workstations.json','db/asset-index.db',
        ...['assembled','assembled-bliss','cutaway','cutaway-bliss'].map(id=>'work/corners/corner-foundry-smeltery/'+id+'.png')])
        if(!file(name))missing.push(name);
    if(!file('work/reviews/asset-corners-001.html')&&!file('work/reviews/corner-foundry-smeltery.html'))
        missing.push('work/reviews/asset-corners-001.html');
    const sheets='.forge-workspace/character-sheets';
    if(!statSync(join(root,sheets),{throwIfNoEntry:false})?.isDirectory()||!readdirSync(join(root,sheets)).length)missing.push(sheets);
    return {missing,generated:existsSync(join(out,'.producers.json')),catalog:!!file('.forge-workspace/catalog.sqlite')};
}

export function summarize(result){
    const counts={};
    for(const [,key,n] of (result.stdout||'').matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\r?$/gm))counts[key]=Number(n);
    const passed=result.status===0&&counts.tests>0&&counts.tests===counts.pass&&counts.fail===0&&counts.cancelled===0&&counts.skipped===0&&counts.todo===0;
    return {counts,passed};
}

export function runCheck(mode='plan',extra=[]){
    if(extra.length||!['plan','lab','e2','full'].includes(mode))throw Error('Use plan, lab, e2 or full.');
    const state=inputs(repoRoot,loadConfig().outDir);
    const files=readdirSync(join(repoRoot,'tests')).filter(f=>f.endsWith('.test.mjs')).sort();
    const lab=files.filter(f=>/^(acceptance-|mod-lab\.)/.test(f));
    const e2=files.filter(f=>lab.includes(f)||f.startsWith('e2-'));
    const suites={lab,e2,full:files};
    const report={schema:1,mode,inputs:state,suites:Object.fromEntries(Object.entries(suites).map(([k,v])=>[k,v.length]))};
    if(mode==='plan')return report;
    if(mode==='full'&&state.missing.length){
        process.exitCode=2;
        return {...report,phase:'blocked',reason:'Full suite requires generated inputs. Use a prepared checkout or run the focused lab or e2 suite.'};
    }
    if(!suites[mode].length)throw Error('No matching tests.');
    const args=suites[mode].map(f=>'tests/'+f);
    const result=spawnSync(process.execPath,['--test','--test-reporter=tap',...args],{cwd:repoRoot,encoding:'utf8',maxBuffer:32*1024*1024});
    const summary=summarize(result);
    if(!summary.passed){
        process.exitCode=1;
        // Keep local diagnostic output separate from the shareable JSON.
        console.error(result.error||result.stderr||'');
        console.error(result.stdout||'');
    }
    return {...report,...summary,phase:summary.passed?'passed':'incomplete'};
}
function main(){
    const [mode='plan',...extra]=process.argv.slice(2);
    return runCheck(mode,extra);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(main()));
