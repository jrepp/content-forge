// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import {decodePNG} from '../producers/raster/png.mjs';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {scaffoldForgeModPacks} from '../scripts/forge-mod-scaffold.mjs';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {auditItems} from '../scripts/e2-item-audit.mjs';
import {machineBench} from '../scripts/e2-machine-check.mjs';
import {loadConfig} from '../scripts/config.mjs';
import {resolveStackReadiness} from '../scripts/packs.mjs';
import {selectContentPack} from '../scripts/content-packs.mjs';
import {validatePackBlocks} from '../scripts/validate-pack-blocks.mjs';

const config=loadConfig();
const mods=resolveStackReadiness(config,'enigmatica_2_179').packs.filter(p=>p.id.startsWith('forge_'))
    .map(p=>selectContentPack(config,p.id)).filter(p=>p.registers);
const read=file=>JSON.parse(readFileSync(file,'utf8'));

test('E2 tech modules have consistent block and item assets',()=>{
    // It adds no blocks or items, so the asset and pairing checks skip it.
    assert.equal(selectContentPack(config,'forge_quests').registers,false);
    assert.equal(mods.length,8);
    for(const pack of mods){
        const result=validatePackBlocks(pack);
        assert.ok(result.ok,result.errors.join('\n'));
    }
});

test('E2 tech recipes reach every craftable output and its world-produced blocks',()=>{
    const {required,unreachable,items}=auditItems(mods);
    assert.ok(required.length>=194);
    const sprout=items.find(row=>row.id==='forge_utilities:sprout');
    assert.equal(sprout.recipe,false);
    assert.equal(sprout.createdBy,'forge_utilities:sprout_seed');
    assert.equal(sprout.reachable,true);
    assert.deepEqual(unreachable,[]);
    const starter=items.find(row=>row.id==='forge_utilities:fire_starter');
    assert.equal(starter.recipe,true);
    for(const id of ['forge_utilities:fire_dark','forge_utilities:fire_frost']){
        const fire=items.find(row=>row.id===id);
        assert.equal(fire.recipe,false);
        assert.equal(fire.createdBy,starter.id);
        assert.equal(fire.reachable,true);
        assert.deepEqual(fire.gaps,[]);
    }
});

test('liquid and gas blocks have separate recipes and preserve tank contents on harvest',()=>{
    const root=mods.find(m=>m.id==='forge_machinery').resources;
    const data=join(root,'data/forge_machinery');
    const blocks=read(join(root,'forge_machinery-registry.json')).blocks;
    for(const id of ['liquid_tank','gas_tank','mechanical_pipe','pressurized_tube','hydrogen_generator']){
        assert.ok(blocks.some(b=>b.id===id));
        const recipe=read(join(data,'recipes',id+'.json'));
        assert.equal(recipe.result.item,'forge_machinery:'+id);
        const drop=read(join(data,'loot_tables/blocks',id+'.json')).pools[0].entries[0];
        assert.equal(drop.name,recipe.result.item);
        if(id.endsWith('_tank')){
            const [copy]=drop.functions;
            assert.equal(copy.function,'minecraft:copy_nbt');
            assert.deepEqual(copy.ops.map(op=>op.target),['BlockEntityTag.Medium','BlockEntityTag.Volume']);
        }
    }
});

test('foundry drops keep lava and the controller melt separate',()=>{
    const root=mods.find(m=>m.id==='forge_smeltery').resources;
    for(const [block,keys] of [['smeltery_controller',['Metal','Molten']],['seared_fuel_tank',['Lava']]]){
        const drop=read(join(root,'data/forge_smeltery/loot_tables/blocks',block+'.json')).pools[0].entries[0];
        assert.equal(drop.name,'forge_smeltery:'+block);
        const [copy]=drop.functions;
        assert.equal(copy.function,'minecraft:copy_nbt');
        assert.equal(copy.source,'block_entity');
        assert.deepEqual(copy.ops,keys.map(source=>({source,target:'BlockEntityTag.'+source,op:'replace'})));
    }
});

