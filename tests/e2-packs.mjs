// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {loadStackTargets} from '../scripts/stack-targets.mjs';

export function expectedE2Packs(config) {
    const target = loadStackTargets(config).stacks.find(s => s.id === 'enigmatica_2_179');
    // These dependencies are supplied by the client or loader, outside the content catalog.
    const external = new Set(['sodium', 'iris', 'fabric', 'geckolib']);
    return new Set(target.entries.flatMap(slot => slot.packages ?? []).filter(id => !external.has(id)));
}
