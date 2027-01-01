// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
export const DEFAULT_MODEL_BUDGET=Object.freeze({
 model:Object.freeze({max_triangles:12000,max_bones:128,max_cubes:1000}),
 texture:Object.freeze({max_width:1024,max_height:1024,max_estimatedRgbaBytes:4194304}),
 animation:Object.freeze({max_animationClips:32,max_keyframes:8192})
});
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const faces=['east','west','up','down','north','south'];
const areas={east:[1,2],west:[1,2],up:[0,2],down:[0,2],north:[0,1],south:[0,1]};
function geometry(cubes,{java=false}={}) {
 check(Array.isArray(cubes)&&cubes.length<=65536,'Model exceeds cube budget');let quads=0;
 for(const cube of cubes) {
  const size=java?cube.to?.map((v,i)=>v-cube.from[i]):cube.size;
  check(Array.isArray(size)&&size.length===3&&size.every(v=>Number.isFinite(v)&&v>=0),'Invalid cube dimensions');
  const enabled=java?faces.filter(face=>cube.faces?.[face] && cube.faces[face].texture!==null):Array.isArray(cube.uv)||!cube.uv?faces:faces.filter(face=>cube.uv[face]);
  for(const face of enabled)if(areas[face].every(axis=>size[axis]>0))quads++;
 }
 return {cubes:cubes.length,quads,triangles:quads*2,vertices:quads*4,topology:'authored faces; excludes runtime passes and instances'};
}
function animations(rows) {
 check(rows.length<=1024,'Too many animations');let channels=0,keyframes=0,durationSeconds=0;
 for(const row of rows) {
  durationSeconds+=Number.isFinite(row.animation_length)?row.animation_length:Number.isFinite(row.length)?row.length:0;
  for(const bone of Object.values(row.bones || row.animators || {})) {
   if(Array.isArray(bone.keyframes)){check(bone.keyframes.length<=65536,'Too many animation keys');keyframes+=bone.keyframes.length;channels+=new Set(bone.keyframes.map(k=>k.channel)).size;}
   else for(const name of ['position','rotation','scale'])if(bone[name]!==undefined){channels++;const value=bone[name];keyframes+=value && !Array.isArray(value) && typeof value==='object'?Object.keys(value).length:1;}
  }
 }
 return {animationClips:rows.length,animationChannels:channels,keyframes,durationSeconds};
}
export function measureAsset(target,bytes,{load=null,seen=new Set()}={}) {
 check(bytes.length<=16777216,'Asset exceeds metric parser budget');const result={bytes:bytes.length};
 if(target.endsWith('.png')) {
  check(bytes.length>=33&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.subarray(12,16).toString()==='IHDR','Invalid PNG header');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);check(width>0&&height>0&&width<=16384&&height<=16384,'Invalid texture dimensions');
  return {...result,kind:'texture',width,height,texels:width*height,estimatedRgbaBytes:width*height*4,bitDepth:bytes[24],colorType:bytes[25]};
 }
 if(!target.endsWith('.json')&&!target.endsWith('.bbmodel'))return {...result,kind:'file'};
 const value=JSON.parse(bytes.toString('utf8'));
 if(target.startsWith('data/'))return {...result,kind:'data',format:target.split('/')[2]};
 if(target.endsWith('.bbmodel')) {
  const elements=value.elements || [];check(elements.length<=65536,'Too many model elements');
  const cubes=elements.filter(e=>!e.type||e.type==='cube'),meshes=elements.filter(e=>e.type==='mesh');let meshFaces=0,meshTriangles=0,meshVertices=0;
  for(const mesh of meshes){meshVertices+=Object.keys(mesh.vertices || {}).length;for(const face of Object.values(mesh.faces || {})){const n=face.vertices?.length || 0;check(n<=65536,'Oversized mesh face');if(n>=3){meshFaces++;meshTriangles+=n-2;}}}
  const boneIds=new Set();const walk=(nodes,depth=0)=>{check(depth<=64,'Model hierarchy too deep');for(const node of nodes || [])if(node && typeof node==='object'){boneIds.add(node.uuid);walk(node.children,depth+1);}};walk(value.outliner);
  for(const bone of value.groups || [])boneIds.add(bone.uuid);
  const g=geometry(cubes.map(c=>({...c,faces:c.faces || Object.fromEntries(faces.map(f=>[f,{texture:0}]))})),{java:true});
  return {...result,kind:'model',format:'blockbench',...g,bones:boneIds.size,meshes:meshes.length,meshFaces,meshVertices,triangles:g.triangles+meshTriangles,textures:value.textures?.length || 0,...animations(value.animations || []),unsupportedElements:elements.filter(e=>e.type && !['cube','mesh'].includes(e.type)).map(e=>e.type)};
 }
 if(Array.isArray(value['minecraft:geometry'])) {
  const models=value['minecraft:geometry'];check(models.length<=16,'Too many geometry declarations');const bones=models.flatMap(g=>g.bones || []);check(bones.length<=4096,'Too many bones');const g=geometry(bones.flatMap(b=>b.cubes || []));
  return {...result,kind:'model',format:'bedrock',models:models.length,bones:bones.length,...g};
 }
 if(value.animations)return {...result,kind:'animation',...animations(Object.values(value.animations))};
 if(Array.isArray(value.elements))return {...result,kind:'model',format:'java',bones:0,...geometry(value.elements,{java:true})};
 if(typeof value.parent==='string') {
  const parent=value.parent.includes(':')?value.parent:'minecraft:'+value.parent;
  if(parent.includes('builtin/')||['minecraft:item/generated','minecraft:item/template_spawn_egg','minecraft:item/handheld','minecraft:item/handheld_rod','minecraft:builtin/generated'].includes(parent))return {...result,kind:'model',format:'java',geometryStatus:'runtime-generated',triangles:null,quads:null,bones:0};
  const [namespace,path]=parent.split(':');const dependency=`assets/${namespace}/models/${path}.json`;
  if(!load)return {...result,kind:'model',format:'java',geometryStatus:'unresolved-parent',parent,triangles:null,quads:null,bones:0};
  check(seen.size<32&&!seen.has(dependency),'Cyclic or excessive model parent chain');const next=new Set(seen);next.add(dependency);
  try {const inherited=measureAsset(dependency,load(dependency),{load,seen:next});return {...inherited,...result,kind:'model',parent,geometryStatus:inherited.geometryStatus || 'resolved-parent'};}
  catch(error){if(error.hostNamespace)return {...result,kind:'model',format:'java',geometryStatus:'vanilla-runtime',parent,triangles:null,quads:null,bones:0};
   return {...result,kind:'model',format:'java',geometryStatus:'unresolved-parent',parent,triangles:null,quads:null,bones:0,issue:error.message};}
 }
 return {...result,kind:'data'};
}
export function assessModelBudget(metrics,policy=DEFAULT_MODEL_BUDGET) {
 const limits=policy[metrics.kind] || {},checks=[];
 for(const [key,limit] of Object.entries(limits)) {
  check(Number.isSafeInteger(limit)&&limit>=0,'Invalid model budget limit');const minimum=key.startsWith('min_'),field=key.replace(/^(min_|max_)/,'');
  check(key.startsWith('min_')||key.startsWith('max_'),'Budget limit needs min_ or max_ prefix');
  const actual=metrics[field];checks.push({metric:field,limit,rule:minimum?'minimum':'maximum',actual:typeof actual==='number'?actual:null,remaining:typeof actual==='number'&&!minimum?limit-actual:null,percentUsed:typeof actual==='number'&&!minimum&&limit>0?Math.round(actual/limit*1000)/10:null,status:typeof actual!=='number'?'unmeasured':minimum?(actual>=limit?'within':'below-target'):(actual<=limit?'within':'over-budget')});
 }
 return {status:checks.some(c=>c.status==='over-budget')?'over-budget':checks.some(c=>c.status==='below-target')?'below-target':checks.some(c=>c.status==='unmeasured')?'unmeasured':checks.length?'within':'unconfigured',checks};
}
