// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// These branches only consume the bundled demonstration. No token or source uploads.
function practice(step){
    const steps={
        workspace:['New workspace','This example starts with no indexed content. Choose a kit or inspect an existing pack.',
            ['#sample','Try a starter kit'],['#try=import','Connect Lantern Road'],['#try=catalog','Browse example inventory']],
        import:['Connect a mod','Lantern Road supplies geometry, animation, a texture atlas and a retained wizard source. Inspect the link before preparing previews.',
            ['#try=stale','Use the linked source'],['#try=missing','Try missing source']],
        missing:['Recover an editable source','The exported geometry is still browsable. Confirm the pack, wizard ID and original model.bbmodel in the authoring index.',
            ['#try=stale','Simulate restoring the source link'],['#try=catalog','View pack']],
        invite:['Invitation to Seven Kettles','The reviewer is asked to check whether the Glass Widow glides smoothly. Practice uses no credentials.',
            ['#sample=glass_widow','Accept assignment'],['#try=expired','Try an expired invitation']],
        expired:['Request a replacement','The operator issues another token. The assignment stays on Glass Widow / Walk.',
            ['#sample=glass_widow','Use replacement'],['#sample=glass_widow&mode=offline','Try studio only']],
        queue:['Resume a review','Choose a pending question, a missing preview or a change to verify.',
            ['#sample=glass_widow','Check motion intent'],['#try=stale','Check wizard previews'],['#sample=wizard&mode=fix&pose=3','Verify pose four']],
        catalog:['Lantern Road','Inspect the wizard’s walk or follow a location into its placement settings.',
            ['#sample','Review wizard'],['#try=audit','Audit placement'],['#try=import','Inspect source link']],
        stale:['Previews out of date','The linked wizard has changed. Hold the decision until the two renderers use the same revision.',
            ['#try=render','Prepare previews'],['#try=queue','Return to queue']],
        render:['Prepare previews','In the workspace an author renders each view and checks the result. Pick a simulated outcome.',
            ['#sample','Both renders finish'],['#sample=wizard&mode=offline','Client unavailable'],['#try=missing','Missing source']],
        audit:['Inspect a placement exclusion','Example pool with passing templates only. Meadow has weight 3 and passes. Hillside has weight 2 and a stale grade. Meadow gets 3 of 3 eligible weight. Check the party before returning here.',
            ['#sample=wizard&mode=world','Follow wizard reference'],['#try=catalog','Back to pack']]
    };
    if(!Object.hasOwn(steps,step))throw Error('Unknown practice step');
    const [name,description,...choices]=steps[step];
    main.innerHTML=title('Practice · Example workspace',name,description)+
        '<div class="cards">'+choices.map(([url,label])=>card(url,label,'','Continue')).join('')+'</div><div class="row">'+link('#map','Journey map')+link('#start','Exit practice')+'</div>';
}
function practiceTarget(step){
    const direct={sample:'#start',starter:'#sample',ready:'#sample',compare:'#sample',assigned:'#sample=glass_widow',
        offline:'#sample=wizard&mode=offline',fix:'#sample=wizard&mode=fix&pose=3',
        pass:'#sample=wizard&mode=pass',changes:'#sample=wizard&mode=changes&pose=3',defer:'#sample=glass_widow&mode=defer'};
    return direct[step]??'#try='+step;
}
function preparePractice(data,mode){
    const walk=data.clips[0];
    if(mode==='offline'){
        for(const clip of data.clips){
            clip.views=clip.views.slice(0,1);clip.keyViews=clip.keyViews.slice(0,1);clip.paired=false;clip.passable=false;
        }
    }
    if(mode==='fix'){
        // Demonstrate a corrected sample selection without fabricating a new asset revision.
        walk.keyViews=[];walk.open='practice';walk.canResolve=true;
        data.history=[{name:'walk',views:walk.views,index:3,originalIndex:5,decision:'Needs work',
            note:'Training example · Pose four was showing pose six. Verify the corrected fourth sample at 0.450 s.',
            reviewer:'Practice',source:'Demo A',at:new Date().toISOString()}];
    }
    data.mode=mode;
    return data;
}
const prompts={
    fix:'Practice fix · The earlier viewer displayed pose six at the fourth timestamp. Compare the original below with the corrected fourth pose. Both use the same asset.',
    pass:'Practice passing · Inspect both views and the return to pose one. Choose Pass clip to see the receipt.',
    changes:'Practice feedback · Describe a concern at pose four, then choose Needs work.',
    defer:'Practice deferral · Check the timing of the glide and choose Defer to keep the question open.'
};
