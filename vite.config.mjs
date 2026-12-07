// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';
import {readdirSync,readFileSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {findEngineCaptures} from './scripts/review/engine-evidence.mjs';
import {readDesign,saveDesign,designKey} from './scripts/review/design-properties.mjs';

const root=join(process.cwd(),'work/reviews');
const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function readReview(id) {
    if(!idPattern.test(id)) throw new Error('Invalid review ID');
    const base=realpathSync(root);
    const read=extension=>{const path=realpathSync(join(base,`${id}.${extension}`)),rel=relative(base,path);if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('Review file outside review directory');return readFileSync(path);};
    const html=read('html'),metadata=read('json'),evidence=JSON.parse(metadata);
    if(evidence.schema!==1||evidence.id!==id||!Array.isArray(evidence.entries)||evidence.sheetSha256!==createHash('sha256').update(html).digest('hex')||!/^[a-f0-9]{64}$/.test(evidence.snapshot))throw new Error('Sheet and evidence do not match');
    return {html,metadata,evidence};
}
function catalog(){
    let names;try{names=readdirSync(root);}catch(error){if(error.code==='ENOENT')return [];throw error;}
    return names.filter(n=>n.endsWith('.html')&&idPattern.test(n.slice(0,-5))).sort().map(name=>{
        const id=name.slice(0,-5);try{const {evidence:e}=readReview(id);return {id,title:e.title||id,description:e.description||'',snapshot:e.snapshot,entries:e.entries.length,issues:e.entries.reduce((n,item)=>n+(item.issues?.length||0),0),kinds:[...new Set(e.entries.map(item=>item.kind).filter(Boolean))]};}catch(error){return {id,error:error.code==='ENOENT'?'Evidence file missing':error.message};}
    });
}
function reviewApi(){
    const middleware=(req,res,next)=>{
        const path=new URL(req.url,'http://localhost').pathname;
        if(path==='/api/reviews'){try{res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({reviews:catalog()}));}catch{res.statusCode=500;res.end('Could not read reviews');}return;}
        const design=path.match(/^\/api\/reviews\/([a-z0-9-]+)\/design$/);
        if(design){
            const send=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));};
            try{
                const {evidence}=readReview(design[1]),database=join(process.cwd(),'db/design-properties.json');
                if(req.method==='GET'){const db=readDesign(database);send(200,{entries:Object.fromEntries(evidence.entries.map(e=>[designKey(e),db.assets[designKey(e)]||null]))});return;}
                if(req.method!=='PUT'){send(405,{error:'Method not allowed'});return;}
                const origin=req.headers.origin;if(!origin||origin!==`http://${req.headers.host}`){send(403,{error:'Local origin required'});return;}
                let raw='',tooLarge=false;req.setEncoding('utf8');req.on('data',chunk=>{if(raw.length+chunk.length>20000)tooLarge=true;else raw+=chunk;});req.on('end',()=>{try{if(tooLarge)throw new Error('Request too large');const body=JSON.parse(raw),entry=evidence.entries.find(e=>designKey(e)===body.key);if(!entry)throw new Error('Asset is not in this review set');send(200,saveDesign(database,entry,body));}catch(error){send(error.code==='CONFLICT'?409:400,{error:error.message});}});return;
            }catch{send(404,{error:'Review unavailable'});return;}
        }
        const captures=path.match(/^\/api\/reviews\/([a-z0-9-]+)\/captures$/);
        if(captures){try{const {evidence}=readReview(captures[1]);const validation=join(process.cwd(),'.forge-workspace/validation');const entries=Object.fromEntries(evidence.entries.map(entry=>[entry.id,findEngineCaptures(entry,validation)]));res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify({snapshot:evidence.snapshot,entries}));}catch{res.statusCode=404;res.end('Review unavailable');}return;}
        const match=path.match(/^\/reviews\/([a-z0-9-]+)\.(html|json)$/);
        if(!match)return next();
        try{const review=readReview(match[1]);res.setHeader('Content-Type',match[2]==='html'?'text/html; charset=utf-8':'application/json');res.setHeader('Cache-Control','no-store');res.end(match[2]==='html'?review.html:review.metadata);}catch{res.statusCode=404;res.end('Review unavailable or evidence mismatch');}
    };
    return {name:'review-catalog',configureServer(server){server.middlewares.use(middleware);},configurePreviewServer(server){server.middlewares.use(middleware);}};
}
export default defineConfig({root:'review-app',plugins:[tailwindcss(),reviewApi()],server:{host:'127.0.0.1',port:8766,strictPort:true},preview:{host:'127.0.0.1',port:8766,strictPort:true},build:{outDir:'../work/review-app',emptyOutDir:true}});
