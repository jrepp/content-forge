// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {syncDesign,checkPalette,checkControls,checkCompiledControls} from '../scripts/design-sync.mjs';
import {domainVisuals,visualFor} from '../scripts/workspace/domain-visuals.js';
import {ENTITY_TYPES,JOURNEY_STAGES} from '../scripts/domain.js';
import {PLACES,journeyLocation,movedRoute,navigationHtml,scopedDestination} from '../scripts/workspace/journey-navigation.js';
import {repoRoot} from '../scripts/config.mjs';
import {compileWorkspaceDesignSystem,OVERTRUSS_DESIGN_TOKENS} from '../scripts/workspace/design-system.mjs';
import {signal,computed,effect,extractInviteToken,wireAssetMedia} from '../scripts/workspace/reactive-ui.js';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

test('reactive signals, computed values, and abort-bound effects dispose deterministically',()=>{
    const count=signal(2);
    const doubled=computed(()=>count.get()*2);
    assert.equal(doubled.get(),4);

    const controller=new AbortController();
    const seen=[];
    let cleanups=0;
    effect(()=>{
        seen.push(doubled.get());
        return ()=>{cleanups++;};
    },controller.signal);
    assert.deepEqual(seen,[4]);
    count.set(5);
    assert.deepEqual(seen,[4,10]);
    assert.equal(cleanups,1);

    controller.abort();
    assert.equal(cleanups,2);
    count.set(9);
    assert.deepEqual(seen,[4,10]);
});

test('extractInviteToken normalizes raw tokens, CLI JSON payloads, log lines, and magic URLs',()=>{
    const tok='KY_fH1LifzRsqHBLq24DXN90xSjnSxD75_mlD_qSdN0';
    assert.equal(extractInviteToken(`  ${tok}\n`),tok);
    assert.equal(extractInviteToken(JSON.stringify({id:'1',name:'Author',role:'author',token:tok,expiresInMinutes:15})),tok);
    assert.equal(extractInviteToken(`Sign in with this one-time author token (15 minutes): ${tok}`),tok);
    assert.equal(extractInviteToken(`http://127.0.0.1:8771/#invite=${tok}`),tok);
    assert.equal(extractInviteToken(`http://127.0.0.1:8771/journey#token=${tok}&next=queue`),tok);
    assert.equal(extractInviteToken('   '),'');
});

test('wireAssetMedia manages deterministic loading, ready, and empty fallback states across image and canvas frames',()=>{
    function mockEl(tag){
        const attrs=new Map(),listeners=new Map(),classes=new Set();
        const node={
            tagName:tag.toUpperCase(),
            dataset:{},
            children:[],
            parentNode:null,
            hidden:false,
            className:'',
            textContent:'',
            naturalWidth:0,
            complete:false,
            src:'',
            ownerDocument:{createElement:t=>mockEl(t)},
            classList:{
                contains:c=>classes.has(c),
                add:c=>{classes.add(c);node.className=[...classes].join(' ');}
            },
            setAttribute:(k,v)=>attrs.set(k,String(v)),
            getAttribute:k=>attrs.get(k)??null,
            removeAttribute:k=>attrs.delete(k),
            append:child=>{child.parentNode=node;node.children.push(child);},
            prepend:child=>{child.parentNode=node;node.children.unshift(child);},
            remove:()=>{
                if(!node.parentNode)return;
                node.parentNode.children=node.parentNode.children.filter(c=>c!==node);
                node.parentNode=null;
            },
            addEventListener:(type,fn)=>{
                const list=listeners.get(type)||[];
                list.push(fn);
                listeners.set(type,list);
            },
            dispatch:type=>{for(const fn of listeners.get(type)||[])fn();}
        };
        return node;
    }

    const frame=mockEl('div'),img=mockEl('img');
    frame.append(img);
    let loadedCount=0,errorCount=0;
    const ctrl=wireAssetMedia(frame,img,{
        fallbackLabel:'No source image',
        fallbackClass:'asset-missing cf-media-fallback',
        onLoad:()=>{loadedCount++;},
        onError:()=>{errorCount++;}
    });
    assert.equal(frame.classList.contains('cf-media-frame'),true);
    assert.equal(frame.dataset.state,'loading');
    assert.equal(frame.getAttribute('aria-busy'),'true');

    // Simulate broken / missing thumbnail -> structured fallback inside same frame
    img.dispatch('error');
    assert.equal(frame.dataset.state,'empty');
    assert.equal(frame.getAttribute('aria-busy'),null);
    assert.equal(errorCount,1);
    assert.equal(img.parentNode,null);
    assert.equal(frame.children.length,1);
    assert.equal(frame.children[0].className,'asset-missing cf-media-fallback');
    assert.equal(frame.children[0].textContent,'No source image');

    // Resetting via markLoading() restores media slot and transitions cleanly to ready on decode
    ctrl.markLoading();
    assert.equal(frame.dataset.state,'loading');
    assert.equal(frame.getAttribute('aria-busy'),'true');
    assert.equal(img.parentNode,frame);
    assert.equal(frame.children.length,1);

    img.naturalWidth=16;
    img.dispatch('load');
    assert.equal(frame.dataset.state,'ready');
    assert.equal(frame.getAttribute('aria-busy'),null);
    assert.equal(loadedCount,1);
});

