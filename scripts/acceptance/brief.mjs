// Copyright (C) 2027 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {doorCycles,cropCycles} from './behavior.mjs';
import {stations} from './stations.mjs';

const compare=(a,b)=>a<b?-1:a>b?1:0;

/** Build a reproducible, privacy-safe handoff for one namespace shard. */
export function agentBrief(lab,{parts=1,part=1,mods=[]}={}){
    if(!lab?.groups||typeof lab.groups[Symbol.iterator]!=='function')throw new TypeError('agentBrief needs a loaded lab with namespace groups.');
    if(!Number.isInteger(parts)||parts<1||parts>128||!Number.isInteger(part)||part<1||part>parts)throw new Error('part must be between 1 and parts (1–128).');
    if(!Array.isArray(mods)||mods.some(m=>typeof m!=='string'))throw new TypeError('mods must be an array of namespace names.');
    const requested=[...new Set(mods)].sort();
    for(const mod of requested)if(!lab.groups.has(mod))throw new Error('Unknown mod namespace.');
    const all=[...lab.groups].map(([namespace,rows])=>{
        const placements=rows.reduce((n,r)=>n+(Number.isFinite(r.count)?r.count:0),0);
        return {namespace,rows,items:rows.length,placements,pages:Math.max(1,Math.ceil(rows.length/12))};
    }).filter(x=>!requested.length||requested.includes(x.namespace));
    if(!all.length)throw new Error('No block namespaces available for this selection.');
    if(parts>all.length)throw Error('Use at most one agent per selected namespace.');
    // Greedy longest workload first, stable namespace tie-break, then pick the
    // lightest shard. The resulting partition is deterministic and disjoint.
    const bins=Array.from({length:parts},(_,i)=>({part:i+1,workload:0,namespaces:[]}));
    for(const item of [...all].sort((a,b)=>b.pages-a.pages||b.items-a.items||compare(a.namespace,b.namespace))){
        bins.sort((a,b)=>a.workload-b.workload||a.part-b.part);
        const bin=bins[0];bin.namespaces.push(item.namespace);bin.workload+=item.pages;
    }
    const selected=bins.find(b=>b.part===part);
    selected.namespaces.sort();
    const data=all.filter(x=>selected.namespaces.includes(x.namespace)).sort((a,b)=>compare(a.namespace,b.namespace));
    const available=stations(selected.namespaces);
    const coverage=new Map(lab.coverage.summary().mods.map(m=>[m.id,m]));
    const cycles=lab.registry?doorCycles(lab.groups,lab.registry,selected.namespaces):[];
    const harvest=lab.crops?cropCycles(lab.groups,lab.registry,selected.namespaces,lab.crops):[];
    const commands=data.map(({namespace:mod,pages,rows})=>{
        const {passed,failed,untested,firstFailedPage,firstUntestedPage}=coverage.get(mod);
        const reviewIndex=rows.findIndex(row=>row.art==='Review');
        const review=rows.filter(row=>row.art==='Review').length;
        const next=firstFailedPage??firstUntestedPage??Math.max(0,Math.floor(reviewIndex/12));
        const action=failed||untested?'test':'preview';
        const doors=cycles.filter(c=>c.mod===mod).length;
        const crops=harvest.filter(c=>c.mod===mod).length;
        const probes=doors||crops?{doors,...(crops?{crops}:{}),...(doors?{power:`node scripts/mod-lab.mjs behavior ${mod}`}:{}),player:`node scripts/mod-lab.mjs interact ${mod}`}:null;
        return {mod,pages,passed,failed,untested,review,probes,nextPage:next,next:`node scripts/mod-lab.mjs ${action} ${mod} ${next}`,
            launch:`node scripts/mod-lab.mjs launch ${mod} ${next}`};
    }).sort((a,b)=>b.failed-a.failed||b.untested-a.untested||b.review-a.review||compare(a.mod,b.mod));
    const countArt={Source:0,'Server match':0,Module:0,Adapter:0,Review:0};
    for(const d of data)for(const row of d.rows)countArt[row.art]=(countArt[row.art]||0)+1;
    return {
        schema:1,inventory:lab.coverage.digest,part,parts,selection:requested.length?'requested-mods':'all-namespaces',
        shard:{namespaces:selected.namespaces,workloadPages:selected.workload,counts:{namespaces:data.length,blocks:data.reduce((n,x)=>n+x.items,0),placements:data.reduce((n,x)=>n+x.placements,0),pages:data.reduce((n,x)=>n+x.pages,0)}},
        namespaceCounts:data.map(({namespace,items,placements,pages})=>({namespace,blocks:items,placements,pages})),
        sourceArt:{byBlock:countArt,meaning:{Source:'original material metadata present', 'Server match':'archive hash matches staged server art',Module:'no source material metadata',Adapter:'adapter metadata present',Review:'source provenance needs review'}},
        functionalStations:{available},
        commands,
        visualGameplayFollowup:{mods:selected.namespaces,steps:['Review each assigned mod in-game for visual quality and gameplay behavior.','Keep one writer per private lab. Give parallel test runs independent staging roots.']},
        evidenceCaveats:['Placement readback confirms registry states and fixture placement only.','Station probes cover only the listed functional stations; smeltery casting needs an optional player fixture.','Source-art labels describe provenance metadata and do not establish visual quality.','This handoff is planning output; it is not consumer capture or release approval.']
    };
}
