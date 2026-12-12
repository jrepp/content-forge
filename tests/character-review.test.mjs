// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,mkdirSync,cpSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {sha256} from '../scripts/asset-files.mjs';
import {CharacterReview} from '../scripts/workspace/character-review.mjs';
import {inputs} from '../scripts/workspace/native-render.mjs';
import {encodePNG} from '../producers/raster/png.mjs';

test('character review binds both views to current source, native exports and requested PNG hash',t=>{
    const repoRoot=mkdtempSync(join(tmpdir(),'forge-sheets-'));
    const pack='lantern_road',id='wizard',request={pack,id},root=join(repoRoot,'packs/lantern-road');
    const resources='src/main/resources/';
    for(const name of ['content-pack.json','source/sources.json','source/entities/wizard/model.bbmodel',
        resources+'lantern-road-provenance.json',resources+'assets/lantern_road']){
        cpSync('packs/lantern-road/'+name,join(root,name),{recursive:true});
    }
    const service=new CharacterReview({repoRoot});
    t.after(()=>{service.close();rmSync(repoRoot,{recursive:true,force:true});});
    const ctx=service.lookup(pack,id);
    assert.throws(()=>service.lookup(pack,'../wizard'),/character/);
    assert.throws(()=>service.start({...request,backend:'minosoft'},{role:'reviewer'}),/Author/);
    assert.throws(()=>service.start({...request,backend:'shell'},{role:'author'}),/backend/);
    const bytes=encodePNG(1,1,Buffer.from([20,40,60,255])),hash=sha256(bytes);
    const turnaround={sheet:'turnaround.png',sha256:hash};
    for(const backend of ['blockbench','minosoft']){
        const dir=join(ctx.root,backend);mkdirSync(dir,{recursive:true});
        writeFileSync(join(dir,turnaround.sheet),bytes);
        const data={schema:1,backend,pack,id,sourceSha256:ctx.actor.sourceSha256,turnaround,
            frontZ:1,front:180,inputs:inputs(ctx.owner,ctx.actor).manifest.files,clips:[{...turnaround,name:'idle',length:1}]};
        writeFileSync(join(dir,'manifest.json'),JSON.stringify(data));
        const query={pack,id,backend,...turnaround};
        assert.deepEqual(service.image(query),bytes);
        assert.throws(()=>service.image({...query,sheet:'../manifest.json'}),/Unknown/);
        assert.throws(()=>service.image({...query,sha256:'stale'}),/outdated/);
    }
    assert.equal(service.list(request).sheets.length,2);
    appendFileSync(join(ctx.root,'minosoft/turnaround.png'),' ');
    assert.throws(()=>service.image({...request,backend:'minosoft',...turnaround}),/sheet bytes/);
    appendFileSync(join(root,resources+'assets/lantern_road/animations/wizard.animation.json'),' ');
    assert.deepEqual(service.list(request).sheets.map(s=>s.backend),['blockbench']);
    appendFileSync(join(root,'source/entities/wizard/model.bbmodel'),' ');
    assert.equal(service.list(request).sheets.length,0);
    assert.equal(service.list(request).issues.length,2);
});
