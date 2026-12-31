// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {JOURNEY_STAGES} from '../domain.js';

const tools={
    workspace:['Workspace','/'],stack:['Multi-mod','/#area=stack'],
    vistas:['Vistas','/#area=stack&sub=vistas'],assets:['Assets','/assets'],
    paint:['Pixel painter','/paint'],review:['Review','/journey#queue'],
    world:['World generation','/journey#world'],writing:['Writing','/writing'],docs:['Docs','/docs']
};
const stageKinds={brief:'reference',author:'design',review:'corner',verify:'world-scene'};
const destinations={
    brief:['Brief','/#area=stack&sub=e2index','E2 reference'],
    author:['Author','/#area=art','Art studio'],
    review:['Studio','/#area=stack&sub=corners','Asset corners'],
    verify:['In-game',tools.vistas[1],'Biome vistas']
};
const stackStages={
    ecology:'author',worldgen:'author',directives:'author',packages:'author',deps:'author',
    corners:'review',runtimes:'verify',vistas:'verify'
};

// Location only. Evidence and decisions belong to the selected ForgeRef.
export function journeyLocation({pathname,hash}){
    const p=new URLSearchParams(hash.slice(1)),area=p.get('area'),sub=p.get('sub');
    if(pathname==='/docs')return ['docs',null];
    if(pathname==='/writing')return ['writing',null];
    if(pathname==='/assets')return ['assets','review'];
    if(pathname==='/paint')return ['paint','author'];
    if(area==='stack')return [sub==='vistas'?'vistas':'stack',stackStages[sub]||'brief'];
    if(area)return ['workspace',({art:'author',motion:'author',world:'author',build:'author',quality:'review',review:'review'})[area]||'brief'];
    if(pathname==='/journey'){
        if(p.has('world'))return ['world','author'];
        if(['map','start','try','sample'].some(key=>p.has(key)))return ['docs',null];
        return ['review','review'];
    }
    return ['workspace','brief'];
}

const href=url=>url.replaceAll('&','&amp;');
export function forgeMark({gold='var(--gold)',mint='var(--mint)'}={}){
    return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="32" viewBox="0 0 28 32" aria-hidden="true"><path fill="${gold}" d="M14 0 28 8 14 16 0 8Z"/><path fill="${mint}" d="M0 10 13 18V32L0 24Z"/><path fill="${mint}" opacity=".65" d="M28 10 15 18V32L28 24Z"/></svg>`;
}

export function navigationHtml(page,actions){
    const [active,stage]=journeyLocation(new URL(page,'http://localhost'));
    const links=Object.entries(tools).map(([id,[label,url]])=>
        `<a data-tool="${id}"${id===active?' class="active" aria-current="page"':''} href="${href(url)}">${label}</a>`);
    const steps=JOURNEY_STAGES.map(({id,step})=>{
        const [name,url,target]=destinations[id];
        return `<a data-domain="${stageKinds[id]}" data-step="${id}"${id===stage?' aria-current="step"':''} href="${href(url)}" title="Open ${target}"><span>${step}</span>${name}<small>${target}</small></a>`;
    });
    return `<header class="cf-header"><div class="bar"><a class="wordmark" href="/">${forgeMark()}Content Forge</a>
<nav aria-label="Primary">${links.join('')}</nav>${actions}</div>
<div class="cf-path" role="navigation" aria-label="Production stages">${steps.join('')}</div></header>`;
}

export function scopedDestination(url,{hash,search}){
    const params=new URLSearchParams(hash.slice(1));
    const pack=params.get('studio')||params.get('pack')||new URLSearchParams(search).get('pack');
    if(!pack||!/^[a-z0-9_.-]+$/i.test(pack))return url;
    if(url==='/assets')return url+'#pack='+encodeURIComponent(pack);
    if(url.startsWith('/#area=')&&!url.includes('sub=vistas'))return url+'&studio='+encodeURIComponent(pack);
    return url;
}

export function syncNavigation(){
    const header=document.querySelector('header.cf-header');
    if(!header)return;
    const [active,stage]=journeyLocation(location);
    for(const a of header.querySelectorAll('[data-tool],[data-step]')){
        const {tool,step}=a.dataset,current=tool?tool===active:step===stage;
        const url=tool?tools[tool][1]:destinations[step][1];
        a.setAttribute('href',scopedDestination(url,location));
        if(tool)a.classList.toggle('active',current);
        if(current)a.setAttribute('aria-current',tool?'page':'step');
        else a.removeAttribute('aria-current');
        if(current&&tool){
            const nav=a.parentElement;
            nav.scrollLeft=a.offsetLeft-nav.offsetLeft-(nav.clientWidth-a.offsetWidth)/2;
        }
    }
}
