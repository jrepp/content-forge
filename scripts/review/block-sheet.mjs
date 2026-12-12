// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Offline Java model proofs. Rendering never changes catalog grades or approvals.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {parseArgs} from 'node:util';
import {decodePNG, encodePNG} from '../../producers/raster/png.mjs';
import {loadConfig} from '../config.mjs';
import {selectContentPack, scanModAssets} from '../content-packs.mjs';
import {resolveCohort} from './resolve.mjs';
import {lockedFaceUV} from './uv-lock.mjs';

const size = 192;
const yaw = Math.PI / 8;
function project(point, rotation, pitch, apply={}) {
    if (rotation?.angle) {
        const {origin = [0,0,0], axis, angle, rescale} = rotation;
        const i = ('xyz'.indexOf(axis) + 1) % 3, j = (i + 1) % 3;
        const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
        const a = point[i] - origin[i], b = point[j] - origin[j];
        point[i] = origin[i] + (a*c - b*s) / (rescale ? c : 1);
        point[j] = origin[j] + (a*s + b*c) / (rescale ? c : 1);
    }
    let [x,y,z] = point.map(n => n-8);
    if (apply.x===90) [y,z]=[z,-y];
    if (apply.x===180) [y,z]=[-y,-z];
    if (apply.x===270) [y,z]=[-z,y];
    if (apply.y===90) [x,z]=[-z,x];
    if (apply.y===180) [x,z]=[-x,-z];
    if (apply.y===270) [x,z]=[z,-x];
    const forward = -x*Math.sin(yaw) - z*Math.cos(yaw);
    return [-x*Math.cos(yaw) + z*Math.sin(yaw),
        -y*Math.cos(pitch) + forward*Math.sin(pitch),
        y*Math.sin(pitch) + forward*Math.cos(pitch)];
}

function faceLight(dir,apply={}) {
    const around=['north','east','south','west'],vertical=['north','down','south','up'];
    if(apply.x && vertical.includes(dir))dir=vertical[(vertical.indexOf(dir)+apply.x/90)%4];
    if(apply.y && around.includes(dir))dir=around[(around.indexOf(dir)+apply.y/90)%4];
    return {up:1.13,down:.55,north:1,south:.78,west:.82,east:.72}[dir];
}

function quads(element, pitch) {
    const {from, to, rotation} = element;
    const [x,y,z] = from, [X,Y,Z] = to;
    const corners = {
        north:[[x,y,z],[x,Y,z],[X,Y,z],[X,y,z]], south:[[X,y,Z],[X,Y,Z],[x,Y,Z],[x,y,Z]],
        east:[[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]], west:[[x,y,Z],[x,Y,Z],[x,Y,z],[x,y,z]],
        up:[[x,Y,z],[x,Y,Z],[X,Y,Z],[X,Y,z]], down:[[x,y,Z],[x,y,z],[X,y,z],[X,y,Z]]
    };
    return Object.entries(element.faces).map(([dir, face]) => ({
        points:corners[dir].map(p => project(p,rotation,pitch,element.apply)),
        // Unlock uses model-space UVs. Locked faces follow their blockstate transform.
        uv:lockedFaceUV({from,to},dir,face,element.apply?.uvlock ? element.apply : {}),
        texture:face.texture,
        light:element.shade === false ? 1 : faceLight(dir,element.lightTransform||element.apply)
    }));
}

