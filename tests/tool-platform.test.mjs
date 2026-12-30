// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import test from 'node:test';
import '../scripts/workspace/platform.js';

const forge=globalThis.ContentForge;

test('a replacement cancels descendants, removes listeners and unwinds resources once',async()=>{
    const root={},slot={},events=[],target=new EventTarget();
    forge.register('consumer',api=>{
        api.on('pick',value=>events.push(value));
        api.listen(target,'ping',()=>events.push('ping'));
        api.cleanup(()=>events.push('first'));
        api.cleanup(()=>events.push('second'));
    });
    forge.register('producer',async api=>{
        api.cleanup(()=>events.push('parent'));
        await api.mount('consumer',slot);
        return api;
    });
    forge.register('replacement',api=>api);
    const api=await forge.mount('producer',root);
    api.emit('pick',1);
    target.dispatchEvent(new Event('ping'));
    const next=await forge.mount('replacement',root);
    next.emit('pick',2);
    target.dispatchEvent(new Event('ping'));
    assert.deepEqual(events,[1,'ping','second','first','parent']);
    assert.ok(api.signal.aborted);
    assert.throws(()=>api.mount('consumer',slot),{name:'AbortError'});
    await forge.unmount(root);
    assert.ok(next.signal.aborted);
});

test('unmount interrupts pending setup and suppresses late publications',async()=>{
    const root={},seen=[],gate=Promise.withResolvers();
    const listen=event=>seen.push(event.detail);
    forge.events.addEventListener('late',listen);
    forge.register('pending',async api=>{
        await gate.promise;
        api.emit('late',1);
    });
    const ready=forge.mount('pending',root);
    await forge.unmount(root);
    await ready;
    gate.resolve();
    await Promise.resolve();
    forge.events.removeEventListener('late',listen);
    assert.deepEqual(seen,[]);
});

test('failed mounts dispose their resources and reject duplicate or unknown tools',async()=>{
    let disposed=0;
    forge.register('broken',async api=>{
        api.cleanup(()=>disposed++);
        throw Error('load failed');
    });
    assert.throws(()=>forge.register('broken',()=>{}),/Duplicate/);
    assert.throws(()=>forge.mount('missing',{}),/Unknown/);
    await assert.rejects(forge.mount('broken',{}),/load failed/);
    assert.equal(disposed,1);
});
