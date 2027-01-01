// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('Forestry leaf pages use the property count, decorative width and filtered fruit order',()=>{
    check(`
import runpy
resolve=runpy.run_path('scripts/e2-forest-leaves.py')['resolve']
for flags in (0,4,8,12):
    assert resolve('forestry','leaves.default.2',flags+1)==('Maple',0xd4f425,'maple',None)
    assert resolve('forestry','leaves.default.fruit.0',flags+3)[0]=='Cherry'
    assert resolve('extratrees','leaves.default.20',flags+2)[0]=='Juniper'
    assert resolve('extratrees','leaves.default.fruit.11',flags+2)==('Juniper',0x90b149,'conifers',('extratrees:blocks/fruit/tiny',0x606372))
assert resolve('forestry','leaves.default.8',9)[0]=='Papaya'
assert resolve('forestry','leaves.default.8',10)[0]=='Date'
assert resolve('forestry','leaves.default.fruit.1',9)[0]=='Plum'
assert resolve('forestry','leaves.decorative.0',9)[0]=='Maple'
assert resolve('forestry','leaves.default.99',1) is None
assert resolve('extratrees','leaves.default.0',1) is None
assert resolve('extratrees','logs.3',0) is None
`);
});

test('Extra Trees composes tinted fruit on verified Forestry sprites and records missing tile genomes',()=>{
    check(`
import hashlib,io,json,runpy,tempfile,zipfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image
adapt=runpy.run_path('scripts/e2-forest-leaves.py')['adapt']
with tempfile.TemporaryDirectory() as directory:
    assets=Path(directory)
    for name in ('models/block','blockstates','textures/block'):
        (assets/name).mkdir(parents=True)
    def write(path,payload):
        path.write_text(json.dumps(payload))
    def png(overlay):
        out=io.BytesIO()
        image=Image.new('RGBA',(16,16),(255,255,255,0 if overlay else 77))
        if overlay:
            image.putpixel((0,0),(255,255,255,255))
        image.save(out,format='PNG')
        return out.getvalue()
    def archive(ns,texture,overlay):
        path=assets/(ns+'.jar')
        with zipfile.ZipFile(path,'w') as source:
            source.writestr('assets/'+ns+'/textures/blocks/'+texture+'.png',png(overlay))
        return path,dict(namespace=ns,archive=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
    forestry,fs=archive('forestry','leaves/deciduous.fancy',False)
    extra,es=archive('extratrees','fruit/tiny',True)
    rows={'test:unknown':dict(legacy='forestry:leaves',variant=0),
          'test:plain':dict(legacy='extratrees:leaves.default.20',variant=0),
          'test:ripe':dict(legacy='extratrees:leaves.default.fruit.11',variant=8)}
    traits={key:{} for key in rows}
    adapt(forestry,rows,traits,assets,write,fs)
    origin=rows['test:unknown']['original']
    assert origin['fallback']=='missing_tree_genome' and 'species' not in origin
    with patch.dict(adapt.__globals__,forestry_spec=lambda:fs):
        adapt(extra,rows,traits,assets,write,es)
        forestry.write_bytes(b'bad archive')
        try:
            adapt(extra,rows,traits,assets,write,es)
            raise AssertionError('stale paired archive accepted')
        except ValueError as exc:
            assert 'version mismatch' in str(exc)
    for name in ('plain','ripe'):
        row=rows['test:'+name]
        assert row['forest_leaves'] and row['original']['species']=='Blueberry'
        assert row['original']['leafArchiveSha256']==fs['sha256']
        assert row['original']['archiveSha256']==es['sha256']
        assert row['family']==traits['test:'+name]['surface']=='canopy'
        model=json.loads((assets/'models/block'/(name+'.json')).read_text())
        file=assets/'textures'/(model['textures']['all'].split(':')[1]+'.png')
        assert file.stem=='source_'+hashlib.sha256(file.read_bytes()).hexdigest()
        with Image.open(file) as image:
            assert image.getpixel((1,1))==(114,199,80,77)
            assert image.getpixel((0,0))==((96,147,190,255) if name=='ripe' else (114,199,80,77))
`);
});
