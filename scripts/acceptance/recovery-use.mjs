// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {withPlayer} from './player.mjs';

const ID=/^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const KEY=/^[a-z0-9_]+$/;
const VALUE=/^[a-z0-9_.-]+$/;

function selectedState(entry){
    const expected=entry.expected??entry;
    if(entry.item!==undefined&&(typeof entry.item!=='string'||!ID.test(entry.item)))throw Error('Invalid recovery item identity.');
    if(typeof expected.id!=='string'||!ID.test(expected.id))throw Error('Invalid recovery block identity.');
    const properties=expected.properties??entry.properties??{};
    if(!properties||Array.isArray(properties)||typeof properties!=='object'||
        Object.entries(properties).some(([key,value])=>!KEY.test(key)||typeof value!=='string'||!VALUE.test(value)))
        throw Error('Invalid recovery block properties.');
    const suffix=Object.keys(properties).sort().map(key=>`${key}=${properties[key]}`).join(',');
    return expected.id+(suffix?'['+suffix+']':'');
}


// Entries are block identities selected by the private acceptance planner. Each
// is placed through the joined player client, checked by the server, then
// removed and checked as air before the next item is equipped.
export async function runRecoveryUse(entries,{port,run,name='RecoveryUse',report=()=>{},cancelled=()=>false,
    withPlayerSession=withPlayer}={}){
    if(!Array.isArray(entries)||!entries.length)throw Error('No recovery-use entries selected.');
    if(typeof run!=='function')throw Error('Recovery-use requires the disposable server RCON runner.');
    const cases=entries.map(entry=>({entry,state:selectedState(entry)}));
    const results=[];
    return withPlayerSession({port,run},name,async({commands,expect,click,dig,move})=>{
        await commands('gamemode creative @p');
        await move(6.5,90,8.8,180,26);
        for(let index=0;index<cases.length;index++){
            if(cancelled())break;
            const {entry,state}=cases[index];
            const x=6, z=6, y=90;
            const support=`${x} ${y-1} ${z}`, target=`${x} ${y} ${z}`;
            const mod=entry.source?.split(':',1)[0]||entry.id.split(':',1)[0];
            const result={id:entry.id,source:entry.source||entry.id,mod,placed:false,broken:false};
            try{
                const prepared=await commands(
                    `setblock ${target} minecraft:air`,
                    `setblock ${support} minecraft:stone`,
                    `item replace entity @p weapon.mainhand with ${entry.item||state.split('[')[0]} 1`
                );
                if(prepared.length!==3)throw Error('Incomplete recovery-use setup response.');
                await click(x,y-1,z);
                await expect(`execute if block ${target} ${state}`);
                result.placed=true;
                if(typeof dig!=='function')throw Error('Player session does not expose block digging.');
                await dig(x,y,z,{face:3});
                await expect(`execute if block ${target} minecraft:air`);
                result.broken=true;
                result.breakMethod='player-dig';
                result.state='passed';
            }catch(error){
                result.state='failed';
                result.error=error.message;
            }
            results.push(result);
            report(result);
        }
        const passed=results.filter(x=>x.state==='passed').length;
        return {passed,failed:results.length-passed,total:cases.length,results};
    });
}
