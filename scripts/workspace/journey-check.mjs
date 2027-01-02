// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {repoRoot} from '../config.mjs';
import {WorkspaceStore} from './store.mjs';
import {WorkspaceSessions} from './sessions.mjs';
import {createWorkspaceServer} from './server.mjs';
import {GameBridge} from './game-bridge.mjs';
import {launchChrome,until,delay,removeProfile} from './chrome.mjs';

const profile=mkdtempSync(join(tmpdir(),'forge-journey-'));
const store=new WorkspaceStore({repoRoot,path:':memory:'});
const server=createWorkspaceServer(store,{authenticated:true});
const sessions=new WorkspaceSessions(store,null);
const {token,id:reviewer}=sessions.invite({name:'Review test',role:'reviewer'});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/journey';
let chrome,page;
try{
    chrome=await launchChrome(profile,url);
    page=await chrome.page(target=>target.url.startsWith(url));
    const {evaluate:e,send}=page;
    const wait=s=>until(()=>e('!!document.querySelector('+JSON.stringify(s)+')'),s,60);
    const click=async s=>{await wait(s);await e('document.querySelector('+JSON.stringify(s)+').click()');};
    const go=async hash=>{await e('location.hash='+JSON.stringify(hash));await delay(100);};
    // Move the way a person does: choose the place in the first row, then the view in the second.
    const openView=async(place,view)=>{
        if(!(await e(`!!document.querySelector('.cf-path[data-place=${place}]')`))){
            await click(`nav [data-place=${place}]`);await wait(`.cf-path[data-place=${place}]`);
        }
        await click(`.cf-path [data-view=${view}]`);await wait(`.cf-path [data-view=${view}][aria-current=page]`);
    };
    const choosePack=id=>e(`(()=>{const p=document.querySelector('#packScope');p.value=${JSON.stringify(id)};p.dispatchEvent(new Event('change'))})()`);
    const note=text=>e('(()=>{const n=document.querySelector("textarea");n.value='+JSON.stringify(text)+';n.dispatchEvent(new Event("input"))})()');
    await wait('form');
    for(const width of [375,1280]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:930,deviceScaleFactor:1,mobile:false});
        for(const [hash,selector] of [['start','#wizard'],['map','.inspect'],['sample','#play:enabled']]){
            await go(hash);await wait(selector);
            assert.equal(await e('document.documentElement.scrollWidth'),width,hash);
        }
    }
    await click('[data-frame="3"]');await note('Keep my draft');
    await e("$('#findClip').value='walk';$('#findClip').dispatchEvent(new Event('input'))");
    await click('#sheetMode');
    assert.equal(await e('document.querySelectorAll(".contact-card").length'),2);
    await e("$('#scrub').value='6';$('#scrub').dispatchEvent(new Event('input'))");
    await click('#detailMode');
    assert.equal(await e("$('#position').textContent"),'7 / 8');
    await click('#nextClip');await wait('#play:enabled');
    assert.match(await e('location.hash'),/glass_widow.*q=walk/);
    await click('#previousClip');await wait('#play:enabled');
    assert.equal(await e("$('#note').value"),'Keep my draft');
    assert.match(await e("$('#anchor').textContent"),/0.450/);
    await note('');
    await click('#keyPoses');await wait('.key-film');await wait('#play:enabled');
    await click('[data-frame="4"]');
    assert.equal(await e("$('#clock0').textContent"),'1.200 s');
    await go('map');await wait('.inspect');
    const branches=await e('Array.from(document.querySelectorAll(".node"),b=>b.dataset.node)');
    assert.equal(branches.length,18);
    for(const step of branches){
        await click('.node[data-node="'+step+'"]');
        await click('.inspect .row a:nth-child(2)');
        await until(()=>e('!!document.querySelector("main h1")&&!document.querySelector(".map")'),step,40);
        assert.doesNotMatch(await e('document.querySelector("h1").textContent'),/Could not/);
        await go('map');await wait('.inspect');
    }
    await go('sample=wizard&mode=fix&pose=3');await wait('#play:enabled');
    await click('#comparison summary');
    await until(()=>e("$('#comparison figcaption').textContent.includes('Current')"),'archive',30);
    assert.match(await e("$('#comparison figcaption').textContent"),/0.750.*0.450/);
    await e("$('#blend').value='Difference';$('#blend').dispatchEvent(new Event('change'))");
    assert.equal(await e("$('#mix').disabled"),true);
    await click('[data-decision^=Pass]');
    assert.match(await e('document.querySelector("#status").textContent'),/Confirm/);
    await click('#resolve');await click('[data-decision^=Pass]');await wait('#again');
    await go('sample');await wait('#play:enabled');
    await click('#play');await delay(350);await click('[data-frame="3"]');
    await note('Check the staff');await click('#next');await click('[data-decision="Needs work"]');await wait('#again');
    assert.match(await e('document.querySelector("#receipt").textContent'),/0.450/);
    assert.equal(await e('fetch("/api/clips").then(r=>r.status)'),401);
    await go('pack=lantern_road&id=wizard&clip=animation.wizard.walk&pose=3');
    await wait('form');
    const login=value=>e('document.querySelector("input").value='+JSON.stringify(value)+'; document.querySelector("form").requestSubmit()');
    await login('invalid');await delay(150);assert.match(await e('document.querySelector("form p").innerText'),/expired/);
    await click('[aria-label="Toggle token visibility"]');
    assert.equal(await e('document.querySelector("#cf-workspace-token").type'),'text');
    await e('(()=>{const el=document.querySelector("#cf-workspace-token");el.value="typing";el.dispatchEvent(new Event("input"))})()');
    assert.equal(await e('document.querySelector("form p").hidden'),true);
    await login(token);await wait('#play:enabled');
    assert.equal(await e('document.querySelector("#position").textContent'),'4 / 8');
    assert.equal(await e('!!document.querySelector("[data-engine]")'),false);
    await note('Check <staff>');await click('#next');
    await click('[data-decision="Needs work"]');await wait('#again');
    await click('#again');await wait('#history details');await wait('#old0 canvas');
    assert.equal(await e('!!document.querySelector("[data-decision^=Pass]")'),false);
    await click('#comparison summary');
    await until(()=>e("$('#comparison figcaption').textContent.includes('Archive ·')"),'proof',30);
    await go('filter=Needs+work');await wait('.queue-item');
    assert.match(await e('document.querySelector(".queue-item").textContent'),/wizard/);
    await go('pack=core&id=wizard&clip=walk');await wait('#play:enabled');
    assert.equal(await e('!!document.querySelector("[data-decision^=Pass]")'),false);
    await go('pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.hurt');
    await wait('[data-decision^=Pass]:enabled');await click('#play');
    await until(()=>e('document.querySelector("#play").textContent==="Play samples"'),'one-shot playback',30);
    assert.equal(await e('document.querySelector("#position").textContent'),'8 / 8');
    await go('pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.walk');
    await wait('#play:enabled');await click('[data-decision="Pass clip"]');await wait('#again');
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM clip_events').get().n,2);
    const author=sessions.invite({name:'Author test',role:'author'});
    await e('request("/api/login",{token:'+JSON.stringify(author.token)+'}).then(()=>true)');
    await go('pack=lantern_road&id=wizard');await wait('[data-engine]');
    assert.equal(await e('fetch(document.querySelector("#renders a").href).then(r=>r.status)'),200);
    await click('[data-frame="5"]');
    await click('section details:has(form) summary');
    await wait('form select option:nth-child(2)');
    await e('document.querySelector("form select").value='+JSON.stringify(reviewer)+';document.querySelector("form textarea").value="Check the coat";document.querySelector("form").requestSubmit()');
    await wait('aside .banner');
    await go('import');await wait('#importer');
    await e('document.querySelector("#importer input").value="study"');
    const {root}=await send('DOM.getDocument');
    const {nodeId}=await send('DOM.querySelector',{nodeId:root.nodeId,selector:'input[type=file]'});
    await send('DOM.setFileInputFiles',{nodeId,files:[join(repoRoot,'packs/lantern-road/source/entities/wizard/model.bbmodel')]});
    await click('#importer button');await click('#inspection button');await wait('#renders a');
    assert.match(await e('location.hash'),/draft/);
    assert.equal(await e('!!document.querySelector("[data-engine=minosoft]")'),false);
    // The old placement address opens Structures, which carries the same links.
    await go('world');await wait('#siteTools .box');
    assert.equal(await e('location.pathname+location.hash'),'/#area=world');
    assert.match(await e('document.querySelector("#siteTools").textContent'),/Edit placement rules/);
    assert.equal(await e('document.querySelector("#teamInvites").hidden'),false);
    await click('#teamInvites');await wait('#cf-team-dialog[open]');
    await e('(()=>{const i=document.querySelector("#cf-team-dialog form input");i.value="Test Collaborator";i.dispatchEvent(new Event("input"));document.querySelector("#cf-team-dialog form").requestSubmit()})()');
    await until(()=>e('document.querySelector("#cf-team-dialog").textContent.includes("One-time invite for Test Collaborator")'),'team invite created',60);
    await e('document.querySelector("#cf-team-dialog").close()');
    const renewal=sessions.renew(reviewer);
    await e('request("/api/login",{token:'+JSON.stringify(renewal.token)+'}).then(()=>true)');
    await go('filter=Mine');await click('.queue-item');await wait('aside .banner');
    assert.equal(await e('document.querySelector("#position").textContent'),'6 / 8');
    assert.match(await e('document.querySelector("aside .banner").textContent'),/Check the coat/);
    await go('pack=seven_kettles&id=glass_widow&clip=animation.glass_widow.drink&track=keys');
    await wait('.key-film');await wait('#play:enabled');
    await click('.key-film button:last-child');
    assert.equal(await e("$('#clock0').textContent"),'1.600 s');
    assert.equal(await e("$('#clock1').textContent"),'1.600 s');
    await note('Check recovery');await click('#samples');await wait('.film:not(.key-film)');await wait('#play:enabled');
    assert.match(await e("$('#anchor').textContent"),/Key · 1.600/);
    await click('[data-decision="Needs work"]');await wait('#again');
    assert.match(await e("$('#receipt').textContent"),/1.600/);
    await click('#again');await wait('#old0 canvas');
    await click('#history a[href*="track=keys"]');await wait('.key-film');await wait('#play:enabled');
    assert.equal(await e("$('#clock0').textContent"),'1.600 s');
    await go('pack=seven_kettles&id=mother_midnight&clip=animation.mother_midnight.signature&track=keys&q=signature');
    await wait('#play:enabled');await click('[data-frame="3"]');await click('#pinReference');await click('#next');
    assert.match(await e("$('#comparison figcaption').textContent"),/Reference · 0.600.*0.750/);
    await note('Keep this key');await click('#sheetMode');
    assert.equal(await e("$('#scrub').value"),'1');
    await click('#detailMode');assert.equal(await e("$('#clock0').textContent"),'0.750 s');
    await click('#sheetMode');
    await e("$('#scrub').value='6';$('#scrub').dispatchEvent(new Event('input'))");
    await click('#detailMode');
    assert.equal(await e("$('#clock0').textContent"),'3.000 s');
    assert.match(await e("$('#anchor').textContent"),/0.750/);
    await click('#nextClip');await until(()=>e("location.hash.includes('id=reedwife')&&!!document.querySelector('.key-film button')"),'key navigation',40);
    await click('#previousClip');await until(()=>e("document.querySelector('#note')?.value==='Keep this key'"),'draft restored',40);
    for(const width of [320,375,768,1366]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:false});
        assert.equal(await e('document.documentElement.scrollWidth'),width);
        if(width===375){
            assert.equal(await e("$('#showQueue').getAttribute('aria-expanded')"),'false');
            assert.ok(await e("$('#play').getBoundingClientRect().bottom<=innerHeight"));
            await click('#showQueue');await click('#showQueue');
        }
    }
    await send('Page.navigate',{url:new URL('/',url).href});
    await wait('.cf-path [data-view=overview][aria-current=page]');await wait('.cast a');
    // Two rows of links are the whole map: no workbench list, no third level.
    assert.deepEqual(await e("Array.from(document.querySelectorAll('header nav [data-place]'),a=>a.dataset.place)"),['home','brief','author','review','verify','docs']);
    assert.equal(await e("document.querySelectorAll('#studioNav,#stackViews,#compactView,[data-tool]').length"),0);
    assert.equal(await e("document.querySelector('header nav [aria-current]').dataset.place"),'home');
    // Recheck after the lazy contact sheets acquire their intrinsic widths.
    await e(`Promise.all(Array.from(document.querySelectorAll('#collections img'),img=>{
        img.loading='eager';
        return img.decode().catch(()=>null);
    }))`);
    assert.equal(await e('document.documentElement.scrollWidth<=innerWidth'),true);
    assert.equal(await e('!!document.querySelector("#importer, #wizard, .map")'),false);
    assert.ok(await e('!!document.querySelector("#collections a[href*=structures]")'));
    await wait('#packScope option[value=ashen_winter]');await choosePack('ashen_winter');await wait('.shelf');
    assert.equal(await e("$('#studioTitle').textContent"),'Ashen Winter');
    await openView('author','motion');await wait('.studyLine canvas');
    assert.match(await e('location.hash'),/studio=ashen_winter/,'the pack travels between places');
    assert.equal(await e("$('#studioTitle').textContent"),'Animation');
    await until(()=>e("document.querySelector('.studyLine canvas')?.getContext('2d').getImageData(0,0,144,144).data.some(x=>x)"),'loaded study',90);
    await e("$('#studySearch').value='slash';$('#studySearch').dispatchEvent(new Event('input'))");
    assert.match(await e("$('#strips').textContent"),/ash regent.*slash/i);
    for(const width of [320,768,1366]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:false});
        assert.equal(await e('document.documentElement.scrollWidth'),width);
    }
    await click('#motionLayout');
    assert.ok(await e("$('#strips').classList.contains('compareGrid')"));
    await click('#motionLayout');
    await click('#motionPlay');
    await until(()=>e("Number($('#motionScrub').value)>0"),'motion advances',40);
    await e("$('#motionScrub').value='1000';$('#motionScrub').dispatchEvent(new Event('input'))");
    assert.equal(await e("$('#motionPlay').getAttribute('aria-pressed')"),'false');
    await until(()=>e("document.querySelectorAll('.poses a:last-child.is-current').length===2"),'synchronized end pose',60);
    await e("$('#rendererFilter').value='Minosoft';$('#rendererFilter').dispatchEvent(new Event('change'))");
    assert.equal(await e("document.querySelectorAll('.studyLine').length"),1);
    assert.match(await e('location.hash'),/renderer=Minosoft/);
    await click('.poses a:nth-child(4)');await wait('#play:enabled');
    assert.match(await e('location.hash'),/ash_regent.*slash.*pose=3/);
    await send('Page.navigate',{url:new URL('/#studio=ashen_winter&area=build',url).href});
    await wait('#focus .shelf');
    assert.match(await e("$('#focus').textContent"),/geckolib/);
    await e("document.querySelector('[data-compare=with]').value='seven_kettles';document.querySelector('[data-compare=with]').dispatchEvent(new Event('change'))");
    await until(()=>e("document.querySelector('.comparisonShelf')?.textContent.includes('seven kettles only')"),'compare two builds',100);
    await click('.comparisonShelf a[href*="member=geckolib"]');
    await until(()=>e("$('#focus').textContent.includes('Builds containing geckolib')"),'dependency impact',90);
    assert.equal(await e("document.querySelector('header nav [aria-current]').dataset.place+'/'+document.querySelector('.cf-path [aria-current]').dataset.view"),'verify/build');
    await choosePack('ashen_winter');await until(()=>e("location.hash.includes('studio=ashen_winter')&&!!document.querySelector('.comparisonShelf')"),'pack chosen',60);
    await openView('author','world');await wait('.site');
    assert.match(await e("$('.site').textContent"),/ash regent/);
    await until(()=>e("$('.examples img')?.naturalWidth>0"),'arena preview',120);
    await e("$('#siteView').value='cutaway';$('#siteView').dispatchEvent(new Event('change'))");
    await until(()=>e("$('.site img')?.src.includes('view=cutaway')&&$('.site img')?.naturalWidth>0"),'cutaway preview',120);
    await openView('author','art');await wait('#focus a[href*=textures]');
    await until(()=>e("$('.examples img')?.naturalWidth>0"),'texture preview',120);
    await click('.art-tile input');await click('.art-tile:nth-child(2) input');await click('.art-compare');
    await until(()=>e("document.querySelectorAll('.art-palette span').length>=2&&document.querySelectorAll('.art-compare-card').length===2"),'texture comparison',90);
    assert.match(await e("$('.art-dim').textContent"),/px/);
    assert.equal(await e("document.querySelector('[data-selection]').textContent"),'2 selected');
    await click('[aria-controls=studioPalette]');
    assert.ok(await e("$('#studioPalette').hidden"));
    await click('[aria-controls=studioPalette]');
    assert.equal(await e("document.querySelectorAll('.art-tile input:checked').length"),2);
    await openView('review','quality');await wait('#focus a[href*=ungraded]');
    assert.match(await e("document.querySelector('.cf-ceiling').textContent"),/T4–T5.*not in-game/);
    await click('.reviewFilters a[href*="status=Partial"]');await wait('.triageRow');
    assert.ok(await e("[...document.querySelectorAll('.triageRow')].every(a=>a.textContent.includes('Partial'))"));
    await openView('home','overview');await until(()=>e("document.querySelectorAll('.todo').length===4"),'what waits',60);
    await click('.dock-view summary');await e("document.querySelectorAll('.dock-view input')[1].click()");
    assert.equal(await e("document.querySelector('.forge-shell').dataset.density"),'comfort');
    await e("document.querySelectorAll('.dock-view input')[1].click();document.querySelector('.dock-view').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    assert.equal(await e("document.querySelector('.dock-view').open"),false);
    await openView('brief','parity');await wait('.stack-kpis');
    await choosePack('');await until(()=>e("location.hash.includes('studio=&')&&!!document.querySelector('.stack-kpis')"),'all packs',60);
    await wait('.cf-path [data-view=parity][aria-current=page]');
    assert.match(await e("$('#focus').textContent"),/Enigmatica 2 1\.79/);
    await click('[data-trace-pkg="seven_kettles"]');await wait('.cf-path [data-view=deps][aria-current=page]');
    assert.equal(await e("$('#studioTitle').textContent"),'Dependencies');
    assert.match(await e("$('#stackStage').textContent"),/Requires ·/);
    // Views of the stack change in place: the frame and the loaded stack stay.
    await e("document.querySelector('.forge-shell').dataset.kept='1'");
    await click('.cf-path [data-view=packages]');await wait('#pickPkgFilter');
    assert.equal(await e("document.querySelector('.forge-shell').dataset.kept"),'1');
    await click('[data-trace-pkg="core"]');await wait('.trace-focus');
    assert.ok(await e(`!!document.querySelector('[data-trace-pkg="seven_kettles"]')`));
    await openView('author','worldgen');await wait('.stack-table');
    await openView('verify','runtimes');await wait('#refreshRuntimesBtn:not([disabled])');
    assert.match(await e("document.querySelector('.cf-ceiling').textContent"),/T6.*release needs human approval.*T7/);
    assert.match(await e("$('#stackStage').textContent"),/Backend support services/);
    assert.equal(await e('document.querySelector("#teamInvites").hidden'),true);
    await click('#newDirectiveBtn');await wait('#directiveForm');
    await e("document.querySelector('#directiveNote').value='Verify swamp fog material integration in Minosoft';document.querySelector('#directiveForm').requestSubmit()");
    await until(()=>e("document.querySelector('.cf-path [data-view=work][aria-current=page]')&&document.querySelector('[data-directive]')"),'directive queued',60);
    // Work: the board players see is above the queue, and an item has a thread that shows what is written as text.
    assert.match(await e("document.querySelector('.work-board').textContent"),/What players see[\s\S]*The board is empty/);
    new GameBridge(store).setMotd('New smelter models today','Author');
    await e("document.querySelector('[data-thread]').open=true");await wait('.work-say textarea');
    await e("document.querySelector('.work-say textarea').value='<img src=x onerror=document.body.dataset.ran=1> looked at it';document.querySelector('.work-say').requestSubmit()");
    await until(()=>e("document.querySelector('.work-message p')?.textContent.includes('<img src=x')"),'message in the thread',60);
    assert.equal(await e("document.body.dataset.ran||document.querySelector('.work-message img')"),null,'a message is text, not markup');
    await click('[data-dir-action=claimed]');
    await until(()=>e("/held by .* until /.test(document.querySelector('[data-directive] .stack-badges').textContent)"),'claim shows its lease',60);
    assert.match(await e("document.querySelector('.work-board').textContent"),/New smelter models today[\s\S]*To test[\s\S]*In work[\s\S]*Fixed/);
    await click('[data-dir-action=open]');
    await until(()=>e("!!document.querySelector('[data-dir-action=claimed]')&&/ended|open/.test(document.querySelector('.work-events').textContent)"),'handed back',60);
    for(const width of [320,1366]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:false});
        assert.equal(await e('document.documentElement.scrollWidth<=innerWidth'),true,'stack responsive '+width);
    }
    // Old addresses: a view that stayed opens where it always did, a folded one lands on its successor.
    for(const [old,now,selector] of [
        ['/journey#world','/#area=world','.cf-path [data-view=world][aria-current=page]'],
        ['/journey#packs','/','.cf-path [data-view=overview][aria-current=page]'],
        ['/assets#cohorts','/#area=quality','#cohortShelf'],
        ['/assets#enigmatica','/#area=stack&sub=e2index','#e2IndexMount'],
        ['/#area=stack&sub=corners','/#area=stack&sub=corners','.cf-path [data-view=corners][aria-current=page]'],
        ['/#area=stack&sub=vistas','/#area=stack&sub=vistas','.cf-path [data-view=vistas][aria-current=page]']
    ]){
        await send('Page.navigate',{url:new URL(old,url).href});
        await wait(selector);
        assert.ok((await e('location.pathname+location.hash')).startsWith(now),old);
    }
    // Keyboard: the header is links in reading order, and the palette goes to any view by name.
    await send('Page.navigate',{url:new URL('/',url).href});await wait('.cast a');
    assert.equal(await e("Array.from(document.querySelectorAll('header.cf-header a')).every(a=>a.tabIndex===0&&a.getAttribute('href'))"),true);
    await e("document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',metaKey:true,bubbles:true}))");
    await wait('[data-cf-goto]');
    assert.equal(await e("document.activeElement.hasAttribute('data-cf-goto')"),true);
    await e("(()=>{const i=document.querySelector('[data-cf-goto]');i.value='corners';i.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await wait('[data-cf-goto-results] a');
    assert.equal(await e("document.querySelector('[data-cf-goto-results] a').textContent"),'Studio · Asset corners');
    await e("document.querySelector('[data-cf-goto]').form.requestSubmit()");
    await wait('.cf-path [data-view=corners][aria-current=page]');
    for(const width of [320,1366]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:false});
        assert.equal(await e('document.documentElement.scrollWidth<=innerWidth'),true,'header fits '+width);
    }
    await click('nav [data-place=home]');await wait('.cast a');
    await click('.cast a');await wait('#play:enabled');
    assert.match(await e('location.href'),/journey#pack=.*&id=.*&clip=/);
    await click('nav a[href="/docs"]');await wait('#motion h2');
    assert.equal(await e('document.scripts.length'),0);
    assert.equal(await e('document.documentElement.scrollWidth<=innerWidth'),true);
    await send('Page.navigate',{url:new URL('/#studio=ashen_winter&area=art',url).href});
    await wait('.paint-link');
    const texture=await e("$('.paint-link').href");
    await click('.paint-link');
    await until(()=>e('document.querySelector("#status")?.textContent==="Editing a local copy"'),'paint selected texture',90);
    assert.equal(await e('location.href'),texture);
    const dimensions=await e(`(()=>{
        const paper=document.querySelector('#paper'),viewport=document.querySelector('#viewport');
        return [paper.width,paper.height,paper.clientWidth<=viewport.clientWidth && paper.clientHeight<=viewport.clientHeight];
    })()`);
    assert.ok(dimensions.pop(),'fitted texture stays inside the canvas viewport');
    await click('#clear');
    await until(()=>e('document.querySelector("#status").textContent==="Saved locally"'),'texture draft');
    await send('Page.reload');
    await until(()=>e('document.querySelector("#status")?.textContent==="Local draft restored"'),'texture draft restored');
    assert.deepEqual(await e('[document.querySelector("#paper").width,document.querySelector("#paper").height]'),dimensions);
    console.log('Journey passed · public sample, desktop/mobile, expired link, pose, history, queue, studio-only guard and paired pass');
}catch(error){
    if(page)console.error(await page.evaluate('document.querySelector("main").innerText.slice(0,500)'));
    throw error;
}finally{
    await chrome?.close();server.close();await server.shutdown();store.close();removeProfile(profile);
}
