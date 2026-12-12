// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Explicit static recipes. Stateful, tinted and entity items remain outside this lane.
export function staticRemainderRecipe(asset, {torchModels={}, display={}}={}) {
    const name=asset.target.split('/').at(-1).replace(/\.json$/, '');
    if(asset.category==='block' && ['template_torch','template_torch_wall'].includes(name)) {
        const raw=torchModels[name];
        if(!raw) return null;
        const model={ambientocclusion:false,textures:{particle:'#torch'},elements:structuredClone(raw.elements)};
        for(const element of model.elements) for(const face of Object.values(element.faces)) {
            if(face.texture!=='#0')throw Error('Unexpected host texture slot: '+face.texture);
            face.texture='#torch';
        }
        return {model,recipe:'authored-torch-template-v1',parameterized:true};
    }
    if(asset.category!=='item') return null;
    // Inventory fans use their own cutout texture; do not inherit malformed placed geometry.
    if(/^(?:dead_)?(?:brain|bubble|fire|horn|tube)_coral_fan$/.test(name))
        return {model:{parent:'minecraft:builtin/generated',textures:{layer0:`minecraft:block/${name}`},display},recipe:'coral-fan-inventory-v1'};
    // An empty map is a static inventory sprite. Filled maps are a separate renderer contract.
    if(name==='map') return {model:{parent:'minecraft:builtin/generated',textures:{layer0:'minecraft:item/map'},display},recipe:'empty-map-inventory-v1'};
    return null;
}
