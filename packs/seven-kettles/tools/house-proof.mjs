// Offline exhibition proof from the exact saved NBT and staged model files.
// Invoke from the pack with a Python environment providing nbtlib.
import {uvCommand,uvPython} from '../../../scripts/python.mjs';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {renderTile} from '../../../scripts/review/block-sheet.mjs';
import {decodePNG,encodePNG} from '../../../producers/raster/png.mjs';
const root='src/main/resources/',assets=root+'assets/seven_kettles/';
const [, ,name,output,mode]=process.argv;
const cells=JSON.parse(execFileSync(uvCommand,[...uvPython,'-c',`
import sys,json,nbtlib
doc=nbtlib.load(sys.argv[1])
rows=[]
for b in doc['blocks']:
    p=doc['palette'][int(b['state'])]
    if p['Name']=='minecraft:air':continue
    rows.append([*map(int,b['pos']),str(p['Name']).split(':')[1],str(p['Properties']['facing'])])
print(json.dumps(rows))
`,root+'data/seven_kettles/structures/'+name+'.nbt']));
const cache=new Map(),elements=[],textures=new Map();
for(const [x,y,z,n,f] of cells){
    if(mode==='inside' && (y>=10 || y>4 && (z<=4||x<=2)))continue;
    if(!cache.has(n)){
        const model=JSON.parse(readFileSync(assets+'models/block/'+n+'.json'));
        cache.set(n,model.elements);
        const resolved={};
        for(const [key,value] of Object.entries(model.textures??{})){
            if(value.startsWith('#'))resolved[key]=resolved[value.slice(1)];
            else resolved[key]=value;
        }
        for(const [key,value] of Object.entries(resolved)){
            if(value)textures.set(`#_${n}_${key}`,decodePNG(readFileSync(assets+'textures/'+value.replace('seven_kettles:','')+'.png')));
        }
    }
    const angle=['north','east','south','west'].indexOf(f)*90;
    for(const e of cache.get(n)){
        const translate=arr=>arr.map((v,i)=>v+[x,y,z][i]*16);
        const faces=Object.fromEntries(Object.entries(e.faces??{}).map(([side,face])=>{
            const alias=face.texture?.slice(1);
            return [side,{...face,texture:`#_${n}_${alias}`}];
        }));
        elements.push({...e,faces,from:translate(e.from),to:translate(e.to),rotation:{axis:'y',angle:-angle,origin:translate([8,8,8])},lightTransform:{y:angle}});
    }
}
const tile=renderTile(elements,textures,
    {size:1200,pitch:mode==='inside'?.86:.42});
writeFileSync(output,encodePNG(tile.width,tile.height,tile.data),{flag:'wx'});
