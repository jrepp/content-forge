// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {uvCommand,uvPython} from '../scripts/python.mjs';

function check(source){
    const result=spawnSync(uvCommand,[...uvPython,'-c',source],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
}

test('private staging verifies nested libraries, ignores symlinks and never publishes partial sets',()=>{
    check(`
import hashlib, runpy, tempfile, zipfile
from pathlib import Path
stage=runpy.run_path('scripts/e2-adapters.py')['stage_pins']
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    mods=root/'mods'
    mods.mkdir()
    source=root/'source'
    with zipfile.ZipFile(source,'w') as jar:
        jar.writestr('META-INF/libraries/structurize-fixture.jar',b'library')
    link=mods/'arbitrary.jar'
    link.symlink_to(source)
    digest=hashlib.sha256(source.read_bytes()).hexdigest()
    pins={'parent.jar':digest,'alias.jar':digest,'structurize.jar':hashlib.sha256(b'library').hexdigest()}
    def attempt():
        return stage(root,mods,pins,'parent.jar')
    def reject(message):
        try: attempt()
        except ValueError as e: assert message in str(e)
        else: raise AssertionError('staging should fail')
    reject('Missing pinned builds')
    assert not (root/'jars').exists()
    (mods/'second.jar').write_bytes(source.read_bytes())
    pins['structurize.jar']='0'*64
    reject('Missing pinned builds')
    assert not (root/'jars').exists()
    pins['structurize.jar']=hashlib.sha256(b'library').hexdigest()
    assert attempt()==dict(files=3,uniqueArchives=2)
    reject('fresh preview')
    assert (root/'jars/structurize.jar').read_bytes()==b'library'
    assert (root/'jars/alias.jar').read_bytes()==source.read_bytes()
`);
});
