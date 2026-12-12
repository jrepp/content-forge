// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {sha256} from '../asset-files.mjs';
import {constructionCoverage} from '../construction-coverage.mjs';
import {constructionProductionStatus} from '../construction-production.mjs';
import {constructionStatus} from '../construction.mjs';
const reports=['construction-slabs','construction-slab-items','construction-fences','construction-fence-items','construction-logs','construction-log-items','construction-log-textures','construction-logs-composed','construction-trapdoors','construction-trapdoor-items','construction-trapdoor-textures'];
function galleryEntries(root) {
    const path=join(root,'work/construction/gallery.json');if(!existsSync(path))return [];
    const gallery=JSON.parse(readFileSync(path));
    if(gallery.schema!==1||!Array.isArray(gallery.reports)||gallery.reports.length>256||gallery.reports.some(r=>!/^construction-[a-z0-9-]+$/.test(r.id)||!/^[a-f0-9]{64}$/.test(r.sha256)))throw new Error('Invalid construction gallery');
    return gallery.reports;
}
export function constructionReport(root,id) {
    const pinned=galleryEntries(root).find(r=>r.id===id);
    if(!reports.includes(id)&&!pinned)throw new Error('Unknown construction review');
    const base=join(root,'work/reviews',id),record=JSON.parse(readFileSync(base+'.json'));
    const bytes=readFileSync(base+'.html');
    if(sha256(bytes)!==record.sheetSha256||(pinned&&pinned.sha256!==record.sheetSha256))throw new Error('Construction review snapshot changed');
    return {bytes,record};
}
export function constructionDashboard(root) {
    const path=join(root,'work/construction/queue.json');
    if(!existsSync(path))return {available:false,reviews:[],jobs:[]};
    let plan=JSON.parse(readFileSync(path)),warning=null;
    try {plan=existsSync(join(root,'work/construction/production.json'))?constructionProductionStatus(plan,JSON.parse(readFileSync(join(root,'recipes/construction.json'))),JSON.parse(readFileSync(join(root,'work/construction/production.json')))):constructionStatus(plan,JSON.parse(readFileSync(join(root,'work/construction/latest.json'))));if(plan.production?.invalid.length)warning='Some recorded candidates failed integrity or property checks';}
    catch(error){warning=error.message;}
    let coverage=null;
    try{coverage=constructionCoverage(plan,JSON.parse(readFileSync(join(root,'recipes/construction.json'))));}catch(error){warning=[warning,error.message].filter(Boolean).join('; ');}
    const reviews=[],gallery=galleryEntries(root),currentFingerprints=new Set(plan.jobs.map(j=>j.candidate?.fingerprint).filter(Boolean));
    for(const id of new Set([...reports,...galleryEntries(root).map(r=>r.id)])) {
        if(!existsSync(join(root,'work/reviews',id+'.json')))continue;
        try {const {record}=constructionReport(root,id),meta=gallery.find(r=>r.id===id);reviews.push({id,family:meta?.family||null,kind:meta?.kind||null,members:meta?.members||[],currentInputs:currentFingerprints.has(meta?.candidate),title:record.title,snapshot:record.snapshot,url:`/api/construction/reviews/${id}`,qualification:'Retained studio snapshot; consumer acceptance and human approval remain separate'});}
        catch(error){reviews.push({id,title:id,error:error.message});}
    }
    return {available:true,coverage,production:plan.production||null,counts:plan.counts,qualification:plan.qualification,queueFingerprint:plan.queueFingerprint,warning,jobs:plan.jobs,reviews};
}