test('each domain kind has a distinct glyph and all picker paths require a registered kind',()=>{
    const glyphs=Object.keys(ENTITY_TYPES).map(kind=>visualFor(kind)[1]);
    assert.equal(new Set(glyphs).size,glyphs.length);
    for(const bad of ['<select>','<select data-domain="unknown">',"el('select')",
        "document.createElement('select')","ui.select({options:[]})","ContentForge.createPicker('typo')"]){
        assert.throws(()=>checkControls(bad,'fixture.js'),/picker domain|createPicker/);
    }
    checkControls(`<select data-domain="pack"></select>`,'fixture.html');
    for(const domain of Object.keys(domainVisuals)){
        checkControls(`ui.select({domain:'${domain}',options:[]})`,'fixture.js');
    }
    assert.throws(()=>checkPalette('select{appearance:auto}','fixture.css'),/control appearance/);
    assert.throws(()=>visualFor('constructor'),/Unknown visual domain/);
});

test('shared navigation and generated tokens stay synchronized across workspaces',()=>{
    syncDesign();
    assert.throws(()=>checkPalette('.x{--accent:#aabbcc}','fixture'),/literal color/);
    assert.throws(()=>checkPalette('body{--mint:var(--gold)}','fixture'),/redefines/);
    checkPalette('body{--accent:var(--mint)}','fixture');
    for(const page of ['/','/assets','/paint','/writing','/docs']){
        const html=navigationHtml(page,'');
        assert.deepEqual([...html.matchAll(/<a data-place="(.*?)"/g)].map(m=>m[1]),['home',...JOURNEY_STAGES.map(s=>s.id),'docs']);
        assert.deepEqual([...html.matchAll(/data-step="(.*?)"/g)].map(m=>m[1]),JOURNEY_STAGES.map(s=>s.id));
        assert.equal(html.match(/aria-current="true"/g).length,1,'one place is open');
        assert.equal(html.match(/aria-current="page"/g).length,1,'one view is open');
        assert.ok(!/<(button|select)/.test(html),'the header works as plain links');
    }
});

test('the workspace is six places and every view has exactly one of them',()=>{
    const all=PLACES.flatMap(place=>place.views.map(view=>({...view,place:place.id})));
    assert.equal(PLACES.length,6);
    assert.equal(new Set(all.map(v=>v.url)).size,all.length,'no address is listed twice');
    assert.equal(new Set(all.map(v=>v.label)).size,all.length,'no name is listed twice');
    for(const place of PLACES)assert.ok(place.views.length>=2&&place.views.length<=8,place.id);
    for(const view of all){
        assert.ok(Object.hasOwn(domainVisuals,view.kind),view.id);
        assert.deepEqual(journeyLocation(new URL(view.url,'http://localhost')),[view.place,view.id],view.url);
    }
    // Each stage says the most its evidence can show, and only the last names release.
    const stages=PLACES.filter(place=>place.step);
    assert.deepEqual(stages.map(s=>s.ceiling.match(/T\d/g)),[['T2'],['T3'],['T4','T5'],['T6','T7']]);
    assert.match(stages[2].ceiling,/not in-game/);
    assert.match(stages[3].ceiling,/release needs human approval/);
    for(const place of PLACES.filter(place=>!place.step))assert.equal(place.ceiling,undefined);
});

