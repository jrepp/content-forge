// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {checkMaterialPack,clientRegistry,displayIdentity,storedItemSources,withDisposableServer} from '../scripts/e2-rehearsal.mjs';
import {existsSync,readFileSync,symlinkSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {deflateSync,gzipSync} from 'node:zlib';
import {uvCommand,uvPython} from '../scripts/python.mjs';

test('Anvil preflight detects broken sectors and reports counts without identifying paths',t=>{
    const world=mkdtempSync(join(tmpdir(),'private-save-'));
    t.after(()=>rmSync(world,{recursive:true,force:true}));
    const folder=join(world,'mod','DIM12','region');
    mkdirSync(folder,{recursive:true});
    const nbt=Buffer.from([10,0,0,0]);
    writeFileSync(join(world,'level.dat'),gzipSync(nbt));
    const region=Buffer.alloc(3*4096);
    const compressed=deflateSync(nbt);
    region.writeUInt32BE(513,0);
    region.writeUInt32BE(compressed.length+1,8192);
    region[8196]=2;
    compressed.copy(region,8197);
    function check(status){
        writeFileSync(join(folder,'r.0.0.mca'),region);
        const run=spawnSync(uvCommand,[...uvPython,'scripts/e2-world-audit.py',world],{encoding:'utf8'});
        assert.equal(run.status,status,run.stderr);
        assert.ok(!run.stdout.includes(world));
        return JSON.parse(run.stdout);
    }
    assert.equal(check(0).readableChunks,1);
    region.writeUInt32BE(513,4);
    assert.equal(check(1).invalidLocations,1);
    region[8197]=0;
    assert.equal(check(1).invalidPayloads,1);
});

test('recovery status exposes only portable goals and keeps the fresh gallery separate',()=>{
    const result=spawnSync(process.execPath,['scripts/e2-runtime.mjs','recovery'],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const report=JSON.parse(result.stdout);
    assert.equal(report.id,'artemis_world_recovery');
    assert.deepEqual(Object.keys(report).sort(),['gates','goal','id','next']);
    assert.deepEqual(report.gates.map(g=>g.id),['source','runtime','conversion','survival']);
    assert.equal(report.next,report.gates.find(g=>g.status!=='verified')?.id??null);
    assert.doesNotMatch(result.stdout,/\/(Users|home|private|tmp)\/|[\w.-]+@[\w.-]+|\.dat\b|\.mca\b/);
});

test('save demand reads high block IDs, both nibbles and nested dimensions without emitting private NBT',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-fixture-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const root=join(dir,'world'), region=join(root,'nested','DIM5','region');
    mkdirSync(region,{recursive:true});
    mkdirSync(join(root,'playerdata'));
    writeFileSync(join(root,'playerdata','private-player.dat'),gzipSync(Buffer.from([10,0,0,0])));
    const build=spawnSync(uvCommand,[...uvPython,'-c',`
import io, pathlib, sys, nbtlib as n, zlib, struct, tarfile
root = pathlib.Path(sys.argv[1])
def entry(key, value):
    return n.Compound({'K': n.String(key), 'V': n.Int(value)})
ids = n.List[n.Compound]([entry('minecraft:air',0),entry('first:machine',4353),entry('second:pipe',8706)])
registry = n.Compound({'minecraft:blocks': n.Compound({'ids':ids})})
n.File({'FML': n.Compound({'Registries':registry})}).save(root/'level.dat', gzipped=True)
section=n.Compound({'Blocks': n.ByteArray([1,2,1]+[0]*4093),'Add': n.ByteArray([33,1]+[0]*2046),'Add2': n.ByteArray([33,1]+[0]*2046),'Data': n.ByteArray([35,4]+[0]*2046)})
tile=n.Compound({'id': n.String('first:machine'),'private': n.String('private-player')})
level=n.Compound({'Sections':n.List[n.Compound]([section]), 'TileEntities':n.List[n.Compound]([tile])})
stream=io.BytesIO()
n.File({'Level':level}).write(stream)
data=zlib.compress(stream.getvalue())
region=struct.pack('>I',513)+bytes(8188)+struct.pack('>IB',len(data)+1,2)+data
(root/'nested/DIM5/region/r.0.0.mca').write_bytes(region.ljust(12288,b'\\x00'))
with tarfile.open(root.parent/'snapshot.tar','w') as archive:
    archive.add(root,arcname='world')
`,root],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    function check(script,args,expected){
        const run=spawnSync(uvCommand,[...uvPython,'scripts/'+script+'.py',...args],{encoding:'utf8'});
        assert.equal(run.status,expected,run.stderr);
        assert.doesNotMatch(run.stdout,/private-player|machine|DIM5/);
        return JSON.parse(run.stdout);
    }
    const scan=check('e2-save-demand',[root],0);
    assert.deepEqual(scan.blocks,{first:2,second:1});
    assert.deepEqual(scan.variants,{first:2,second:1});
    assert.deepEqual(scan.blockEntities,{first:1});
    const args=[join(dir,'snapshot.tar'),dir];
    assert.equal(check('e2-restore-check',args,0).requiresReview,false);
    rmSync(join(root,'playerdata','private-player.dat'));
    rmSync(join(region,'r.0.0.mca'));
    const missing=check('e2-restore-check',args,1);
    assert.equal(missing.missingChunks,1);
    assert.equal(missing.files.players.missing,1);
});

test('private conversion preserves the source and plans native replacements only for matched cells',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-conversion-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const env={...process.env,E2_PRIVATE:dir};
    const run=args=>spawnSync(uvCommand,[...uvPython,...args],{encoding:'utf8',env});
    const built=run(['-c',`
import io, pathlib, os, nbtlib as n, zlib, struct
root=pathlib.Path(os.environ['E2_PRIVATE'])
world=root/'source/world'
(world/'region').mkdir(parents=True)
dest=root/'e2-1204-restored/server'
dest.mkdir(parents=True)
(dest/'server.properties').touch()
def entry(key, value):
    return n.Compound({'K': n.String(key), 'V': n.Int(value)})
ids=n.List[n.Compound]([entry('minecraft:air',0),entry('minecraft:stone',1),
    entry('mekanism:transmitter',4097),entry('quark:colored_flowerpot_green',4098)])
reg=n.Compound({'minecraft:blocks':n.Compound({'ids':ids}),'minecraft:biomes':n.Compound({'ids':n.List()})})
data=n.Compound({'DataVersion':n.Int(1343),'SpawnX':n.Int(-1),'SpawnZ':n.Int(0)})
n.File({'Data':data,'FML':n.Compound({'Registries':reg})}).save(world/'level.dat',gzipped=True)
s=n.Compound({'Y':n.Byte(4),'Blocks':n.ByteArray([1,2,1]+[0]*4093),
    'Add2':n.ByteArray([17]+[0]*2047),'Data':n.ByteArray([0]*2048)})
def tile(x,key):
    return n.Compound({'id':n.String(key),'x':n.Int(x),'y':n.Int(64),'z':n.Int(0)})
tiles=[tile(-16,'mekanism:mechanical_pipe'),tile(-15,'minecraft:flower_pot'),
       tile(-14,'minecraft:flower_pot'),tile(-13,'minecraft:bookcase')]
level=n.Compound({'Sections':n.List([s]),'TileEntities':n.List(tiles),'xPos':n.Int(-1),'zPos':n.Int(0)})
buf=io.BytesIO()
n.File({'Level':level}).write(buf)
raw=zlib.compress(buf.getvalue())
file=bytes(124)+struct.pack('>I',513)+bytes(8064)+struct.pack('>IB',len(raw)+1,2)+raw
(world/'region/r.-1.0.mca').write_bytes(file.ljust(12288,bytes(1)))
`]);
    assert.equal(built.status,0,built.stderr);
    const args=['scripts/e2-convert.py','--preview','--spawn-only','--workers','1'];
    const result=run(args);
    assert.equal(result.status,0,result.stderr);
    const report=JSON.parse(result.stdout.trim().split('\n').at(-1));
    assert.equal(report.keptTileEntities,1);
    assert.equal(report.quarantinedTileEntities,3);
    assert.equal(report['pending:forge_machinery:mechanical_pipe'],1);
    assert.equal(report.playerDataImported,false);
    const verify=run(['-c',`
import os, pathlib, json, nbtlib as n, io, zlib, struct
root=pathlib.Path(os.environ['E2_PRIVATE'])
new=root/'e2-1204-restored/server/e2-lab'
assert json.loads((new/'replacements/-1.0.json').read_text())==[[-16,64,0,'forge_machinery:mechanical_pipe']]
def section(world):
    buf=(world/'region/r.-1.0.mca').read_bytes()
    pos=(struct.unpack_from('>I',buf,124)[0]>>8)*4096
    return n.File.parse(io.BytesIO(zlib.decompress(buf[pos+5:])))['Level']['Sections'][0]
assert 'Add2' in section(root/'source/world')
s=section(new)
assert 'Add2' not in s and list(s['Blocks'].view('uint8')[:3])==[217,140,1]
`]);
    assert.equal(verify.status,0,verify.stderr);
    assert.match(run(args).stderr,/fresh private runtime/);
    const denied=spawnSync(process.execPath,['scripts/e2-runtime.mjs','gallery','--restored'],{encoding:'utf8',env});
    assert.match(denied.stderr,/disposable lab/);
});

test('migration preserves tank phase and volume, rejecting overflow and unsupported media',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from collections import Counter
import runpy
convert=runpy.run_path('scripts/e2-convert.py')['tank_data']
counts=Counter()
gas={'gasTank':{'maxGas':256000,'stored':{'amount':250000,'gasName':'hydrogen'}}}
fluid={'tier':1,'fluidTank':{'Amount':27000,'FluidName':'water'}}
assert convert(gas,'forge_machinery:gas_tank',counts)==dict(Medium='hydrogen',Volume=250000,Capacity=256000)
assert convert(fluid,'forge_machinery:liquid_tank',counts)==dict(Medium='water',Volume=27000,Capacity=32000)
fluid['fluidTank']['FluidName']='hydrogen'
assert convert(fluid,'forge_machinery:liquid_tank',counts)['Medium']=='liquid_hydrogen'
fluid['fluidTank']['FluidName']='unsupported'
assert convert(fluid,'forge_machinery:liquid_tank',counts) is None
gas['gasTank']['stored']['amount']=256001
assert convert(gas,'forge_machinery:gas_tank',counts) is None
assert counts['quarantinedTankContents']==2
assert counts['millibuckets:hydrogen']==250000
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('recovery keeps identities, claims and disk balances separate from the offline player',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import json, runpy, tempfile, uuid, nbtlib as n
from pathlib import Path
from collections import Counter
d=runpy.run_path('scripts/e2-convert.py')
m=d['migration']
def stack(item,slot):
    return n.Compound({'id':n.String(item),'Slot':n.Byte(slot),'Count':n.Byte(1)})
def signed(value):
    return n.Long((value+2**63)%2**64-2**63)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    src=root/'source'
    stage=root/'preview'
    for folder in ('playerdata','betterquesting','data/ftb_lib/players','data/ftb_lib/teams/claimedchunks','DIM7/region'):
        (src/folder).mkdir(parents=True)
    (src/'DIM7/region/r.0.0.mca').touch()
    assert list(m['dimensions'](src,stage))[-1][1]==stage/'dimensions/artemis/twilight_forest'
    assert (stage/'datapacks/artemis_recovery/data/artemis/dimension/twilight_forest.json').is_file()
    u=uuid.uuid4()
    original=src/'playerdata'/(str(u)+'.dat')
    jet=stack('mekanism:armoredjetpack',3)
    jet['tag']=n.Compound({'mekData':n.Compound({'stored':n.Compound({'amount':n.Int(1234),'gasName':n.String('hydrogen')})})})
    n.File({'UUIDMost':signed(u.int>>64),'UUIDLeast':signed(u.int),'DataVersion':n.Int(1343),'Dimension':n.Int(0),
            'Inventory':n.List([jet,stack('unknown:machine',7)]),'XpLevel':n.Int(21),'XpTotal':n.Int(500),'Pos':n.List([n.Double(1)]*3)}).save(original,gzipped=True)
    db={'questDatabase:9':{'0:10':{'questID:3':3,'properties:10':{'betterquesting:10':{'name:8':'First steps'}}}}}
    member={'uuid:8':str(u),'timestamp:4':1600000000000,'claimed:1':0}
    progress={'questProgress:9':{'0:10':{'questID:3':3,'completed:9':{'0:10':member}}}}
    for name,data in [('QuestDatabase',db),('QuestProgress',progress)]:
        (src/'betterquesting'/(name+'.json')).write_text(json.dumps(data))
    stats=m['migrate_profiles'](src,stage,d['clean_stack'])
    assert stats['players']==1 and stats['importedStacks']==1 and stats['quarantinedStacks']==1
    assert stats['jetpackHydrogen']==1234 and stats['unclaimedQuests']==1
    assert (stage/'recovery/playerdata'/original.name).read_bytes()==original.read_bytes()
    actual=n.load(stage/'playerdata'/original.name)
    assert actual['Inventory'][0]['Slot']==3 and actual['Inventory'][0]['tag']['RecoveredHydrogen']==1234
    assert json.loads((stage/'advancements'/(str(u)+'.json')).read_text())['artemis:quests/q_3']['done']
    ftb=src/'data/ftb_lib'
    n.File({'UUID':n.String(u.hex),'TeamID':n.String('first')}).save(ftb/'players/p.dat',gzipped=True)
    n.File({'ID':n.String('first')}).save(ftb/'teams/first.dat',gzipped=True)
    for name in ['first','stale']:
        n.File({'ClaimedChunks':n.Compound({'0':n.List([n.Compound({'x':n.Int(-1),'z':n.Int(2)})])})}).save(
            ftb/'teams/claimedchunks'/(name+'.dat'),gzipped=True)
    claims=m['migrate_claims'](src,stage)
    assert claims['uniqueClaims']==1 and claims['memberships']==1 and claims['records']==2
    assert json.loads((stage/'recovery/claims-overworld.json').read_text())[0]['members']==[str(u)]
    (root/'usernamecache.json').write_text(json.dumps({str(u):'OldName'}))
    (root/'login-evidence.txt').write_text(f'UUID of player NewName is {u}'+chr(10))
    audit=m['audit_profiles'](src,stage,root)
    assert audit==dict(profiles=1,sharedNames=0,named=1,logEvidence=1,multipleNames=1,imported=1,archived=1)
    file=root/'profile-audit'/(str(u)+'.json')
    row=json.loads(file.read_text())
    assert row['names']=={'NewName':['server log'],'OldName':['usernamecache.json']}
    assert row['chunks']==1 and len(row['quests'])==1 and file.stat().st_mode & 0o077==0
def potential(name):
    return n.Compound({'Entity':n.Compound({'id':n.String(name)})})
missing=potential('unknown:mob')
native=potential('minecraft:skeleton')
for choices in ([missing],[missing,native]):
    tile=n.Compound({'SpawnData':missing['Entity'],'SpawnPotentials':n.List(choices),'SpawnCount':n.Short(4)})
    m['filter_spawns'](tile,Counter())
    assert 'SpawnData' not in tile
    if len(choices)==1:
        assert tile['SpawnCount']==0 and 'SpawnPotentials' not in tile
    else:
        assert tile['SpawnCount']==4 and list(tile['SpawnPotentials'])==[native]
tag={'it':1,'ic':100,'#0':{'Cnt':100,'id':'minecraft:stone'},'@0':100,'#1':{'Cnt':50},'@1':50}
drive={'inv':{'item0':{'id':'cell','tag':tag}}}
counts=Counter()
assert len(m['drive_slots'](drive,counts))==1 and counts['diskItems']==100
tag['ic']=101
try:
    m['drive_slots'](drive,Counter())
    raise AssertionError('Corrupt drive accepted')
except ValueError:
    pass
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('each rehearsal starts clean, including after failure, without writable links to the baseline',t=>{
    const root=mkdtempSync(join(tmpdir(),'private-rehearsal-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const server=join(root,'server');
    for(const name of ['libraries','versions','.fabric/server','mods','e2-lab/playerdata'])
        mkdirSync(join(server,name),{recursive:true});
    const player='e2-lab/playerdata/test.dat';
    for(const name of ['server.properties','eula.txt','fabric-server.jar','e2-lab/level.dat',player])
        writeFileSync(join(server,name),'original');
    let previous;
    function play(dir){
        assert.notEqual(dir,previous);
        previous=dir;
        assert.equal(readFileSync(join(dir,player),'utf8'),'original');
        assert.ok(!existsSync(join(dir,'e2-lab/session.lock')));
        writeFileSync(join(dir,player),'changed');
        writeFileSync(join(dir,'e2-lab/session.lock'),'open');
        assert.equal(readFileSync(join(server,player),'utf8'),'original');
    }
    assert.throws(()=>withDisposableServer(server,dir=>{play(dir);throw Error('failed launch');}),/failed launch/);
    assert.ok(!existsSync(previous));
    withDisposableServer(server,play);
    assert.ok(!existsSync(previous));
    symlinkSync(join(server,player),join(server,'e2-lab/link'));
    assert.throws(()=>withDisposableServer(server,play),/ordinary rehearsal files/);
    writeFileSync(join(server,'e2-lab/session.lock'),'open');
    assert.throws(()=>withDisposableServer(server,play),/Previously played/);
});

test('architectural proxies keep shingle facing, stair halves and material distinctions',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
d=runpy.run_path('scripts/e2-convert.py')
building=d['building_states']
for wood in ('spruce','oak','acacia'):
    assert building('structurize:blockshingle_'+wood)[:8]==[108*16+i for i in range(8)]
assert building('structurize:blockshingleslab')[0]==44*16+4
assert building('chisel:marblepillar')==155*16+2
assert building('minecraft:stained_hardened_clay') is None
def proxy(shape,base='minecraft:planks',turn=0,side=0):
    return d['shape_proxy'](dict(id='architecturecraft:shape',Shape=shape,BaseName=base,turn=turn,side=side))
assert [proxy(0,turn=i)%16 for i in range(4)]==[2,0,3,1]
assert proxy(91,'minecraft:stonebrick',3,1)==109*16+5
assert proxy(15,'chisel:marble2')==155*16+2
assert proxy(90,'chisel:cobblestone1')==44*16+3
assert proxy(77)==85*16
assert proxy(0,'unknown:block') is None
assert proxy(0,side=3) is None
assert d['shape_proxy']({}) is None
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('private material index and overlay preserve identity and validate every server state',t=>{
    const dir=mkdtempSync(join(tmpdir(),'private-materials-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const home=join(dir,'e2-1204-restored');
    const run=args=>spawnSync(uvCommand,[...uvPython,...args],{encoding:'utf8',env:{...process.env,E2_PRIVATE:dir}});
    const fixture=run(['-c',`
from pathlib import Path
import os,io,runpy,zipfile,json
root=Path(os.environ['E2_PRIVATE'])
home=root/'e2-1204-restored'
world=home/'server/e2-lab'
world.mkdir(parents=True)
d=runpy.run_path('scripts/e2-convert.py')
ids=[d['material_id']('chisel:cobblestone1',8),d['material_id']('structurize:blockshingle_oak',3)]
assert d['material_id']('structurize:blockshingle_oak',8) is None
assert d['material_id']('chisel:marble',0) is None
(world/'recovered-materials.json').write_text(json.dumps(ids))
(home/'conversion.json').write_text(json.dumps({'material:chisel:cobblestone1@8':12,'material:structurize:blockshingle_oak@3':2}))
b=io.BytesIO()
with zipfile.ZipFile(b,'w') as z:
    z.writestr('assets/structurize/blockstates/blockshingle_oak.json','private data')
with zipfile.ZipFile(root/'source.jar','w') as z:
    z.writestr('META-INF/libraries/structurize-test.jar',b.getvalue())
    z.writestr('assets/chisel/blockstates/cobblestone.json','private data')
    z.writestr('assets/chisel/textures/../../private.png','ignored')
`]);
    assert.equal(fixture.status,0,fixture.stderr);
    const index=run(['scripts/e2-materials.py','index',dir]);
    assert.equal(index.status,0,index.stderr);
    assert.doesNotMatch(index.stdout,/private|source.jar/);
    assert.equal(JSON.parse(index.stdout).length,2);
    writeFileSync(join(dir,'archive-index.json'),index.stdout);
    const built=run(['scripts/e2-materials.py','build']);
    assert.equal(built.status,0,built.stderr);
    assert.deepEqual(JSON.parse(built.stdout),{blocks:2,placements:14});
    const [stone,roof]=JSON.parse(readFileSync(join(home,'server/e2-lab/recovered-materials.json')));
    const states=[];
    for(const facing of ['east','west','north','south'])for(const half of ['top','bottom'])
        for(const shape of ['straight','inner_left','inner_right','outer_left','outer_right'])
            for(const waterlogged of ['true','false'])states.push({facing,half,shape,waterlogged});
    const registry={blocks:{[stone]:{states:[{}]},[roof]:{states}},items:{[stone]:1,[roof]:2}};
    assert.equal(checkMaterialPack(home,registry),2);
    states.push({shape:'other'});
    assert.throws(()=>checkMaterialPack(home,registry),/Missing or ambiguous/);
    states.pop();
    delete registry.items[stone];
    assert.throws(()=>checkMaterialPack(home,registry),/Missing recovered material/);
});

test('offline recovery preserves vanilla colors, native plans and independent modded states',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
from collections import Counter
import numpy as np
import nbtlib as n
d=runpy.run_path('scripts/e2-convert.py')
keys={0:'minecraft:air',1:'minecraft:stone',159:'minecraft:stained_hardened_clay',
      300:'example:jasper',301:'tconstruct:seared',302:'architecturecraft:shape'}
registry={'minecraft:blocks':dict(ids=[dict(V=k,K=v) for k,v in keys.items()]),'minecraft:biomes':dict(ids=[])}
tables=d['mappings'](dict(FML=dict(Registries=registry)))
mask=np.zeros(65536,bool)
mask[300:303]=True
d['rewrite'].__globals__['LEGACY']=mask
raw=np.zeros(4096,np.uint32)
raw[:5]=[159*16+2,300*16,300*16+15,301*16,302*16]
def pairs(v):
    return n.ByteArray(((v[::2]&15)|((v[1::2]&15)<<4)).astype(np.int8))
section=dict(Y=0,Blocks=n.ByteArray((raw>>4).astype(np.int8)),Data=pairs(raw),Add=pairs(raw>>12))
tile=dict(id='architecturecraft:shape',Shape=15,BaseName='minecraft:stone',x=4,y=0,z=0)
counts=Counter()
rows=d['rewrite'](dict(xPos=0,zPos=0,Sections=[section],TileEntities=[tile]),*tables,counts)
assert list(section['ForgePalette'][:5])==[0,4800,4815,0,0]
assert rows==[[3,0,0,'forge_smeltery:seared_bricks'],[4,0,0,d['legacy_id']('architecturecraft:shape_15_stone_0_0',0)]]
assert counts['proxyBlocks']==0
assert counts['legacy:4800']==counts['legacy:4815']==1
assert section['Blocks'][0]&255==159 and section['Data'][0]&15==2
assert d['legacy_id']('example:jasper',0)!=d['legacy_id']('example:jasper',15)
surfaces=runpy.run_path('scripts/e2-surfaces.py')
for key,style in [('example:jasper','rock'),('example:ore','ore'),('example:ivy','plant'),('example:lamp','lamp')]:
    entry=surfaces['describe'](key,0)
    assert entry['family']==style
    assert surfaces['swatch'](entry).tobytes()==surfaces['swatch'](entry).tobytes()
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('1493 block indices crossing word boundaries round trip',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy,nbtlib as n,numpy as np
unpack=runpy.run_path('scripts/e2-block-check.py')['unpack']
for width in range(4,13):
    size=(1<<width)-1
    values=[i%size for i in range(4096)]
    packed=sum(v<<(i*width) for i,v in enumerate(values))
    words=n.LongArray(np.frombuffer(packed.to_bytes(512*width,'little'),dtype='<i8'))
    assert unpack(dict(Palette=range(size),BlockStates=words)).tolist()==values
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('offline overlay aligns stair rotation, upper slabs, aquatic plants and server geometry',t=>{
    const dir=mkdtempSync(join(tmpdir(),'recovery-surfaces-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const home=join(dir,'e2-1204-restored'),world=join(home,'server/e2-lab');
    const run=args=>spawnSync(uvCommand,[...uvPython,...args],{encoding:'utf8',env:{...process.env,E2_PRIVATE:dir}});
    const fixture=run(['-c',`
import os,json,runpy
from pathlib import Path
root=Path(os.environ['E2_PRIVATE'])
home=root/'e2-1204-restored'
world=home/'server/e2-lab'
world.mkdir(parents=True)
identity=runpy.run_path('scripts/e2-convert.py')['legacy_id']
rows={}
for i,(key,meta) in enumerate([('sample:stairs',7),('sample:slab',8),('biomesoplenty:seaweed',0)]):
    rows[str((300+i)*16+meta)]=dict(id=identity(key,meta),key=key,meta=meta)
(world/'legacy-states.json').write_text(json.dumps(rows))
(world/'recovered-materials.json').write_text(json.dumps(sorted(s['id'] for s in rows.values())))
(home/'conversion.json').write_text(json.dumps({'legacy:'+k:1 for k in rows}))
(root/'archive-index.json').write_text('[]')
`]);
    assert.equal(fixture.status,0,fixture.stderr);
    const result=run(['scripts/e2-materials.py','build']);
    assert.equal(result.status,0,result.stderr);
    const traits=JSON.parse(readFileSync(join(world,'recovered-traits.json')));
    const rows=Object.values(JSON.parse(readFileSync(join(world,'legacy-states.json'))));
    const [stairs,slab,plant]=rows.map(r=>r.id);
    assert.equal(traits[stairs].shape,'stair7');
    assert.equal(traits[slab].shape,'upper');
    assert.equal(traits[plant].surface,'aquatic');
    const registry={blocks:{},items:{}};
    for(const [i,{id}] of rows.entries()){
        registry.blocks[id]={geometry:['stair7','upper','passable'][i],luminance:0,states:[{}]};
        registry.items[id]=i+1;
    }
    assert.equal(checkMaterialPack(home,registry),3);
    registry.blocks[stairs].geometry='generic';
    assert.throws(()=>checkMaterialPack(home,registry),/surface mismatch/);
});

test('architectural details preserve orientation and produce bounded nonempty models',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
d=runpy.run_path('scripts/e2-convert.py')
art=runpy.run_path('scripts/e2-surfaces.py')
tile=dict(id='architecturecraft:shape',BaseName='chisel:marble2',turn=1,side=1)
def key(shape):return d['architectural_key'](dict(tile,Shape=shape))
assert key(15)=='architecturecraft:shape_15_marble_0_1'
assert art['architectural_surface'](key(91))['shape']=='stair4'
assert art['architectural_surface'](key(90))['shape']=='upper'
for shape in [0,1,2,3,4,7,8,9,10,11,12,13,15,16,19,20,22,24,26,30,38,56,61,62,66,67,68,*range(70,89)]:
    entry=art['architectural_surface'](key(shape))
    body=art['architecture_model'](entry,'sample:block/test')
    assert 1<=len(body['elements'])<=24
    for box in body['elements']:
        assert len(box['faces'])==6
        assert all(0<=a<b<=16 for a,b in zip(box['from'],box['to']))
assert art['describe']('structurize:blockshingleslab',0)['shape']=='lower'
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('client aliases preserve actual block IDs and metadata while the runtime registry stays unchanged',()=>{
    const key='forge_unification:recovered_legacy_abc';
    const server={blocks:{[key]:{raw:1200}},items:{[key]:991}};
    const client=clientRegistry(server,{blocks:{[key]:{placements:{'chisel:stonebrick@3':7}}}});
    assert.deepEqual(client.blocks[key],{raw:1200,source:{id:'chisel:stonebrick',name:'Stonebrick #3'}});
    assert.deepEqual(server.blocks[key],{raw:1200});
    assert.equal(client.items[key],991);
    assert.deepEqual(displayIdentity({placements:{'structurize:blockshingle_oak@1':1,'structurize:blockshingle_oak@2':1}}),
        {id:'structurize:blockshingle_oak',name:'Oak Shingle'});
    assert.deepEqual(displayIdentity({placements:{'architecturecraft:shape_15_marble_0_0':2},detail:15,family:'marble'}),
        {id:'architecturecraft:shape',name:'Marble Pillar'});
    assert.throws(()=>displayIdentity({placements:{'sample:a@0':1,'sample:b@0':1}}),/Ambiguous/);
    assert.throws(()=>displayIdentity({placements:{'sample:a@99':1}}),/metadata/);
});

test('furniture models distinguish bookcase contents, orientation and Rustic herb silhouettes',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-furnish-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const home=join(dir,'e2-1204-restored'),world=join(home,'server/e2-lab');
    const run=args=>spawnSync(uvCommand,[...uvPython,...args],{encoding:'utf8',env:{...process.env,E2_PRIVATE:dir}});
    const fixture=run(['-c',`
import os,json,runpy,nbtlib as n
from pathlib import Path
root=Path(os.environ['E2_PRIVATE'])
home=root/'e2-1204-restored'
world=home/'server/e2-lab'
(world/'recovery').mkdir(parents=True)
identity=runpy.run_path('scripts/e2-convert.py')['legacy_id']
rows={}
for i,key in enumerate(['bibliocraft:bookcase','bibliocraft:seat','rustic:chandelier_gold','rustic:chamomile','rustic:barrel']):
    rows[str((300+i)*16)]=dict(id=identity(key,0),key=key,meta=0)
for i,(key,meta) in enumerate([('gardenstuff:metal_lattice',1),('chisel:ironpane',8),
                               ('immersiveengineering:metal_decoration2',4),('tconstruct:tooltables',0),
                               ('forestry:candle',3)]):
    rows[str((310+i)*16+meta)]=dict(id=identity(key,meta),key=key,meta=meta)
(world/'legacy-states.json').write_text(json.dumps(rows))
(world/'recovered-materials.json').write_text(json.dumps(sorted(s['id'] for s in rows.values())))
(home/'conversion.json').write_text(json.dumps({'legacy:'+k:1 for k in rows}))
(root/'archive-index.json').write_text('[]')
tag=n.Compound(dict(x=n.Int(-1),y=n.Int(74),z=n.Int(31),angle=n.Int(3),filledSlots=n.Int(2),private=n.String('omit')))
n.File({'BlockEntities':n.List[n.Compound]([tag])}).save(world/'recovery/r.-1.0.nbt',gzipped=True)
art=runpy.run_path('scripts/e2-furnishings.py')
assert art['herb']('chamomile',0).tobytes()!=art['herb']('mooncap_mushroom',0).tobytes()
`]);
    assert.equal(fixture.status,0,fixture.stderr);
    const result=run(['scripts/e2-materials.py','build']);
    assert.equal(result.status,0,result.stderr);
    const read=file=>JSON.parse(readFileSync(file));
    assert.deepEqual(read(join(world,'furnishings/-1.1.json')),[[-1,74,31,3,true]]);
    const [book,seat,lamp,herb,barrel,lattice,pane,lantern,bench,candle]=Object.values(read(join(world,'legacy-states.json'))).map(r=>r.id);
    const registry={blocks:{},items:{}};
    for(const id of [book,seat,lamp,herb,barrel,lattice,pane,lantern,bench,candle]){
        const states=id===lattice||id===pane?Array.from({length:16},(_,i)=>({links:String(i)})):
            id===book||id===seat?[0,1,2,3].flatMap(turn=>id===book?
            ['false','true'].map(filled=>({turn:String(turn),filled})):[{turn:String(turn)}]):[{}];
        registry.blocks[id]={geometry:id===herb?'passable':id===lattice||id===pane?'screen':'generic',states,luminance:id===lantern?15:id===lamp||id===candle?14:0};
        registry.items[id]=1;
    }
    assert.equal(checkMaterialPack(home,registry),10);
    const assets=join(home,'material-pack/assets/forge_unification');
    for(const id of [lattice,pane]){
        const variants=read(join(assets,'blockstates',id.split(':')[1]+'.json')).variants;
        for(let mask=0;mask<16;mask++){
            const ref=variants['links='+mask].model.split(':')[1];
            const {elements}=read(join(assets,'models',ref+'.json'));
            const edges=[['from',2,0],['to',0,16],['to',2,16],['from',0,0]];
            for(const [i,[end,axis,value]] of edges.entries())
                assert.equal(elements.some(box=>box[end][axis]===value),Boolean(mask&(1<<i)));
        }
    }
    const stem=book.split(':')[1],body=join(assets,'models/block',stem);
    assert.ok(read(body+'.json').elements.length>read(body+'_empty.json').elements.length);
    assert.equal(read(join(assets,'blockstates',stem+'.json')).variants['turn=3,filled=true'].y,0);
    rmSync(join(assets,'textures/block/detail_wax.png'));
    assert.throws(()=>checkMaterialPack(home,registry),/Missing furnishing texture/);
});

test('private Rustic adapter preserves PNG bytes and resolves model parents without executing classes',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-originals-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const check=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import os,runpy,zipfile,json,io,hashlib
from PIL import Image
root=Path(os.environ['E2_PRIVATE'])
home=root.resolve()/'lab'
assets=home/'assets'
(assets/'textures/block').mkdir(parents=True)
(root/'jars').mkdir()
buf=io.BytesIO()
Image.new('RGBA',(16,16),(16,38,40,255)).save(buf,format='PNG')
data=buf.getvalue()
with zipfile.ZipFile(root/'jars/rustic-fixture.jar','w') as z:
    z.writestr('mcmod.info',json.dumps([dict(modid='rustic',version='1.1.7',mcversion='1.12.2')]))
    z.writestr('unused.class',b'invalid')
    z.writestr('assets/rustic/blockstates/chair_oak.json',json.dumps({'variants':{'facing=west':{'model':'rustic:test','y':270}}}))
    z.writestr('assets/rustic/models/block/test.json',json.dumps({'parent':'rustic:block/base','textures':{'surface':'rustic:blocks/sample'}}))
    z.writestr('assets/rustic/models/block/base.json',json.dumps({'textures':{'particle':'#surface'},'elements':[{'faces':{'up':{'texture':'#surface'},'down':{'texture':'#-1'}}}]}))
    z.writestr('assets/rustic/textures/blocks/sample.png',data)
adapter=runpy.run_path('scripts/e2-originals.py')
palette={'chair':dict(legacy='rustic:chair_oak',variant=1),'fallback':dict(legacy='rustic:absent',variant=0)}
result=adapter['original_models'](home,palette,assets)
assert list(result)==['chair']
body,state=result['chair']
assert state['y']==270 and palette['chair']['original']['selector']=='facing=west'
assert list(body['elements'][0]['faces'])==['up']
assert body['textures']['particle']==body['textures']['surface']
assert (assets/'textures/block'/('source_'+hashlib.sha256(data).hexdigest()+'.png')).read_bytes()==data
assert not list(assets.rglob('*.class'))
`],{encoding:'utf8',env:{...process.env,E2_PRIVATE:dir}});
    assert.equal(check.status,0,check.stderr);
});

test('client registry preflight enforces paired registry budgets before launch',()=>{
    const items=Object.fromEntries(Array.from({length:8192},(_,i)=>['test:item_'+i,i]));
    const check=registry=>clientRegistry(registry,{blocks:{}});
    assert.equal(check({items,blocks:{}}).items,items);
    assert.throws(()=>check({items:{...items,extra:8192}}),/8192 items/);
    assert.throws(()=>check({blocks:{sample:{states:Array(16385)}}}),/16384 block states/);
    assert.throws(()=>check({blocks:{},padding:'x'.repeat(4*1024*1024)}),/4 MiB/);
});

test('mounted panel and multipart cable models cover all colors, sides and neighbor masks',t=>{
    const dir=mkdtempSync(join(tmpdir(),'e2-field-'));
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
from pathlib import Path
import runpy,os,nbtlib as n
root=Path(os.environ['E2_PRIVATE'])
(root/'textures/block').mkdir(parents=True)
(root/'recovery').mkdir()
fixtures=runpy.run_path('scripts/e2-field-models.py')['fixtures']
out={}
def write(path,value):
    out[path.name]=value
for legacy,count in [('mekanism:glowpanel',96),('appliedenergistics2:cable_bus',64)]:
    entry=dict(legacy=legacy)
    spec={}
    fixtures('forge_unification:fixture',entry,spec,root,write)
    assert len(out['fixture.json']['variants'])==count
    for mask in range(1,count):
        body=out['fixture_part_'+str(mask)+'.json']
        if count==64:
            assert len(body['elements'])==1+mask.bit_count()
        else:
            side=mask//16
            axis=(1,2,0)[side//2]
            case,face=body['elements']
            assert case['to' if side%2 else 'from'][axis]==(16 if side%2 else 0)
            assert face['shade'] is False and spec['light']==15
tag=n.Compound(dict(id=n.String('mekanism:glow_panel'),side=n.Int(5),colour=n.Int(15),
                    x=n.Int(-1),y=n.Int(64),z=n.Int(17),private=n.String('omit')))
n.File({'BlockEntities':n.List[n.Compound]([tag])}).save(root/'recovery/sample.nbt',gzipped=True)
runpy.run_path('scripts/e2-furnishings.py')['orientations'](root)
`],{encoding:'utf8',env:{...process.env,E2_PRIVATE:dir}});
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(readFileSync(join(dir,'furnishings/-1.1.json'))),[[-1,64,17,95,'panel']]);
});

test('door adapters cover every facing, hinge and half without ambiguous selectors',()=>{
    const fixture=spawnSync(uvCommand,[...uvPython,'-c',`
import io, itertools, pathlib, runpy, tempfile, zipfile
from PIL import Image
import hashlib
driver=runpy.run_path('scripts/e2-adapters.py')
adapt=driver['adapt']
specs=driver['definitions']()
adapt.__globals__['definitions']=lambda:specs
forestry=next(spec for spec in specs if spec['namespace']=='forestry')
resolve=runpy.run_path('scripts/e2-doors.py')['resolve']
try:
    resolve('doors.maple',forestry['rules']*2)
    raise AssertionError('overlapping rules')
except ValueError:
    pass
with tempfile.TemporaryDirectory() as tmp:
    root=pathlib.Path(tmp)
    (root/'jars').mkdir()
    (root/'textures/block').mkdir(parents=True)
    png=io.BytesIO()
    Image.new('RGBA',(16,16),'brown').save(png,format='PNG')
    for ns,jar,stems in [('forestry','forestry_test',['maple_lower','maple_upper']),
                         ('malisisdoors','malisisdoors-test',['sliding_door_iron_lower','sliding_door_iron_upper','trapdoor_birch'])]:
        with zipfile.ZipFile(root/'jars'/(jar+'.jar'),'w') as z:
            for stem in stems:
                name=('doors/' if ns=='forestry' else '')+stem
                z.writestr(f'assets/{ns}/textures/blocks/{name}.png',png.getvalue())
        spec=next(s for s in specs if s['namespace']==ns)
        spec['archive']=jar+'.jar'
        spec['sha256']=hashlib.sha256((root/'jars'/spec['archive']).read_bytes()).hexdigest()
    palette={'x:'+k:dict(legacy=key,variant=meta,placements={key+'@'+str(meta):1}) for k,key,meta in [
        ('a','forestry:doors.maple',5),('b','forestry:doors.maple',9),
        ('c','malisisdoors:iron_sliding_door',1),('d','malisisdoors:trapdoor_birch',13),
        ('e','forestry:doors.maple',7),('f','malisisdoors:trapdoor_birch',15)]}
    traits={k:{} for k in palette}
    models={}
    report=adapt(root/'lab',dict(reversed(palette.items())),traits,root,lambda p,v:models.update({str(p.relative_to(root)):v}))
    assert [b['door'] for b in palette.values()]==['door','upper_marker','sliding','hatch','alias','alias']
    assert [s['meta'] for s in traits.values()]==[5,9,1,13,7,15]
    assert report['adapters'][0]['status']=='missing archive'
    assert report['adapters'][1]['families']['forestry:doors.maple']==dict(ids=3,placements=3,aliases=1)
    for alias,target in [('e','a'),('f','d')]:
        assert traits['x:'+alias]['canonical']==palette['x:'+alias]['port']['canonical']=='x:'+target
        assert list(models['blockstates/'+alias+'.json']['variants'])==['']
    forestry['sha256']='0'*64
    try:
        adapt(root/'lab',palette,traits,root,None)
        raise AssertionError('wrong archive accepted')
    except ValueError as err:
        assert 'version mismatch' in str(err)
    for name in 'acd':
        variants=models['blockstates/'+name+'.json']['variants']
        for facing,half,hinge,opened in itertools.product(('east','south','west','north'),
                ('top','bottom') if name=='d' else ('lower','upper'),('left','right'),('true','false')):
            props={'facing':facing,'half':half,'hinge':hinge,'open':opened}
            match,=[v for k,v in variants.items() if all(props[a]==b for a,b in (s.split('=') for s in k.split(',')))]
            body=models['models/'+match['model'].split(':')[1]+'.json']
            if name=='c' and opened=='true':
                box=body['elements'][0]
                assert [b-a for a,b in zip(box['from'],box['to'])]==[3,16,3]
`],{encoding:'utf8'});
    assert.equal(fixture.status,0,fixture.stderr);
});

test('Chisel selector order respects page padding and per-page clamping',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy,collections,nbtlib as n
resolve=runpy.run_path('scripts/e2-chisel.py')['resolve']
assert resolve('chisel:cobblestone@0')==('cobblestone','cracked')
assert resolve('chisel:cobblestone@15')[1]=='layers'
assert resolve('chisel:cobblestone1@0')[1]=='mosaic'
assert resolve('chisel:cobblestone1@10') is None
assert resolve('chisel:cobblestone2@0')[1]=='bricks-solid'
assert resolve('chisel:cobblestone2@15')[1]=='marker'
assert resolve('chisel:limestone2@15')[1]=='raw'
assert resolve('chisel:cobblestone@16') is None
assert resolve('chisel:factory2@0') is None
converter=runpy.run_path('scripts/e2-convert.py')
counts=collections.Counter()
for key,meta in [('chisel:cobblestone1',6),('chisel:basalt2',7)]:
    target=converter['material_id'](key,meta) or converter['legacy_id'](key,meta)
    stack=n.Compound(dict(id=n.String(key),Damage=n.Short(meta),Count=n.Byte(12)))
    assert converter['clean_stack'](stack,counts,{target})
    assert stack['id']==target and stack['Damage']==0 and stack['Count']==12
    loose=n.Compound(dict(id=n.String(key),Damage=n.Short(meta)))
    assert converter['clean_stack'](loose,counts,set())
    assert loose['id'].startswith('minecraft:')
assert counts['indexedChiselStacks']==2 and counts['simplifiedChiselStacks']==2
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(displayIdentity({placements:{'chisel:cobblestone1@0':2},chisel:'mosaic'}),
        {id:'chisel:cobblestone1',name:'Cobblestone · Mosaic'});
});

test('player migration keeps Cyclic switches, wear, stored goods and exact plain block variants',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import nbtlib as n, runpy
from collections import Counter
from copy import deepcopy
d=runpy.run_path('scripts/e2-convert.py')
target=d['legacy_id']('rustic:planks',1)
counts=Counter()
def stack(key,meta=0,qty=1):
    return n.Compound(Slot=n.Byte(3),id=n.String(key),Count=n.Byte(qty),Damage=n.Short(meta))
def migrate(item,registered={target}):
    return d['player_stack'](item,counts,registered)

wear={'tool_warp_spawn':16,'tool_warp_home':12,'charm_speed':97,'charm_fire':16,
      'tool_auto_torch':173,'sleeping_mat':7,'sack_ender':0}
for name,damage in wear.items():
    item=stack('cyclicmagic:'+name,damage)
    item['tag']=n.Compound(onoff=n.Int(0))
    item['ForgeCaps']=n.Compound(test=n.ByteArray([1,2]))
    item['ForgeData']=n.Compound(mark=n.Long(42))
    original=deepcopy(item)
    assert migrate(item)
    assert item['Slot']==3 and item['Count']==1 and item['id']=='forge_utilities:'+name and item['Damage']==0
    assert item['tag']['onoff']==0 and item['tag'].get('Damage',0)==damage
    for key in ('ForgeCaps','ForgeData'):
        assert key not in item and item['tag'][key]==original[key]
assert counts['cyclicItemStacks']==7 and not d['stored_items'](counts)

chisel=stack('chisel:chisel_diamond',341)
chisel['tag']=n.Compound(chiseldata=n.Compound(mode=n.Int(3)))
assert migrate(chisel) and chisel['tag']['chiseldata']['mode']==3 and chisel['tag']['Damage']==341
cherry=stack('harvestcraft:cherryitem',0,8)
assert migrate(cherry) and cherry['Count']==8 and cherry['id']=='forge_unification:produce_cherry'
machine=Counter()
d['stored_good'](stack('natura:materials',2),machine)
assert set(d['stored_items'](counts.keys()|machine.keys()))=={'stored_chisel_diamond','produce_cherry','stored_natura_wheat_flour'}
wood=stack('rustic:planks',1,15)
assert migrate(wood) and wood['id']==target and wood['Damage']==0 and wood['Count']==15
tagged=stack('rustic:planks',1)
tagged['tag']=n.Compound(custom=n.Int(1))
for item in [tagged,stack('rustic:planks',2),stack('cyclicmagic:sack_ender',1),
             stack('cyclicmagic:charm_fire',17),stack('cyclicmagic:tool_warp_home',0,2),
             stack('harvestcraft:cherryitem',1),stack('chisel:chisel_diamond',5057)]:
    original=deepcopy(item)
    assert not migrate(item) and item==original
assert not migrate(stack('harvestcraft:cherryitem'),set())
machine_id=d['legacy_id']('mekanism:machineblock',13)
assert not migrate(stack('mekanism:machineblock',13),{machine_id})
assert counts['quarantinedStacks']==9
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('Cyclic machines keep their direction, settings and goods',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
from collections import Counter
import nbtlib as n
d=runpy.run_path('scripts/e2-convert.py')
def convert(kind,meta,**tile):
    counts=Counter()
    row=d['machine_data'](n.Compound(tile),'forge_utilities:'+kind,meta,counts)
    return row.get('facing'),n.parse_nbt(row['data']) if 'data' in row else None,counts
def stack(slot,key,count,damage=0):
    return n.Compound(Slot=n.Byte(slot),id=n.String(key),Count=n.Byte(count),Damage=n.Short(damage))
fluid=lambda name,amount: n.Compound(FluidName=n.String(name),Amount=n.Int(amount))

facing,fan,_=convert('fan',5,range=n.Int(18),speed=n.Int(10),pushpull=n.Int(1),redstone=n.Int(0))
assert (facing,fan['Range'],fan['Speed'],fan['Pull'],fan['Redstone'])==('west',18,10,1,0)
assert [convert('fan',m,redstone=n.Int(1))[0] for m in range(6)]==['down','up','south','north','east','west']
assert [convert('harvester',m,size=n.Int(7))[0] for m in range(4)]==['north','east','south','west']
# Unlike the machines, a shelf is stored by the side that carries its panel.
assert [convert('ender_bookshelf',m,t=n.Int(0))[0] for m in range(4)]==['south','west','north','east']

_,harvester,counts=convert('harvester',0,size=n.Int(7),HM=n.Int(0),ENERGY=n.Int(48),
    Inventory=n.List[n.Compound]([stack(3,'harvestcraft:mangoitem',64),stack(4,'minecraft:log',5,2),stack(5,'absent:thing',1)]))
assert harvester['Size']==7 and harvester['Energy']==48
assert [(int(s['Slot']),str(s['id']),int(s['Count']),int(s['Damage'])) for s in harvester['Items']]==[
    (3,'forge_unification:produce_mango',64,0),(4,'minecraft:log',5,2)]
assert counts['machineStacks']==2 and counts['quarantinedStacks']==1

# Goods that no restored block brings along keep their identity and the data of their old mods.
chisel=stack(0,'chisel:chisel_diamond',1,7)
chisel['tag']=n.parse_nbt('{chiseldata:{mode:"single",target:{id:"chisel:marble",Count:1b,Damage:3s}}}')
chisel['ForgeCaps']=n.parse_nbt('{"mod:holder":{Most:1L,Least:2L}}')
pot=stack(1,'harvestcraft:potitem',1)
pot['ForgeCaps']=n.parse_nbt('{"mod:holder":{}}')
before=n.List[n.Compound]([chisel,pot,stack(2,'natura:materials',9,2),stack(3,'natura:materials',9,3),
    stack(4,'harvestcraft:soymilkitem',5),stack(5,'harvestcraft:soymilkitem',6),stack(6,'chisel:chisel_iron',1)])
kept=before.snbt()
_,anvil,counts=convert('powered_diamond_anvil',0,Inventory=before)
assert before.snbt()==kept
assert [(int(s['Slot']),str(s['id']).removeprefix('forge_unification:'),int(s['Count'])) for s in anvil['Items']]==[
    (0,'stored_chisel_diamond',1),(1,'produce_pot',1),(2,'stored_natura_wheat_flour',9),(4,'produce_soymilk',5),(5,'produce_soymilk',6)]
tool,pan,flour,*_=anvil['Items']
assert tool['tag']['chiseldata']==chisel['tag']['chiseldata'] and tool['tag']['ForgeCaps']==chisel['ForgeCaps'] and tool['tag']['Damage']==7
assert pan['tag']=={'ForgeCaps':pot['ForgeCaps']} and 'tag' not in flour
assert counts['machineStacks']==5 and counts['quarantinedStacks']==2 and counts['storedPayloads']==2
assert d['stored_items'](counts+counts)=={'produce_pot':{'source':'harvestcraft:potitem@0'},
    'produce_soymilk':{'source':'harvestcraft:soymilkitem@0'},'stored_natura_wheat_flour':{'source':'natura:materials@2'},
    'stored_chisel_diamond':{'maxDamage':5056,'source':'chisel:chisel_diamond'}}

facing,tank,counts=convert('fluid_storage_tank',0,tankwater=fluid('milk_holstein',33000))
assert facing is None and tank['Medium']=='milk_holstein' and tank['Volume']==33000
assert counts['machineMillibuckets:milk_holstein']==33000
assert 'Volume' not in convert('fluid_storage_tank',0,tankwater=n.Compound(Empty=n.String('')))[1]
try:
    convert('fluid_storage_tank',0,tankwater=fluid('oil',64001))
    raise SystemExit('Excess fluid must not be clipped')
except ValueError:
    pass

_,shelf,counts=convert('ender_bookshelf',0,TL=n.Compound(ench=n.String('cofhcore:vorpal'),level=n.Int(3),eCount=n.Int(7)),
    TR=n.Compound(ench=n.String(''),level=n.Int(0),eCount=n.Int(0)))
assert shelf['TL']['ench']=='cofhcore:vorpal' and shelf['TL']['eCount']==7 and 'TR' not in shelf
assert counts['shelvedEnchantments']==7
# A clock that ran far below zero in the old world starts again.
assert convert('melter',0,Timer=n.Int(-27955608),rlock=n.Int(1))[1]['Timer']==160
assert convert('dice',2)[1] is None and convert('dice',2)[0]=='north'

names=runpy.run_path('scripts/e2-save-demand.py')['tile_namespace']
assert [names(k) for k in (b'minecraft:harveseter_te',b'minecraft:cyclicmagicfan_te',b'minecraft:chest',b'mekanism:crusher')]==[
    'cyclicmagic','cyclicmagic','minecraft','mekanism']
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('stored goods take their original art and names, and report what is missing',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import io,json,pathlib,runpy,tempfile,zipfile
from PIL import Image
draw=runpy.run_path('scripts/e2-field-models.py')['goods']
def write(path,value): path.write_text(json.dumps(value))
with tempfile.TemporaryDirectory() as tmp:
    root=pathlib.Path(tmp).resolve()
    world,jars,assets=root/'home/server/e2-lab',root/'jars',root/'assets'
    for folder in (world,jars,assets/'models/item',assets/'textures/block'): folder.mkdir(parents=True)
    assert draw(root/'home',jars,assets,write,{})==[]
    (world/'recovered-items.json').write_text(json.dumps({'produce_pot':{'source':'harvestcraft:potitem@0'},
        'produce_mango':{'source':'harvestcraft:mangoitem@0'},'produce_juicer':{'source':'harvestcraft:juiceritem@0'},
        'stored_natura_wheat_flour':{'source':'natura:materials@2'},
        'stored_chisel_diamond':{'maxDamage':5056,'source':'chisel:chisel_diamond'}}))
    write(assets/'models/item/produce_mango.json',{'drawn':'by its field'})
    png=io.BytesIO()
    Image.new('RGBA',(16,16),'#456789').save(png,'PNG')
    for name,ns,image,lang in (('Harvest-zg.jar','harvestcraft','potitem','item.potitem.name=Cooking Pot'),
                               ('Chisel-MC1.12.2-1.0.2.45.jar','chisel','chisel_diamond','item.chisel.chisel_diamond.name=Fine Chisel')):
        with zipfile.ZipFile(jars/name,'w') as jar:
            jar.writestr(f'assets/{ns}/textures/items/{image}.png',png.getvalue())
            jar.writestr(f'assets/{ns}/lang/en_us.lang',lang)
    labels={}
    gaps=draw(root/'home',jars,assets,write,labels)
    assert [gap.split(':')[0] for gap in gaps]==['produce_juicer'],gaps
    model=lambda name: json.loads((assets/f'models/item/{name}.json').read_text())
    texture=model('produce_pot')['textures']['layer0']
    assert (assets/'textures/block'/(texture.split('/')[1]+'.png')).read_bytes()==png.getvalue()
    assert model('stored_natura_wheat_flour')['textures']['layer0'].startswith('forge_unification:block/source_')
    assert model('stored_chisel_diamond')['parent'].endswith('handheld') and model('produce_mango')=={'drawn':'by its field'}
    assert labels['item.forge_unification.produce_pot']=='Cooking Pot' and labels['item.forge_unification.stored_chisel_diamond']=='Fine Chisel'
    assert labels['item.forge_unification.stored_natura_wheat_flour']=='Wheat Flour' and labels['item.forge_unification.produce_juicer']=='Juicer'
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('mod audit distinguishes shared assets, nested owners and legacy tile aliases',()=>{
    const result=spawnSync(uvCommand,[...uvPython,'-c',`
import runpy
audit=runpy.run_path('scripts/e2-port-audit.py')
def mod(key,*names):
    return dict(id=key,modIds=[key],namespaces=['minecraft',*names])
owners=audit['attribution']([mod('minecolonies'),mod('examplemod','a','common'),
                            mod('examplemod','b','common'),mod('opencomputers'),mod('extrautils2')])
assert set(owners[0])=={'minecolonies','structurize'}
assert owners[1]==['a'] and owners[2]==['b']
assert 'oc' in owners[3] and 'xu2' in owners[4]
assert not {'minecraft','examplemod','common'}.intersection(sum(owners.values(),[]))
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});

test('client pairing exports only verified module digests and requires an exported namespace',()=>{
    const artifact={id:'forge_utilities',version:'0.1.0',hash:'a'.repeat(64),file:'private'};
    const pair=modules=>clientRegistry({blocks:{},items:{'forge_utilities:torch':8}},{blocks:{}},modules);
    const result=pair([artifact]);
    assert.deepEqual(result.pairedModules.forge_utilities,{version:'0.1.0',sha256:artifact.hash});
    for(const bad of [[artifact,artifact],[{...artifact,hash:'invalid'}],[{...artifact,id:'unknown'}]])
        assert.throws(()=>pair(bad),/Invalid paired/);
});

test('stored equipment preserves source identity without changing numeric item registration',()=>{
    const key='forge_unification:stored_hammer',alias={source:{id:'example:hammer',name:'Hammer'}};
    const pair=(id,entry)=>clientRegistry({items:{[key]:42},blocks:{}},{blocks:{}},[],{[id]:entry});
    const view=pair(key,alias);
    assert.equal(view.items[key],42);
    assert.deepEqual(view.itemSources[key],alias);
    assert.throws(()=>pair('minecraft:stone',alias),/Invalid stored/);
    assert.throws(()=>pair(key,{source:{id:'example:hammer',name:'§cHammer'}}),/Invalid stored/);
});

test('rehearsal reads only source names from local stored goods and label files',t=>{
    const home=mkdtempSync(join(tmpdir(),'forge-item-labels-'));
    t.after(()=>rmSync(home,{recursive:true,force:true}));
    assert.deepEqual(storedItemSources(home),{});
    const world=join(home,'server/e2-lab'),lang=join(home,'material-pack/assets/forge_unification/lang');
    for(const dir of [world,lang])mkdirSync(dir,{recursive:true});
    writeFileSync(join(world,'recovered-items.json'),JSON.stringify({stored_food:{source:'test:food@3',single:true}}));
    writeFileSync(join(lang,'en_us.json'),JSON.stringify({'item.forge_unification.stored_food':'Bread'}));
    assert.deepEqual(storedItemSources(home),{'forge_unification:stored_food':{source:{id:'test:food',name:'Bread'}}});
});
