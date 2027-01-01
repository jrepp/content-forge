// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

// Some managed packs take precedence over authored models. Repair only known broken
// references in the final composition. Never modify a pack, graded asset or cache entry.
export function modelOverrides(content,core,output){
    const root='assets/minecraft',written=[];
    const read=(dir,path)=>readFileSync(join(dir,root,path+'.json'),'utf8');
    const present=(dir,path)=>existsSync(join(dir,root,path+'.json'));
    const missing=path=>present(content,path)&&read(content,path).includes('"#missing"');
    const copy=paths=>{
        if(!paths.every(path=>present(core,path)))return;
        const files=paths.map(path=>[path,read(core,path)]);
        for(const [path,text] of files){
            if(text.includes('"#missing"'))return;
            if(!path.startsWith('models/'))continue;
            const model=JSON.parse(text);
            if(model.parent||!model.elements?.length)return;
            for(const texture of Object.values(model.textures||{})){
                const name=texture.replace(/^minecraft:/,'');
                if(!/^block\/[a-z0-9_./-]+$/.test(name)||name.includes('..')||
                    !existsSync(join(content,root,'textures',name+'.png')))return;
            }
        }
        for(const [path,text] of files){
            const file=join(output,root,path+'.json');
            mkdirSync(dirname(file),{recursive:true});
            writeFileSync(file,text,{flag:'wx'});
            written.push(path);
        }
    };
    for(const id of ['snowy_stone','wall_torch']){
        const path='models/block/'+id;
        if(missing(path))copy([path]);
    }
    const lily='models/block/lily_pad';
    if(['2_diagonal','5','5_diagonal'].some(id=>missing(lily+'/'+id)))
        copy(['blockstates/lily_pad',lily]);
    const observer='models/block/observer_on';
    if(present(content,observer)&&!present(content,'models/block/observerextra')&&
        /^(minecraft:)?block\/observerextra$/.test(JSON.parse(read(content,observer)).parent))
        copy([observer]);
    // Older generated packs gave orientable the required bottom slot of
    // orientable_with_bottom. Supply the default while retaining child overrides.
    const template='models/block/orientable';
    if(present(content,template)){
        const model=JSON.parse(read(content,template));
        if(model.parent==='minecraft:block/cube'&&model.textures?.down==='#bottom'&&
            model.textures.up==='#top'&&!Object.hasOwn(model.textures,'bottom')){
            model.textures.bottom='#top';
            const file=join(output,root,template+'.json');
            mkdirSync(dirname(file),{recursive:true});
            writeFileSync(file,JSON.stringify(model),{flag:'wx'});
            written.push(template);
        }
    }
    return written;
}
