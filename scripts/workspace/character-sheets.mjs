// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {renderCharacterSheets} from './sheet-renderer.mjs';
import {CharacterReview} from './character-review.mjs';
import {registerStudy} from './studies.mjs';
export {sampleTimes,renderCharacterSheets} from './sheet-renderer.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const [pack, id, output, ...extra] = process.argv.slice(2);
    const playback = extra[0]==='--playback';
    if(playback) extra.shift();
    if (!pack || !id || !output || extra.length)
        throw new Error('Usage: node scripts/workspace/character-sheets.mjs PACK CHARACTER OUTPUT_DIRECTORY [--playback]');
    const manifest = await renderCharacterSheets(pack, id, output, undefined, {playback});
    const review=new CharacterReview();
    try{registerStudy(review,pack,id,output);}finally{review.close();}
    console.log(`Rendered ${manifest.clips.length} animation sheets and ${manifest.turnaround.views.length} turnaround views for ${pack}/${id}`);
}
