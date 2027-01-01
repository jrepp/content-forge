// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {effectIndex,stageEffects} from '../scripts/e2-sound-effects.mjs';

test('composed game stages only verified local effects, retaining weights and aliases',t=>{
    const root=mkdtempSync(join(tmpdir(),'effects-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const overlay=join(root,'overlay');
    assert.equal(stageEffects(overlay,root),0);
    const entries={'block.hit':{sounds:['hit',{name:'hit',weight:3}]},'item.tap':{sounds:[{name:'block.hit',type:'event'}]}};
    const events={...entries,'music.game':{sounds:['music/test']},'music_disc.test':{sounds:['records/test']}};
    assert.throws(()=>effectIndex({'block.hit':{sounds:['../hit']}}));
    const objects={};
    const add=(name,data)=>{
        const hash=createHash('sha1').update(data).digest('hex');
        const dir=join(root,'objects',hash.slice(0,2));
        mkdirSync(dir,{recursive:true});
        writeFileSync(join(dir,hash),data);
        objects['minecraft/'+name]={hash,size:data.length};
        return join(dir,hash);
    };
    add('sounds.json',JSON.stringify(events));
    mkdirSync(join(root,'indexes'));
    const save=()=>writeFileSync(join(root,'indexes/1.20.4-12.json'),JSON.stringify({objects}));
    save();
    assert.equal(stageEffects(overlay,root),0);
    assert.equal(existsSync(overlay),false);
    const file=add('sounds/hit.ogg','test');
    save();
    assert.equal(stageEffects(overlay,root),1);
    assert.deepEqual(JSON.parse(readFileSync(join(overlay,'assets/minecraft/sounds.json'))),entries);
    writeFileSync(file,'oops');
    assert.throws(()=>stageEffects(join(root,'invalid'),root),/Damaged/);
});