test('old addresses open the view that took their place',()=>{
    const route=url=>new URL(url,'http://localhost');
    // Addresses that stay: the same view, now found in one place.
    for(const [page,place,view] of [
        ['/','home','overview'],['/#studio=seven_kettles','home','overview'],['/#area=overview','home','overview'],
        ['/#area=stack&sub=directives&status=open','home','work'],
        ['/#area=stack','brief','parity'],['/#area=stack&sub=parity&domain=tech','brief','parity'],
        ['/#area=stack&sub=e2index&e2mod=enderio','brief','e2index'],['/#area=stack&sub=trajectory','brief','trajectory'],
        ['/#area=stack&sub=packages','brief','packages'],['/#studio=&area=stack&sub=deps&pkg=core','brief','deps'],
        ['/assets#pack=core','author','assets'],['/assets#registry','author','assets'],['/paint','author','paint'],
        ['/#area=art','author','art'],['/#area=motion','author','motion'],['/journey#import','author','motion'],
        ['/#area=world','author','world'],['/#area=stack&sub=worldgen','author','worldgen'],
        ['/#area=stack&sub=ecology','author','ecology'],['/writing','author','writing'],
        ['/journey','review','clips'],['/journey#queue','review','clips'],['/journey#filter=Mine','review','clips'],
        ['/journey#pack=lantern_road&id=wizard&clip=animation.wizard.walk&pose=3','review','clips'],
        ['/#area=quality','review','quality'],['/#area=review','review','quality'],
        ['/#area=stack&sub=corners&suite=asset-corners-005','review','corners'],['/#area=stack&sub=lab','review','lab'],
        ['/#area=stack&sub=vistas&scene=cherry','verify','vistas'],['/#area=stack&sub=runtimes','verify','runtimes'],
        ['/#area=build&bundle=forge','verify','build'],
        ['/docs','docs','guides'],['/journey#map','docs','map'],['/journey#start','docs','practice'],
        ['/journey#sample=wizard&mode=fix','docs','practice'],['/journey#try=audit','docs','practice'],
        ['/#area=stack&sub=unknown','brief','parity']
    ])assert.deepEqual(journeyLocation(route(page)),[place,view],page);
    // Addresses of views that were folded into another.
    for(const [old,now] of [
        ['/journey#world','/#area=world'],['/#world','/#area=world'],['/journey#packs','/'],
        ['/assets#cohorts','/#area=quality'],['/assets#enigmatica','/#area=stack&sub=e2index']
    ]){
        assert.equal(movedRoute(route(old)),now,old);
        assert.equal(movedRoute(route(now)),null,'the new address stays put');
    }
    for(const kept of ['/','/assets','/assets#pack=world','/journey#queue=world','/#area=world','/journey#filter=packs'])
        assert.equal(movedRoute(route(kept)),null,kept);
});

test('links keep the chosen pack between places and leave game captures alone',()=>{
    const route=url=>new URL(url,'http://localhost');
    const scope=route('/assets#pack=seven_kettles&target=abc');
    assert.equal(scopedDestination('/#area=art',scope),'/#area=art&studio=seven_kettles');
    assert.equal(scopedDestination('/',scope),'/#studio=seven_kettles');
    assert.equal(scopedDestination('/assets',route('/#area=art&studio=core')),'/assets#pack=core');
    assert.equal(scopedDestination('/assets',route('/#area=art')),'/assets');
    assert.equal(scopedDestination('/#area=art',route('/assets#pack=<script>')),'/#area=art');
    const gallery='/#area=stack&sub=vistas';
    assert.equal(scopedDestination(gallery,scope),gallery);
});

