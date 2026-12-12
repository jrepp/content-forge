// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';import assert from 'node:assert/strict';import {lockedFaceUV} from '../scripts/review/uv-lock.mjs';
test('UV lock keeps horizontal tiles aligned to world coordinates after a quarter turn',()=>{
 const el={from:[0,0,0],to:[8,8,8]};assert.deepEqual(lockedFaceUV(el,'up',{}, {y:90}),[[16,0],[8,0],[8,8],[16,8]]);
 const full={from:[0,0,0],to:[16,16,16]};assert.deepEqual(lockedFaceUV(full,'north',{}, {y:90}),[[16,16],[16,0],[0,0],[0,16]]);
 assert.deepEqual(lockedFaceUV(full,'up',{}, {x:90}),[[16,16],[16,0],[0,0],[0,16]]);
 assert.throws(()=>lockedFaceUV(el,'up',{}, {y:45}),/Unsupported/);
});
