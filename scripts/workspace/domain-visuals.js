// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// All glyphs use a 24-unit viewBox. Colors describe kinds, never approval.
export const domainVisuals=Object.freeze({
    pack:['mint','M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5'],
    asset:['sky','M3 4h18v16H3z M3 17l5-5 4 4 3-3 6 6 M16 8h1v1h-1z'],
    design:['gold','M4 16L17 3l4 4L8 20l-5 1z M14 6l4 4 M4 16l4 4'],
    family:['sky','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
    candidate:['lilac','M12 2l9 10-9 10-9-10z M8 12l3 3 5-6'],
    cohort:['lilac','M12 2L2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5'],
    'cohort-entry':['lilac','M3 4h18v16H3z M7 12l3 3 7-7'],
    'stack-slot':['mint','M3 3h7v6H3z M14 15h7v6h-7z M6 9v9h8 M10 6h8v9'],
    directive:['gold','M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 12h8 M8 16h5'],
    reference:['gold','M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15'],
    runtime:['sky','M3 3h18v7H3z M3 14h18v7H3z M7 6.5h1 M7 17.5h1'],
    job:['sky','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2'],
    actor:['lilac','M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a8 6 0 0 1 16 0v2'],
    clip:['lilac','M4 3h16v18H4z M10 9l5 3-5 3z M4 7h16 M4 17h16'],
    'world-biome':['leaf','M12 2l-7 9h3l-5 7h18l-5-7h3z M12 18v4'],
    'world-scene':['leaf','M2 20L10 6l5 9 3-5 5 10z M17 5a2 2 0 1 1 4 0 2 2 0 1 1-4 0'],
    corner:['leaf','M3 5l9 5 9-5v12l-9 5-9-5z M12 10v12 M3 17l9-5 9 5'],
    story:['gold','M4 4h16 M4 9h10 M4 14h16 M4 19h10'],
    passage:['gold','M5 2h10l4 4v16H5z M8 10h8 M8 14h8 M8 18h5'],
    subject:['lilac','M3 5h18v14H3z M11 11a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M6 16h6 M15 10h3 M15 14h3'],
    lore:['lilac','M12 3a6 6 0 0 0-3 11v3h6v-3a6 6 0 0 0-3-11 M9 20h6'],
    filter:['muted','M3 5h18 M6 12h12 M9 19h6'],
    status:['muted','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 5-6'],
    palette:['lilac','M12 3a9 9 0 1 0 0 18c4 0-2-6 4-6h1c7 0 4-12-5-12z M7 11h1 M11 7h1 M16 9h1']
});
export function visualFor(kind){
    if(!Object.hasOwn(domainVisuals,kind))throw Error('Unknown visual domain '+kind);
    return domainVisuals[kind];
}
export function createPicker(kind){
    visualFor(kind);
    const node=document.createElement('select');
    node.dataset.domain=kind;
    return node;
}
