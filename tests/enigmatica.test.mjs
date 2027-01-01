// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {deflateRawSync} from 'node:zlib';
import {
    publishP0,
    queryEnigmaticaMods,
    getEnigmaticaModDetail,
    extractZipEntry,
    readEnigmaticaJarAsset
} from '../scripts/workspace/enigmatica.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

function buildMinimalZip(entries){
    const localParts=[],cdParts=[];
    let offset=0;
    for(const {name,bytes,deflate=false} of entries){
        const nameBuf=Buffer.from(name,'utf8');
        const method=deflate?8:0;
        const comp=deflate?deflateRawSync(bytes):bytes;
        const lfh=Buffer.alloc(30);
        lfh.writeUInt32LE(0x04034b50,0);
        lfh.writeUInt16LE(20,4);
        lfh.writeUInt16LE(method,8);
        lfh.writeUInt32LE(comp.length,18);
        lfh.writeUInt32LE(bytes.length,22);
        lfh.writeUInt16LE(nameBuf.length,26);
        localParts.push(lfh,nameBuf,comp);

        const cdfh=Buffer.alloc(46);
        cdfh.writeUInt32LE(0x02014b50,0);
        cdfh.writeUInt16LE(20,4);
        cdfh.writeUInt16LE(20,6);
        cdfh.writeUInt16LE(method,10);
        cdfh.writeUInt32LE(comp.length,20);
        cdfh.writeUInt32LE(bytes.length,24);
        cdfh.writeUInt16LE(nameBuf.length,28);
        cdfh.writeUInt32LE(offset,42);
        cdParts.push(cdfh,nameBuf);

        offset+=30+nameBuf.length+comp.length;
    }
    const cdBuf=Buffer.concat(cdParts);
    const eocd=Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50,0);
    eocd.writeUInt16LE(entries.length,8);
    eocd.writeUInt16LE(entries.length,10);
    eocd.writeUInt32LE(cdBuf.length,12);
    eocd.writeUInt32LE(offset,16);
    return Buffer.concat([...localParts,cdBuf,eocd]);
}

