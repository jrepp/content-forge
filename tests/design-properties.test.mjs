// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {readDesign,saveDesign,designKey} from '../scripts/review/design-properties.mjs';
test('design revisions retain prior properties and reject stale writes',t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-design-'));t.after(()=>rmSync(root,{recursive:true,force:true}));const path=join(root,'design.json'),entry={kind:'item',id:'minecraft:gold_ingot'};
    saveDesign(path,entry,{version:0,properties:{material:'gold'}});
    saveDesign(path,entry,{version:1,properties:{material:'hammered gold'}});
    const record=readDesign(path).assets[designKey(entry)];assert.equal(record.version,2);assert.equal(record.history[0].properties.material,'gold');assert.equal(record.properties.material,'hammered gold');
    assert.throws(()=>saveDesign(path,entry,{version:1,properties:{material:'stale'}}),/changed/);
    assert.throws(()=>saveDesign(path,entry,{version:2,properties:{unknown:'x'}}),/Unknown/);
    assert.equal(readDesign(path).assets[designKey(entry)].version,2);
});

test('item planning includes retained design revisions without claiming they were applied',async()=>{
    const {planFamilies}=await import('../scripts/item-families.mjs');
    const record={version:2,updatedAt:'2026-12-04T00:00:00Z',properties:{material:'gold'}};
    const queue={fingerprint:'queue',entries:[{target:'assets/minecraft/models/item/gold_ingot.json',resource:'minecraft:models/item/gold_ingot.json',disposition:'select'}]};
    const plan=planFamilies(queue,{schema:1,assets:{'item:minecraft:gold_ingot':record}});
    const item=plan.families[0].batches[0][0];assert.equal(item.id,queue.entries[0].resource);assert.deepEqual(item.design,record);assert.match(plan.designScope,/not evidence/);
});
