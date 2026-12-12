// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {globSync,readFileSync} from 'node:fs';
import {posix} from 'node:path';
import {init,parse} from 'es-module-lexer';
import {isBuiltin} from 'node:module';
import {pathToFileURL} from 'node:url';

export function violations(graph){
    const errors=[],done=new Set();
    function visit(file,path){
        if(path.includes(file)){
            errors.push('Circular import '+[...path.slice(path.indexOf(file)),file].join(' → '));
            return;
        }
        if(done.has(file))return;
        done.add(file);
        for(const dep of graph.get(file)||[]){
            const edge=file+' → '+dep;
            if(file.endsWith('.js')&&(isBuiltin(dep)||dep.endsWith('.mjs')))errors.push('Browser code depends on server code '+edge);
            if(file.startsWith('producers/')&&dep.startsWith('scripts/workspace/'))errors.push('Producer imports workspace '+edge);
            if(file.startsWith('scripts/review/')&&dep.startsWith('scripts/workspace/'))errors.push('Review renderer imports workspace '+edge);
            if(file.startsWith('scripts/')&&dep.startsWith('packs/'))errors.push('Shared code imports an individual pack '+edge);
            if(file.startsWith('scripts/workspace/')&&dep.endsWith('/server.mjs')&&!file.endsWith('-check.mjs')&&file!=='scripts/workspace/animation-review.mjs')
                errors.push('Service imports HTTP router '+edge);
            if(/^scripts\/(asset-files|content-packs|asset-metrics|worldgen|config|python)\.mjs$/.test(file)&&dep.startsWith('scripts/workspace/'))
                errors.push('Shared library imports workspace '+edge);
            if(['node:sqlite','sqlite'].includes(dep)&&!/\/(store|registry|asset-catalog|mod-audit|db)\.mjs$/.test(file))
                errors.push('Database access outside storage modules '+edge);
            if(graph.has(dep))visit(dep,[...path,file]);
        }
    }
    for(const file of graph.keys())visit(file,[]);
    return errors;
}
export async function imports(){
    await init;
    const graph=new Map();
    for(const file of globSync(['scripts/**/*.{mjs,js}','producers/**/*.{mjs,js}','review-app/**/*.js','packs/*/tools/*.mjs','vite.config.mjs'])){
        const id=file.replaceAll('\\','/');
        const [entries]=parse(readFileSync(file,'utf8'));
        const deps=entries.map(i=>i.specifier).filter(Boolean).map(s=>s.startsWith('.')?posix.join(posix.dirname(id),s):s);
        graph.set(id,deps);
    }
    return graph;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
    const graph=await imports(),errors=violations(graph);
    for(const error of errors)console.error(error);
    console.log(graph.size+' modules · '+errors.length+' structural violations');
    if(errors.length)process.exitCode=1;
}
