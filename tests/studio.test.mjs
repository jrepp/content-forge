// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync,cpSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repoRoot} from '../scripts/config.mjs';
import {CharacterReview} from '../scripts/workspace/character-review.mjs';
import {registerStudy,copyStudy} from '../scripts/workspace/studies.mjs';
import {studio} from '../scripts/workspace/studio.mjs';

test('studio keeps core, authoring packs, and resolved bundle membership distinct',()=>{
    const result=studio({repoRoot});
    const pack=result.packs.find(p=>p.id==='ashen_winter');
    assert.equal(pack.kinds.structures,1);
    assert.ok(pack.reviewActors['ashen_winter:winter_arena'].includes('ash_regent'));
    assert.ok(result.bundles.find(b=>b.id==='forge').members.includes(pack.id));
    assert.equal(result.packs.find(p=>p.id==='core').kind,'core');
    assert.ok(!JSON.stringify(result.bundles).includes(repoRoot));
});
test('only verified, referenced studies publish and a failed import leaves the current pointer intact',t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-publish-'));
    const review=new CharacterReview({repoRoot:root});
    t.after(()=>{review.close();rmSync(root,{recursive:true,force:true});});
    const pack='ashen_winter',id='ash_regent';
    const source=join(root,'input'),output=join(root,'published-studies',pack,id,'blockbench');
    cpSync(join(repoRoot,'packs/ashen-winter/content-pack.json'),join(root,'packs/ashen-winter/content-pack.json'));
    cpSync(join(repoRoot,'packs/ashen-winter/source'),join(root,'packs/ashen-winter/source'),{recursive:true});
    cpSync(join(repoRoot,'producers/blockbench/entities/ash_regent/previews'),source,{recursive:true});
    cpSync(join(repoRoot,'packs/ashen-winter/src/main/resources'),join(root,'packs/ashen-winter/src/main/resources'),{recursive:true});
    const ctx=review.lookup(pack,id);
    writeFileSync(join(source,'private.log'),'excluded');
    copyStudy(review,ctx,'blockbench',source,output);
    assert.ok(!existsSync(join(output,'private.log')));
    const data=review.current(ctx,'blockbench').data;
    const clip=data.clips.find(c=>c.playback);
    for(const [sheet,sha256] of [[clip.sheet,clip.sha256],[clip.keys.sheet,clip.keys.sha256],[clip.playback.file,clip.playback.sha256]]){
        assert.deepEqual(review.image({pack,id,backend:'blockbench',sheet,sha256}),readFileSync(join(source,sheet)));
    }
    registerStudy(review,pack,id,source);
    const current=review.current(ctx,'blockbench').path;
    assert.notEqual(current,output);
    writeFileSync(join(source,clip.playback.file),'corrupt');
    assert.throws(()=>registerStudy(review,pack,id,source),/Invalid sheet bytes/);
    assert.equal(review.current(ctx,'blockbench').path,current);
    assert.throws(()=>registerStudy(review,pack,'raven',source),/identity/);
});