// Projected rectangles are parallelograms. Invert the two edges once per face
// to recover UV and depth per sample, including overlapping relief details.
function paint({points,uv,light}, texture, pixels, depth, span) {
    const [a,b,,d] = points;
    const dx = b[0]-a[0], dy = b[1]-a[1], ex = d[0]-a[0], ey = d[1]-a[1];
    const det = dx*ey - dy*ex;
    if (det >= -1e-9) return;
    const xs = points.map(p=>p[0]), ys = points.map(p=>p[1]);
    const left = Math.floor(Math.min(...xs)), right = Math.ceil(Math.max(...xs));
    const top = Math.floor(Math.min(...ys)), bottom = Math.ceil(Math.max(...ys));
    const texel = (axis, length, u, v) => {
        const start = uv[0][axis];
        const coord = start + u*(uv[1][axis]-start) + v*(uv[3][axis]-start);
        return Math.max(0,Math.min(length-1,Math.floor(coord*length/16)));
    };
    for (let y=top;y<bottom;y++) for (let x=left;x<right;x++) {
        const px = x+.5-a[0], py = y+.5-a[1];
        const u = (ey*px-ex*py)/det, v = (dx*py-dy*px)/det;
        if (u<0 || v<0 || u>1 || v>1) continue;
        const z = a[2]+u*(b[2]-a[2])+v*(d[2]-a[2]);
        const i = y*span+x;
        if (z<=depth[i]) continue;
        const t = 4*(texel(1,texture.height,u,v)*texture.width + texel(0,texture.width,u,v));
        if (texture.data[t+3]<26) continue;
        depth[i]=z;
        for (let c=0;c<3;c++) pixels[i*3+c] = texture.data[t+c]*light;
    }
}

export function renderTile(elements, textures, {size=192,pitch=Math.PI/9}={}) {
    if (!Number.isInteger(size) || size<1 || size>2048) throw Error('Invalid render size');
    const span = size*2;
    const faces = elements.flatMap(el=>quads(el,pitch));
    return rasterize(()=>faces,textures,span);
}

// Reuse projected geometry per state and translate each instance in screen space.
// Only one block of transformed faces needs to be live at a time.
export function renderScene(instances, textures, pitch, size=480) {
    const cache=new Map();
    const draws=instances.map(({elements,pos})=>{
        if(!cache.has(elements))cache.set(elements,elements.flatMap(el=>quads(el,pitch)));
        return {faces:cache.get(elements),offset:project(pos.map(n=>8+16*n),null,pitch)};
    });
    function* transformed() {
        for(const {faces,offset} of draws)for(const face of faces) {
            yield {...face,points:face.points.map(p=>p.map((v,i)=>v+offset[i]))};
        }
    }
    return rasterize(transformed,textures,size*2);
}
function rasterize(list,textures,span) {
    const size=span/2;
    const pixels = new Uint8ClampedArray(span*span*3);
    const depth = new Float64Array(span*span).fill(-Infinity);
    for (let i=0;i<depth.length;i++) pixels.set([26,29,39],i*3);
    const bounds=[[Infinity,-Infinity],[Infinity,-Infinity]];
    for(const face of list())for(const p of face.points)for(let i=0;i<2;i++) {
        bounds[i][0]=Math.min(bounds[i][0],p[i]);
        bounds[i][1]=Math.max(bounds[i][1],p[i]);
    }
    const scale = span*.92 / Math.max(...bounds.map(([lo,hi])=>hi-lo),1);
    for(const face of list()) {
        for (const p of face.points) for (let i=0;i<2;i++) p[i] = span/2+(p[i]-(bounds[i][0]+bounds[i][1])/2)*scale;
        paint(face,textures.get(face.texture),pixels,depth,span);
    }
    if (!depth.some(Number.isFinite)) throw new Error('No visible faces');
    const tile = new Uint8ClampedArray(size*size*4);
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
        const origin = (y*span+x)*2*3, offset = (y*size+x)*4;
        for (let c=0;c<3;c++) {
            const i = origin+c;
            tile[offset+c]=(pixels[i]+pixels[i+3]+pixels[i+span*3]+pixels[i+span*3+3])/4;
        }
        tile[offset+3]=255;
    }
    return {width:size,height:size,data:tile};
}