test('travel equipment has its own registry entries, recipes and cutout sprites',()=>{
    const root=mods.find(m=>m.id==='forge_utilities').resources;
    const assets=join(root,'assets','forge_utilities');
    const spec=read(join(root,'forge_utilities-registry.json'));
    const lang=read(join(assets,'lang/en_us.json'));
    for(const item of ['jetpack','teleportation_wand']){
        assert.ok(spec.items.includes(item));
        assert.ok(lang['item.forge_utilities.'+item]);
        const recipe=read(join(root,'data/forge_utilities/recipes',item+'.json'));
        assert.deepEqual(recipe.result,{item:'forge_utilities:'+item,count:1});
        assert.equal(read(join(assets,'models/item',item+'.json')).textures.layer0,'forge_utilities:item/'+item);
        const {width,height,data}=decodePNG(readFileSync(join(assets,'textures/item',item+'.png')));
        assert.deepEqual([width,height],[16,16]);
        assert.deepEqual(new Set(data.filter((_,i)=>i%4===3)),new Set([0,255]));
    }
});

test('refreshing the registry preserves custom Java, build dependencies and port entrypoints',t=>{
    const repoRoot=mkdtempSync(join(tmpdir(),'e2-scaffold-'));
    t.after(()=>rmSync(repoRoot,{recursive:true,force:true}));
    const dir=join(repoRoot,'packs/forge-probe');
    for(const sub of ['res','source','requests'])mkdirSync(join(dir,sub),{recursive:true});
    writeFileSync(join(dir,'content-pack.json'),JSON.stringify({
        schema:1,id:'forge_probe',kind:'mod',name:'Probe',namespaces:['forge_probe'],
        resources:'res',sources:'source',requests:'requests'
    }));
    scaffoldForgeModPacks({repoRoot});
    const manifest=join(dir,'res/fabric.mod.json');
    const meta=read(manifest);
    meta.entrypoints['content-forge:neoports']=['probe.Adapter'];
    meta.depends.forge_unification='*';
    writeFileSync(manifest,JSON.stringify(meta));
    const files=['src/main/java/forge/probe/ForgeProbeMod.java','build.gradle.kts','settings.gradle.kts','gradle.properties'];
    for(const file of files)writeFileSync(join(dir,file),'custom');
    scaffoldForgeModPacks({repoRoot});
    for(const file of files)assert.equal(readFileSync(join(dir,file),'utf8'),'custom');
    assert.deepEqual(read(manifest),meta);
});

test('machine bench releases its own chunks on failure and preserves preexisting force loads',async()=>{
    const sent=[];
    async function commands(list){
        sent.push(...list);
        return list.map(cmd=>({response:cmd==='forceload query 46 69'?'Chunk is marked for force loading':
            cmd.startsWith('forceload add')?'Marked chunk':'Test failed'}));
    }
    await assert.rejects(machineBench(commands,true),/clear sky/);
    assert.deepEqual(sent.filter(cmd=>cmd.startsWith('forceload remove')),['forceload remove 48 69']);
    assert.ok(!sent.some(cmd=>cmd.startsWith('fill ')||cmd.startsWith('setblock ')));
});

