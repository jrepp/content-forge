// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Retain imagegen originals and mechanically sample sprites for the resource pack.
import {readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync} from 'node:fs';
import {resolve, join, dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {decodePNG, encodePNG} from '../producers/raster/png.mjs';
import {sha256, containedPath} from './asset-files.mjs';
import {loadConfig, repoRoot} from './config.mjs';

export function sampleSprite(image, {size=16, margin=1}={}) {
    const {width,height,data}=image;
    if(width<16||height<16||data.length!==width*height*4)throw Error('Invalid source raster');
    let x0=width,y0=height,x1=-1,y1=-1,opaque=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(data[(y*width+x)*4+3]>=128){
        x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);opaque++;
    }
    if(!opaque)throw Error('Empty artwork');
    if(opaque/(width*height)>0.995)throw Error('Sprite lacks a transparent background');
    const scale=(size-margin*2)/Math.max(x1-x0+1,y1-y0+1);
    const w=Math.max(1,Math.round((x1-x0+1)*scale)),h=Math.max(1,Math.round((y1-y0+1)*scale));
    const ox=Math.floor((size-w)/2),oy=Math.floor((size-h)/2),output=new Uint8Array(size*size*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const sx=x0+Math.min(x1-x0,Math.floor((x+0.5)*(x1-x0+1)/w));
        const sy=y0+Math.min(y1-y0,Math.floor((y+0.5)*(y1-y0+1)/h));
        const i=(sy*width+sx)*4,d=((y+oy)*size+x+ox)*4;
        if(data[i+3]>=128)output.set([data[i],data[i+1],data[i+2],255],d);
    }
    if(!output.some((v,i)=>i%4===3&&v))throw Error('Sampling lost the silhouette');
    return {width:size,height:size,data:output,bounds:[x0,y0,x1,y1],method:'alpha-bound crop; centered nearest-neighbor 14px fit; binary alpha threshold 128'};
}

export function sampleTile({width,height,data},size=16) {
    if(width<16||height<16||data.length!==width*height*4)throw Error('Invalid source raster');
    const output=new Uint8Array(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const i=(Math.min(height-1,Math.floor((y+0.5)*height/size))*width+Math.min(width-1,Math.floor((x+0.5)*width/size)))*4;
        if(data[i+3]<128)throw Error('Opaque terrain tile has transparent samples');
        output.set([data[i],data[i+1],data[i+2],255],(y*size+x)*4);
    }
    return {width:size,height:size,data:output,bounds:[0,0,width-1,height-1],method:'full-canvas nearest-neighbor 16px sampling; opaque terrain'};
}

export function neutralChannels(data) {
    const normal=new Uint8Array(data.length),specular=new Uint8Array(data.length);
    for(let i=0;i<data.length;i+=4){normal.set([128,128,255,data[i+3]],i);specular.set([0,0,0,data[i+3]],i);}
    return {normal,specular};
}

