// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {exportProjects} from '../producers/blockbench/export-projects.mjs';
import {encodePNG} from '../producers/raster/png.mjs';
import {sha256} from '../scripts/asset-files.mjs';

function fixture(t, names = ['reed']) {
    const input = mkdtempSync(join(tmpdir(), 'forge-export-')), output = join(input, 'stage');
    t.after(() => rmSync(input,{recursive:true,force:true}));
    const png = encodePNG(1,1,[15,27,99,255]).toString('base64');
    const cube = {from:[0,0,0],to:[16,16,16],faces:{north:{texture:0,uv:[0,0,16,16]}}};
    const source = JSON.stringify({meta:{model_format:'java_block'},elements:[cube],
        textures:[{name:'reed.png',source:'data:image/png;base64,' + png}]});
    writeFileSync(join(input,'names.json'), JSON.stringify(names));
    writeFileSync(join(input,'reed.bbmodel'),source);
    const model = {textures:{0:'test:block/reed'},elements:[{...cube,faces:{north:{texture:'#0'}}}]};
    let closed = 0, revision = 'start';
    const runtime = {
        crypto, Project:null, Blockbench:{version:'test'}, Plugins:{all:[]},
        window:{Codecs:{java_block:{compile:true},project:{load:true}},AutomationRuntime:{
            async send({method,params}) {
                if (method === 'load_project') {
                    runtime.Project = {format:{id:'java_block'},uuid:'ours',close(){closed++; runtime.Project = null;}};
                    return {ok:true,result:{status:'ok',uuid:'ours'}};
                }
                if (method === 'observe_project') return {ok:true,result:{revision}};
                assert.equal(method,'export_model');
                const content = params.codec === 'project' ? source : JSON.stringify(model);
                return {ok:true,result:{status:'ok',codec:params.codec,content}};
            }
        }}
    };
    return {input,output,source,model,runtime,closed:()=>closed,change:()=>{revision='edited';},
        run:()=>exportProjects(input,output,9464, expr=>runInNewContext(expr,runtime))};
}

test('stages both codecs, binds their hashes, closes its own project and refuses overwrites',async t=>{
    const f = fixture(t), receipt = await f.run();
    assert.equal(f.closed(),1);
    assert.deepEqual(JSON.parse(readFileSync(join(f.output,'editor.json'))),JSON.parse(JSON.stringify(receipt)));
    assert.equal(receipt.projects[0].inputSha256,sha256(f.source));
    assert.equal(receipt.projects[0].javaSha256,sha256(readFileSync(join(f.output,'reed.json'))));
    assert.equal(receipt.projects[0].projectSha256,sha256(readFileSync(join(f.output,'reed.bbmodel'))));
    await assert.rejects(f.run(),/EEXIST/);
});

test('checks the whole input before contacting the editor',async t=>{
    for (const names of [['../escape'],['editor'],['reed','reed'],['reed','missing']]) {
        const f = fixture(t,names);
        await assert.rejects(f.run(),/names.json|Duplicate|missing.bbmodel/);
        assert(!existsSync(f.output));
        assert.equal(f.closed(),0);
    }
});

test('does not adopt an occupied editor or discard a changed project',async t=>{
    const occupied = fixture(t);
    occupied.runtime.Project = {uuid:'in use'};
    await assert.rejects(occupied.run(),/occupied/);
    assert.equal(occupied.runtime.Project.uuid,'in use');
    const f = fixture(t), api = f.runtime.window.AutomationRuntime, send = api.send;
    api.send = async request => {
        if (request.method === 'export_model') f.change();
        return send(request);
    };
    await assert.rejects(f.run(),/revision changed/);
    assert.equal(f.closed(),0);
    assert(!existsSync(join(f.output,'editor.json')));
});

test('incomplete or changed model exports never receive a receipt',async t=>{
    for (const change of [m=>m.elements[0].from[0]++,m=>delete m.textures[0],m=>m.elements.pop()]) {
        const f = fixture(t);
        change(f.model);
        await assert.rejects(f.run(),/changed from|Unresolved texture|cube count changed/);
        assert(!existsSync(join(f.output,'editor.json')));
        assert(!existsSync(join(f.output,'reed.json')));
    }
});
