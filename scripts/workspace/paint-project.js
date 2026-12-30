// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The raster functions are from jelligothci/tools/jelli-art/paint_tools.js.
// Project files contain raw RGBA so translucent PNGs survive a save cycle.
const PaintProject = (P => {
    const palette = ('fff4da ffc980 f49354 dc544e 97374b 572c46 ' +
        'f9d1ed f18ab8 c464ba 834ea5 533f80 322952 ' +
        'c8f5ff 85d9fa 58a5ef 4466c4 354583 202440 ' +
        'e2ffb1 99eb90 55e6bb 25b899 177379 164154 ' +
        'ffffff d3dae3 96a5b9 5e7188 384558 141727').split(' ').map(c=>'#'+c);
    function check(w,h,n) {
        if (![w,h,n].every(Number.isInteger) || w<1 || h<1 || w>2048 || h>2048 || n<1 || n>64 || w*h*n>1048576)
            throw Error('Use 1–2048 px per side, up to 64 frames and 1,048,576 total pixels.');
    }
    function create(frame) {
        const colors=P.colours(frame).slice(0,18).map(([c])=>c);
        return {frames:[frame],index:0,fps:6,palette:[...new Set([...colors,...palette])]};
    }
    function encode(project) {
        const {w,h}=project.frames[0];
        const frames=project.frames.map(({data})=>{
            let bytes='';
            for(let i=0;i<data.length;i+=8192)bytes+=String.fromCharCode(...data.subarray(i,i+8192));
            return btoa(bytes);
        });
        return JSON.stringify({...project,format:'forge-paint/1',w,h,frames});
    }
    function decode(json) {
        const {format,w,h,index,fps,palette,frames}=JSON.parse(json);
        if(format!=='forge-paint/1'||!Array.isArray(frames)||!Number.isInteger(index)||index<0||index>=frames.length||
            !Number.isInteger(fps)||fps<1||fps>24||!Array.isArray(palette)||palette.length>96||
            !palette.every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/.test(c)))throw Error('Invalid paint project');
        check(w,h,frames.length);
        return {index,fps,palette,frames:frames.map(encoded=>{
            const raw=atob(encoded);
            if(raw.length!==w*h*4)throw Error('Invalid frame size');
            return {w,h,data:Uint8ClampedArray.from(raw,c=>c.charCodeAt(0))};
        })};
    }
    // A small animated example so the timeline and adjacent frames can be tried immediately.
    function example() {
        const project=create(P.blank(32,32));
        project.frames=[0,1,2,3,4,5].map(i=>{
            const b=P.blank(32,32);
            const stamp=(points,c)=>points.forEach(([x,y])=>P.set(b,x,y,palette[c]));
            const box=(x,y,r,t,c)=>stamp(P.rect(x,y,r,t,true),c);
            const oval=(x,y,r,t,c)=>stamp(P.ellipse(x,y,r,t,true),c);
            oval(5,27,26,29,29);
            const dy=[0,-1,-2,-2,-1,0][i];
            const ring=(x,y,r,t,c)=>oval(x,y+dy,r,t+dy,c);
            const bar=(x,y,r,t,c)=>box(x,y+dy,r,t+dy,c);
            ring(6,10,25,27,29);bar(11,6,20,13,29);
            ring(7,11,24,26,14);ring(8,12,23,25,17);
            bar(12,8,19,14,17);bar(12,8,13,12,13);bar(18,8,19,12,15);
            ring(9,15,22,24,22);bar(9,16,22,19,21);
            ring(10,16,21,22,21);ring(9,14,22,17,20);bar(11,15,17,15,18);
            bar(10,6,21,9,29);bar(11,7,20,8,14);bar(12,7,15,7,12);
            bar(12,3,19,6,29);bar(13,4,18,5,2);bar(13,4,16,4,1);
            bar(9,13,10,15,12);bar(8,16,8,18,12);bar(12,25,17,25,13);
            bar(19,22,20,22,20);bar(18,18-i,18,18-i,18);
            for(const [x,y,k] of [[5,9,i],[26,6,(i+3)%6],[27,21,(i+1)%6]]){
                const d=[0,1,2,1,0,0][k];
                box(x-d,y,x+d,y,1);box(x,y-d,x,y+d,0);
            }
            return b;
        });
        return project;
    }
    return {check,create,encode,decode,example};
})(globalThis.JelliPaint);
