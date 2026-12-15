// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Pack composition comparison renderer. Uses studio.js globals.
function buildStudio(panel,model,scope,params){
    const all=model.bundles||[];
    const scoped=all.filter(item=>!scope||item.members.includes(scope));
    const byId=new Map((model.packs||[]).map(pack=>[pack.id,pack]));
    const safe=value=>esc(value??'');
    const selected=params.get('bundle')||'';
    const member=params.get('member')||'';
    const defaultLeft=all.find(item=>item.id===selected)?.id||scoped.find(item=>item.members.length>1)?.id||scoped[0]?.id||all[0]?.id||'';
    const first=all.some(item=>item.id===params.get('compare'))?params.get('compare'):defaultLeft;
    const base=new Set(all.find(item=>item.id===first)?.members);
    const overlap=item=>item.members.filter(id=>base.has(id)).length;
    const closest=all.filter(item=>item.id!==first).sort((a,b)=>overlap(b)-overlap(a))[0];
    const second=all.some(item=>item.id===params.get('with'))&&params.get('with')!==first
        ?params.get('with'):(closest?.id||'');
    const packLink=id=>byId.has(id)?link(studioURL(id,'overview'),byId.get(id).name):`<span>${safe(id)}</span>`;
    const sourceChip=id=>link(studioURL('', 'build',{member:id,compare:first,with:second}),id);
    const comparisonBundles=all;
    const pick=(key,current,label)=>`<label>${label} <select data-compare="${key}">${comparisonBundles.map(item=>
        `<option value="${safe(item.id)}" ${item.id===current?'selected':''}>${safe(pretty(item.id))}</option>`).join('')}</select></label>`;
    const left=all.find(item=>item.id===first),right=all.find(item=>item.id===second);
    const leftSet=new Set(left?.members||[]),rightSet=new Set(right?.members||[]);
    const shared=[...leftSet].filter(id=>rightSet.has(id)).sort();
    const onlyLeft=[...leftSet].filter(id=>!rightSet.has(id)).sort();
    const onlyRight=[...rightSet].filter(id=>!leftSet.has(id)).sort();
    const memberList=ids=>ids.length?ids.map(sourceChip).join(''):'<small>None</small>';
    let comparison='';
    if(left&&right&&left.id===right.id){
        comparison=`<section class="box"><h3>${safe(pretty(left.id))}</h3><p>Choose a different build to compare membership.</p></section>`;
    }else if(left&&right){
        comparison=`<div class="shelf comparisonShelf">
            <section class="box"><h3>Shared · ${shared.length}</h3><div class="row">${memberList(shared)}</div></section>
            <section class="box"><h3>${safe(pretty(left.id))} only · ${onlyLeft.length}</h3><div class="row">${memberList(onlyLeft)}</div></section>
            <section class="box"><h3>${safe(pretty(right.id))} only · ${onlyRight.length}</h3><div class="row">${memberList(onlyRight)}</div></section>
        </div>`;
    }else{
        comparison=`<section class="box"><p>${all.length?'Select two configured builds to compare.':'No configured modpacks are available.'}</p></section>`;
    }
    const filtered=scoped.filter(item=>(!selected||item.id===selected)&&(!member||item.members.includes(member)));
    const listing=filtered.map(item=>`<section class="box"><h3>${safe(pretty(item.id))} · Minecraft ${safe(item.minecraft)}</h3>
        <p>${item.members.length} source packs</p><div class="row">${item.members.map(packLink).join('')}</div></section>`).join('');
    const affected=member?all.filter(item=>item.members.includes(member)):[];
    const filterSummary=[selected?`Build: ${safe(pretty(selected))}`:scope?safe(byId.get(scope)?.name||scope):'All builds',member?`Source: ${safe(member)}`:'All sources'].join(' · ');
    const controls=`<div class="row">${pick('compare',first,'Compare')} ${pick('with',second,'With')}
        ${link(studioURL('', 'build'),'Clear build/source filters')}
        ${link('/assets#audit','Audit builds')}</div>`;
    panel.innerHTML=`<h2>Modpack composition</h2>${controls}<p>${filterSummary}</p>${comparison}
        ${member?`<section class="box"><h3>Builds containing ${safe(member)} · ${affected.length}</h3><div class="row">${affected.map(item=>link(studioURL('', 'build',{bundle:item.id,member}),pretty(item.id))).join('')||'<small>No affected builds</small>'}</div></section>`:''}
        <div class="shelf">${listing||'<section class="box"><p>No builds match these filters.</p></section>'}</div>`+
        [...new Set(model.issues||[])].map(issue=>`<p class="warm">${safe(issue)}</p>`).join('');
    panel.querySelectorAll('select[data-compare]').forEach(select=>select.onchange=()=>{
        const state=new URLSearchParams(location.hash.slice(1));
        state.set('compare',first);state.set('with',second);
        state.set(select.dataset.compare,select.value);
        if(state.get('compare')===state.get('with')){
            const other=all.find(item=>item.id!==select.value);
            if(other)state.set(select.dataset.compare==='compare'?'with':'compare',other.id);
        }
        location.hash=state.toString();
    });
}
