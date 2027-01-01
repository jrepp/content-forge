// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {mergeEnglish,stageEnglish} from '../scripts/e2-language.mjs';

test('restored labels fill missing translations without overwriting explicit UI blanks',t=>{
    const root=mkdtempSync(join(tmpdir(),'e2-labels-')), overlay=join(root,'overlay');
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    const name='assets/minecraft/lang/en_us.json', pack=join(root,name);
    mkdirSync(dirname(pack),{recursive:true});
    const overrides={'container.inventory':' '};
    writeFileSync(pack,JSON.stringify(overrides));
    assert.equal(stageEnglish(root,overlay,root),0);
    writeFileSync(join(root,'minecraft-client.jar'),'wrong version');
    assert.throws(()=>stageEnglish(root,overlay,root),/Unexpected local/);
    const base={'container.inventory':'Inventory','chat.type.advancement.task':'%s earned %s'};
    assert.equal(mergeEnglish(root,overlay,base),2);
    assert.deepEqual(JSON.parse(readFileSync(join(overlay,name))),{...base,...overrides});
    assert.deepEqual(JSON.parse(readFileSync(pack)),overrides);
    assert.throws(()=>mergeEnglish(root,overlay,base),{code:'EEXIST'});
});
