// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Apply pack-specific joinery corrections only to the preview export. Keep original
// source projects and material bindings (including the separate lit still) intact.
import {existsSync, readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {repoRoot} from './config.mjs';
import assert from 'node:assert/strict';

const root = join(repoRoot, 'work/vista-stage3/overlay');
const previous = join(repoRoot, 'work/vista-stage1/overlay');
const sha = data => createHash('sha256').update(data).digest('hex');
const files = {};
const repairs = {
    round_window(parts) {
        parts[16].to[1] = 2;
        parts[14].from[2] = 1;
        parts[14].to[2] = 1.625;
    },
    rib_fence(parts) {
        // Lashings wrap around the ribs, including the rear face.
        for (const index of [5, 9, 13, 17]) parts[index].to[2] = 8.25;
    },
    reed_still(parts) {
        parts[8].from[1] = 11.5;
    },
    turf_cap(parts) {
        // Let the tuft ends hang in front of the soil face.
        for (const index of [5, 6, 7]) {
            parts[index].from[2] = -.25;
            parts[index].to[2] = .25; parts[index].to[1] = 5.875;
        }
    },
    wheel_lower_corner(parts) { parts[1].to[0] = 8.75; },
    wheel_upper_corner(parts) { parts[1].to[0] = 8.75; },
    wheel_hub(parts) {
        // Lap the vertical spoke through the horizontal beam.
        parts[3].from[2] = 6.25;
        parts[3].to[2] = 9.75;
    },
    oak_post(parts) {
        parts[1].from[0] = 1.25; parts[1].to[0] = 2;
        parts[2].from[0] = 14; parts[2].to[0] = 14.75;
    },
    trestle_table(parts) {
        parts[4].from[0] = 4;
        parts[4].to[0] = 12;
        // Put the seam strip on top of the plank.
        parts[6].from[1] = 12;
        parts[6].to[1] = 12.125;
    },
    flour_sacks(parts) {
        // Change the height of the front bag shoulder and seat its neck and twine.
        parts[1].to[1] = 7.75;
        parts[3].from[1] += .125; parts[7].from[1] += .125;
        for (const index of [2, 3]) {
            parts[index].from[1] -= .25;
            parts[index].to[1] -= .25;
        }
    }
};
for (const [name, repair] of Object.entries(repairs)) {
    const ns = ['rib_fence','reed_still'].includes(name) ? 'seven_kettles' : 'lantern_road';
    const target = 'assets/'+ns+'/models/block/'+name+'.json';
    const base = existsSync(join(previous,target)) ? previous :
        join(repoRoot,'packs',ns.replace('_','-'),'src/main/resources');
    const input = readFileSync(join(base,target));
    const model = JSON.parse(input);
    repair(model.elements);
    for (const el of model.elements) {
        assert.ok(el.from.every((x,i)=>x>=-16 && x<el.to[i] && el.to[i]<=32), name);
    }
    const data = JSON.stringify(model,null,2)+'\n';
    mkdirSync(dirname(join(root,target)),{recursive:true});
    writeFileSync(join(root,target),data);
    files[target]={producer:'vista-geometry',recipe:name,sourceSha256:sha(input),sha256:sha(data)};
}
writeFileSync(join(root,'.producers.json'),JSON.stringify(files,null,2)+'\n');
