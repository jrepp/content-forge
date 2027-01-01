// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

const NS='forge_smeltery:';
const origin=[64,89,0];
const at=(x,y,z)=>`${origin[0]+x} ${origin[1]+y} ${origin[2]+z}`;

/**
 * Stage and verify a visible foundry in the reserved acceptance cuboid.
 * The current runner contract is RCON-only and the disposable world has no
 * player. ForgeSmeltery's cook/pour paths are Player.use interactions, so this
 * probe covers the live multiblock, block entity registration, and NBT state
 * round-trip without claiming to exercise those player-only interactions.
 */
export async function smeltery(run){
    const command=async text=>{
        const rows=await run([text]);
        const row=rows?.[0];
        if(!row)throw Error(`Smeltery probe received no RCON response for: ${text}`);
        if(/Unknown (?:block|item|command)|Error:|commands? failed/i.test(row.response||''))
            throw Error(`Smeltery probe command failed: ${text} — ${row.response}`);
        return row;
    };
    await run(['forceload add 64 0','place template forge_smeltery:foundry_kiln 64 89 0']);
    const checks=[
        `execute if block ${at(5,1,4)} ${NS}smeltery_controller[facing=north]`,
        `execute if block ${at(4,1,3)} ${NS}casting_table`,
        `execute if block ${at(6,1,3)} ${NS}casting_basin`,
    ];
    // Mirror Foundry.formed(): a complete 5×5 base, front fuel tanks/drains,
    // solid perimeter walls and a hollow 3×3 interior at two upper levels.
    for(let depth=0;depth<5;depth++)for(let x=-2;x<=2;x++){
        const bx=5+x,bz=4+depth;
        checks.push(`execute if block ${at(bx,0,bz)} ${NS}seared_bricks`);
        for(let y=0;y<3;y++){
            if(depth===0&&y===0&&x===0)continue; // controller occupies this cell
            let expected;
            if(depth===0&&Math.abs(x)===1&&y===0)expected=`${NS}seared_fuel_tank`;
            else if(depth===0&&Math.abs(x)===1&&y===1)expected=`${NS}seared_drain[facing=north]`;
            else if(depth===0||depth===4||Math.abs(x)===2)expected=`${NS}seared_bricks`;
            else expected='minecraft:air';
            checks.push(`execute if block ${at(bx,y+1,bz)} ${expected}`);
        }
    }
    const deadline=Date.now()+3000;
    let ready=false;
    while(Date.now()<deadline){
        let valid=true;
        for(let i=0;i<checks.length;i+=16){
            const batch=checks.slice(i,i+16),results=await run(batch);
            if(results?.length!==batch.length||results.some(result=>!String(result?.response).includes('Test passed'))){valid=false;break;}
        }
        if(valid){ready=true;break;}
        await sleep(50);
    }
    if(!ready)throw Error('Staged foundry failed a bounded multiblock block check.');

    // Force serialized block entity fields through the same save/load path used
    // by the game, then confirm each registered entity retained its payload.
    const tank=at(4,1,4),controller=at(5,1,4);
    await command(`data merge block ${tank} {Lava:1000}`);
    await command(`data merge block ${controller} {Metal:"iron",Molten:288}`);
    for(const [text,label] of [
        [`execute if block ${tank} ${NS}seared_fuel_tank{Lava:1000}`,'fuel tank Lava:1000'],
        [`execute if block ${controller} ${NS}smeltery_controller{Metal:"iron",Molten:288}`,'controller iron/288 mB'],
    ]){
        const result=await run([text]);
        if(!String(result?.[0]?.response).includes('Test passed'))throw Error(`Smeltery ${label} round-trip failed — ${result?.[0]?.response}`);
    }
}
