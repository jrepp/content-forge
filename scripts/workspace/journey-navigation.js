// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {JOURNEY_STAGES} from '../domain.js';

// The whole map of the workspace: six places, each with its views. A view has one place only.
// The four in the middle are the production stages of the domain kernel, and each names the
// most its evidence can show. See docs/workspace-navigation.md.
const stack=sub=>'/#area=stack&sub='+sub;
const views={
    home:[
        ['overview','Overview','/','pack'],
        ['work','Agent tasks',stack('directives'),'directive']
    ],
    brief:[
        ['parity','Stack parity','/#area=stack','stack-slot'],
        ['e2index','E2 reference',stack('e2index'),'reference'],
        ['trajectory','Trajectory',stack('trajectory'),'job'],
        ['packages','Packs',stack('packages'),'pack'],
        ['deps','Dependencies',stack('deps'),'stack-slot']
    ],
    author:[
        ['assets','Assets','/assets','asset'],
        ['paint','Pixel painter','/paint','design'],
        ['art','Textures','/#area=art','design'],
        ['motion','Animation','/#area=motion','actor'],
        ['world','Structures','/#area=world','world-scene'],
        ['worldgen','World rules',stack('worldgen'),'world-scene'],
        ['ecology','Ecology & shaders',stack('ecology'),'world-biome'],
        ['writing','Writing','/writing','story']
    ],
    review:[
        ['clips','Clips','/journey#queue','clip'],
        ['quality','Grades & cohorts','/#area=quality','cohort'],
        ['corners','Asset corners',stack('corners'),'corner'],
        ['lab','Mod lab',stack('lab'),'runtime']
    ],
    verify:[
        ['vistas','Vistas',stack('vistas'),'world-scene'],
        ['runtimes','Runtimes',stack('runtimes'),'runtime'],
        ['build','Modpacks','/#area=build','pack']
    ],
    docs:[
        ['guides','Guides','/docs','lore'],
        ['map','Journey map','/journey#map','job'],
        ['practice','Practice','/journey#start','clip']
    ]
};
const stageLabels={brief:'Brief',author:'Author',review:'Studio',verify:'In-game'};
const ceilings={
    brief:'Guidance only · T2',
    author:'Drafts and tasks · T3',
    review:'Previews and grades · T4–T5 · not in-game',
    verify:'Game captures · T6 · release needs human approval · T7'
};
export const PLACES=Object.freeze([
    {id:'home',label:'Home'},
    ...JOURNEY_STAGES.map(({id,step,hint})=>({id,step,label:stageLabels[id],hint,ceiling:ceilings[id]})),
    {id:'docs',label:'Docs'}
].map(place=>Object.freeze({...place,
    views:Object.freeze(views[place.id].map(([id,label,url,kind])=>Object.freeze({id,label,url,kind})))})));
const placeOf=id=>PLACES.find(place=>place.id===id);
const areaViews={overview:['home','overview'],art:['author','art'],motion:['author','motion'],world:['author','world'],
    quality:['review','quality'],review:['review','quality'],build:['verify','build']};
const stackViews=Object.fromEntries(PLACES.flatMap(place=>place.views
    .filter(view=>view.url.startsWith('/#area=stack')).map(view=>[view.id==='work'?'directives':view.id,[place.id,view.id]])));

// Location only. Evidence and decisions belong to the selected ForgeRef.
export function journeyLocation({pathname,hash}){
    const p=new URLSearchParams(hash.slice(1)),area=p.get('area');
    if(pathname==='/docs')return ['docs','guides'];
    if(pathname==='/writing')return ['author','writing'];
    if(pathname==='/assets')return ['author','assets'];
    if(pathname==='/paint')return ['author','paint'];
    if(area==='stack')return stackViews[p.get('sub')]||stackViews.parity;
    if(area)return areaViews[area]||areaViews.overview;
    if(pathname==='/journey'){
        if(p.has('map'))return ['docs','map'];
        if(['start','try','sample'].some(key=>p.has(key)))return ['docs','practice'];
        if(p.has('import'))return ['author','motion'];
        return ['review','clips'];
    }
    return areaViews.overview;
}

