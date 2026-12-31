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
ids = n.List[n.Compound]([entry('minecraft:air',0),entry('first:machine',257),entry('second:pipe',514)])
registry = n.Compound({'minecraft:blocks': n.Compound({'ids':ids})})
n.File({'FML': n.Compound({'Registries':registry})}).save(root/'level.dat', gzipped=True)
section=n.Compound({'Blocks': n.ByteArray([1,2,1]+[0]*4093),'Add': n.ByteArray([33,1]+[0]*2046),'Data': n.ByteArray([35,4]+[0]*2046)})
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
