// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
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
assert convert(fluid,'forge_machinery:liquid_tank',counts) is None
gas['gasTank']['stored']['amount']=256001
assert convert(gas,'forge_machinery:gas_tank',counts) is None
assert counts['quarantinedTankContents']==2
assert counts['millibuckets:hydrogen']==250000
`],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
});