// Uppercase 5 x 7 pixel lettering. Each base-32 digit encodes one row.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -_./:';
const glyphs = [
    'ehhhvhh','uhhuhhu','fgggggf','uhhhhhu','vgguggv','vgguggg','fggnhhf',
    'hhhvhhh','e44444e','72222ic','hikokih','ggggggv','hrllhhh','hplljhh',
    'ehhhhhe','uhhuggg','ehhhlid','uhhukih','fgge11u','v444444','hhhhhhe',
    'hhhhha4','hhhllla','hha4ahh','hha4444','v1248gv',
    'ehjlphe','4c4444e','eh1248v','u11e11u','26aiv22','vggu11u','egguhhe','v124888','ehhehhe','ehhf11e',
    '0000000','000e000','000000v','0000066','11248gg','0040040'
];
export function label(rgba,width,cx,y,text,scale,color) {
    let x = cx-Math.floor((text.length*6-1)*scale/2);
    for (const char of text.toUpperCase()) {
        const glyph = glyphs[alphabet.indexOf(char)] || 'v11e004';
        for (let j=0;j<7*scale;j++) for (let i=0;i<5*scale;i++) {
            if (parseInt(glyph[Math.floor(j/scale)],32) & (16>>Math.floor(i/scale))) {
                rgba.set(color,4*((y+j)*width+x+i));
            }
        }
        x+=6*scale;
    }
}

export function blockSheet(pack, {columns=6,filter='',includeItems=false}={}) {
    if (!Number.isInteger(columns) || columns<1 || columns>12) throw new Error('Choose 1–12 columns');
    const rows = scanModAssets(pack,{measure:false}).rows.filter(r=>{
        if (r.kind!=='models' || !r.target.includes(filter)) return false;
        if (r.category==='block') return true;
        return includeItems && r.category==='item' &&
            Array.isArray(JSON.parse(readFileSync(join(pack.resources,r.target),'utf8')).elements);
    });
    if (!rows.length || rows.length>256) throw new Error('Select 1–256 block models with --filter');
    columns = Math.min(columns,rows.length);
    const cell = size+20, step = size+42, width = columns*cell+20, height = 68+step*Math.ceil(rows.length/columns);
    const rgba = new Uint8Array(width*height*4);
    for (let i=0;i<rgba.length;i+=4) rgba.set([15,17,25,255],i);
    const title = pack.name+' / STUDIO';
    label(rgba,width,width/2,20,title.slice(0,Math.floor(width/12)),2,[232,201,155,255]);
    const manifest = [];
    for (const [i,row] of rows.entries()) {
        const model = row.target.replace(/^assets\/([^/]+)\/models\//,'$1:').slice(0,-5);
        const [entry] = resolveCohort({schema:1,id:'block-sheet',entries:[{id:model,kind:'item',model}]},[pack.resources]).entries;
        if (entry.issues.length) throw new Error(model+' — '+entry.issues.join(', '));
        const textures = new Map(entry.textures.map(t=>[t.target,decodePNG(Buffer.from(t.data.split(',')[1],'base64'))]));
        const {data} = renderTile(entry.views[0].models[0].elements,textures);
        const x=20+i%columns*cell, y=54+Math.floor(i/columns)*step;
        for (let j=0;j<size;j++) rgba.set(data.subarray(j*size*4,(j+1)*size*4),4*((y+j)*width+x));
        const name = row.name.slice(row.category.length+1,-5).replaceAll('_',' ');
        label(rgba,width,x+size/2,y+size+10,name.slice(0,32),name.length<=16?2:1,[203,210,226,255]);
        manifest.push({model,snapshot:entry.snapshot,warnings:entry.warnings});
    }
    return {png:encodePNG(width,height,rgba),manifest};
}

if (import.meta.main) {
    const {values} = parseArgs({options:{'include-items':{type:'boolean'},pack:{type:'string'},output:{type:'string'},columns:{type:'string',default:'6'},filter:{type:'string'}}});
    if (!values.pack || !values.output?.endsWith('.png')) throw new Error('Expected --pack ID --output NEW.png [--columns N] [--filter TEXT] [--include-items]');
    const pack = selectContentPack(loadConfig(),values.pack);
    const {png,manifest} = blockSheet(pack,{columns:Number(values.columns),filter:values.filter,includeItems:values['include-items']});
    mkdirSync(dirname(values.output),{recursive:true});
    writeFileSync(values.output,png,{flag:'wx'});
    console.log(JSON.stringify({studio:values.output,pack:pack.id,models:manifest},null,2));
}
