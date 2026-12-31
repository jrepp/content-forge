// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {globSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {repoRoot} from './config.mjs';
import {designRules,palette,tokenCss} from './workspace/design-tokens.mjs';
import {navigationHtml} from './workspace/journey-navigation.js';

import {ENTITY_TYPES} from './domain.js';
import {domainVisuals,visualFor} from './workspace/domain-visuals.js';

export function symbolCss(){
    for(const kind of Object.keys(ENTITY_TYPES))visualFor(kind);
    const rules=Object.entries(domainVisuals).map(([kind,[tone,path]])=>{
        if(!Object.hasOwn(palette,tone)||!/^M[\dA-Za-z., -]+$/.test(path))throw Error('Invalid domain visual '+kind);
        const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="${path}"/></svg>`;
        return `[data-domain="${kind}"]{--symbol-color:var(--${tone});--symbol:url("data:image/svg+xml,${encodeURIComponent(svg)}")}`;
    });
    return ['/* Generated domain symbols */',...rules,'/* End domain symbols */'].join('\n');
}

function domainKey(){
    const entries=Object.entries(ENTITY_TYPES).map(([kind,{label}])=>
        `<span data-domain="${kind}">${label.replaceAll('&','&amp;').replaceAll('<','&lt;')}</span>`);
    return '<!-- domain key --><div class="domain-key">'+entries.join('')+'</div><!-- end domain key -->';
}

// Require the emitted bundle to retain the controls, even if a component
// stylesheet is removed, an import changes, or compilation drops a rule.
export function checkCompiledControls(css){
    const required=['select[data-domain]::picker(select)','appearance: base-select',
        'option:checked','option[data-detail]','::picker-icon','input[type=checkbox]:checked',
        'input[type=radio]:checked','input[type=range]','::file-selector-button','input[type=color]',
        'input,textarea,select):user-invalid','button):focus-visible'];
    for(const token of required){
        if(!css.includes(token))throw Error('Missing shared control style '+token);
    }
    for(const kind of Object.keys(domainVisuals)){
        if(!css.includes('[data-domain="'+kind+'"]'))throw Error('Missing domain symbol '+kind);
    }
}

export function checkControls(source,file){
    const fail=(index,reason)=>{throw Error(file+':'+(source.slice(0,index).split('\n').length)+' '+reason);};
    for(const match of source.matchAll(/<select\b[^>]*>|\b\w+\.select\(\{\s*[^,}]*|\bcreatePicker\(\s*['"][^'"]*['"]/g)){
        const kind=match[0].match(/(?:data-domain=|domain:\s*|createPicker\(\s*)['"]([\w-]+)['"]/i)?.[1];
        if(!Object.hasOwn(domainVisuals,kind))fail(match.index,'Choose a registered picker domain');
    }
    for(const m of source.matchAll(/\b(?:el|createElement)\(\s*['"]select['"]/g)){
        if(!file.endsWith('/domain-visuals.js')&&!file.endsWith('/reactive-ui.js'))
            fail(m.index,'Use ContentForge.createPicker(kind) or ui.select({domain,...})');
    }
    for(const m of source.matchAll(/data-domain=["']([\w-]+)["']/g)){
        if(!Object.hasOwn(domainVisuals,m[1]))fail(m.index,'Unknown domain '+m[1]);
    }
}

const pages={
    'scripts/workspace/journey.html':'/',
    'scripts/workspace/index.html':'/assets',
    'scripts/workspace/paint.html':'/paint',
    'scripts/workspace/writing/index.html':'/writing',
    'docs/animation-journey/guides.html':'/docs'
};
// Loom emits standalone HTML diagnostics and JUnit CSS alongside each pack.
const gradleReports=globSync('packs/forge-*/build.gradle.kts',{cwd:repoRoot})
    .map(file=>file.replaceAll('\\','/').replace(/build\.gradle\.kts$/,'build/reports')).sort();
const exclude=[".ci", ".forge-workspace", ".overtruss", ".venv", "node_modules", "out", "out-survival", "work", "renders", ...gradleReports, "packs/veilstone/build", "packs/seven-kettles/build", "packs/lantern-road/build", "packs/ashen-winter/build", "platform/kit/build", "clusters-review.html", "organic-review.html", "stone-review.html", "tools-review.html"];
const config={...designRules(),exclude};
const policy='{\n'+Object.entries(config).map(([k,v])=>'  "'+k+'": '+JSON.stringify(v).replaceAll(',',', ')).join(',\n')+'\n}\n';

// OverTruss allows custom properties. Keep local aliases, but require palette
// values and reserved token declarations to come from the generated theme.
export function checkPalette(source,file){
    const css=source.replace(/\/\*[\s\S]*?\*\//g,'');
    if(!file.endsWith('/form-controls.css')&&/(?:^|[;{])\s*(?:-webkit-)?appearance\s*:/i.test(css))
        throw Error(file+' overrides control appearance. Use form-controls.css');
    for(const [,key,value] of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)){
        if(key.startsWith('--')&&(Object.hasOwn(palette,key.slice(2))||key.startsWith('--cf-text-')))
            throw Error(file+' redefines '+key+'. Edit design-tokens.mjs');
        if(/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/i.test(value))
            throw Error(file+' uses a literal color in '+key+'. Use a palette token');
    }
}

export function syncDesign(write=false){
    const stale=[];
    function check(path,generate){
        const file=join(repoRoot,path),source=readFileSync(file,'utf8'),result=generate(source);
        if(result===source)return;
        if(write)writeFileSync(file,result);
        else stale.push(path);
    }
    for(const file of globSync('scripts/workspace/**/*.{js,html}',{cwd:repoRoot})){
        checkControls(readFileSync(join(repoRoot,file),'utf8'),file);
    }
    check('scripts/workspace/form-controls.css',source=>{
        const block=/\/\* Generated domain symbols [\s\S]*?End domain symbols \*\//;
        if(!block.test(source))throw Error('Missing domain icon markers');
        return source.replace(block,symbolCss);
    });
    check('overtruss-web.json',()=>policy);
    check('scripts/workspace/design-system.css',source=>{
        const block=/\/\* Generated by npm run design:sync[\s\S]*?\/\* End generated tokens \*\//;
        if(!source.includes('@import "./form-controls.css";'))throw Error('Missing shared form controls');
        if(!block.test(source))throw Error('Missing design token markers');
        return source.replace(block,()=>tokenCss());
    });
    for(const [file,page] of Object.entries(pages))check(file,source=>{
        checkControls(source,file);
        if(page==='/docs'){
            const key=/<!-- domain key -->[\s\S]*?<!-- end domain key -->/;
            if(!key.test(source))throw Error('Missing domain key');
            source=source.replace(key,domainKey);
        }
        const header=/<header class="cf-header">[\s\S]*?<!-- actions -->([\s\S]*?)<!-- end actions -->[\s\S]*?<\/header>/;
        if(!header.test(source)||!source.includes('href="/design-system.css"'))throw Error('Missing shared shell in '+file);
        return source.replace(header,(_,slot)=>navigationHtml(page,'<!-- actions -->'+slot+'<!-- end actions -->'));
    });
    if(!stale.length){
        const paths=globSync('scripts/workspace/**/*.css',{cwd:repoRoot});
        for(const file of [...paths,'docs/animation-journey/journey.css']){
            const css=readFileSync(join(repoRoot,file),'utf8');
            checkPalette(file.endsWith('/design-system.css')?css.replace(tokenCss(),''):css,file);
        }
    }
    if(stale.length)throw Error('Design drift in '+stale.join(', ')+'. Run npm run design:sync');
}
if(import.meta.main)syncDesign(true);
