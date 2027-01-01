// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';

// A black box keeps skylight at zero so vanilla's combined-light predicate
// measures only emitted light. The datapack lives inside the disposable world.
export function installLightPredicates(world){
    const pack=join(world,'datapacks','forge_lab_light');
    const dir=join(pack,'data','forge_lab','predicates');
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(pack,'pack.mcmeta'),JSON.stringify({pack:{pack_format:26,description:'Disposable block light checks'}}));
    for(let light=0;light<=15;light++){
        const predicate={condition:'minecraft:location_check',predicate:{light:{light}}};
        writeFileSync(join(dir,'light_'+light+'.json'),JSON.stringify(predicate));
    }
}

export async function measureLight(entries,registry,run,report,cancelled=()=>false){
    if(!entries.length)throw Error('Choose one or more emitting blocks.');
    const dark='setblock 7 94 7 minecraft:air';
    const expect=async level=>{
        const tests=[level,Math.max(0,level-1),Math.max(0,level-2)].map((n,i)=>
            'execute positioned '+(7+i)+'.5 94.5 7.5 if predicate forge_lab:light_'+n);
        for(let retry=0;retry<12;retry++){
            await sleep(100);
            const rows=await run(tests);
            if(rows.length===3&&rows.every(row=>row.response.includes('Test passed')))return true;
        }
        return false;
    };
    // Floor-mounted panels detach in midair. Support the origin without
    // obstructing the three horizontal samples or introducing skylight.
    await run(['fill 2 90 2 12 99 12 minecraft:stone hollow','setblock 7 93 7 minecraft:stone',dark]);
    if(!await expect(0))throw Error('Lab chamber is not dark or the light predicates failed to load.');
    let passed=0;
    for(const {source,id} of entries){
        if(cancelled())break;
        const level=registry.blocks[id]?.luminance;
        if(!Number.isInteger(level)||level<1||level>15)throw Error('Expected a luminous block for '+source);
        await run(['setblock 7 94 7 '+id]);
        const [check]=await run(['execute if block 7 94 7 '+id]);
        const lit=check.response.includes('Test passed')&&await expect(level);
        await run([dark]);
        const cleared=await expect(0);
        const state=lit&&cleared?'passed':'failed';
        if(state==='passed')passed++;
        report({id,source,level,lit,cleared,state});
    }
    return {total:entries.length,passed,failed:entries.length-passed};
}
