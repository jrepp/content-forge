// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {foundryPlayer} from '../scripts/acceptance/foundry-player.mjs';

test('foundry player probe validates the game port before opening a protocol client',async()=>{
    let invoked=false;
    await assert.rejects(foundryPlayer({port:0,run:async()=>{invoked=true;return [];}}),/valid game server port/);
    assert.equal(invoked,false);
});

test('foundry player probe rejects a missing RCON runner before connecting',async()=>{
    await assert.rejects(foundryPlayer({port:25565}),/run must be the RCON array runner/);
});
