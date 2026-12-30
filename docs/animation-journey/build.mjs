// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tokenCss} from '../../scripts/workspace/design-tokens.mjs';
import {CharacterReview} from '../../scripts/workspace/character-review.mjs';
import {repoRoot} from '../../scripts/config.mjs';

const service=new CharacterReview(),data={};
for(const [pack,id] of [['lantern_road','wizard'],['seven_kettles','glass_widow']]){
    const {sheets,issues}=service.list({pack,id});
    if(issues.length||sheets.length!==2)throw Error('Build current previews for '+pack+'/'+id+' first. '+issues.join(' '));
    data[id]={};
    for(const s of sheets){
        const clips={};
        for(const f of [s.turnaround,...s.clips.filter(c=>['idle','walk'].includes(c.name.split('.').at(-1)))]){
            const bytes=service.image({pack,id,backend:s.backend,...f});
            const times=f.times??f.samples?.map(v=>v.seconds);
            const angles=f.yaws??f.views?.map(v=>v.angle);
            if((times??angles).length!==8)throw Error('Expected eight poses');
            let keys;
            if(f.name){
                if(!f.keys)throw Error('Render key poses for '+id+' '+f.name);
                const image=service.image({pack,id,backend:s.backend,...f.keys});
                keys={times:f.keys.times,sha:f.keys.sha256,image:'data:image/png;base64,'+image.toString('base64')};
            }
            clips[f.name?.split('.').at(-1)??'turn']={times,angles,keys,length:f.length,sha:f.sha256,
                image:'data:image/png;base64,'+bytes.toString('base64')};
        }
        data[id][s.backend]={clips,source:s.sourceSha256};
    }
    const {blockbench, minosoft}=data[id];
    if(!blockbench.source || blockbench.source!==minosoft.source)throw Error('Different revisions for '+id);
    for(const name of ['walk','idle']){
        const a=blockbench.clips[name], b=minosoft.clips[name];
        if(!a.times || !b.times || !(Math.abs(a.length-b.length)<0.001) ||
            !a.times.every((t,i)=>Math.abs(t-b.times[i])<0.001))throw Error('Unmatched samples for '+id+'/'+name);
    }
}
service.close();
writeFileSync(new URL('sample.json',import.meta.url),JSON.stringify(data)+'\n');
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const dest=join(repoRoot,'work/reviews/animation-journey');
mkdirSync(dest,{recursive:true});
const page=read('index.html').replace('/* style */',()=>tokenCss({standalone:true})+read('journey.css')).replace('/* data */{}',()=>JSON.stringify(data)).replace('/* interaction */',()=>read('../../scripts/workspace/journey-map.js')+read('journey.js'));
writeFileSync(join(dest,'index.html'),page);
writeFileSync(join(dest,'map.html'),page.replace('data-start="start"','data-start="map"'));
console.log(dest);