test('Tailwind v4 design system compiles workspace utilities and enforces OverTruss Web tokens',async t=>{
    const config=JSON.parse(readFileSync(join(repoRoot,'overtruss-web.json'),'utf8'));
    for(const size of OVERTRUSS_DESIGN_TOKENS.fontSizes)assert.ok(config['font-sizes'].includes(size));
    for(const weight of OVERTRUSS_DESIGN_TOKENS.fontWeights)assert.ok(config['font-weights'].includes(weight));
    for(const radius of OVERTRUSS_DESIGN_TOKENS.borderRadii)assert.ok(config['border-radii'].includes(radius));

    const css=await compileWorkspaceDesignSystem();
    checkCompiledControls(css);
    assert.throws(()=>checkCompiledControls(css.replaceAll('::picker(select)','')),/Missing shared control/);
    assert.match(css,/\.bg-surface/);
    assert.match(css,/\.text-mint/);
    assert.match(css,/\.rounded-xl/);
    assert.match(css,/\.cf-media-frame/);
    assert.match(css,/\.cf-skeleton-tile/);

});

const audits=spawnSync('overtruss-web',['--version']).error?{skip:'needs the program overtruss-web'}:{};
test('OverTruss rejects utilities and values outside of the design system',audits,async t=>{
    // Verify OverTruss catches an off-scale arbitrary utility when injected
    const badCss=await compileWorkspaceDesignSystem({extraCandidates:['p-[3px]','bg-[#ff00ff]','rounded-[19px]']});
    const stage=mkdtempSync(join(tmpdir(),'forge-truss-reject-'));
    t.after(()=>rmSync(stage,{recursive:true,force:true}));
    writeFileSync(join(stage,'overtruss-web.json'),readFileSync(join(repoRoot,'overtruss-web.json')));
    writeFileSync(join(stage,'bad.css'),badCss+
        '\n.fixture{font-size:13px;font-weight:500;grid-template-columns:1fr 3fr;color:var(--undefined-token)}');
    let report;
    try{
        report=JSON.parse(execFileSync('overtruss-web',['audit','--json',stage],{encoding:'utf8'}));
    }catch(err){
        report=JSON.parse(err.stdout);
    }
    const failing=report.outcomes.filter(o=>o.status!=='pass').map(o=>o.truss_code);
    for(const rule of ['type-scale','type-weight-set','tokens-defined','grid-ratio'])
        assert.ok(failing.includes('css.design.'+rule),rule);
    assert.ok(failing.includes('css.design.spacing-scale'));
    assert.ok(failing.includes('css.design.color-palette'));
    assert.ok(failing.includes('css.design.border-radius'));
});

test('team invitation endpoints mint, list, renew, and revoke sessions with author-only mutations',async t=>{
    const store=new WorkspaceStore({repoRoot,path:':memory:'});
    const server=createWorkspaceServer(store,{authenticated:true});
    const sessions=new WorkspaceSessions(store,null);
    const leadInvite=sessions.invite({name:'Lead Author',role:'author'});
    const leadLogin=sessions.login(leadInvite.token);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{server.close();await server.shutdown();store.close();});

    const origin=`http://127.0.0.1:${server.address().port}`;
    const cssRes=await fetch(origin+'/design-system.css');
    assert.equal(cssRes.status,200);
    assert.match(cssRes.headers.get('content-type'),/text\/css/);
    assert.match(await cssRes.text(),/--color-mint/);

    const leadHeaders={cookie:`forge_login=${leadLogin.secret}`,origin,'content-type':'application/json'};
    const createRes=await fetch(origin+'/api/invitations',{
        method:'POST',
        headers:leadHeaders,
        body:JSON.stringify({name:'QA Agent',role:'reviewer',expiresInMinutes:120})
    });
    assert.equal(createRes.status,201);
    const invited=await createRes.json();
    assert.equal(invited.role,'reviewer');
    assert.equal(invited.expiresInMinutes,120);
    assert.ok(invited.token.length>=32);

    // Reviewer cannot mint or revoke invitations
    const qaLogin=sessions.login(invited.token);
    const qaHeaders={cookie:`forge_login=${qaLogin.secret}`,origin,'content-type':'application/json'};
    const forbidden=await fetch(origin+'/api/invitations',{
        method:'POST',headers:qaHeaders,body:JSON.stringify({name:'Intruder',role:'author'})
    });
    assert.equal(forbidden.status,403);

    // Listing shows active sessions without leaking token hashes
    const listRes=await fetch(origin+'/api/invitations',{headers:{cookie:`forge_login=${leadLogin.secret}`}});
    assert.equal(listRes.status,200);
    const listBody=await listRes.json();
    assert.ok(!JSON.stringify(listBody).includes(invited.token));
    const qaRow=listBody.people.find(p=>p.id===invited.id);
    assert.equal(qaRow.hasActiveSession,true);

    // Self-revocation is blocked; revoking another member terminates their active session immediately
    const selfRevoke=await fetch(origin+'/api/invitations/revoke',{
        method:'POST',headers:leadHeaders,body:JSON.stringify({person:leadInvite.id})
    });
    assert.equal(selfRevoke.status,400);

    const revokeRes=await fetch(origin+'/api/invitations/revoke',{
        method:'POST',headers:leadHeaders,body:JSON.stringify({person:invited.id})
    });
    assert.equal(revokeRes.status,200);
    assert.equal((await fetch(origin+'/api/invitations',{headers:{cookie:`forge_login=${qaLogin.secret}`}})).status,401);
});

