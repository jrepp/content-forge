// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {
    PRODUCER_LANES,
    PIPELINE_STAGES,
    discoverLaneContext,
    routeTargetToLane
} from '../producers/index.mjs';
import {getPipelineStatus,planPipelineWork,runPipelineLane} from '../scripts/pipeline.mjs';
import {buildGenerateRouting} from '../scripts/generate.mjs';
import {needsPack} from './generated.mjs';

test('producer registry catalogs all 10 generation lanes and 7 pipeline stages and routes targets deterministically',()=>{
    assert.equal(PRODUCER_LANES.length,10);
    assert.equal(PIPELINE_STAGES.length,7);
    const laneIds=new Set(PRODUCER_LANES.map(l=>l.id));
    for(const id of [
        'construction-compiler','model-special-items','model-static-remainder','model-taxonomy',
        'blockbench-families','blockbench-characters','raster-artwork','raster-procedural',
        'raster-ml-pilot','mod-pack-worldgen'
    ]){
        assert.ok(laneIds.has(id),`missing lane ${id}`);
    }

    const ctx=discoverLaneContext();
    assert.equal(routeTargetToLane('assets/minecraft/blockstates/oak_fence_gate.json',{context:ctx}).lane,'construction-compiler');
    assert.equal(routeTargetToLane('assets/content_forge/models/block/construction/cube.json',{context:ctx}).lane,'construction-compiler');
    assert.equal(routeTargetToLane('assets/minecraft/models/item/crossbow.json',{context:ctx}).lane,'model-special-items');
    assert.equal(routeTargetToLane('assets/minecraft/textures/item/clock_04.png',{context:ctx}).lane,'model-special-items');
    assert.equal(routeTargetToLane('assets/minecraft/models/item/brain_coral_fan.json',{context:ctx}).lane,'model-static-remainder');
    assert.equal(routeTargetToLane('assets/minecraft/models/block/template_torch_wall.json',{context:ctx}).lane,'model-static-remainder');
    assert.equal(routeTargetToLane('assets/minecraft/models/block/barrel.json',{context:ctx}).lane,'blockbench-families');
    assert.equal(routeTargetToLane('assets/minecraft/models/item/iron_ingot.json',{context:ctx}).lane,'blockbench-families');
    assert.equal(routeTargetToLane('assets/minecraft/textures/item/bow.png',{context:ctx}).lane,'raster-artwork');
    assert.equal(routeTargetToLane('assets/minecraft/textures/misc/shadow.png',{context:ctx}).lane,'raster-procedural');
    assert.equal(routeTargetToLane('assets/seven_kettles/geo/reedwife.geo.json',{context:ctx}).lane,'blockbench-characters');
    assert.equal(routeTargetToLane('data/seven_kettles/worldgen/structure/reedwife_hut.json',{context:ctx}).lane,'mod-pack-worldgen');
});

test('pipeline status, plan, dry-run, and generate routing inspect live core & mod pack state cleanly',needsPack,()=>{
    const coreStatus=getPipelineStatus({packId:'core'});
    assert.equal(coreStatus.schema,1);
    assert.ok(coreStatus.totals.publishedTargets>=6000);
    assert.equal(coreStatus.totals.auditIssues,0);
    assert.equal(coreStatus.totals.absentDemand,0);
    assert.equal(coreStatus.totals.gateStateIncomplete,0);

    const modStatus=getPipelineStatus({packId:'seven_kettles'});
    assert.equal(modStatus.pack,'seven_kettles');
    assert.equal(modStatus.lane,'mod-pack-worldgen');

    const placeholderPlan=planPipelineWork({packId:'core',includePlaceholders:true,limit:20});
    assert.equal(placeholderPlan.includePlaceholders,true);
    assert.equal(placeholderPlan.totalWorkItems,coreStatus.totals.placeholderBacklog);

    const dry=runPipelineLane({laneId:'model-special-items',dryRun:true,seal:true});
    assert.equal(dry.dryRun,true);
    assert.equal(dry.willSeal,true);

    const cdpGuidance=runPipelineLane({laneId:'blockbench-families'});
    assert.equal(cdpGuidance.executed,false);
    assert.equal(cdpGuidance.requiresInteractiveOrStagedRunbook,true);
    assert.match(cdpGuidance.skill,/blockbench-automation/);

    const gen=buildGenerateRouting({limit:50});
    assert.equal(gen.considered,50);
    assert.equal(gen.absentCount,0);
});
