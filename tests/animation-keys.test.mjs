// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {keyTimes,keyPlan,motionCues} from '../scripts/review/animation-keys.mjs';

const animator=(...times)=>({keyframes:times.map(time=>({time}))});
test('authored times preserve sub-tick keys and both endpoints across bones',()=>{
    const clip={name:'drink',length:1.6,animators:{a:animator(1.55,0,.033),b:animator(.033,1.6)}};
    assert.deepEqual(keyTimes(clip),[0,.033,1.55,1.6]);
    assert.throws(()=>keyPlan([clip,clip]),/Duplicate/);
    assert.throws(()=>keyTimes({...clip,length:1}),/Out-of-range/);
    assert.throws(()=>keyTimes({...clip,animators:{a:animator(...Array.from({length:32},(_,i)=>i/100))}}),/32/);
});
test('motion cues flag static samples, holds and one-tick snaps',()=>{
    const pixels=(...values)=>values.map(n=>Buffer.from([n]));
    const keyframes=[0,1].map(i=>({time:1.55+i*.05,channel:'rotation',data_points:[{x:i*80}]}));
    assert.match(motionCues({},pixels(4,4,4,4)).join(),/No visible/);
    const issues=motionCues({animators:{arm:{name:'arm',keyframes}}},pixels(0,1,1,1,1,2));
    assert.match(issues.join(),/Held pose/);
    assert.match(issues.join(),/arm rotates/);
    assert.deepEqual(motionCues({},pixels(0,1,2,1,0)),[]);
});