test('passwordless localDev override grants loopback access, persists role/toggle state, rejects hosted SSO, and /docs provides Forge backlinks',async t=>{
    const store=new WorkspaceStore({repoRoot,path:':memory:'});
    assert.throws(()=>createWorkspaceServer(store,{
        authenticated:true,
        access:{origin:'https://forge.example.test',handle:async()=>false},
        localDev:{enabled:true,author:'Dev',role:'author'}
    }),/restricted to loopback/);

    const dir=mkdtempSync(join(tmpdir(),'forge-dev-override-'));
    const persistPath=join(dir,'dev-access.json');
    const server=createWorkspaceServer(store,{
        authenticated:true,
        localDev:{enabled:true,author:'Multi-mod author',role:'author',persistPath}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{server.close();await server.shutdown();store.close();rmSync(dir,{recursive:true,force:true});});

    const origin=`http://127.0.0.1:${server.address().port}`;

    // /docs static HTML includes wordmark, workspace nav, and footer backlinks to Forge without scripts
    const docsHtml=await (await fetch(origin+'/docs')).text();
    assert.match(docsHtml,/<a class="wordmark" href="\/">/);
    assert.match(docsHtml,/href="\/#area=stack"/);
    assert.match(docsHtml,/Back to Forge/);
    assert.doesNotMatch(docsHtml,/<script/i);

    // Zero-cookie request succeeds passwordlessly as local-dev-operator (author)
    const idRes=await fetch(origin+'/api/identity');
    assert.equal(idRes.status,200);
    const idBody=await idRes.json();
    assert.equal(idBody.person.id,'local-dev-operator');
    assert.equal(idBody.person.role,'author');
    assert.equal(idBody.localDev.enabled,true);
    assert.equal((await fetch(origin+'/api/multi-mod')).status,200);

    // 1-click switch to reviewer persona persists to disk and enforces reviewer permissions
    const switchRes=await fetch(origin+'/api/dev-access',{
        method:'POST',
        headers:{origin,'content-type':'application/json'},
        body:JSON.stringify({role:'reviewer'})
    });
    assert.equal(switchRes.status,200);
    const switched=await switchRes.json();
    assert.equal(switched.person.id,'local-dev-reviewer');
    assert.equal(switched.person.role,'reviewer');
    assert.equal(JSON.parse(readFileSync(persistPath,'utf8')).role,'reviewer');

    const forbiddenMint=await fetch(origin+'/api/invitations',{
        method:'POST',
        headers:{origin,'content-type':'application/json'},
        body:JSON.stringify({name:'Blocked',role:'author'})
    });
    assert.equal(forbiddenMint.status,403);

    // Toggling enabled=false restores 401 token requirement; toggling enabled=true resumes passwordless access
    await fetch(origin+'/api/dev-access',{
        method:'POST',
        headers:{origin,'content-type':'application/json'},
        body:JSON.stringify({enabled:false})
    });
    assert.equal((await fetch(origin+'/api/multi-mod')).status,401);
    assert.equal(JSON.parse(readFileSync(persistPath,'utf8')).enabled,false);

    await fetch(origin+'/api/dev-access',{
        method:'POST',
        headers:{origin,'content-type':'application/json'},
        body:JSON.stringify({enabled:true,role:'author'})
    });
    assert.equal((await fetch(origin+'/api/multi-mod')).status,200);
});