// Addresses of views that were folded into another one. Every other old address still works as it is.
export function movedRoute({pathname,hash}){
    const first=hash.slice(1).split('&')[0];
    if(pathname==='/journey'||pathname==='/'){
        if(first==='world')return '/#area=world';
        if(first==='packs')return '/';
    }
    if(pathname==='/assets'){
        if(first==='cohorts')return '/#area=quality';
        if(first==='enigmatica')return stack('e2index');
    }
    return null;
}

const href=url=>url.replaceAll('&','&amp;');
export function forgeMark({gold='var(--gold)',mint='var(--mint)'}={}){
    return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="32" viewBox="0 0 28 32" aria-hidden="true"><path fill="${gold}" d="M14 0 28 8 14 16 0 8Z"/><path fill="${mint}" d="M0 10 13 18V32L0 24Z"/><path fill="${mint}" opacity=".65" d="M28 10 15 18V32L28 24Z"/></svg>`;
}

function viewLinks(place,current,scope){
    const links=place.views.map(({id,label,url,kind})=>
        `<a data-domain="${kind}" data-view="${id}"${id===current?' aria-current="page"':''} href="${href(scope?scopedDestination(url,scope):url)}">${label}</a>`);
    return links.join('')+(place.ceiling?`<small class="cf-ceiling" title="The most that evidence from this stage can show">${place.ceiling}</small>`:'');
}

export function navigationHtml(page,actions){
    const [active,view]=journeyLocation(new URL(page,'http://localhost'));
    const links=PLACES.map(({id,step,label,hint,views:[first]})=>
        `<a data-place="${id}"${step?` data-step="${id}" title="${hint.replaceAll('&','&amp;')}"`:''}${id===active?' class="active" aria-current="true"':''} href="${href(first.url)}">${step?`<span>${step}</span>`:''}${label}</a>`);
    return `<header class="cf-header"><div class="bar"><a class="wordmark" href="/">${forgeMark()}Content Forge</a>
<nav aria-label="Primary">${links.join('')}</nav>${actions}</div>
<div class="cf-path" role="navigation" aria-label="Views" data-place="${active}">${viewLinks(placeOf(active),view)}</div></header>`;
}

export function scopedDestination(url,{hash,search}){
    const params=new URLSearchParams(hash.slice(1));
    const pack=params.get('studio')||params.get('pack')||new URLSearchParams(search).get('pack');
    if(!pack||!/^[a-z0-9_.-]+$/i.test(pack))return url;
    if(url==='/assets')return url+'#pack='+encodeURIComponent(pack);
    if(url==='/')return '/#studio='+encodeURIComponent(pack);
    if(url.startsWith('/#area=')&&!url.includes('sub=vistas'))return url+'&studio='+encodeURIComponent(pack);
    return url;
}

export function syncNavigation(){
    const header=document.querySelector('header.cf-header');
    if(!header)return;
    const [active,view]=journeyLocation(location),place=placeOf(active);
    for(const a of header.querySelectorAll('nav [data-place]')){
        const current=a.dataset.place===active;
        a.setAttribute('href',scopedDestination(placeOf(a.dataset.place).views[0].url,location));
        a.classList.toggle('active',current);
        if(current)a.setAttribute('aria-current','true');
        else a.removeAttribute('aria-current');
    }
    const path=header.querySelector('.cf-path');
    if(path.dataset.place!==active||!path.querySelector('[data-view]')){
        path.dataset.place=active;
        path.innerHTML=viewLinks(place,view,location);
    }
    for(const a of path.querySelectorAll('[data-view]')){
        const item=place.views.find(v=>v.id===a.dataset.view);
        a.setAttribute('href',scopedDestination(item.url,location));
        if(item.id===view)a.setAttribute('aria-current','page');
        else a.removeAttribute('aria-current');
    }
    const current=path.querySelector('[aria-current]');
    if(current)path.scrollLeft=current.offsetLeft-path.offsetLeft-(path.clientWidth-current.offsetWidth)/2;
}
