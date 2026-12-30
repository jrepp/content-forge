// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {sha256} from '../scripts/asset-files.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
import {
    listCohortReviews,
    readCohortReview,
    inspectAssetCohortContext,
    updateAssetDesign
} from '../scripts/workspace/cohort-reviews.mjs';
import {WorkspaceStore} from '../scripts/workspace/store.mjs';
import {WorkspaceSessions} from '../scripts/workspace/sessions.mjs';
import {createWorkspaceServer} from '../scripts/workspace/server.mjs';

test('integrated cohort reviews verify SHA-256 sheets, edit design-properties.json with optimistic locking, and link single assets',async t=>{
    const root=mkdtempSync(join(tmpdir(),'forge-integrated-cohorts-'));
    t.after(()=>rmSync(root,{recursive:true,force:true}));
    mkdirSync(join(root,'work/reviews'),{recursive:true});
    mkdirSync(join(root,'db'),{recursive:true});
    mkdirSync(join(root,'out/assets/minecraft/textures/item'),{recursive:true});

    const ingotPng=encodePNG(2,2,new Uint8Array(16).fill(200));
    const ingotTarget='assets/minecraft/textures/item/iron_ingot.png';
    writeFileSync(join(root,'out',ingotTarget),ingotPng);
    const indexDb=new DatabaseSync(join(root,'db/asset-index.db'));
    indexDb.exec('CREATE TABLE assets (target TEXT PRIMARY KEY, kind TEXT, status TEXT, category TEXT, name TEXT, family TEXT, producer TEXT, recipe TEXT)');
    indexDb.prepare('INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(ingotTarget,'textures','published','item','item/iron_ingot','metals','raster','ingot');
    indexDb.close();

    const htmlBytes=Buffer.from('<!doctype html><html><head></head><body><h1>Items Ingots</h1><script id="cohort-data" type="application/json">{"id":"items-ingots","entries":[]}</script></body></html>','utf8');
    const snapshot='a'.repeat(64);
    const evidence={
        schema:1,
        id:'items-ingots',
        title:'Iron and Gold Ingots',
        description:'3D extruded sprite cohort',
        snapshot,
        sheetSha256:sha256(htmlBytes),
        entries:[
            {id:'minecraft:iron_ingot',kind:'item',name:'Iron Ingot',issues:[],dependencies:[{target:ingotTarget,sha256:sha256(ingotPng)}]}
        ]
    };
    writeFileSync(join(root,'work/reviews/items-ingots.html'),htmlBytes);
    writeFileSync(join(root,'work/reviews/items-ingots.json'),JSON.stringify(evidence));

    // Tampered sheet is flagged as invalid without crashing catalog listing
    writeFileSync(join(root,'work/reviews/artwork-models-001.html'),'tampered');
    writeFileSync(join(root,'work/reviews/artwork-models-001.json'),JSON.stringify({...evidence,id:'artwork-models-001'}));

    const catalog=listCohortReviews(root);
    assert.equal(catalog.stats.totalSets,2);
    assert.equal(catalog.stats.validSets,1);
    assert.equal(catalog.stats.invalidSets,1);
    assert.equal(readCohortReview(root,'items-ingots').evidence.title,'Iron and Gold Ingots');

    // Single-asset lookup finds linked 3D cohort sheet and saves design properties
    const ctxBefore=inspectAssetCohortContext(root,'assets/minecraft/models/item/iron_ingot.json');
    assert.equal(ctxBefore.supported,true);
    assert.equal(ctxBefore.designKey,'item:minecraft:iron_ingot');
    assert.equal(ctxBefore.cohorts.length,1);
    assert.equal(ctxBefore.cohorts[0].url,'/reviews/items-ingots.html');

    const rev1=updateAssetDesign(root,'assets/minecraft/models/item/iron_ingot.json',{
        version:0,
        properties:{material:'brushed wrought iron',palette:'cool slate highlights'}
    });
    assert.equal(rev1.version,1);

    // HTTP integration on workspace server (:8771 endpoints)
    const store=new WorkspaceStore({repoRoot:root,path:':memory:'});
    const server=createWorkspaceServer(store,{authenticated:true,assetOutDir:join(root,'out')});
    const sessions=new WorkspaceSessions(store,null);
    const authorCookie=`forge_login=${sessions.login(sessions.invite({name:'Lead',role:'author'}).token).secret}`;
    const reviewerCookie=`forge_login=${sessions.login(sessions.invite({name:'QA',role:'reviewer'}).token).secret}`;
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(async()=>{server.close();await server.shutdown();store.close();});

    const origin=`http://127.0.0.1:${server.address().port}`;
    const sheetRes=await fetch(origin+'/reviews/items-ingots.html',{headers:{cookie:reviewerCookie}});
    assert.equal(sheetRes.status,200);
    assert.match(sheetRes.headers.get('content-security-policy'),/connect-src 'self'/);
    const enhancedHtml=await sheetRes.text();
    assert.match(enhancedHtml,/\/cohort-live\.css/);
    assert.match(enhancedHtml,/\/cohort-live\.js/);

    const rawRes=await fetch(origin+'/reviews/items-ingots.html?raw=1',{headers:{cookie:reviewerCookie}});
    assert.equal(rawRes.status,200);
    assert.equal(await rawRes.text(),htmlBytes.toString('utf8'));

    // Dynamic workflow endpoints: durable cohort decisions, live byte sync, and catalog grade sync
    const decRes=await fetch(origin+'/api/reviews/items-ingots/decisions',{
        method:'POST',
        headers:{cookie:reviewerCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({
            snapshot,
            entries:[{entryId:'minecraft:iron_ingot',status:'needs-work',rating:2,note:'Bevel highlight needs higher contrast'}]
        })
    });
    assert.equal(decRes.status,200);

    const listWithProg=await (await fetch(origin+'/api/reviews',{headers:{cookie:reviewerCookie}})).json();
    const ingotCard=listWithProg.reviews.find(r=>r.id==='items-ingots');
    assert.equal(ingotCard.progress.reviewed,1);
    assert.equal(ingotCard.progress.needsWork,1);

    const gradeSync=await (await fetch(origin+'/api/reviews/items-ingots/grade',{
        method:'POST',
        headers:{cookie:reviewerCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({})
    })).json();
    assert.equal(gradeSync.graded.length,1);
    assert.equal(gradeSync.graded[0].grade,'needs-work');

    const wf=await (await fetch(origin+'/api/reviews/items-ingots/workflow',{headers:{cookie:reviewerCookie}})).json();
    assert.equal(wf.entries['minecraft:iron_ingot'].liveStatus,'current');
    assert.equal(wf.entries['minecraft:iron_ingot'].decision.status,'needs-work');
    assert.equal(wf.entries['minecraft:iron_ingot'].catalogTargets[0].grade,'needs-work');

    // Reviewer can read /api/reviews and /api/reviews/<id>/design, but PUT requires author
    const designGet=await (await fetch(origin+'/api/reviews/items-ingots/design',{headers:{cookie:reviewerCookie}})).json();
    assert.equal(designGet.entries['item:minecraft:iron_ingot'].version,1);

    const forbiddenPut=await fetch(origin+'/api/reviews/items-ingots/design',{
        method:'PUT',
        headers:{cookie:reviewerCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({key:'item:minecraft:iron_ingot',version:1,properties:{material:'blocked'}})
    });
    assert.equal(forbiddenPut.status,403);

    // Author PUT succeeds on current version and returns 409 on stale version
    const okPut=await fetch(origin+'/api/reviews/items-ingots/design',{
        method:'PUT',
        headers:{cookie:authorCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({key:'item:minecraft:iron_ingot',version:1,properties:{material:'forged iron v2'}})
    });
    assert.equal(okPut.status,200);
    assert.equal((await okPut.json()).version,2);

    const stalePut=await fetch(origin+'/api/reviews/items-ingots/design',{
        method:'PUT',
        headers:{cookie:authorCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({key:'item:minecraft:iron_ingot',version:1,properties:{material:'stale'}})
    });
    assert.equal(stalePut.status,409);

    // Construction gallery sheets with 8-hex digest suffixes validate SHA-256 and resolve both suffixed and base IDs
    const constructionHtml=Buffer.from('<!doctype html><html><head></head><body><h1>Construction Door</h1><script id="cohort-data" type="application/json">{"id":"construction-door-0b41d6d041-items","entries":[]}</script></body></html>','utf8');
    const constructionSha=sha256(constructionHtml);
    const suffixedId=`construction-door-0b41d6d041-items-${constructionSha.slice(0,8)}`;
    writeFileSync(join(root,`work/reviews/${suffixedId}.html`),constructionHtml);
    writeFileSync(join(root,`work/reviews/${suffixedId}.json`),JSON.stringify({
        schema:1,
        id:'construction-door-0b41d6d041-items',
        title:'Construction Door Items',
        description:'Pinned construction gallery sheet',
        snapshot,
        sheetSha256:constructionSha,
        entries:[
            {id:'minecraft:acacia_door',kind:'item',name:'Acacia Door',issues:[],dependencies:[{target:ingotTarget,sha256:sha256(ingotPng)}]}
        ]
    }));
    mkdirSync(join(root,'work/construction'),{recursive:true});
    writeFileSync(join(root,'work/construction/gallery.json'),JSON.stringify({
        schema:1,
        reports:[{id:suffixedId,sha256:constructionSha,candidate:'0b41d6d041',kind:'items',family:'door',members:['minecraft:acacia_door']}]
    }));

    assert.equal(readCohortReview(root,suffixedId).id,suffixedId);
    assert.equal(readCohortReview(root,'construction-door-0b41d6d041-items').id,suffixedId);
    assert.equal(listCohortReviews(root).stats.validSets,2);

    // Base ID calls from inline viewer.mjs (/design, /decisions, /workflow) normalize to canonical suffixedId
    const baseDesign=await fetch(`${origin}/api/reviews/construction-door-0b41d6d041-items/design`,{headers:{cookie:reviewerCookie}});
    assert.equal(baseDesign.status,200);
    const baseDec=await fetch(`${origin}/api/reviews/construction-door-0b41d6d041-items/decisions`,{
        method:'POST',
        headers:{cookie:reviewerCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({snapshot,entries:[{entryId:'minecraft:acacia_door',status:'looks-good',rating:4,note:'Clean hinge silhouette'}]})
    });
    assert.equal(baseDec.status,200);
    assert.equal((await baseDec.json()).id,suffixedId);
    const suffixedWf=await (await fetch(`${origin}/api/reviews/${suffixedId}/workflow`,{headers:{cookie:reviewerCookie}})).json();
    assert.equal(suffixedWf.id,suffixedId);
    assert.equal(suffixedWf.entries['minecraft:acacia_door'].decision.status,'looks-good');

    // Pinned construction sheets refuse destructive rebuild
    const rebuildPinned=await fetch(`${origin}/api/reviews/${suffixedId}/rebuild`,{
        method:'POST',
        headers:{cookie:authorCookie,origin,'content-type':'application/json'},
        body:JSON.stringify({})
    });
    assert.equal(rebuildPinned.status,400);
});
