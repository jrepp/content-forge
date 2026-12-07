// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {findEngineCaptures} from '../scripts/review/engine-evidence.mjs';

test('engine captures require matching dependencies and verified image bytes',t=>{
    const root=mkdtempSync(join(tmpdir(),'engine-evidence-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
    const id='a'.repeat(64),image=Buffer.from([137,80,78,71,13,10,26,10,1]),hash=createHash('sha256').update(image).digest('hex');mkdirSync(join(root,id));
    const bundle={manifest:{schema:1,kind:'content-forge-minosoft-evidence',candidate:id,compositionFingerprint:'composition',selectedTargets:[{path:'model',sha256:'model-hash'},{path:'texture',sha256:'texture-hash'}],captures:[{member:'minecraft:test',target:'model',image:'test.png'}],files:[{path:'test.png',sha256:hash}]},files:[{path:'test.png',base64:image.toString('base64')}]};
    const path=join(root,id,'evidence.json'),entry={id:'minecraft:test',dependencies:[{target:'model',sha256:'model-hash'},{target:'texture',sha256:'texture-hash'}]};
    writeFileSync(path,JSON.stringify(bundle));assert.equal(findEngineCaptures(entry,root).length,1);
    assert.equal(findEngineCaptures({...entry,dependencies:[...entry.dependencies,{target:'parent',sha256:'missing'}]},root).length,0);
    bundle.files[0].base64=Buffer.from('wrong').toString('base64');writeFileSync(path,JSON.stringify(bundle));assert.equal(findEngineCaptures(entry,root).length,0);
});
