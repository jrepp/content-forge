// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Explicit joinery contracts shared by compatible species, with no raster-per-state work.
export const PANEL_FORMS=['solid','lattice','window','quartered','slats','woven','shoji','round','narrow'];
export function panelDepth(form,a,b) {
    if(!PANEL_FORMS.includes(form))throw new Error('Unknown panel morphology');
    const edge=form==='quartered'?3:2;
    if(a<edge||a>=16-edge||b<edge||b>=16-edge)return 3;
    if(form==='solid')return 2;
    if(form==='shoji')return (a>=7&&a<9)||(b>=5&&b<6)||(b>=10&&b<11)?3:1;
    if(form==='window')return a>=7&&a<9?3:0;
    if(form==='lattice'||form==='quartered')return (a>=7&&a<9)||(b>=7&&b<9)?3:0;
    if(form==='slats')return (b>=5&&b<6)||(b>=10&&b<11)?3:0;
    if(form==='woven')return (a>=5&&a<6)||(a>=10&&a<11)||(b>=5&&b<6)||(b>=10&&b<11)?3:0;
    if(form==='round')return (a<5||a>=11)&&(b<5||b>=11)?3:0;
    return (a>=4&&a<6)||(a>=10&&a<12)?3:0;
}
export function panelBoxes(form,orientation='floor') {
    if(!['floor','door'].includes(orientation))throw new Error('Unknown panel plane');
    const cells=Array.from({length:16},(_,b)=>Array.from({length:16},(_,a)=>panelDepth(form,a+0.5,b+0.5))),used=new Set(),boxes=[];
    for(let b=0;b<16;b++)for(let a=0;a<16;a++){
        const depth=cells[b][a];if(!depth||used.has(b*16+a))continue;
        let A=a+1;while(A<16&&cells[b][A]===depth&&!used.has(b*16+A))A++;
        let B=b+1;while(B<16&&Array.from({length:A-a},(_,i)=>a+i).every(x=>cells[B][x]===depth&&!used.has(B*16+x)))B++;
        for(let y=b;y<B;y++)for(let x=a;x<A;x++)used.add(y*16+x);
        boxes.push({from:orientation==='floor'?[a,0,b]:[0,b,a],to:orientation==='floor'?[A,depth,B]:[depth,B,A],slot:depth===3?'frame':'panel'});
    }
    return boxes;
}
export function doorPanelForm(style,half) {
    if(!PANEL_FORMS.includes(style))throw new Error('Unknown door joinery');
    return half==='lower'&&!['slats','woven','shoji'].includes(style)?'solid':style;
}
