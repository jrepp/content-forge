// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as sleep} from 'node:timers/promises';

// Disposable loaded chunk, above the processing and travel fixtures.
export async function fluidCheck(boot,run,waitFor){
    const ns='forge_machinery:';
    const liquid=ns+'liquid_tank',gas=ns+'gas_tank';
    const pipe=ns+'mechanical_pipe',tube=ns+'pressurized_tube';
    const water='8 270 11',hydrogen='6 270 8',oxygen='10 270 8',power='8 269 8';
    const content=(kind,amount)=>'{Medium:"'+kind+'",Volume:'+amount+'}';
    const check=(pos,id,kind,amount)=>'execute if block '+pos+' '+id+content(kind,amount);
    const charge=n=>'execute if block '+power+' '+ns+'flux_cell{Charge:'+n+'}';
    const blocked=[check(water,liquid,'water',1000),check(hydrogen,gas,'',0),
        check(oxygen,gas,'oxygen',16000),charge(20)];
    const lava='2 270 2',wrong='5 270 2';
    if(!boot){
        await run('setblock '+power+' '+ns+'flux_cell{Charge:20}',
            'setblock 8 270 8 '+ns+'electrolytic_separator[facing=north]',
            'fill 8 270 9 8 270 10 '+pipe,'setblock 7 270 8 '+tube,'setblock 9 270 8 '+tube,
            'setblock '+hydrogen+' '+gas,'setblock '+oxygen+' '+gas+content('oxygen',16000),
            'setblock '+water+' '+liquid+content('water',1000),'setblock 8 270 12 redstone_block',
            'setblock '+lava+' '+liquid+content('lava',1000),'fill 3 270 2 4 270 3 '+pipe,
            'setblock '+wrong+' '+liquid+content('water',1000),'setblock 1 270 2 redstone_block',
            'setblock 4 270 4 '+gas);
        await sleep(1200);
        await run(...blocked,check(lava,liquid,'lava',1000),check(wrong,liquid,'water',1000),check('4 270 4',gas,'',0));
        return;
    }
    await run(...blocked,check(lava,liquid,'lava',1000),check(wrong,liquid,'water',1000),
        'setblock 5 270 3 '+liquid,
        'setblock 11 270 8 '+tube,'setblock 12 270 8 '+gas,'setblock 10 271 8 redstone_block');
    await waitFor(check('12 270 8',gas,'oxygen',16000));
    await run(check(oxygen,gas,'',0),charge(20),check(water,liquid,'water',1000),
        check(lava,liquid,'',0),check('5 270 3',liquid,'lava',1000),check(wrong,liquid,'water',1000),
        check('4 270 4',gas,'',0),'setblock 10 271 8 air');
    await waitFor(check(water,liquid,'',0));
    await run(check(hydrogen,gas,'hydrogen',2000),check(oxygen,gas,'oxygen',1000),
        check('12 270 8',gas,'oxygen',16000),charge(10));
    // The generator must not debit either tank without oxygen and free charge capacity.
    const fuel='3 275 6',air='7 275 6',cell='5 274 6';
    const state=n=>'execute if block '+cell+' '+ns+'flux_cell{Charge:'+n+'}';
    await run('setblock '+cell+' '+ns+'flux_cell{Charge:319}',
        'setblock 5 275 6 '+ns+'hydrogen_generator','setblock 4 275 6 '+tube,'setblock 6 275 6 '+tube,
        'setblock '+fuel+' '+gas+content('hydrogen',800),'setblock 2 275 6 redstone_block');
    await sleep(1100);
    await run(state(319),check(fuel,gas,'hydrogen',800),'setblock '+air+' '+gas+content('oxygen',400));
    await waitFor(state(320));
    await sleep(1100);
    await run(state(320),check(fuel,gas,'hydrogen',400),check(air,gas,'oxygen',200));
    // Ask Minecraft to evaluate the actual harvest tables, including the block entity payload.
    await run('setblock 14 270 14 barrel',
        'loot insert 14 270 14 mine '+hydrogen+' minecraft:iron_pickaxe',
        'loot insert 14 270 14 mine 5 270 3 minecraft:iron_pickaxe',
        'execute if block 14 270 14 minecraft:barrel{Items:[{id:"'+gas+'",tag:{BlockEntityTag:'+
            content('hydrogen',2000)+'}},{id:"'+liquid+'",tag:{BlockEntityTag:'+content('lava',1000)+'}}]}');
}

// Real use-on-block packets from the disposable survival player.
export async function vesselCheck(run,name,click,sneak){
    const set=item=>'item replace entity '+name+' hotbar.0 with '+item;
    const holds=item=>'execute if entity @a[name='+name+',nbt={Inventory:[{Slot:0b,id:"minecraft:'+item+'"}]}]';
    const tank='forge_machinery:liquid_tank';
    const volume=(x,z,id,n)=>'execute if block '+x+' 261 '+z+' '+tank+'{Medium:"'+id+'",Volume:'+n+'}';
    await run('setblock 3 261 5 '+tank,'setblock 5 261 5 forge_machinery:alloy_smelter[facing=south]',
        'setblock 5 261 6 forge_machinery:mechanical_pipe','setblock 5 261 7 '+tank,
        'setblock 6 261 5 forge_machinery:flux_cell{Charge:2}');
    for(const kind of ['water','lava']){
        await run(set(kind+'_bucket'));
        await click(3,5);
        await run(holds('bucket'),volume(3,5,kind,1000));
        await click(3,5);
        await run(holds(kind+'_bucket'),volume(3,5,'',0));
    }
    for(const metal of ['iron','copper']){
        await run(set(metal+'_ingot'));
        await click(5,5);
        await run(volume(5,7,'molten_'+metal,144),
            'execute unless entity @a[name='+name+',nbt={Inventory:[{Slot:0b}]}]');
        if(metal==='iron'){
            await run(set('copper_ingot'));
            await click(5,5);
            await run(holds('copper_ingot'),volume(5,7,'molten_iron',144),
                'execute if block 6 261 5 forge_machinery:flux_cell{Charge:1}',set('air'));
        }
        sneak(true);
        await click(5,7);
        sneak(false);
        await run(holds(metal+'_ingot'),volume(5,7,'',0));
    }
    await run('execute if block 6 261 5 forge_machinery:flux_cell{Charge:0}');
}
