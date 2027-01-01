// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import * as THREE from 'three';
import {buildCornerBatches} from './corner-batches.mjs';
import {restoreCornerGeometry} from './corner-geometry.mjs';
const cohort=restoreCornerGeometry(JSON.parse(document.querySelector('#cohort-data').textContent));
const $=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
const decisions={}, renderers=[], controlsById=new Map(), selected=new Set();
// Portable sheets remain usable offline. The local review server may supply
// historical engine captures only after checking the exact dependency hashes.
let engineCaptures={}, designRecords={};
const designFields=[['silhouette','Silhouette and shape'],['material','Material and structure'],['palette','Palette and shading'],['behavior','Rendering and state behavior'],['references','Reference assets'],['guidance','Generation guidance']];
async function loadDesign(){
    if(!location.pathname.startsWith('/reviews/'))return;
    try{const response=await fetch(`/api/reviews/${encodeURIComponent(cohort.id)}/design`);if(response.ok)designRecords=(await response.json()).entries;}catch{}
}
async function loadEngineCaptures(){
    if(!location.pathname.startsWith('/reviews/'))return;
    try{const response=await fetch(`/api/reviews/${encodeURIComponent(cohort.id)}/captures`);if(!response.ok)return;const data=await response.json();if(data.snapshot===cohort.snapshot)engineCaptures=data.entries;}catch{}
}
const storageKey=`content-forge-review:${cohort.id}:${cohort.snapshot}`;
let saved={};try{saved=JSON.parse(localStorage.getItem(storageKey) || '{}');}catch{}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify(decisions));}catch{document.querySelector('#review-message').textContent='Local save unavailable; export notes before leaving.';}}
function updateSelection(){
    document.querySelector('#selected-count').textContent=`${selected.size} selected`;
    for(const [id,control] of controlsById){control.checkbox.checked=selected.has(id);control.card.hidden=comparing&&!selected.has(id);}
    document.querySelector('#compare').setAttribute('aria-pressed',String(comparing));
    document.querySelector('#compare').textContent=comparing?'Show all assets':'Compare selected';
    document.querySelector('#cards').classList.toggle('comparing',comparing);
}
let comparing=false;
document.querySelector('#select-all').onclick=()=>{cohort.entries.forEach(e=>selected.add(e.id));updateSelection();};
document.querySelector('#clear-selection').onclick=()=>{selected.clear();comparing=false;updateSelection();};
document.querySelector('#compare').onclick=()=>{if(!comparing&&selected.size<2){document.querySelector('#review-message').textContent='Select at least two assets to compare.';return;}comparing=!comparing;document.querySelector('#review-message').textContent='';updateSelection();};
document.querySelectorAll('#bulk-status button').forEach(button=>button.onclick=()=>{if(!selected.size){document.querySelector('#review-message').textContent='Select assets first.';return;}for(const id of selected)controlsById.get(id).setStatus(button.dataset.value);document.querySelector('#review-message').textContent=`Updated ${selected.size} assets.`;});
const urlRenderer=new URLSearchParams(location.search).get('renderer');
let angle='iso', display='studio', shaderMode=urlRenderer==='bliss'?'bliss':'default';
function download(name,value,type='application/json') {
    const url=URL.createObjectURL(new Blob([value],{type})),link=$('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.querySelector('#title').textContent=cohort.title;
document.querySelector('#description').textContent=cohort.description;
document.querySelector('#count').textContent=`${cohort.entries.length} assets · ${cohort.snapshot.slice(0,10)}`;
document.querySelector('#export').onclick=()=>download(`${cohort.id}-decisions.json`,JSON.stringify({schema:1,cohort:cohort.id,snapshot:cohort.snapshot,renderer:cohort.renderer,acceptance:'review-notes-only',entries:cohort.entries.map(e=>({id:e.id,snapshot:e.snapshot,dependencies:e.dependencies,design:designRecords[`${e.kind}:${e.id}`] || null,...decisions[e.id]}))},null,2));
function bindChoices(selector,change){document.querySelectorAll(`${selector} button`).forEach(button=>button.onclick=()=>{document.querySelectorAll(`${selector} button`).forEach(b=>b.setAttribute('aria-pressed',String(b===button)));change(button.dataset.value);});}
bindChoices('#view',value=>{angle=value;renderers.forEach(r=>r.draw());});
bindChoices('#display',value=>{display=value;renderers.forEach(r=>r.rebuild());});
bindChoices('#shader',value=>{shaderMode=value;renderers.forEach(r=>{r.applyShader();r.rebuild();});});
if(shaderMode==='bliss'&&document.querySelector('#shader')){
    document.querySelectorAll('#shader button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value==='bliss')));
}
const textureCache=new Map(), pbrCache=new Map();
function makeCanvasTex(canvas,isSrgb=false){
    const map=new THREE.CanvasTexture(canvas);
    map.magFilter=THREE.NearestFilter;map.minFilter=THREE.NearestFilter;map.generateMipmaps=false;
    if(isSrgb)map.encoding=THREE.sRGBEncoding;
    return map;
}
function loadImg(src){
    return new Promise((res,rej)=>{const img=new Image();img.onload=()=>res(img);img.onerror=rej;img.src=src;});
}
async function getPbrMaps(texture){
    if(pbrCache.has(texture.target))return pbrCache.get(texture.target);
    const out={normalMap:null,aoMap:null,roughnessMap:null,metalnessMap:null,emissiveMap:null,hasEmissive:false};
    try{
        const diffImg=await loadImg(texture.data);
        const w=diffImg.naturalWidth||texture.width||16, h=diffImg.naturalHeight||texture.height||16;
        const readPixels=img=>{const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.drawImage(img,0,0,w,h);return ctx.getImageData(0,0,w,h).data;};
        const diffPx=readPixels(diffImg);
        if(texture.normalData){
            const normPx=readPixels(await loadImg(texture.normalData));
            const nCan=document.createElement('canvas');nCan.width=w;nCan.height=h;const nCtx=nCan.getContext('2d'),nData=nCtx.createImageData(w,h);
            const aoCan=document.createElement('canvas');aoCan.width=w;aoCan.height=h;const aoCtx=aoCan.getContext('2d'),aoData=aoCtx.createImageData(w,h);
            for(let i=0;i<normPx.length;i+=4){
                const nx=(normPx[i]/255)*2-1, ny=(normPx[i+1]/255)*2-1, nz=Math.sqrt(Math.max(0.04,1-nx*nx-ny*ny));
                nData.data[i]=normPx[i];nData.data[i+1]=normPx[i+1];nData.data[i+2]=Math.round((nz*0.5+0.5)*255);nData.data[i+3]=255;
                const ao=normPx[i+2];aoData.data[i]=ao;aoData.data[i+1]=ao;aoData.data[i+2]=ao;aoData.data[i+3]=255;
            }
            nCtx.putImageData(nData,0,0);aoCtx.putImageData(aoData,0,0);
            out.normalMap=makeCanvasTex(nCan,false);out.aoMap=makeCanvasTex(aoCan,false);
        }
        if(texture.specularData){
            const specPx=readPixels(await loadImg(texture.specularData));
            const rCan=document.createElement('canvas');rCan.width=w;rCan.height=h;const rCtx=rCan.getContext('2d'),rData=rCtx.createImageData(w,h);
            const mCan=document.createElement('canvas');mCan.width=w;mCan.height=h;const mCtx=mCan.getContext('2d'),mData=mCtx.createImageData(w,h);
            const eCan=document.createElement('canvas');eCan.width=w;eCan.height=h;const eCtx=eCan.getContext('2d'),eData=eCtx.createImageData(w,h);
            for(let i=0;i<specPx.length;i+=4){
                const smooth=specPx[i]/255, rough=Math.round(Math.max(0.05,(1-smooth)*(1-smooth))*255);
                rData.data[i]=rough;rData.data[i+1]=rough;rData.data[i+2]=rough;rData.data[i+3]=255;
                const sG=specPx[i+1], metal=sG>=230?242:Math.round(Math.min(72,Math.max(0,(sG-30)*0.4)));
                mData.data[i]=metal;mData.data[i+1]=metal;mData.data[i+2]=metal;mData.data[i+3]=255;
                const sA=specPx[i+3];
                if(sA<255&&diffPx[i+3]>24){
                    const em=sA/254;out.hasEmissive=true;
                    eData.data[i]=Math.round(diffPx[i]*em);eData.data[i+1]=Math.round(diffPx[i+1]*em);eData.data[i+2]=Math.round(diffPx[i+2]*em);eData.data[i+3]=255;
                }else{eData.data[i]=0;eData.data[i+1]=0;eData.data[i+2]=0;eData.data[i+3]=255;}
            }
            rCtx.putImageData(rData,0,0);mCtx.putImageData(mData,0,0);
            out.roughnessMap=makeCanvasTex(rCan,false);out.metalnessMap=makeCanvasTex(mCan,false);
            if(out.hasEmissive){eCtx.putImageData(eData,0,0);out.emissiveMap=makeCanvasTex(eCan,true);}
        }
    }catch{}
    pbrCache.set(texture.target,out);
    return out;
}
async function getTexture(texture) {
    if (!textureCache.has(texture.target)) {
        const map=await new THREE.TextureLoader().loadAsync(texture.data);
        map.magFilter=THREE.NearestFilter;map.minFilter=THREE.NearestFilter;map.generateMipmaps=false;map.encoding=THREE.sRGBEncoding;
        textureCache.set(texture.target,map);
    }
    return textureCache.get(texture.target);
}
function defaultUV(el,dir) {
    const [x,y,z]=el.from,[X,Y,Z]=el.to;
    return {north:[16-X,16-Y,16-x,16-y],south:[x,16-Y,X,16-y],east:[16-Z,16-Y,16-z,16-y],west:[z,16-Y,Z,16-y],up:[x,z,X,Z],down:[x,16-Z,X,16-z]}[dir];
}
function geometry(el,dir,face) {
    const [x,y,z]=el.from,[X,Y,Z]=el.to;
    const corners={north:[[x,y,z],[x,Y,z],[X,Y,z],[X,y,z]],south:[[X,y,Z],[X,Y,Z],[x,Y,Z],[x,y,Z]],
        east:[[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]],west:[[x,y,Z],[x,Y,Z],[x,Y,z],[x,y,z]],
        up:[[x,Y,z],[x,Y,Z],[X,Y,Z],[X,Y,z]],down:[[x,y,Z],[x,y,z],[X,y,z],[X,y,Z]]}[dir];
    const [u,v,U,V]=face.uv || defaultUV(el,dir);
    const uv=face.uvLockCorners?face.uvLockCorners.map(([u,v])=>[u/16,1-v/16]):(dir==='up'||dir==='down')?[[u/16,1-v/16],[u/16,1-V/16],[U/16,1-V/16],[U/16,1-v/16]]:[[U/16,1-V/16],[U/16,1-v/16],[u/16,1-v/16],[u/16,1-V/16]];
    const shift=face.uvLockCorners?0:(face.rotation || 0)/90;
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(corners.flat(),3));
    const uvFlat=uv.map((_,i)=>uv[(i+shift)%4]).flat();
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uvFlat,2));
    g.setAttribute('uv2',new THREE.Float32BufferAttribute(uvFlat,2));
    g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g;
}
function modelGroup(model,maps,pbrByTarget,matPool) {
    const group=new THREE.Group();
    const isBliss=shaderMode==='bliss';
    const getMat=(texKey,unshaded,tinted)=>{
        const tintKey=tinted&&model.previewTint?model.previewTint.join(','):'';
        const poolKey=`${shaderMode}|${texKey}|${unshaded?1:0}|${tintKey}`;
        if(matPool&&matPool.has(poolKey))return matPool.get(poolKey);
        const pbr=isBliss?pbrByTarget.get(texKey):null;
        const isEmitterTex=/(fire|flame|torch|lantern|glow|lava|ember|soul|portal|beacon|bulb|candle|shroomlight|froglight|amethyst|sculk|magma|laser|screen|holo|flux|fluix|core)/i.test(texKey||'');
        const tintRgb=(tinted&&model.previewTint)?model.previewTint.map(v=>v/255):null;
        let material;
        if(isBliss){
            material=new THREE.MeshStandardMaterial({
                map:maps.get(texKey),
                normalMap:pbr?.normalMap||null,
                normalScale:new THREE.Vector2(1.25,1.25),
                aoMap:pbr?.aoMap||null,
                aoMapIntensity:0.65,
                roughnessMap:pbr?.roughnessMap||null,
                roughness:pbr?.roughnessMap?1.0:0.88,
                metalnessMap:pbr?.metalnessMap||null,
                metalness:pbr?.metalnessMap?1.0:0.04,
                alphaTest:0.1,
                side:THREE.FrontSide
            });
            if(pbr?.emissiveMap){
                material.emissive.set(0xffffff);material.emissiveMap=pbr.emissiveMap;material.emissiveIntensity=1.45;
            }else if(unshaded&&isEmitterTex){
                material.emissive.set(0xffffff);material.emissiveMap=maps.get(texKey);material.emissiveIntensity=1.25;
            }
            if(tintRgb)material.color.setRGB(...tintRgb);
        }else{
            material=new THREE.MeshLambertMaterial({map:maps.get(texKey),alphaTest:0.1,side:THREE.FrontSide});
            if(unshaded){
                material.emissive.setRGB(...(tintRgb||[1,1,1]));
                material.emissiveMap=maps.get(texKey);
                material.color.set(0x000000);
            }else if(tintRgb){
                material.color.setRGB(...tintRgb);
            }
        }
        if(matPool)matPool.set(poolKey,material);
        return material;
    };
    for (const el of model.elements) {
        const element=new THREE.Group();
        for (const [dir,face] of Object.entries(el.faces)) {
            const material=getMat(face.texture,el.shade===false,face.tintindex!==undefined);
            const mesh=new THREE.Mesh(geometry(el,dir,face),material);
            mesh.castShadow=isBliss&&el.shade!==false;
            mesh.receiveShadow=isBliss;
            element.add(mesh);
        }
        if (el.rotation) {
            const r=el.rotation,origin=new THREE.Vector3(...r.origin);element.children.forEach(mesh=>mesh.position.sub(origin));element.position.copy(origin);
            element.rotation[r.axis]=THREE.MathUtils.degToRad(r.angle);
            if(r.rescale)for(const axis of ['x','y','z'])if(axis!==r.axis)element.scale[axis]=1/Math.cos(THREE.MathUtils.degToRad(r.angle));
        }
        group.add(element);
    }
    for (const [i,layer] of (model.layers || []).entries()) {
        const plane=new THREE.Mesh(new THREE.PlaneGeometry(16,16),new THREE.MeshBasicMaterial({map:maps.get(layer),alphaTest:0.1,side:THREE.DoubleSide}));
        plane.position.set(8,8,8+i*0.02);group.add(plane);
    }
    const centered=new THREE.Group();group.position.set(-8,-8,-8);centered.add(group);
    centered.rotation.set(-THREE.MathUtils.degToRad(model.x || 0),-THREE.MathUtils.degToRad(model.y || 0),0,'YXZ');
    if (model.cornerScale && model.cornerScale !== 1) centered.scale.setScalar(model.cornerScale);
    if (Array.isArray(model.offset)) centered.position.set(model.offset[0]*16, model.offset[1]*16, model.offset[2]*16);
    if (display!=='studio' && !Array.isArray(model.offset)) {
        const transform=model.display?.[display];
        if(transform){const wrapper=new THREE.Group();wrapper.add(centered);wrapper.rotation.set(...(transform.rotation || [0,0,0]).map(THREE.MathUtils.degToRad));wrapper.position.fromArray(transform.translation || [0,0,0]);wrapper.scale.fromArray(transform.scale || [1,1,1]);return wrapper;}
    }
    return centered;
}
async function card(entry,index) {
    const card=$('article','card');card.dataset.id=entry.id;
    const head=$('div','card-head'),checkbox=$('input','select-asset');checkbox.type='checkbox';checkbox.setAttribute('aria-label',`Select ${entry.name} for bulk review or comparison`);checkbox.onchange=()=>{checkbox.checked?selected.add(entry.id):selected.delete(entry.id);if(comparing&&selected.size<2)comparing=false;updateSelection();};head.append(checkbox,$('span','number',String(index+1).padStart(2,'0')),$('h2','',entry.name));card.append(head,$('p','focus',entry.focus));
    const stage=$('div','stage'),contextLabel=$('span','context-label','Illustrative block context');stage.append(contextLabel);card.append(stage);
    let stateIndex=0,rebuildState=()=>{};
    const stateButtons=$('div','state button-group');stateButtons.setAttribute('role','group');stateButtons.setAttribute('aria-label',`${entry.name} state`);
    entry.views.forEach((v,i)=>{const button=$('button','',v.label);button.type='button';button.dataset.index=i;button.setAttribute('aria-pressed',String(i===0));button.onclick=()=>{stateIndex=i;stateButtons.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));rebuildState();};stateButtons.append(button);});
    if(entry.views.length>1)card.append(stateButtons);
    const designKey=`${entry.kind}:${entry.id}`,design=$('section','design-properties'),designSummary=$('h3','','Design properties');design.append(designSummary);
    if(!location.pathname.startsWith('/reviews/'))design.append($('p','','Open this sheet through the local review studio to edit retained design properties.'));
    else {
        design.append($('p','','Reusable guidance for this asset. Saving creates a new revision; generation tools must explicitly consume it.'));
        const inputs={};for(const [field,labelText] of designFields){const label=$('label','design-label',labelText),input=$('textarea');input.rows=2;input.value=designRecords[designKey]?.properties?.[field] || '';label.append(input);design.append(label);inputs[field]=input;}
        const save=$('button','','Save design properties'),message=$('span','design-message');message.setAttribute('role','status');save.type='button';save.onclick=async()=>{save.disabled=true;message.textContent='Saving…';try{const response=await fetch(`/api/reviews/${encodeURIComponent(cohort.id)}/design`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:designKey,version:designRecords[designKey]?.version||0,properties:Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]))})});const result=await response.json();if(!response.ok)throw new Error(result.error||'Save failed');designRecords[designKey]=result;message.textContent=`Saved revision ${result.version}.`;}catch(error){message.textContent=error.message;}finally{save.disabled=false;}};design.append(save,message);
    }
    card.append(design);
    const engine=engineCaptures[entry.id] || [];
    const engineSection=$('section','engine-captures'),engineSummary=$('h3','',engine.length?`Minosoft captures · ${engine.length} matching`:'Minosoft capture unavailable');engineSection.append(engineSummary);
    engineSection.append($('p','',engine.length?'Historical engine captures match the asset dependencies in this sheet. Their composition may differ from the current game stack.':'No matching historical engine capture was found for this snapshot.'));
    for(const capture of engine){const img=$('img','engine-image');img.src=capture.image;img.alt=`Minosoft capture of ${entry.name}`;engineSection.append(img,$('p','',`Composition ${capture.compositionFingerprint?.slice(0,12) || 'unknown'} · candidate ${capture.candidate.slice(0,12)}`));}
    card.append(engineSection);
    const diagnostics=$('div','diagnostics');
    entry.issues.forEach(i=>diagnostics.append($('p','error',i)));
    entry.warnings.forEach(i=>diagnostics.append($('p','warning',i)));
    if(entry.activeFeedback.length)diagnostics.append($('p','warning','Open scene feedback · '+entry.activeFeedback.map(f=>f.id).join(', ')));
    card.append(diagnostics);
    const swatches=$('div','swatches');
    entry.textures.forEach(tex=>{
        const figure=$('figure','swatch'),image=$('img');image.src=tex.data;image.alt=tex.target;image.width=64;image.height=64;
        const tile=$('div','swatch-tile');tile.style.backgroundImage=`url("${tex.data}")`;tile.style.backgroundSize=`${tex.width*2}px ${tex.height*2}px`;tile.setAttribute('aria-label',`${tex.target} repeated texture`);
        figure.append(image,tile,$('figcaption','',`${tex.target.split('/').at(-1)} · ${tex.width} × ${tex.height}`));swatches.append(figure);
    });
    card.append(swatches);
    const controls=$('div','decision'),status=$('div','button-group decision-buttons');status.setAttribute('role','group');status.setAttribute('aria-label',`${entry.name} review decision`);
    const note=$('textarea');note.placeholder='What should change?';note.setAttribute('aria-label',`${entry.name} review notes`);
    const previous=saved[entry.id] || {};decisions[entry.id]={status:['unreviewed','looks-good','needs-work','in-game-check'].includes(previous.status)?previous.status:'unreviewed',note:typeof previous.note==='string'?previous.note:'',rating:Number.isInteger(previous.rating)&&previous.rating>=1&&previous.rating<=5?previous.rating:null};
    const setStatus=value=>{decisions[entry.id].status=value;card.dataset.decision=value;status.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.value===value)));persist();};
    for(const [value,label] of [['looks-good','Looks good'],['needs-work','Needs work'],['in-game-check','In-game check'],['unreviewed','Unreviewed']]){const button=$('button','',label);button.type='button';button.dataset.value=value;button.setAttribute('aria-pressed',String(value===decisions[entry.id].status));button.onclick=()=>setStatus(value);status.append(button);}
    card.dataset.decision=decisions[entry.id].status;note.value=decisions[entry.id].note;note.oninput=()=>{decisions[entry.id].note=note.value;persist();};
    const ratings=$('fieldset','ratings'),legend=$('legend','','Quick rating (1 = poor, 5 = excellent)');ratings.append(legend);
    for(let n=1;n<=5;n++){const label=$('label'),radio=$('input');radio.type='radio';radio.name=`rating-${index}`;radio.value=n;radio.checked=decisions[entry.id].rating===n;radio.onchange=()=>{decisions[entry.id].rating=n;persist();};label.append(radio,document.createTextNode(String(n)));ratings.append(label);}
    const clearRating=$('button','clear-rating','Clear rating');clearRating.type='button';clearRating.onclick=()=>{decisions[entry.id].rating=null;ratings.querySelectorAll('input').forEach(r=>r.checked=false);persist();};ratings.append(clearRating);
    controlsById.set(entry.id,{card,checkbox,setStatus});controls.append(status,ratings,note);card.append(controls);
    const details=$('section','source-validation'),summary=$('h3','','Source and validation');details.append(summary);for(const source of entry.sources || []){details.append($('p','',`${source.source} · ${source.group || 'family source'}`));if(source.data){const link=$('a','','Download editable Blockbench source');link.href=source.data;link.download=source.source.split('/').at(-1);details.append(link);}}details.append($('p','',entry.reviewSummary),$('code','',entry.id),$('pre','',entry.dependencies.map(d=>`${d.target}\n${d.sha256}`).join('\n')));card.append(details);
    document.querySelector('#cards').append(card);
    if(!entry.views.length){stage.append($('span','empty',entry.kind==='texture'?'Texture review':'Preview unavailable'));return;}
    try {
        const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(entry.kind==='corner'?420:360,entry.kind==='corner'?320:240);renderer.outputEncoding=THREE.sRGBEncoding;
        stage.append(renderer.domElement);renderer.domElement.setAttribute('aria-label',`${entry.name} model preview`);
        const maps=new Map(), pbrByTarget=new Map();
        for(const tex of entry.textures){maps.set(tex.target,await getTexture(tex));pbrByTarget.set(tex.target,await getPbrMaps(tex));}
        const scene=new THREE.Scene();
        const ambient=new THREE.AmbientLight(0xffffff,0.75);scene.add(ambient);
        const hemi=new THREE.HemisphereLight(0x9cc4ff,0x3d2e24,0.72);hemi.visible=false;scene.add(hemi);
        // Neutral block-scale surroundings are illustrative and never part of the asset.
        const context=new THREE.Group(),groundMaterial=new THREE.MeshLambertMaterial({color:0xc4d0bd}),stoneMaterial=new THREE.MeshLambertMaterial({color:0xa5b3a2});
        for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){const tile=new THREE.Mesh(new THREE.BoxGeometry(15.75,1,15.75),groundMaterial);tile.position.set(x*16,-9,z*16);tile.receiveShadow=true;context.add(tile);}
        const backdrop=new THREE.Group();for(const [x,z] of [[-24,-24],[0,-32],[24,-24]]){const block=new THREE.Mesh(new THREE.BoxGeometry(15.5,12,15.5),stoneMaterial);block.position.set(x,-3,z);block.castShadow=true;block.receiveShadow=true;backdrop.add(block);}context.add(backdrop);scene.add(context);
        const light=new THREE.DirectionalLight(0xffffff,0.55);light.position.set(-30,50,40);
        light.shadow.mapSize.set(1024,1024);light.shadow.camera.left=-96;light.shadow.camera.right=96;light.shadow.camera.top=96;light.shadow.camera.bottom=-96;light.shadow.camera.near=1;light.shadow.camera.far=320;light.shadow.bias=-0.0015;
        scene.add(light);
        const rimLight=new THREE.DirectionalLight(0x79a8ff,0.38);rimLight.position.set(45,25,35);rimLight.visible=false;scene.add(rimLight);
        const applyShader=()=>{
            const isBliss=shaderMode==='bliss';
            renderer.shadowMap.enabled=isBliss;
            renderer.shadowMap.type=THREE.PCFSoftShadowMap;
            renderer.toneMapping=isBliss?THREE.ACESFilmicToneMapping:THREE.NoToneMapping;
            renderer.toneMappingExposure=isBliss?1.14:1.0;
            scene.background=isBliss?new THREE.Color(0x131b2b):null;
            ambient.intensity=isBliss?0.22:0.75;
            hemi.visible=isBliss;
            rimLight.visible=isBliss;
            light.color.setHex(isBliss?0xffdfb3:0xffffff);
            light.intensity=isBliss?1.65:0.55;
            light.castShadow=isBliss;
            light.position.set(entry.kind==='corner'&&isBliss?-48:-30,68,entry.kind==='corner'&&isBliss?-42:40);
        };
        applyShader();
        const camera=new THREE.OrthographicCamera(-24,24,16,-16,0.1,800);let object,drag=0;
        const draw=()=>{
            const isoVec=entry.kind==='corner'?[-32,24,-36]:[32,24,36];
            const basePos=display!=='studio'?[0,0,55]:{iso:isoVec,front:entry.kind==='corner'?[0,0,-55]:[0,0,55],back:entry.kind==='corner'?[0,0,55]:[0,0,-55],side:entry.kind==='corner'?[-55,0,0]:[55,0,0],top:[0,55,0.001]}[angle];
            object.rotation.y=drag;object.updateMatrixWorld(true);
            const bounds=new THREE.Box3().setFromObject(object),center=bounds.isEmpty()?new THREE.Vector3():bounds.getCenter(new THREE.Vector3());
            const sphereRadius=bounds.isEmpty()?16:Math.max(16,bounds.getSize(new THREE.Vector3()).length()*0.5);
            const distScale=Math.max(1,sphereRadius/18);
            const position=basePos.map(v=>v*distScale);
            camera.position.fromArray(position).add(center);camera.lookAt(center);camera.updateMatrixWorld();
            const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);let halfWidth=0,halfHeight=0;
            if(!bounds.isEmpty())for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){const corner=new THREE.Vector3(x,y,z).sub(center);halfWidth=Math.max(halfWidth,Math.abs(corner.dot(right)));halfHeight=Math.max(halfHeight,Math.abs(corner.dot(up)));}
            const half=Math.max(halfHeight,halfWidth/1.5,1)/0.84;camera.left=-half*1.5;camera.right=half*1.5;camera.top=half;camera.bottom=-half;camera.far=Math.max(400,sphereRadius*12);camera.updateProjectionMatrix();
            if(shaderMode==='bliss'){
                const shExt=Math.max(96,sphereRadius*1.65);
                light.shadow.camera.left=-shExt;light.shadow.camera.right=shExt;light.shadow.camera.top=shExt;light.shadow.camera.bottom=-shExt;
                light.shadow.camera.far=Math.max(360,sphereRadius*6);
                light.shadow.camera.updateProjectionMatrix();
                light.target.position.copy(center);light.target.updateMatrixWorld();
                light.position.set(center.x-(entry.kind==='corner'?sphereRadius*1.3:30),center.y+Math.max(68,sphereRadius*1.9),center.z-(entry.kind==='corner'?sphereRadius*1.1:-40));
            }
            context.visible=display==='studio'&&entry.kind!=='corner';backdrop.visible=angle==='iso'&&entry.kind!=='corner';contextLabel.hidden=!context.visible;renderer.render(scene,camera);
        };
        let activeMatPool=new Map();
        const transformNotice=$('p','warning');diagnostics.append(transformNotice);
        const rebuild=()=>{
            transformNotice.textContent=display!=='studio' && entry.views[stateIndex].models.some(m=>!m.display?.[display])?'This display transform is absent from the source; preview uses identity.':'';
            if(object){scene.remove(object);object.traverse(n=>{if(n.isMesh)n.geometry.dispose();});for(const m of activeMatPool.values())m.dispose();activeMatPool.clear();}
            const models = entry.views[stateIndex].models;
            const build = model => modelGroup(model, maps, pbrByTarget, activeMatPool);
            if (entry.kind === 'corner') object = buildCornerBatches(THREE, models, build);
            else {
                object = new THREE.Group();
                for (const model of models) object.add(build(model));
            }
            scene.add(object);
            draw();
        };
        rebuildState=rebuild;
        let pointer;
        renderer.domElement.onpointerdown=e=>{pointer=e.clientX;renderer.domElement.setPointerCapture(e.pointerId);};
        renderer.domElement.onpointermove=e=>{if(pointer!==undefined){drag+=(e.clientX-pointer)*0.01;pointer=e.clientX;draw();}};
        renderer.domElement.onpointerup=()=>pointer=undefined;renderer.domElement.onpointercancel=()=>pointer=undefined;
        const save=$('button','save-image','Save view');save.onclick=()=>{draw();const link=$('a');link.href=renderer.domElement.toDataURL('image/png');link.download=entry.id.replace(':','-')+'-'+shaderMode+'.png';link.click();};stage.append(save);
        rebuild();renderers.push({draw,rebuild,applyShader});card.dataset.rendered='true';
    } catch(error) {stage.replaceChildren($('span','error',`Preview failed: ${error.message}`));card.dataset.rendered='failed';}
}
(async()=>{await Promise.all([loadEngineCaptures(),loadDesign()]);for(const [i,entry] of cohort.entries.entries())await card(entry,i);document.body.dataset.ready='true';})();
