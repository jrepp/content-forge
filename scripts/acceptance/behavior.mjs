// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

// Only trusted code defines stimuli. The lab supplies its disposable server's runner.
export function doorCycles(groups,registry,mods,{player=false}={}){
    const cases=new Map();
    for(const mod of mods){
        if(!groups.has(mod))throw Error('Unknown behavior namespace.');
        for(const {id,source} of groups.get(mod)){
            const block=registry.blocks[id];
            if(!['door','sliding','hatch'].includes(block?.geometry)||cases.has(id))continue;
            if(!/^[a-z0-9_-]+:[a-z0-9_./-]+$/.test(id))throw Error('Invalid behavior block.');
            const hatch=block.geometry==='hatch';
            const halves=hatch?['bottom']:['lower','upper'];
            const shape=hatch?'waterlogged=false':'hinge=left';
            const targets=(on,powered=on)=>halves.map((half,i)=>
                `6 ${90+i} 6 ${id}[half=${half},facing=north,${shape},open=${on},powered=${powered}]`);
            const stage=(name,on,stimulus)=>({name,stimulus,expected:targets(on)});
            cases.set(id,{id,source,mod,probe:player?'player-cycle':'redstone-cycle',steps:[
                stage('closed',false,['fill 5 90 5 7 91 7 minecraft:air',...targets(false).map(t=>'setblock '+t)]),
                ...(player?[
                    {name:'opened-by-player',click:[6,90,6],expected:targets(true,false)},
                    {name:'closed-by-player',click:[6,hatch?90:91,6],expected:targets(false)}
                ]:[
                    stage('powered',true,['setblock 7 90 6 minecraft:redstone_block']),
                    stage('released',false,['setblock 7 90 6 minecraft:air'])
                ])
            ]});
        }
    }
    return [...cases.values()];
}

export async function runBehavior(cases,run,report,cancelled=()=>false,clickBlock){
    if(!cases.length)throw Error('No supported behavior cases for this selection.');
    let passed=0;
    const batch=async commands=>{
        const rows=await run(commands);
        if(!Array.isArray(rows)||rows.length!==commands.length)throw Error('Incomplete behavior response.');
        return rows;
    };
    for(const {id,source,mod,probe,steps} of cases){
        if(cancelled())return;
        let success=true;
        for(const {name,stimulus,expected,click} of steps){
            if(cancelled())return;
            if(click)await clickBlock(...click);
            else await batch(stimulus);
            const replies=await batch(expected.map(t=>'execute if block '+t));
            const failures=expected.filter((_,i)=>!/^Test passed\b/.test(replies[i]?.response??''));
            if(failures.length){
                report({mod,id,source,probe,failedStep:name,expected:failures});
                success=false;
                break;
            }
        }
        if(success){
            passed++;
            report({mod,id,source,probe,passedSteps:steps.length});
        }
    }
    return {passed,failed:cases.length-passed,total:cases.length};
}
