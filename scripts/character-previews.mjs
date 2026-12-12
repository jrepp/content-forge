// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync} from 'node:fs';
import {loadConfig} from './config.mjs';
import {selectContentPack} from './content-packs.mjs';
import {CharacterReview} from './workspace/character-review.mjs';

const [pack,id,renderer='both',...extra]=process.argv.slice(2);
if(!pack||!id||extra.length||!['blockbench','minosoft','both'].includes(renderer))
    throw Error('Usage: node scripts/character-previews.mjs PACK CHARACTER|all [blockbench|minosoft|both]');
const owner=selectContentPack(loadConfig(),pack);
const ids=id!=='all'?[id]:pack==='core'?['wizard']:Object.keys(JSON.parse(readFileSync(owner.sourceIndex)).entities);
const renderers=renderer==='both'?(pack==='core'?['blockbench']:['blockbench','minosoft']):[renderer];
const service=new CharacterReview();
try {
    for(const name of ids)for(const backend of renderers)try {
        const ctx=service.lookup(pack,name);
        await service.render(ctx,backend);
        const {path,data}=service.current(ctx,backend);
        console.log(JSON.stringify({pack,id:name,backend,path,clips:data.clips.length}));
    }catch(error){
        console.error(pack,name,backend,error.message);
        process.exitCode=1;
    }
}finally{service.close();}
