// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,readFileSync,statSync,createReadStream} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';

const labels={
    cherry:'Cherry Bamboo Valley',lush:'Lush Azalea Karst',seven:'Seven Kettles Swamp',
    lantern:'Lantern Road Millstream',crimson:'Crimson & Warped Ravine',ashen:'Ashen Winter Glacier'
};
const stages=[5,6,7,8];
const root=(repo,stage)=>join(repo,'work','vista-stage'+stage);
function read(dir,file,empty){
    const path=join(dir,file);
    return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):empty;
}

// Only published capture names are addressable. Never expose arbitrary workspace files.
export function vistaFile(repo,path){
    const match=/^\/api\/vistas\/([5-8])\/(.+)$/.exec(path);
    if(!match)return null;
    const [,stage,file]=match;
    const image=/^(?:thumbs\/([a-z]+)\.jpg|(?:pass|detail)\/([a-z]+)-(?:0|6000|12000|18000)\.png)$/.exec(file);
    if(!(image&&Object.hasOwn(labels,image[1]||image[2]))&&
        !(stage==='8'&&['Bliss-details.png','Bliss-vistas.png','comparison.png'].includes(file)))return null;
    const dir=root(repo,stage);
    const target=join(dir,file);
    return existsSync(target)?target:null;
}

export function vistaIndex(repo){
    const dir=root(repo,8);
    const score=read(dir,'acceptance.json',{});
    const findings=read(dir,'audit.json',[]);
    const rows=stages.flatMap(stage=>['frames','details'].flatMap(group=>
        read(root(repo,stage),group+'.json',[]).map(frame=>({...frame,stage}))));
    const scenes=Object.entries(labels).map(([key,title])=>{
        const audit=findings.find(r=>r.id.startsWith('corner-vista-'+key+'-'));
        const frames=rows.filter(r=>r.name===key&&vistaFile(repo,'/api/vistas/'+r.stage+'/'+r.path));
        const current=frames.filter(r=>r.stage===8);
        return {key,title,id:audit?.id,findings:audit?.totalFindings,blocks:current[0]?.count,grade:score.scenes?.[key],
            thumb:vistaFile(repo,'/api/vistas/8/thumbs/'+key+'.jpg')?'/api/vistas/8/thumbs/'+key+'.jpg':null,
            frames:frames.map(({stage,tick,path})=>({stage,tick,close:path.startsWith('detail/'),src:'/api/vistas/'+stage+'/'+path}))};
    }).filter(s=>s.frames.some(f=>f.stage===8));
    const sheets=['Bliss-vistas.png','Bliss-details.png','comparison.png'].filter(name=>vistaFile(repo,'/api/vistas/8/'+name));
    return {scenes,sheets,stage:8,artistReviewed:score.artistReviewed,releaseApproval:score.releaseApproval};
}

export async function streamVista(req,res,file){
    const stat=statSync(file);
    const etag='W/"'+stat.size+'-'+stat.mtimeMs+'"';
    const headers={'Cache-Control':'private, no-cache','ETag':etag,'X-Content-Type-Options':'nosniff'};
    if(req.headers['if-none-match']===etag){res.writeHead(304,headers);res.end();return;}
    res.writeHead(200,{...headers,'Content-Type':file.endsWith('.jpg')?'image/jpeg':'image/png','Content-Length':stat.size});
    try{await pipeline(createReadStream(file),res);}
    catch(error){if(!res.destroyed)res.destroy(error);}
}
