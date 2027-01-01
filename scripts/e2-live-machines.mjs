// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {setTimeout as pause} from 'node:timers/promises';

function upgraded(id, damage) {
    if (id === 'minecraft:reeds') return 'minecraft:sugar_cane';
    if (id === 'minecraft:log') return 'minecraft:' + ['oak','spruce','birch','jungle'][damage & 3] + '_log';
    return id;
}

// A separate registration audit checks the offline plan. Here the real server
// must report the planned machine and each saved slot after DataFixer upgrades.
export async function checkLiveMachines(rows, commands) {
    const chunks = new Set(), machines = [], slots = [];
    for (const [dimension,x,y,z,id,items] of rows) {
        const level = {'.':'minecraft:overworld', 'DIM-1':'minecraft:the_nether', DIM1:'minecraft:the_end'}[dimension]
            ?? dimension.replace(/^dimensions\/artemis\//, 'artemis:');
        if (!/^(minecraft|artemis):[a-z0-9_]+$/.test(level) || ![x,y,z].every(Number.isSafeInteger)
            || !/^forge_utilities:[a-z0-9_]+$/.test(id)) throw Error('Invalid machine plan');
        const prefix = 'execute in ' + level + ' ', pos = [x,y,z].join(' ');
        chunks.add(prefix + 'run forceload add ' + [Math.floor(x/16)*16, Math.floor(z/16)*16].join(' '));
        machines.push(prefix + 'if block ' + pos + ' ' + id);
        for (const [slot,name,count,damage] of items) {
            if (!/^[a-z0-9_]+:[a-z0-9_./-]+$/.test(name) || ![slot,count,damage].every(Number.isSafeInteger))
                throw Error('Invalid inventory plan');
            const item = upgraded(name, damage);
            slots.push(prefix + 'if data block ' + pos + ' Items[{Slot:' + slot + 'b,id:"' + item + '",Count:' + count + 'b}]');
        }
    }
    if (!machines.length) throw Error('No machines in rehearsal');
    const release = [];
    try {
        for (const load of chunks) {
            const [reply] = await commands([load]);
            if (reply.response.startsWith('Marked chunk')) release.push(load.replace('forceload add', 'forceload remove'));
            else {
                // Adding an existing ticket can return a generic no-op error.
                // Confirm the ticket without taking ownership of it.
                const [query] = await commands([load.replace('forceload add', 'forceload query')]);
                if (!query.response.startsWith('Chunk ') || !query.response.includes(' is marked for force loading'))
                    throw Error('Could not load rehearsal chunk');
            }
        }
        let mismatches;
        for (let attempt = 0; attempt < 12; attempt++) {
            await pause(750);
            mismatches = 0;
            const all = [...machines, ...slots];
            for (let i = 0; i < all.length; i += 16) {
                const batch = all.slice(i, i+16);
                const replies = await commands(batch);
                mismatches += batch.length - replies.filter(r => r.response.startsWith('Test passed')).length;
            }
            if (!mismatches) return {machines: machines.length, slots: slots.length, mismatches};
        }
        throw Error(mismatches + ' machine or inventory checks failed');
    } finally {
        const failures = [];
        for (const cmd of release) {
            try {
                const [reply] = await commands([cmd]);
                if (!reply.response.startsWith('Unmarked chunk')) throw Error('Could not release rehearsal chunk');
            } catch (error) { failures.push(error); }
        }
        if (failures.length) throw new AggregateError(failures, 'Rehearsal chunk cleanup failed');
    }
}
