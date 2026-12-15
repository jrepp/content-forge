// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Read times from the editable project. Never infer an authored pose from an
// adjacent frame or quantize to the exporter's tick grid.
export function keyTimes(animation) {
    const {name,length}=animation;
    if(!Number.isFinite(length)||length<=0)throw Error('Invalid clip duration for '+name);
    const times=new Set([0,length]);
    for(const animator of Object.values(animation.animators??{})){
        for(const {time} of animator.keyframes??[]){
            if(!Number.isFinite(time)||time<0||time>length)throw Error('Out-of-range key in '+name);
            times.add(time);
        }
    }
    if(times.size>32)throw Error('More than 32 distinct key times in '+name);
    return [...times].sort((a,b)=>a-b);
}

export function keyPlan(animations){
    const plan=new Map(animations.map(a=>[a.name,keyTimes(a)]));
    if(plan.size!==animations.length)throw Error('Duplicate animation name');
    if([...plan.values()].reduce((sum,t)=>sum+t.length,0)>512)throw Error('More than 512 key poses in project');
    return plan;
}

// Advisory cues for a human reviewer. A held pose may be intentional.
// Only use literal local transforms for speed estimates. Expressions and
// interpolation can change the actual motion between these keys.
export function motionCues(animation,frames) {
    const cues=[];
    const same=(a,b)=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).equals(Buffer.from(b.buffer,b.byteOffset,b.byteLength));
    if(frames.length>1&&frames.every(f=>same(f,frames[0])))cues.push('No visible motion across sampled poses');
    else{
        let start=0;
        for(let i=1;i<frames.length;i++){
            if(!same(frames[start],frames[i]))start=i;
            if(i-start>=3){cues.push('Held pose across samples '+(start+1)+'–'+(i+1));break;}
        }
    }
    for(const bone of Object.values(animation.animators??{})){
        const keys=(bone.keyframes??[]).filter(k=>k.channel==='rotation').sort((a,b)=>a.time-b.time);
        for(let i=1;i<keys.length;i++){
            const from=keys[i-1],to=keys[i];
            if(to.time-from.time>0.050001)continue;
            const step=['x','y','z'].some(axis=>Math.abs(Number(to.data_points?.[0]?.[axis])-Number(from.data_points?.at(-1)?.[axis]))>=30);
            if(step)cues.push((bone.name??'Bone')+' rotates ≥30° in ≤50 ms at '+to.time+' s');
        }
    }
    return [...new Set(cues)].slice(0,8);
}
