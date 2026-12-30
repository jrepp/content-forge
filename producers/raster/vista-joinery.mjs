// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Remove hidden contact surfaces from staged models. Retain UVs on exposed fragments.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from '../../scripts/config.mjs';
import assert from 'node:assert/strict';
const read=file=>JSON.parse(readFileSync(file));
const axes={east:[0,1],west:[0,0],up:[1,1],down:[1,0],south:[2,1],north:[2,0]};
const uvAxes={east:[-3,-2],west:[3,-2],south:[1,-2],north:[-1,-2],up:[1,3],down:[1,-3]};
function trim(box,cut,axis){
    const lo=box.from.map((v,i)=>Math.max(v,cut.from[i]));
    const hi=box.to.map((v,i)=>Math.min(v,cut.to[i]));
    if(lo.some((v,i)=>i!==axis&&v>=hi[i]))return [box];
    const inner=structuredClone(box),parts=[];
    for(let i=0;i<3;i++){
        if(i===axis)continue;
        if(inner.from[i]<lo[i]){
            const part=structuredClone(inner);part.to[i]=lo[i];parts.push(part);
            inner.from[i]=lo[i];
        }
        if(inner.to[i]>hi[i]){
            const part=structuredClone(inner);part.from[i]=hi[i];parts.push(part);
            inner.to[i]=hi[i];
        }
    }
    return parts;
}
function patch(original,dir,face,rect){
    if(!face.uv)return {...original,...rect,faces:{[dir]:face}};
    assert.ok(!face.rotation&&face.uv,JSON.stringify([dir,face,original.name]));
    const uv=[...face.uv];
    for(const [k,a] of uvAxes[dir].entries()){
        const i=Math.abs(a)-1;
        const start=a>0?'from':'to',end=a>0?'to':'from';
        const scale=(face.uv[k+2]-face.uv[k])/(original[end][i]-original[start][i]);
        uv[k]+=scale*(rect[start][i]-original[start][i]);
        uv[k+2]+=scale*(rect[end][i]-original[end][i]);
    }
    return {...original,...rect,faces:{[dir]:{...face,uv}}};
}
function clean(model){
    const list=model.elements??[];
    const out=[];
    for(const el of list){
        if(el.rotation?.angle){out.push(el);continue;}
        const faces={};
        for(const [dir,face] of Object.entries(el.faces)){
            const [axis,high]=axes[dir],plane=el[high?'to':'from'][axis];
            const rect={from:[...el.from],to:[...el.to]};
            rect.from[axis]=rect.to[axis]=plane;
            let parts=[rect];
            for(const other of list){
                if(other===el||other.rotation?.angle||other[high?'from':'to'][axis]!==plane)continue;
                if(other.to[axis]<=other.from[axis])continue;
                // If the opposite face fits entirely within this one, it will be
                // removed in its own pass. Keep the continuous outer surface.
                const contains=other.from.every((v,i)=>i===axis||(v>=el.from[i]&&other.to[i]<=el.to[i]));
                const wider=other.from.some((v,i)=>i!==axis&&(v>el.from[i]||other.to[i]<el.to[i]));
                if(contains&&wider)continue;
                parts=parts.flatMap(box=>trim(box,other,axis));
            }
            if(parts[0]===rect)faces[dir]=face;
            else for(const part of parts)out.push(patch(el,dir,face,part));
        }
        if(Object.keys(faces).length)out.push({...el,faces});
    }
    return {...model,elements:out};
}
export function finishModels(base,emit){
    const targets=new Set(read(join(repoRoot,'work/vista-stage7/audit.json')).flatMap(row=>
        row.findings.filter(f=>['internal-buried-face','floating-prop-gap'].includes(f.code)).map(f=>f.target)));
    for(const id of targets){
        const [ns,name]=id.split(':');
        const state=read(join(base,ns,'blockstates',name+'.json'));
        const refs=new Set([...JSON.stringify(state).matchAll(/"model":"([^"]+)"/g)].map(m=>m[1]));
        for(const ref of refs){
            const path=ref.replace(':','/models/')+'.json';
            const model=read(join(base,path));
            if(!model.elements?.length)continue;
            // Extend the bottom paddles into the millrace, keeping the rim and axle fixed.
            if(name==='wheel_lower_rim'||name==='wheel_lower_corner'){
                const low=Math.min(...model.elements.map(e=>e.from[1]));
                for(const el of model.elements)if(el.from[1]===low)el.from[1]=0;
            }
            const result=clean(model);
            if(JSON.stringify(result)!==JSON.stringify(model)||name.startsWith('wheel_lower'))
                emit(path,JSON.stringify(result)+'\n','joinery-'+name);
        }
    }
}