test('extractZipEntry, queryEnigmaticaMods, getEnigmaticaModDetail, and /api/enigmatica endpoints serve indexed mods and JAR assets',async t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-enigmatica-test-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    mkdirSync(join(root,'.forge-workspace'),{recursive:true});
    mkdirSync(join(root,'work/enigmatica2-1.79/mods'),{recursive:true});

    const pngBytes=Buffer.from('89504e470d0a1a0a0000000d49484452','hex');
    const jsonBytes=Buffer.from('{"forge_marker":1}','utf8');
    const jarBytes=buildMinimalZip([
        {name:'assets/mekanism/textures/blocks/osmium_block.png',bytes:pngBytes,deflate:true},
        {name:'assets/mekanism/blockstates/machine.json',bytes:jsonBytes,deflate:false}
    ]);
    const jarPath=join(root,'work/enigmatica2-1.79/mods/Mekanism-1.12.2.jar');
    writeFileSync(jarPath,jarBytes);

    assert.deepEqual(extractZipEntry(jarPath,'assets/mekanism/textures/blocks/osmium_block.png'),pngBytes);
    assert.deepEqual(extractZipEntry(jarPath,'assets/mekanism/blockstates/machine.json'),jsonBytes);

    const fixtureIndex={
        schema:1,
        generatedAt:'2026-12-25T14:00:00Z',
        pack:{id:'enigmatica_2_179',name:'Enigmatica 2',version:'1.79',minecraft:'1.12.2',loader:'forge-14.23.5.2854'},
        totals:{modsIndexed:2,textures:120,blocks:40,items:90,entities:2,fluids:6,recipes:50,objMeshes:4,b3dMeshes:0,coremods:0,accessTransformers:1,namespaces:2,totalJarBytes:1024},
        parityCounts:{'cached-1.20.4':1,unmapped:1},
        supportSystems:[
            {id:'forge-energy-fe',label:'Forge Energy (FE)',group:'capability',modCount:2,mods:['mekanism','cofhcore']},
            {id:'mekanism-gas-api',label:'Mekanism Gas & Chemical API',group:'capability',modCount:1,mods:['mekanism']}
        ],
        foundationLibraries:[
            {id:'cofhcore',name:'CoFH Core',version:'4.6.6',requiredByCount:1,optionalForCount:0,requiredBy:['mekanism'],archRole:'code-library-or-server-logic'}
        ],
        overrides:{
            configFileCount:10,scriptCount:2,oreDictTagCount:5,oreDictSample:['ingotOsmium'],fluidHookCount:1,fluidHookSample:['steam'],
            modtweakerHandlers:['mekanism'],
            questChapters:[{name:'Mekanism - Part 1',description:'Tech tier',icon:'mekanism:machineblock',questCount:48,primaryMods:['mekanism']}],
            scripts:[{file:'Mekanism.zs',lines:42,sizeBytes:900,itemRefs:12,modsTouched:['mekanism'],machineHandlers:['mekanism']}],
            schematics:[{name:'Reactor',group:'Mekanism',path:'Reactor.schematic',sizeBytes:512,width:5,height:5,length:5}],
            cofhOres:[],packResources:[]
        },
        mods:[
            {
                id:'mekanism',modIds:['mekanism'],name:'Mekanism',slug:'mekanism',version:'9.8.3',
                authors:['aidancbrady'],categories:['Technology'],origin:'curseforge',jarFile:'Mekanism-1.12.2.jar',
                sizeBytes:512,classCount:400,archRole:'content-mod',
                supportSystems:['forge-energy-fe','mekanism-gas-api'],namespaces:['mekanism'],
                dependencies:[{id:'cofhcore',kind:'required',range:'*',source:'jar',installed:true}],
                requiredBy:[],optionalFor:[],
                assets:{textures:120,blockstates:20,forgeBlockstates:14,blockModelsJson:30,itemModelsJson:50,objMeshes:4,b3dMeshes:0,recipes:50,shaders:0,soundEvents:12,soundsOgg:12},
                textureCategories:{blocks:60,items:40,entity:0,gui:20,models:0,particle:0,environment:0,other:0},
                sampleTextures:['assets/mekanism/textures/blocks/osmium_block.png'],
                meshFiles:['assets/mekanism/models/block/wind_generator.obj'],
                shaderFiles:[],
                objects:{blockCount:40,blockstateCount:20,forgeBlockstateCount:14,itemCount:90,itemModelCount:50,entityCount:2,fluidCount:6,recipeCount:50,advancementCount:0,lootTableCount:0,structureCount:0,enchantmentCount:0,effectCount:0,creativeTabCount:1,soundEventCount:12,langKeyCount:200,samples:{blocks:[{key:'osmium_block',name:'Osmium Block'}],items:[],entities:[],fluids:[],recipes:[],soundEvents:[]}},
                packIntegration:{craftTweakerScripts:['Mekanism.zs'],questItemRefs:48,questChapters:['Mekanism - Part 1']},
                replacement:{slot:'tech_processing_tiers',packages:['mekanism_1_20_4'],status:'cached-1.20.4'}
            },
            {
                id:'cofhcore',modIds:['cofhcore'],name:'CoFH Core',slug:'cofh-core',version:'4.6.6',
                authors:['TeamCoFH'],categories:['API and Library'],origin:'curseforge',jarFile:'CoFHCore.jar',
                sizeBytes:512,classCount:300,archRole:'code-library-or-server-logic',
                supportSystems:['forge-energy-fe'],namespaces:['cofh'],
                dependencies:[],requiredBy:['mekanism'],optionalFor:[],
                assets:{textures:0},textureCategories:{},sampleTextures:[],meshFiles:[],shaderFiles:[],
                objects:{blockCount:0,itemCount:0,samples:{}},
                packIntegration:{craftTweakerScripts:[],questItemRefs:0,questChapters:[]},
                replacement:{slot:null,packages:[],status:'unmapped'}
            }
        ]
    };
    writeFileSync(join(root,'.forge-workspace/enigmatica2-1.79-index.json'),JSON.stringify(fixtureIndex));

    const cfg={repoRoot:root};
    const filtered=queryEnigmaticaMods(cfg,{system:'mekanism-gas-api'});
    assert.equal(filtered.available,true);
    assert.equal(filtered.query.total,1);
    assert.equal(filtered.mods[0].id,'mekanism');

    const detail=getEnigmaticaModDetail(cfg,'mekanism');
    assert.equal(detail.supportSystemDetails.length,2);
    assert.equal(detail.objects.forgeBlockstateCount,14);

    const extracted=readEnigmaticaJarAsset(cfg,{jar:'Mekanism-1.12.2.jar',entry:'assets/mekanism/textures/blocks/osmium_block.png'});
    assert.equal(extracted.contentType,'image/png');
    assert.deepEqual(extracted.bytes,pngBytes);
    assert.throws(()=>readEnigmaticaJarAsset(cfg,{jar:'../secret.jar',entry:'assets/x.png'}),/Unknown Enigmatica 2 JAR/);
    assert.throws(()=>readEnigmaticaJarAsset(cfg,{jar:'Mekanism-1.12.2.jar',entry:'assets/../META-INF/MANIFEST.MF'}),/Invalid JAR asset entry path/);

    const store=new WorkspaceStore({repoRoot:root,path:':memory:'});
    const server=createWorkspaceServer(store,{authenticated:false});
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{server.close();await server.shutdown();store.close();});

    const origin=`http://127.0.0.1:${server.address().port}`;
    const apiList=await (await fetch(origin+'/api/enigmatica?q=osmium')).json();
    assert.equal(apiList.available,true);
    const apiAsset=await fetch(origin+'/api/enigmatica/asset?jar=Mekanism-1.12.2.jar&entry=assets%2Fmekanism%2Ftextures%2Fblocks%2Fosmium_block.png');
    assert.equal(apiAsset.status,200);
    assert.equal(apiAsset.headers.get('content-type'),'image/png');
    assert.deepEqual(Buffer.from(await apiAsset.arrayBuffer()),pngBytes);
});

