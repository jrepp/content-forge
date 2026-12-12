// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Bake right-angle block UV locking into studio-only per-corner UV coordinates.
const normals={north:[0,0,-1],south:[0,0,1],east:[1,0,0],west:[-1,0,0],up:[0,1,0],down:[0,-1,0]};
const rotate=(point,apply,center=true)=>{
    let [x,y,z]=point.map(v=>v-(center?8:0));
    for(let i=0;i<(apply.x||0)/90;i++)[y,z]=[z,-y];
    for(let i=0;i<(apply.y||0)/90;i++)[x,z]=[-z,x];
    return [x,y,z].map(v=>v+(center?8:0));
};
const fromUV=(d,u,v)=>({north:[16-u,16-v,0],south:[u,16-v,16],east:[16,16-v,16-u],west:[0,16-v,u],up:[u,16,v],down:[u,0,16-v]})[d];
const toUV=(d,[x,y,z])=>({north:[16-x,16-y],south:[x,16-y],east:[16-z,16-y],west:[z,16-y],up:[x,z],down:[x,16-z]})[d];
export function lockedFaceUV(element,direction,face,apply) {
    if(![0,90,180,270].includes(apply.x||0)||![0,90,180,270].includes(apply.y||0)||element.rotation?.angle)throw new Error('Unsupported UV-locked transform');
    const [x,y,z]=element.from,[X,Y,Z]=element.to;
    const defaults={north:[16-X,16-Y,16-x,16-y],south:[x,16-Y,X,16-y],east:[16-Z,16-Y,16-z,16-y],west:[z,16-Y,Z,16-y],up:[x,z,X,Z],down:[x,16-Z,X,16-z]};
    const [u,v,U,V]=face.uv||defaults[direction],corners=['up','down'].includes(direction)?[[u,v],[u,V],[U,V],[U,v]]:[[U,V],[U,v],[u,v],[u,V]];
    const normal=rotate(normals[direction],apply,false),target=Object.keys(normals).find(d=>normals[d].every((v,i)=>v===normal[i]));
    const shift=(face.rotation||0)/90;
    return corners.map((_,i)=>toUV(target,rotate(fromUV(direction,...corners[(i+shift)%4]),apply)));
}
