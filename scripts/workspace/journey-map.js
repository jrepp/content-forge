// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
const lanes=[
    ['01 Arrival','sample','workspace','invite','queue'],
    ['02 Find work','starter','import','catalog','assigned'],
    ['03 Evidence','ready','stale','offline','audit'],
    ['04 Inspect','compare','render','fix'],
    ['05 Outcome','pass','changes','defer']
];
const nodes={
    sample:['First visit','Try without setup','start','starter','Explore a finished example before connecting any files.'],
    workspace:['New workspace','Nothing indexed yet','workspace','starter import catalog','Start with examples, connect a mod or inspect a pack.'],
    invite:['Invitation','Check access','invite','assigned','Keep the assignment through sign-in or link renewal.'],
    queue:['Returning','Resume a draft or fix','queue','assigned catalog','Restore the last pose and note. Recheck the revision first.'],
    starter:['Sample kits','Wizard and Glass Widow','sample','ready','Begin with a visible stride and compare it with a hovering glide.'],
    import:['Connect mod','Link retained source','import','stale','Recover missing sources before preparing previews.'],
    catalog:['Browse pack','Characters or locations','catalog','ready audit','Follow a character reference or continue a placement audit.'],
    assigned:['Assigned clip','Skip catalog search','assigned','ready offline stale','Open the exact clip with reviewer permissions.'],
    ready:['Current pair','Source and times match','sample','compare fix','Use matched poses. Reopen a previous note when reviewing a change.'],
    stale:['Missing or stale','Hold the decision','stale','render','Show the mismatched revision and give the author a render action.'],
    offline:['Studio only','Client unavailable','offline','compare render','Allow feedback while a client render is pending. Block passing.'],
    audit:['Placement audit','Trace dependencies','audit','compare','Follow the actor to review movement. Keep placement decisions separate.'],
    compare:['Compare poses','Play, step or turn','review','pass changes defer','Check motion intent, loop seam and differences between views.'],
    render:['Prepare previews','Author action','stale','defer ready offline','Route success back through evidence checks. Preserve drafts on failure.'],
    fix:['Recheck note','Original pose and fix','fix','pass changes defer','Require a newer revision before resolving the original note.'],
    pass:['Pass clip','This revision only','sample','queue','Continue with the next item. No pack or release decision follows.'],
    changes:['Needs work','Pin a specific issue','review','render fix','Send the pose to the author. Recheck after editing and rendering.'],
    defer:['Defer','Keep in queue','queue','queue','Preserve the question and resume when evidence or intent is clear.']
};
const paths=[
    ['First look','sample starter ready compare pass'],
    ['New author','workspace import stale render ready compare'],
    ['Invited reviewer','invite assigned offline compare defer'],
    ['Verify a fix','queue assigned ready fix changes render'],
    ['World builder','workspace catalog audit compare'],
    ['3D cohorts & parity','workspace catalog ready audit compare pass']
];
function journeyMap(){
    const route=paths[scenario][1].split(' ');
    return title('Content Forge · Proposed experience','From first visit to a reviewed clip','Choose a route to trace it. Select a step to see the choices available or enter the walkthrough there.')+
        '<div class="tools">'+paths.map(([name],i)=>`<button data-route="${i}" aria-pressed="${scenario===i}">${name}</button>`).join('')+'</div>'+
        '<div class="map"><svg aria-hidden="true"></svg><div class="map-grid">'+lanes.map(([name,...ids])=>
            `<div class="lane"><div class="eyebrow">${name}</div>${ids.map(id=>`<button data-node="${id}" class="node ${route.includes(id)?'on':''} ${id===selected?'active':''}">${nodes[id][0]}<small>${nodes[id][1]}</small></button>`).join('')}</div>`).join('')+
        '</div></div><div class="key">'+route.map(id=>nodes[id][0]).join(' → ')+'</div>'+
        `<div class="banner inspect"><div><h3>${nodes[selected][0]}</h3><div class="row"><a class="btn primary" href="#${nodes[selected][2]}">Open walkthrough →</a></div></div><div><p>${nodes[selected][4]}</p><div class="row">Next ${nodes[selected][3].split(' ').map(id=>`<button data-node="${id}">${nodes[id][0]} →</button>`).join('')}</div></div></div>`;
}
function lines(){
    if(!$('.map svg')||innerWidth<=920)return;
    const root=$('.map').getBoundingClientRect();
    const rect=id=>$('.node[data-node="'+id+'"]').getBoundingClientRect();
    const route=paths[scenario][1];
    let svg='';
    for(const [id,node] of Object.entries(nodes)){
        for(const dst of node[3].split(' ')){
            const a=rect(id), b=rect(dst);
            if(b.left<a.right)continue;
            const x=a.right-root.left, y=a.top+a.height/2-root.top;
            const u=b.left-root.left, v=b.top+b.height/2-root.top;
            const on=route.includes(id+' '+dst);
            svg+=`<path d="M${x} ${y} C${x+18} ${y} ${u-18} ${v} ${u} ${v}" fill="none" stroke="var(--${on?'mint':'edge'})" stroke-width="${on?3:1.5}"/>`;
        }
    }
    $('.map svg').innerHTML=svg;
}