test('Cyclic fire models bind both vanilla and managed template texture names',()=>{
    const root=mods.find(m=>m.id==='forge_utilities').resources;
    for(const type of ['dark','frost'])for(const part of ['floor','side','side_alt','up','up_alt'])for(const layer of [0,1]){
        const name='fire_'+type+'_'+part+layer;
        const model=read(join(root,'assets/forge_utilities/models/block',name+'.json'));
        assert.equal(model.parent,'minecraft:block/template_fire_'+part);
        assert.match(model.textures.fire,/^forge_utilities:block\//);
        assert.equal(model.textures.texture,model.textures.fire);
    }
});

test('isolated rehearsal ports reserve the next port for RCON', async () => {
    const {rehearsalPort} = await import('../scripts/e2-rehearsal.mjs');
    assert.equal(rehearsalPort(), 25685);
    assert.equal(rehearsalPort('25735'), 25735);
    assert.equal(rehearsalPort('65534'), 65534);
    for (const input of ['1023','65535','-1','1e4','', '0.0.0.0:25685']) {
        assert.throws(() => rehearsalPort(input), /E2_REHEARSAL_PORT/);
    }
});

test('quest history relinks the offline player only in the disposable copy', async t => {
    const {stageQuestHistory} = await import('../scripts/e2-rehearsal.mjs');
    const world = mkdtempSync(join(tmpdir(),'quest-recovery-'));
    t.after(() => rmSync(world,{recursive:true,force:true}));
    const archive = join(world,'recovery/betterquesting');
    const link = {original:'aaaaaaaa-1111-2222-3333-444444444444',offline:'bbbbbbbb-1111-2222-3333-444444444444'};
    mkdirSync(archive,{recursive:true});
    mkdirSync(join(world,'playerdata'));
    for (const id of Object.values(link)) writeFileSync(join(world,'playerdata',id+'.dat'),'');
    const progress = join(archive,'QuestProgress.json');
    writeFileSync(join(archive,'QuestDatabase.json'),'{}');
    writeFileSync(progress,JSON.stringify({player:link.offline}));
    assert.throws(()=>stageQuestHistory(world,link),/already has/);
    writeFileSync(progress,JSON.stringify({player:link.original,claimed:true}));
    stageQuestHistory(world,link);
    assert.deepEqual(read(join(world,'betterquesting/QuestProgress.json')),{player:link.offline,claimed:true});
    assert.equal(read(progress).player,link.original);
    assert.throws(()=>stageQuestHistory(world,link),/EEXIST/);
});

import {checkLiveMachines} from '../scripts/e2-live-machines.mjs';

test('live inventory checks upgrade legacy slots and preserve existing chunk tickets', async () => {
    const row = ['.',-1,64,7,'forge_utilities:machine',[[1,'minecraft:log',3,2]]];
    const sent = [];
    const result = await checkLiveMachines([row, ['.',0,64,7,row[4],[]]], async batch => batch.map(cmd => {
        sent.push(cmd);
        return {response: cmd.includes('add -16') ? 'Marked chunk [-1, 0]' :
            cmd.includes('add 0') ? 'No chunks were marked for force loading' :
            cmd.includes('query') ? 'Chunk [0, 0] in minecraft:overworld is marked for force loading' :
            cmd.includes('remove') ? 'Unmarked chunk [-1, 0]' : 'Test passed'};
    }));
    assert.deepEqual(result,{machines:2,slots:1,mismatches:0});
    assert.ok(sent.some(s=>s.includes('Slot:1b,id:"minecraft:birch_log",Count:3b')));
    assert.deepEqual(sent.filter(s=>s.includes('remove')),['execute in minecraft:overworld run forceload remove -16 0']);
});

test('live machine checks reject malformed plans and clean up partial loads', async () => {
    const row = ['.',0,64,7,'forge_utilities:machine',[]];
    const sent = [];
    const commands = async ([cmd]) => {
        sent.push(cmd);
        if(cmd.includes('add 16')) throw Error('disconnected');
        return [{response:cmd.includes('remove')?'Unmarked chunk':'Marked chunk'}];
    };
    await assert.rejects(checkLiveMachines([row,['invalid',...row.slice(1)]],commands),/Invalid machine/);
    assert.equal(sent.length,0);
    await assert.rejects(checkLiveMachines([row,['.',16,...row.slice(2)]],commands),/disconnected/);
    assert.ok(sent.at(-1).endsWith('remove 0 0'));
});