export function importArtwork({batch, out, build=false, update=false, retainedRoot=join(repoRoot,'producers/raster/artwork/20261209')}) {
    const prompts=JSON.parse(readFileSync(join(batch,'prompts.json'))).prompts;
    if(existsSync(join(batch,'block-prompts.json')))prompts.push(...JSON.parse(readFileSync(join(batch,'block-prompts.json'))).prompts);
    if(existsSync(join(batch,'special-prompts.json')))prompts.push(...JSON.parse(readFileSync(join(batch,'special-prompts.json'))).prompts);
    if(existsSync(join(batch,'apple-prompt.json'))){const apple=prompts.find(p=>p.name==='apple');if(apple)apple.prompt=JSON.parse(readFileSync(join(batch,'apple-prompt.json'))).prompt;}
    if(new Set(prompts.map(p=>p.target)).size!==prompts.length)throw Error('Duplicate artwork targets');
    const retained=retainedRoot;
    const stage=join(batch,'pack'), entries=[];
    const lineagePath=join(out,'.producers.json');
    const lineage={};
    for(const spec of prompts) {
        const original=join(batch,'originals',spec.name+'.png');
        if(!existsSync(original)){entries.push({name:spec.name,status:'pending',target:spec.target});continue;}
        try {
            const bytes=readFileSync(original), image=decodePNG(bytes), normalized=spec.kind==='tile'?sampleTile(image):sampleSprite(image);
            const png=encodePNG(16,16,normalized.data), source=join(retained,'originals',spec.name+'.png');
            mkdirSync(dirname(source),{recursive:true});
            if(!update&&existsSync(source)&&sha256(readFileSync(source))!==sha256(bytes))throw Error('Retained original differs; use a new variant');
            if(update||!existsSync(source))copyFileSync(original,source);
            const channels=neutralChannels(normalized.data);
            const files=[{target:spec.target,bytes:png,channel:'diffuse'},
                {target:spec.target.replace(/\.png$/,'_n.png'),bytes:encodePNG(16,16,channels.normal),channel:'normal'},
                {target:spec.target.replace(/\.png$/,'_s.png'),bytes:encodePNG(16,16,channels.specular),channel:'specular'}];
            for(const file of files){const dest=containedPath(stage,file.target);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,file.bytes);}
            const entry={name:spec.name,kind:spec.kind||'sprite',target:spec.target,status:'staged',source,sourceSha256:sha256(bytes),sha256:sha256(png),prompt:spec.prompt,mode:'built-in-imagegen',sourceDimensions:[image.width,image.height],size:[16,16],sampling:normalized.method,bounds:normalized.bounds};
            if(spec.scope)entry.scope=spec.scope;
            entry.companions=files.slice(1).map(f=>({target:f.target,sha256:sha256(f.bytes),channel:f.channel}));
            if(build){
                if(!update)for(const file of files){const path=containedPath(out,file.target);if(existsSync(path)&&sha256(readFileSync(path))!==sha256(file.bytes))throw Error('Existing texture differs; preserved output: '+file.target);}
                let added=0;
                for(const file of files){
                    const path=containedPath(out,file.target);
                    if(!update&&existsSync(path))continue;
                    if(existsSync(path)&&sha256(readFileSync(path))===sha256(file.bytes))continue;
                    mkdirSync(dirname(path),{recursive:true});writeFileSync(path,file.bytes,update?undefined:{flag:'wx'});added++;
                    lineage[file.target]={producer:'imagegen-artwork',recipe:(file.channel==='diffuse'?'imagegen-'+entry.kind+'-v1:':'neutral-'+file.channel+':')+spec.name,source,source_sha256:entry.sourceSha256};
                }
                entry.status=added?(update?'updated':'imported'):'existing';
            }
            entries.push(entry);
        }catch(error){entries.push({name:spec.name,target:spec.target,status:'failed',error:error.message});}
    }
    if(build){
        const latest=existsSync(lineagePath)?JSON.parse(readFileSync(lineagePath)):{};
        writeFileSync(lineagePath,JSON.stringify({...latest,...lineage})+'\n');
    }
    const report={schema:1,mode:'built-in-imagegen',importerSha256:sha256(readFileSync(new URL(import.meta.url))),pngCodecSha256:sha256(readFileSync(new URL('../producers/raster/png.mjs',import.meta.url))),scope:'Generated artwork candidates; sampling is mechanical, no consumer or visual approval',counts:entries.reduce((a,e)=>(a[e.status]=(a[e.status]||0)+1,a),{}),entries};
    mkdirSync(retained,{recursive:true});writeFileSync(join(retained,'manifest.json'),JSON.stringify(report,null,2)+'\n');
    writeFileSync(join(batch,build?'import.json':'staged.json'),JSON.stringify(report,null,2)+'\n');
    // Review the sampled bytes on alternating neutral tiles; each contact has a matching name list.
    const ready=entries.filter(e=>['staged','imported','existing'].includes(e.status));
    for(let offset=0;offset<ready.length;offset+=30){
        const rows=ready.slice(offset,offset+30),width=6*80,height=Math.ceil(rows.length/6)*80,data=new Uint8Array(width*height*4);
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){const v=(Math.floor(x/8)+Math.floor(y/8))%2?70:90;data.set([v,v,v,255],(y*width+x)*4);}
        for(let n=0;n<rows.length;n++){
            const tile=decodePNG(readFileSync(containedPath(stage,rows[n].target)));
            for(let y=0;y<64;y++)for(let x=0;x<64;x++){
                const i=(Math.floor(y/4)*16+Math.floor(x/4))*4;
                if(tile.data[i+3])data.set(tile.data.subarray(i,i+4),(((Math.floor(n/6)*80+8+y)*width)+(n%6)*80+8+x)*4);
            }
        }
        const id='contact-'+String(Math.floor(offset/30)+1).padStart(2,'0');
        writeFileSync(join(batch,id+'.png'),encodePNG(width,height,data));
        writeFileSync(join(batch,id+'.json'),JSON.stringify(rows.map(e=>e.name),null,2)+'\n');
    }
    return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const batch=resolve(process.argv.find(a=>a.startsWith('--batch='))?.slice(8)||'work/artwork/20261209');
    const report=importArtwork({batch,out:loadConfig().outDir,build:process.argv.includes('--build'),update:process.argv.includes('--update')});
    console.log(JSON.stringify({counts:report.counts,batch},null,2));
    if(report.counts.failed)process.exitCode=1;
}
