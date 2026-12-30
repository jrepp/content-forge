// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {lockedFaceUV} from './uv-lock.mjs';
import {readFileSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {sha256, containedPath} from '../asset-files.mjs';

export function resourceTarget(ref, kind) {
    if (typeof ref !== 'string' || !/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(ref) || ref.split('/').some(p=>p==='..'||p==='.')) throw new Error(`Invalid resource: ${ref}`);
    const [namespace,path] = ref.includes(':') ? ref.split(':') : ['minecraft',ref];
    return `assets/${namespace}/${kind}/${path}.${kind === 'textures' ? 'png' : 'json'}`;
}
export function matchesState(condition, properties) {
    if (!condition) return true;
    return Object.entries(condition).every(([key,value])=>{
        if (key === 'OR') return value.some(v=>matchesState(v,properties));
        if (key === 'AND') return value.every(v=>matchesState(v,properties));
        return String(value).split('|').includes(String(properties[key]));
    });
}
const variantProperties = key => Object.fromEntries(key ? key.split(',').map(pair=>pair.split('=')) : []);

export function resolveCohort(manifest, roots, {reviews={}, feedback=[]}={}) {
    if (manifest.schema !== 1 || !/^[a-z0-9-]+$/.test(manifest.id || '')) throw new Error('Cohort requires schema 1 and a lowercase id');
    if (!Array.isArray(manifest.entries) || manifest.entries.length < 1 || manifest.entries.length > 12) throw new Error('A cohort must contain 1–12 entries');
    if (new Set(manifest.entries.map(e=>e.id)).size !== manifest.entries.length) throw new Error('Duplicate cohort entry');
    const provenance=roots.map(root=>existsSync(join(root,'provenance.json'))?JSON.parse(readFileSync(join(root,'provenance.json'),'utf8')):{targets:[]});
    const entries = manifest.entries.map(spec=>{
        const dependencies = new Map(), textures = new Map(), issues = [], warnings = [];
        const read = (target, optional=false) => {
            for (let i=roots.length-1;i>=0;i--) {
                const path=containedPath(roots[i],target);
                if (!existsSync(path)) continue;
                const bytes=readFileSync(path);
                if (bytes.length > 8*1024*1024) throw new Error(`Asset exceeds 8 MiB: ${target}`);
                dependencies.set(target,{target,sha256:sha256(bytes),layer:i});
                if (dependencies.size > 256) throw new Error('Asset exceeds 256 dependencies');
                return bytes;
            }
            if (!optional) throw new Error(`Missing ${target}`);
            return null;
        };
        const json = target => JSON.parse(read(target).toString('utf8'));
        const inherit = (ref, seen=[]) => {
            if (seen.includes(ref) || seen.length >= 32) throw new Error(`Model parent cycle or depth: ${ref}`);
            if (['builtin/generated','minecraft:builtin/generated'].includes(ref)) return {builtin:'generated'};
            if (['builtin/entity','minecraft:builtin/entity'].includes(ref)) throw new Error('Special entity rendering requires a Minosoft capture');
            const model=json(resourceTarget(ref,'models'));
            const base=model.parent ? inherit(model.parent,[...seen,ref]) : {};
            return {...base,...model,textures:{...base.textures,...model.textures},display:{...base.display,...model.display}};
        };
        const readOptionalPbr = target => {
            for (let i=roots.length-1;i>=0;i--) {
                const path=containedPath(roots[i],target);
                if (!existsSync(path)) continue;
                const bytes=readFileSync(path);
                if (bytes.length>=33 && bytes.length<=8*1024*1024 && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a') return bytes;
            }
            return null;
        };
        const loadTexture = ref => {
            const target=resourceTarget(ref,'textures');
            if (textures.has(target)) return target;
            const bytes=read(target);
            if (bytes.length<33 || bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') throw new Error(`Invalid PNG: ${target}`);
            const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
            if (!width || !height || width*height > 4194304) throw new Error(`Invalid or oversized texture: ${target}`);
            if (read(target+'.mcmeta',true)) warnings.push(`Animated texture shown as a static image: ${ref}`);
            const baseNoExt=target.replace(/\.png$/i,'');
            const normBytes=readOptionalPbr(baseNoExt+'_n.png');
            const specBytes=readOptionalPbr(baseNoExt+'_s.png');
            textures.set(target,{
                target,width,height,sha256:sha256(bytes),
                hasPbr:Boolean(normBytes&&specBytes),
                data:'data:image/png;base64,'+bytes.toString('base64'),
                ...(normBytes?{normalData:'data:image/png;base64,'+normBytes.toString('base64')}:{}),
                ...(specBytes?{specularData:'data:image/png;base64,'+specBytes.toString('base64')}:{})
            });
            return target;
        };
        const resolveModel = apply => {
            const model=inherit(apply.model);

            if (model.overrides?.length) warnings.push('Item predicates are not evaluated in this studio preview');
            const bind = ref => {
                const seen=new Set();
                while (typeof ref==='string' && ref.startsWith('#')) {
                    if (seen.has(ref)) throw new Error(`Texture alias cycle: ${ref}`);
                    seen.add(ref);ref=model.textures[ref.slice(1)];
                }
                if (!ref) throw new Error(`Unbound texture in ${apply.model}`);
                return loadTexture(ref);
            };
            if (!Array.isArray(model.elements) && model.builtin !== 'generated') {
                if (model.elements === undefined) return {...apply,elements:[],display:model.display};
                throw new Error('Invalid model elements');
            }
            if ((model.elements?.length || 0)>512) throw new Error('Model exceeds 512 elements');
            const elements=(model.elements || []).map(el=>{
                for (const xyz of [el.from,el.to,el.rotation?.origin || [0,0,0]]) if (!Array.isArray(xyz)||xyz.length!==3||xyz.some(n=>!Number.isFinite(n)||Math.abs(n)>1024)) throw new Error('Invalid model coordinates');
                if (el.rotation && (!['x','y','z'].includes(el.rotation.axis)||![-45,-22.5,0,22.5,45].includes(el.rotation.angle))) throw new Error('Unsupported element rotation');
                const faces=Object.fromEntries(Object.entries(el.faces || {}).map(([direction,face])=>{
                    if (!['north','south','east','west','up','down'].includes(direction)) throw new Error(`Invalid face ${direction}`);
                    if (face.uv && (!Array.isArray(face.uv)||face.uv.length!==4||face.uv.some(v=>!Number.isFinite(v)))) throw new Error('Invalid UV');
                    if (face.rotation && ![90,180,270].includes(face.rotation)) throw new Error('Invalid face rotation');
                    if (face.tintindex !== undefined) warnings.push('Biome/item tint requires an in-game check');
                    return [direction,{...face,texture:bind(face.texture),...(apply.uvlock&&(apply.x||apply.y)?{uvLockCorners:lockedFaceUV(el,direction,face,apply)}:{})}];
                }));
                return {...el,faces};
            });
            const layers=model.builtin==='generated' ? Object.keys(model.textures).filter(k=>/^layer\d+$/.test(k)).sort().map(k=>bind(model.textures[k])) : [];
            if (layers.length) warnings.push('Generated item preview is flat; edge extrusion needs an in-game check');
            if(spec.previewTint&&(!Array.isArray(spec.previewTint)||spec.previewTint.length!==3||spec.previewTint.some(v=>!Number.isInteger(v)||v<0||v>255)))throw new Error('Invalid illustrative preview tint');
            return {...apply,elements,layers,display:model.display,previewTint:spec.previewTint||null};
        };
        let views=[];
        const modelSet=(apply,label)=>{
            const alternatives=Array.isArray(apply)?apply:[apply];
            return alternatives.map((a,i)=>({label:label+(alternatives.length>1?` · alternative ${i+1}`:''),models:[resolveModel(a)]}));
        };
        const defaultBiomeTintFor = id => {
            const s = String(id || '');
            if (s.includes('spruce') || s.includes('taiga') || s.includes('pine')) return [97, 153, 97];
            if (s.includes('birch')) return [128, 167, 85];
            if (s.includes('swamp') || s.includes('mangrove') || s.includes('marsh')) return [106, 138, 78];
            if (s.includes('dark_oak')) return [88, 148, 68];
            return [121, 192, 90];
        };
        const placementProtoCache = new Map();
        const resolvePlacementModels = placement => {
            const pKind = placement.kind || 'block';
            const pos = placement.pos || [0, 0, 0];
            if (!Array.isArray(pos) || pos.length !== 3 || pos.some(n => !Number.isFinite(n) || Math.abs(n) > 64)) {
                throw new Error(`Invalid corner placement pos for ${placement.id}`);
            }
            const tint = Array.isArray(placement.tint) ? placement.tint
                : Array.isArray(spec.biomeTint) ? spec.biomeTint
                : defaultBiomeTintFor(placement.id);
            const reqProps = placement.properties && typeof placement.properties === 'object' ? placement.properties : null;
            const cacheKey = `${pKind}|${placement.id}|${placement.model || ''}|${placement.x || 0}|${placement.y || 0}|${placement.scale ?? ''}|${JSON.stringify(reqProps)}|${tint.join(',')}`;

            let protos = placementProtoCache.get(cacheKey);
            if (!protos) {
                if (pKind === 'item') {
                    const m = resolveModel({
                        model: placement.model || String(placement.id).replace(':', ':item/'),
                        x: placement.x || 0,
                        y: placement.y || 0
                    });
                    protos = [{...m, previewTint: m.previewTint || tint, cornerScale: Number.isFinite(placement.scale) ? placement.scale : 0.58}];
                } else {
                    const state = json(resourceTarget(placement.id, 'blockstates'));
                    if (state.variants) {
                        const entries = Object.entries(state.variants);
                        let matches = reqProps
                            ? entries.filter(([key]) => matchesState(variantProperties(key), reqProps))
                            : entries;
                        if (!matches.length) matches = entries;
                        const scoreKey = key => {
                            const vp = variantProperties(key);
                            let s = 0;
                            if (reqProps) for (const [rk, rv] of Object.entries(reqProps)) if (String(vp[rk]) === String(rv)) s += 20;
                            if (vp.half === 'bottom' || vp.half === 'lower' || vp.type === 'bottom') s += 5;
                            if (vp.shape === 'straight') s += 4;
                            if (vp.axis === 'y') s += 4;
                            if (vp.facing === 'south' || vp.facing === 'east' || vp.facing === 'north') s += 3;
                            if (vp.waterlogged === 'false' || vp.open === 'false' || vp.snowy === 'false') s += 2;
                            return s;
                        };
                        matches.sort((a, b) => scoreKey(b[0]) - scoreKey(a[0]));
                        const chosen = Array.isArray(matches[0][1]) ? matches[0][1][0] : matches[0][1];
                        const resolved = resolveModel(chosen);
                        protos = [{...resolved, previewTint: resolved.previewTint || tint}];
                    } else if (state.multipart) {
                        const defaults = {
                            facing: 'south', axis: 'y', half: 'bottom', shape: 'straight', type: 'bottom',
                            face: 'floor', attachment: 'floor', hinge: 'left', part: 'foot',
                            open: 'false', extended: 'false', in_wall: 'false',
                            up: 'true', down: 'false', north: 'false', south: 'false', east: 'false', west: 'false',
                            powered: 'false', lit: 'true', waterlogged: 'false', snowy: 'false', age: '3', candles: '2',
                            ...(reqProps || {})
                        };
                        const parts = state.multipart.filter(p => matchesState(p.when, defaults));
                        const active = parts.length ? parts : [state.multipart[0]];
                        protos = active.map(p => {
                            const ap = Array.isArray(p.apply) ? p.apply[0] : p.apply;
                            const resolved = resolveModel(ap);
                            return {...resolved, previewTint: resolved.previewTint || tint};
                        });
                    } else {
                        throw new Error(`Blockstate ${placement.id} has neither variants nor multipart`);
                    }
                }
                placementProtoCache.set(cacheKey, protos);
            }
            return protos.map(m => ({...m, offset: pos}));
        };
        try {
            if (!['block','item','texture','corner'].includes(spec.kind)) throw new Error(`Unsupported review kind: ${spec.kind}`);
            if (spec.kind==='texture') loadTexture(spec.id);
            else if (spec.kind==='item') views=modelSet({model:spec.model || spec.id.replace(':',':item/')},'Item');
            else if (spec.kind==='corner') {
                if (!Array.isArray(spec.placements) || spec.placements.length < 1 || spec.placements.length > 1536) {
                    throw new Error('Asset corner requires 1–1536 block/item placements');
                }
                const resolvedPlacements = spec.placements.map(p => ({placement: p, models: resolvePlacementModels(p)}));
                const assembled = resolvedPlacements.flatMap(r => r.models);
                const xs = spec.placements.map(p => p.pos?.[0] ?? 0);
                const ys = spec.placements.map(p => p.pos?.[1] ?? 0);
                const zs = spec.placements.map(p => p.pos?.[2] ?? 0);
                const maxY = Math.max(...ys);
                const maxSpan = Math.max(Math.max(...xs) - Math.min(...xs) + 1, Math.max(...zs) - Math.min(...zs) + 1);
                const explodeFactor = maxSpan >= 12 ? 1.18 : maxSpan >= 8 ? 1.26 : 1.42;
                const cx = xs.reduce((s, v) => s + v, 0) / spec.placements.length;
                const cy = ys.reduce((s, v) => s + v, 0) / spec.placements.length;
                const cz = zs.reduce((s, v) => s + v, 0) / spec.placements.length;
                const cutaway = resolvedPlacements
                    .filter(({placement: p}) => !p.cutawayHide && !(maxY >= 2 && (p.pos?.[1] ?? 0) >= maxY - (maxSpan >= 10 ? 1 : 0) && (p.pos?.[0] ?? 0) > 0 && (p.pos?.[2] ?? 0) > 0))
                    .flatMap(r => r.models);
                const exploded = resolvedPlacements.flatMap(({models}) => models.map(m => {
                    const [ox, oy, oz] = m.offset || [0, 0, 0];
                    return {
                        ...m,
                        offset: [
                            Math.round((cx + (ox - cx) * explodeFactor) * 1000) / 1000,
                            Math.round((cy + (oy - cy) * explodeFactor) * 1000) / 1000,
                            Math.round((cz + (oz - cz) * explodeFactor) * 1000) / 1000
                        ]
                    };
                }));
                views = [
                    {label: 'Assembled corner', models: assembled},
                    ...(cutaway.length && cutaway.length < assembled.length ? [{label: 'Interior cutaway', models: cutaway}] : []),
                    {label: 'Exploded seams', models: exploded}
                ];
            }
            else {
                const state=json(resourceTarget(spec.id,'blockstates'));
                if (state.variants) {
                    if (spec.states) {
                        for (const requested of spec.states) {
                            const matches=Object.entries(state.variants).filter(([key])=>matchesState(variantProperties(key),requested.properties));
                            if (matches.length!==1) throw new Error(`Expected one model variant for ${requested.label}, found ${matches.length}`);
                            views.push(...modelSet(matches[0][1],requested.label));
                        }
                    } else for (const [key,apply] of Object.entries(state.variants)) views.push(...modelSet(apply,key || 'Default'));
                } else if (state.multipart) {
                    if (!spec.states?.length) throw new Error('Multipart review requires explicit state properties in the cohort');
                    for (const requested of spec.states) {
                        const applies=state.multipart.filter(p=>matchesState(p.when,requested.properties)).map(p=>p.apply);
                        if (!applies.length) throw new Error(`No parts for ${requested.label}`);
                        if (applies.some(Array.isArray)) throw new Error('Multipart random alternatives require an in-game capture');
                        views.push({label:requested.label,models:applies.map(resolveModel)});
                    }
                } else throw new Error('Blockstate has neither variants nor multipart');
            }
            if (views.length>32) throw new Error('More than 32 views; select explicit states for this cohort');
        } catch(error) {issues.push(error.message);views=[];}
        const deps=[...dependencies.values()].sort((a,b)=>a.target.localeCompare(b.target));
        const currentReviews=deps.filter(d=>reviews[d.target]?.status==='approved' && reviews[d.target].sha256===d.sha256).length;
        const activeFeedback=feedback.filter(f=>['open','candidate'].includes(f.state)&&f.targets?.some(t=>dependencies.has(t.target))).map(f=>({id:f.id,note:f.feedback?.note || ''}));
        const sources=[...new Map(deps.flatMap(d=>{const p=provenance[d.layer].targets?.find(t=>t.target===d.target);return p?.source ? [{source:p.source,sha256:p.source_sha256,group:p.group}] : [];}).map(s=>[s.source+':'+s.group,s])).values()];
        const snapshot=sha256(Buffer.from(JSON.stringify({spec,dependencies:deps,sources})));
        return {id:spec.id,name:spec.name || spec.id.split(':').at(-1).replaceAll('_',' '),kind:spec.kind,
            snapshot,sources,views,textures:[...textures.values()],dependencies:deps,issues,warnings:[...new Set(warnings)],activeFeedback,
            reviewSummary:`${currentReviews}/${deps.length} dependencies have current recorded approval`,focus:spec.focus || ''};
    });
    return {schema:1,id:manifest.id,title:manifest.title || manifest.id,description:manifest.description || '',
        snapshot:sha256(Buffer.from(JSON.stringify(entries.map(e=>e.snapshot)))),entries};
}
