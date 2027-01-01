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

// Use the recovered source binding, never a block-name substring. Test each
// registered variant because multiple saved ages can have distinct runtime IDs.
export function cropCycles(groups,registry,mods,crops=new Map()){
    const cases=new Map();
    for(const mod of mods){
        for(const {id,source} of groups.get(mod)||[]){
            if(!crops.has(id)||cases.has(id))continue;
            const produce=crops.get(id);
            if(!/^forge_unification:[a-z0-9_]+$/.test(id)||!/^produce_[a-z0-9_]+$/.test(produce))
                throw Error('Invalid crop binding.');
            const item='forge_unification:'+produce;
            if(!Object.hasOwn(registry.items,item)||![0,6,7].every(age=>
                registry.blocks[id]?.states.some(state=>String(state.age)===String(age))))
                throw Error('Incomplete crop registration for '+source);
            const state=age=>'6 90 6 '+id+'[age='+age+']';
            const click=[6,90,6];
            const one='if data entity ForgeDoorProbe Inventory[{id:"'+item+'",Count:1b}]';
            const empty='unless data entity ForgeDoorProbe Inventory[]';
            cases.set(id,{id,source,mod,probe:'crop-harvest',steps:[
                {name:'immature',stimulus:['clear ForgeDoorProbe','setblock 6 89 6 minecraft:farmland[moisture=7]',
                    'setblock '+state(6)],expected:[state(6)],inventory:empty},
                {name:'no-early-yield',click,expected:[state(6)],inventory:empty},
                {name:'mature',stimulus:['setblock '+state(7)],expected:[state(7)]},
                {name:'harvest',click,expected:[state(0)],inventory:one},
                {name:'no-repeat-yield',click,expected:[state(0)],inventory:one}
            ]});
        }
    }
    return [...cases.values()];
}

export function behaviorCases(groups,registry,mods,{player,crops}){
    const doors=doorCycles(groups,registry,mods,{player});
    return player?doors.concat(cropCycles(groups,registry,mods,crops)):doors;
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
        for(const {name,stimulus,expected,click,inventory} of steps){
            if(cancelled())return;
            if(click)await clickBlock(...click);
            else await batch(stimulus);
            const checks=expected.map(t=>'execute if block '+t);
            if(inventory)checks.push('execute '+inventory);
            const replies=await batch(checks);
            const failures=expected.filter((_,i)=>!/^Test passed\b/.test(replies[i]?.response??''));
            if(inventory&&!/^Test passed\b/.test(replies.at(-1)?.response??''))failures.push(inventory);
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