const readJson=name=>JSON.parse(readFileSync(new URL('../scripts/workspace/'+name,import.meta.url),'utf8'));

test('E2 upstream records are complete and hold no private contacts',()=>{
    const upstreams=readJson('e2-upstreams.json');
    const relations=['original','other-version','api','parent','copy','ours'];
    assert.equal(Object.keys(upstreams).length,239);
    for(const [id,mod] of Object.entries(upstreams)){
        assert.ok(mod.name&&mod.authors.length&&mod.authors.every(a=>a.name),id);
        for(const {url} of [...mod.contacts,...mod.sources,...mod.authors.filter(a=>a.url)])assert.match(url,/^https?:\/\/[^\s@]+$/,id);
        for(const {kind} of mod.contacts)assert.ok(['project','issues','wiki','discord'].includes(kind),id);
        assert.equal(new Set(mod.sources.map(s=>s.url.toLowerCase())).size,mod.sources.length,id);
        const pinned=mod.sources.filter(s=>s.commit);
        assert.ok(pinned.length<2,id);
        for(const s of mod.sources)assert.ok(relations.includes(s.relation),id);
        for(const s of pinned){
            assert.match(s.commit,/^[0-9a-f]{40}$/,id);
            assert.match(s.date,/^\d{4}-\d\d-\d\d$/,id);
            assert.ok(s.branch&&s.evidence&&!s.gone,id);
            assert.ok(s.license===null||/^[A-Za-z0-9.-]+$/.test(s.license)&&s.licenseFrom,id);
        }
    }
});

