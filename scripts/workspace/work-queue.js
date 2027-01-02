// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// The parts of the Work view that every item shares: the board players see, who holds an item and until when,
// its thread, and what players sent with a report. Everything that came from a player or an agent is shown as text.
const WorkQueue=(()=>{
    const open=new Set(),details=new Map();
    let board=null,servers=[],reports={};
    const when=value=>{const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});};
    const numbers=list=>Array.isArray(list)?list.map(n=>Number(n).toFixed(2).replace(/\.?0+$/,'')).join(', '):'';
    const row=(label,value)=>value===undefined||value===null||value===''?'':`<dt>${esc(label)}</dt><dd>${esc(String(value))}</dd>`;
    const state=value=>value&&typeof value==='object'?Object.entries(value).map(([k,v])=>k+'='+v).join(', '):'';

    async function load(api){
        try{({board,servers,reports}=await api.request('/api/work-board'));}
        catch{board=null;servers=[];reports={};}
    }

    function boardHtml({author}){
        if(!board)return '';
        const list=(title,items,each,empty)=>`<div><h3>${title}</h3>${items.length?`<ul>${items.map(each).join('')}</ul>`:`<p class="muted">${empty}</p>`}</div>`;
        const quiet=!board.motd&&!board.focus.length&&!board.working.length&&!board.changes.length;
        return `<section class="work-board" aria-label="What players see">
            <header class="between"><div><small>What players see · <code>/forge</code> in the game</small>
                <p class="work-motd">${board.motd?esc(board.motd):'<span class="muted">No message of the day</span>'}</p></div>
                ${author?`<details class="stack-actions"><summary>Message of the day</summary>
                    <form id="motdForm" class="stack-form"><label>One line for players, at most 120 characters. Empty clears it.
                        <input name="text" maxlength="120" value="${esc(board.motd)}"></label>
                        <button type="submit" class="primary">Set message</button></form></details>`:''}</header>
            ${quiet?'<p class="muted work-board-note">The board is empty. Open an item and choose “Ask players to test”, or set a message of the day.</p>':`<div class="work-board-lists">
                ${list('To test',board.focus,f=>`<li><strong>${esc(f.title)}</strong> ${esc(f.text)} <small>until ${esc(when(f.until))} · ${f.subjects.map(esc).join(', ')}</small></li>`,'Nothing is marked for testing. Open an item and choose “Ask players to test”.')}
                ${list('In work',board.working,w=>`<li><strong>${esc(w.title)}</strong> <small>${esc(w.subject)} · by ${w.by==='agent'?'an agent':'a person'}</small></li>`,'Nothing claimed that players can see.')}
                ${list('Fixed',board.changes,c=>`<li><strong>${esc(c.title)}</strong> <small>${esc(c.subject)} · ${esc(c.date)}${c.reports?` · ${c.reports} report${c.reports===1?'':'s'}`:''}</small></li>`,'No fixes yet.')}
            </div>`}
            <p class="muted work-board-note">Only ids of blocks, items, creatures and mods are shown, with a title written for players. Notes, threads and names stay here.
                ${author?`${servers.length?servers.filter(s=>!s.revoked).length:'No'} game server${servers.filter(s=>!s.revoked).length===1?'':'s'} connected.`:''}</p>
        </section>`;
    }

    function claimLine(d){
        const count=reports[d.id]||0;
        return `${d.source==='game'?`<span class="cf-badge" data-tone="gold">from the game · ${count} report${count===1?'':'s'}</span>`:''}
            ${d.status==='claimed'&&d.assignee?`<span class="cf-badge" data-tone="neutral">held by ${esc(d.assignee)}${d.leaseUntil?` until ${esc(when(d.leaseUntil))}`:''}</span>`:''}
            ${d.focus?'<span class="cf-badge" data-tone="mint">players test this</span>':''}`;
    }

    function sceneHtml(scene){
        if(!scene)return '';
        const {player={},world={},target,entities=[],blocks,client}=scene;
        return `<dl class="work-scene">
            ${row('Player',[player.dimension,numbers(player.position)].filter(Boolean).join(' · '))}
            ${row('Looking',`yaw ${Number(player.yaw).toFixed(1)}, pitch ${Number(player.pitch).toFixed(1)}${player.pose?' · '+player.pose:''}${player.mode?' · '+player.mode:''}`)}
            ${row('World',[world.biome,world.weather,world.time!==undefined?'time '+world.time:''].filter(Boolean).join(' · '))}
            ${target?row('Target',`${target.type} ${target.id}${target.position?' at '+numbers(target.position):''}${target.face?' · face '+target.face:''}`)+
                row('State',state(target.state))+row('Light',target.light?`block ${target.light.block}, sky ${target.light.sky}`:'')+
                row('Pose',target.pose)+row('Saved data',target.nbt??(target.nbtSize?`left out, ${target.nbtSize} characters`:'')):row('Target','Nothing, such as the sky')}
            ${row('Nearby',entities.length?entities.map(e=>`${e.id} at ${numbers(e.position)}`).join('; '):'No creatures within 8 blocks')}
            ${blocks?row('Blocks',`${blocks.size.join(' × ')} kept, ${blocks.palette.length} kinds`):''}
            ${client?row('The client says',[client.name,client.version,client.width&&client.height?`${client.width} × ${client.height}`:'',client.fov?'fov '+client.fov:''].filter(Boolean).join(' · ')):''}
        </dl>`;
    }

    function reportHtml(r,author){
        return `<article class="work-report">
            <div>${r.pictureUrl?`<a href="${esc(r.pictureUrl)}" target="_blank" rel="noopener"><img src="${esc(r.pictureUrl)}" alt="What the player saw" loading="lazy"></a>`:
                `<p class="muted work-nopicture">${r.picture?'The picture has not arrived.':'No picture.'}</p>`}
                ${SceneBlocks.html(r.server+'/'+r.id,r.scene)}</div>
            <div><p class="work-words">${r.text?esc(r.text):'<span class="muted">No words.</span>'}</p>
                <dl class="work-scene">${row('Kind',r.kind)}${row('Subject',r.subject.type==='none'?'None':`${r.subject.type} ${r.subject.id}`)}${row('State',state(r.subject.state))}
                    ${row('Game',[r.game?.minecraft,...Object.entries(r.game?.mods||{}).map(([k,v])=>k+' '+v)].filter(Boolean).join(' · '))}
                    ${row('Sent',when(r.created))}${row('Reporter',r.reporter.slice(0,8)+'…')}</dl>
                ${sceneHtml(r.scene)}
                ${author?`<button type="button" data-delete-report="${esc(r.id)}" data-server="${esc(r.server)}">Delete this report and its picture</button>`:''}
            </div></article>`;
    }

    function eventHtml(e){
        const who=`<strong>${esc(e.actor)}</strong> <time>${esc(when(e.createdAt))}</time>`;
        if(e.action==='message')return `<li class="work-message">${who}${e.by==='agent'?' <small>agent</small>':''}<p>${esc(e.text)}</p></li>`;
        if(e.action==='released')return `<li>${who} The claim of ${esc(e.previousAssignee||'somebody')} ended without a result. The item is open again.</li>`;
        if(e.action==='report')return `<li>${who} A report arrived. ${Number(e.reports)||1} so far.</li>`;
        if(e.action==='created')return `<li>${who} opened the item.</li>`;
        return `<li>${who} ${esc(e.status||'changed it')}${e.status==='claimed'&&e.assignee?' by '+esc(e.assignee):''}${e.focus?' · players test this':''}</li>`;
    }

    function detailHtml(d,{author}){
        const isOpen=open.has(d.id),detail=details.get(d.id);
        const focus=d.focus||{};
        return `<details class="work-thread" data-thread="${esc(d.id)}" ${isOpen?'open':''}>
            <summary>Thread${d.messages?` · ${d.messages} message${d.messages===1?'':'s'}`:''}${d.source==='game'?' and reports':''}</summary>
            ${!isOpen?'':!detail?'<p class="muted" role="status">Loading…</p>':`
                ${detail.reports.length?`<div class="work-reports">${detail.reports.map(r=>reportHtml(r,author)).join('')}</div>`:''}
                <ol class="work-events">${detail.history.toReversed().map(eventHtml).join('')}</ol>
                <form class="work-say" data-say="${esc(d.id)}"><label>Message <textarea name="text" required maxlength="2000" placeholder="What did you find, or what do you need?"></textarea></label>
                    <button type="submit">Send</button></form>
                ${d.answer?`<p class="directive-resolution"><strong>Answer for players:</strong> ${esc(d.answer)}</p>`:''}
                ${author?`<details class="work-focus"><summary>${d.focus?'Players test this':'Ask players to test'}</summary>
                    <form class="stack-form" data-focus="${esc(d.id)}">
                        <div class="stack-form-row"><label>Title for players <input name="title" maxlength="60" value="${esc(d.title||'')}" placeholder="Alloy smelters"></label>
                            <label>Until <input name="until" type="date" required value="${esc((focus.until||'').slice(0,10))}"></label></div>
                        <label>What to look at <input name="text" maxlength="200" value="${esc(focus.text||'')}" placeholder="Look at them from all sides"></label>
                        <label>Ids of blocks, items or creatures, or a mod with *, separated by commas
                            <input name="subjects" required value="${esc((focus.subjects||(d.subject?[d.subject]:[])).join(', '))}" placeholder="forge_machinery:alloy_smelter, forge_reactors:*"></label>
                        <div class="stack-chips"><button type="submit" class="primary">Show to players</button>
                            ${d.focus?`<button type="button" data-unfocus="${esc(d.id)}">Take off the board</button>`:''}</div>
                    </form></details>`:''}`}
        </details>`;
    }

    async function fetchDetail(api,d){
        const [history,sent]=await Promise.all([api.request('/api/directives?id='+encodeURIComponent(d.id)),
            d.source==='game'?api.request('/api/game-reports?directive='+encodeURIComponent(d.id)):{reports:[]}]);
        details.set(d.id,{history:history.history,reports:sent.reports});
    }

    // rerender draws the view again; changed reloads the queue first. find gives the item for an id.
    function bind(panel,{api,find,rerender,changed,say}){
        const act=(command,id,params)=>api.request('/api/domain/act',{command,selection:id?['forge:directive/'+id]:[],params});
        const run=async(work,done)=>{try{await work();say(done);}catch(error){say(error.message);}};
        panel.querySelectorAll('[data-thread]').forEach(el=>el.ontoggle=async()=>{
            const id=el.dataset.thread;
            if(el.open===open.has(id))return;
            if(!el.open){open.delete(id);return;}
            open.add(id);
            try{await fetchDetail(api,find(id));}catch(error){open.delete(id);say(error.message);}
            rerender();
            panel.querySelector(`[data-thread="${CSS.escape(id)}"] summary`)?.focus({preventScroll:true,focusVisible:false});
        });
        panel.querySelectorAll('[data-say]').forEach(form=>form.onsubmit=event=>{
            event.preventDefault();
            const id=form.dataset.say;
            run(async()=>{await act('directive.message',id,{text:new FormData(form).get('text')});details.delete(id);await changed();await fetchDetail(api,find(id));rerender();},'Message sent.');
        });
        panel.querySelectorAll('[data-focus]').forEach(form=>form.onsubmit=event=>{
            event.preventDefault();
            run(async()=>{await act('directive.focus',form.dataset.focus,Object.fromEntries(new FormData(form)));await changed();},'Players are asked to test this.');
        });
        panel.querySelectorAll('[data-unfocus]').forEach(button=>button.onclick=()=>run(async()=>{
            const d=find(button.dataset.unfocus);
            await act('directive.focus',d.id,{title:d.title||'',subjects:''});await changed();},'Taken off the board.'));
        panel.querySelectorAll('[data-delete-report]').forEach(button=>button.onclick=()=>{
            if(!confirm('Delete this report with its scene and picture? This cannot be undone.'))return;
            const id=button.closest('[data-thread]').dataset.thread;
            run(async()=>{
                const response=await fetch('/api/game-reports?'+new URLSearchParams({server:button.dataset.server,id:button.dataset.deleteReport}),{method:'DELETE'});
                if(!response.ok)throw Error((await response.json()).error);
                await changed();await fetchDetail(api,find(id));rerender();
            },'Report deleted.');
        });
        SceneBlocks.bind(panel,key=>[...details.values()].flatMap(d=>d.reports).find(r=>r.server+'/'+r.id===key)?.scene);
        const motd=panel.querySelector('#motdForm');
        if(motd)motd.onsubmit=event=>{event.preventDefault();run(async()=>{await act('board.motd','',{text:new FormData(motd).get('text')});await changed();},'Message of the day set.');};
    }

    // Details that are open are read again when the queue changes, so that a thread shows what others wrote.
    async function refresh(api,find){
        await load(api);
        await Promise.all([...open].map(async id=>{const d=find(id);if(d)try{await fetchDetail(api,d);}catch{}else{open.delete(id);details.delete(id);}}));
    }
    return {load,refresh,boardHtml,claimLine,detailHtml,bind,busy:()=>Boolean(document.activeElement?.closest?.('.work-say,.work-focus,#motdForm'))};
})();
