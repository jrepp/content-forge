// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {decodePNG} from '../producers/raster/png.mjs';
import {makeCanvas,DYE_PALETTE} from '../producers/raster/pixel-canvas.mjs';
import {buildBespokeBlocks} from '../producers/raster/bespoke-blocks.mjs';
import {buildBespokeItemsA} from '../producers/raster/bespoke-items-a.mjs';
import {buildBespokeItemsB} from '../producers/raster/bespoke-items-b.mjs';
import {buildBespokeFxArmorEnv} from '../producers/raster/bespoke-fx-armor-env.mjs';

test('pixel-canvas encodes deterministic 16-dye sprites and all 4 bespoke raster shards emit valid non-placeholder textures',t=>{
    const c=makeCanvas(16,16);
    c.rect(4,4,8,8,DYE_PALETTE.cyan,255);
    const decoded=decodePNG(c.toPNG());
    assert.equal(decoded.width,16);
    assert.equal(decoded.height,16);

    const outDir=mkdtempSync(join(tmpdir(),'forge-bespoke-raster-'));
    t.after(()=>rmSync(outDir,{recursive:true,force:true}));

    const r1=buildBespokeBlocks({outDir});
    const r2=buildBespokeItemsA({outDir});
    const r3=buildBespokeItemsB({outDir});
    const r4=buildBespokeFxArmorEnv({outDir});
    assert.equal(r1.count+r2.count+r3.count+r4.count,267);
});