test('E2 routes cover all pages, resolve colliding source IDs and join audits by artifact digest',t=>{
    const root=mkdtempSync(join(tmpdir(),'e2-map-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const dir=join(root,'.forge-workspace');
    mkdirSync(dir);
    const config={repoRoot:root};
    const row=(id,slug=id)=>({id,name:slug,slug,modIds:[id],sha256:slug,jarFile:slug+'.jar'});
    const mods=[row('examplemod','career-bees'),row('examplemod','grass-burner'),
        row('appliedenergistics2'),row('storagedrawers'),row('journeymap'),
        ...Array.from({length:90},(_,i)=>row('unknown'+i))];
    writeFileSync(join(dir,'enigmatica2-1.79-index.json'),JSON.stringify({
        mods,overrides:{schematics:[]},totals:{modsIndexed:mods.length}
    }));
    const all=queryEnigmaticaMods(config);
    assert.equal(all.mods.length,95);
    assert.equal(all.coverage.mapped,5);
    assert.equal(all.coverage.audited,0);
    assert.equal(new Set(all.mods.map(m=>m.id)).size,95);
    assert.equal(getEnigmaticaModDetail(config,'careerbees').slug,'career-bees');
    assert.equal(getEnigmaticaModDetail(config,'grassburner').slug,'grass-burner');
    assert.throws(()=>getEnigmaticaModDetail(config,'examplemod'),/Ambiguous/);
    assert.equal(getEnigmaticaModDetail(config,'journeymap').port.target,'Minosoft');
    assert.equal(queryEnigmaticaMods(config,{pack:'forge_logistics'}).mods.length,2);
    assert.equal(queryEnigmaticaMods(config,{slot:'logistics_storage_networks',limit:1}).query.total,2);
    const ae2=getEnigmaticaModDetail(config,'appliedenergistics2');
    assert.ok(ae2.upstream.authors.length>1);
    assert.equal(all.mods.find(m=>m.id==='appliedenergistics2').license,'LGPL-3.0');
    assert.equal(getEnigmaticaModDetail(config,'unknown0').upstream,null);
    assert.equal(queryEnigmaticaMods(config,{license:'LGPL-3.0'}).mods.length,1);
    assert.equal(queryEnigmaticaMods(config,{q:ae2.upstream.sources[0].url}).mods[0].id,'appliedenergistics2');
    const report={schema:1,generatedAt:'2027-01-01',evidence:{
        appliedenergistics2:{priority:'P0',questGaps:8,check:'Verify channels'},
        stale:{priority:'P0',panels:3}
    }};
    writeFileSync(join(dir,'e2-port-summary.json'),JSON.stringify(report));
    const scoped=queryEnigmaticaMods(config,{pack:'forge_logistics',priority:'P0'});
    assert.equal(scoped.coverage.audited,1);
    assert.equal(scoped.mods.length,1);
    assert.equal(scoped.mods[0].port.next,'Verify channels');
    const batch={inventory:'v1',rows:[{id:'appliedenergistics2',placement:null,probes:[
        {probe:'light',total:2,passed:1,failed:1,failures:[{source:'private'}]}
    ]}]};
    assert.throws(()=>publishP0(config,batch,'stale'),/audit changed/);
    publishP0(config,batch,report.generatedAt);
    const receipt=getEnigmaticaModDetail(config,'appliedenergistics2').port.lab;
    assert.equal(receipt.probes[0].failed,1);
    assert.ok(!JSON.stringify(receipt).includes('private'));
    report.generatedAt='2027-01-02T02:02:02Z';
    writeFileSync(join(dir,'e2-port-summary.json'),JSON.stringify(report));
    assert.equal(getEnigmaticaModDetail(config,'appliedenergistics2').port.lab,undefined);
    assert.equal(scoped.mods[0].port.exercises[0].ref,'corner:corner-logistics-item-routing');
    assert.ok(scoped.mods[0].port.reasons.some(reason=>reason.includes('8 missing')));
    assert.equal(getEnigmaticaModDetail(config,'storagedrawers').port.audit,null);
    assert.equal(queryEnigmaticaMods(config,{status:'unmapped'}).query.total,90);
});
