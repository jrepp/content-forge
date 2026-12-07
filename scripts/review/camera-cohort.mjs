// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot,loadConfig} from '../config.mjs';
import {buildSheet} from '../review-sheet.mjs';
import {encodePNG} from '../../producers/raster/png.mjs';
const latest=JSON.parse(readFileSync(join(repoRoot,'work/item-families/ingots/latest.json'),'utf8'));
const config=loadConfig();
// Synthetic dimensions exercise the camera only; these are not product assets.
const fixture=join(repoRoot,'work/camera-fixtures'),models=join(fixture,'assets/camera_probe/models/item'),textures=join(fixture,'assets/camera_probe/textures/item');
mkdirSync(models,{recursive:true});mkdirSync(textures,{recursive:true});
const rgba=new Uint8Array(16*16*4);for(let i=0;i<rgba.length;i+=4){rgba[i]=70;rgba[i+1]=135;rgba[i+2]=155;rgba[i+3]=255;}
writeFileSync(join(textures,'test.png'),encodePNG(16,16,rgba));
const faces=Object.fromEntries(['north','south','east','west','up','down'].map(face=>[face,{texture:'#all'}]));
for(const [name,from,to] of [['tall_column',[6,-8,6],[10,24,10]],['wide_panel',[-8,6,7],[24,10,9]],['offset_shape',[15,10,-2],[25,23,6]]])writeFileSync(join(models,`${name}.json`),JSON.stringify({textures:{all:'camera_probe:item/test'},elements:[{from,to,faces}]}));
console.log(JSON.stringify(await buildSheet({cohortPath:join(repoRoot,'review/cohorts/camera-breadth.json'),roots:[config.outDir,join(repoRoot,'out-survival'),latest.pack,fixture],output:join(repoRoot,'work/reviews/camera-breadth.html'),config})));
