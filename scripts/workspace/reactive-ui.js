// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later

import {visualFor} from './domain-visuals.js';

let activeObserver=null;

export function signal(initial){
    let value=initial;
    const subscribers=new Set();
    return {
        isSignal:true,
        get(){
            if(activeObserver){
                subscribers.add(activeObserver.schedule);
                activeObserver.deps.add(subscribers);
            }
            return value;
        },
        peek(){return value;},
        set(next){
            if(Object.is(value,next))return value;
            value=next;
            for(const sub of [...subscribers])sub();
            return value;
        },
        update(fn){return this.set(fn(value));},
        subscribe(fn){
            subscribers.add(fn);
            return ()=>subscribers.delete(fn);
        }
    };
}

export function computed(fn){
    const out=signal(undefined);
    let initialized=false;
    effect(()=>{
        const next=fn();
        if(!initialized){initialized=true;out.set(next);}
        else out.set(next);
    });
    return {
        isSignal:true,
        get:()=>out.get(),
        peek:()=>out.peek(),
        subscribe:sub=>out.subscribe(sub)
    };
}

export function effect(fn,abortSignal){
    if(abortSignal?.aborted)return ()=>{};
    let cleanupFn=null,disposed=false;
    function schedule(){
        if(!disposed)run();
    }
    const observer={deps:new Set(),schedule};
    function clearDeps(){
        for(const set of observer.deps)set.delete(schedule);
        observer.deps.clear();
    }
    function run(){
        if(disposed)return;
        if(typeof cleanupFn==='function'){try{cleanupFn();}catch{}cleanupFn=null;}
        clearDeps();
        const prev=activeObserver;
        activeObserver=observer;
        try{
            cleanupFn=fn()||null;
        }finally{
            activeObserver=prev;
        }
    }
    function dispose(){
        if(disposed)return;
        disposed=true;
        if(typeof cleanupFn==='function'){try{cleanupFn();}catch{}cleanupFn=null;}
        clearDeps();
    }
    if(abortSignal)abortSignal.addEventListener('abort',dispose,{once:true});
    run();
    return dispose;
}

export function extractInviteToken(raw){
    const text=String(raw??'').trim();
    if(!text)return '';
    if(text.startsWith('{')&&text.endsWith('}')){
        try{
            const parsed=JSON.parse(text);
            if(typeof parsed?.token==='string')return parsed.token.trim();
        }catch{}
    }
    const urlMatch=text.match(/(?:[#?&](?:invite|token)=)([A-Za-z0-9_-]{20,128})/);
    if(urlMatch)return urlMatch[1];
    const lineMatch=text.match(/token[^:\n]*:\s*([A-Za-z0-9_-]{24,128})\s*$/i);
    if(lineMatch)return lineMatch[1];
    return text.replace(/\s+/g,'');
}

export function consumeHashInviteToken(){
    const rawHash=location.hash.slice(1);
    if(!rawHash||rawHash==='invite')return null;
    const params=new URLSearchParams(rawHash);
    const candidate=params.get('invite')||params.get('token');
    if(!candidate||candidate.length<16)return null;
    params.delete('invite');
    params.delete('token');
    const nextHash=params.get('next')||params.toString();
    params.delete('next');
    const clean=nextHash?'#'+nextHash:location.pathname;
    history.replaceState(null,'',clean);
    return extractInviteToken(candidate);
}

export function wireAssetMedia(frame,media,options={}){
    const {
        fallbackLabel='Preview unavailable',
        fallbackClass='cf-media-fallback',
        keepMediaOnError=false,
        onLoad,
        onError,
        abortSignal
    }=options;
    if(frame.classList&&!frame.classList.contains('cf-media-frame'))frame.classList.add('cf-media-frame');
    let fallbackNode=null;

    function clearFallback(){
        if(fallbackNode&&fallbackNode.parentNode===frame)fallbackNode.remove();
        fallbackNode=null;
    }

    function markLoading(){
        clearFallback();
        if(media){
            if(keepMediaOnError)media.hidden=false;
            else if(media.parentNode!==frame)frame.prepend(media);
        }
        frame.dataset.state='loading';
        frame.setAttribute('aria-busy','true');
    }

    function markReady(){
        clearFallback();
        if(media&&keepMediaOnError)media.hidden=false;
        frame.dataset.state='ready';
        frame.removeAttribute('aria-busy');
    }

    function markEmpty(customLabel){
        clearFallback();
        frame.dataset.state='empty';
        frame.removeAttribute('aria-busy');
        if(media){
            if(keepMediaOnError)media.hidden=true;
            else if(media.parentNode===frame)media.remove();
        }
        const doc=frame.ownerDocument||globalThis.document;
        if(doc){
            fallbackNode=doc.createElement('span');
            fallbackNode.className=fallbackClass;
            fallbackNode.textContent=customLabel??fallbackLabel;
            frame.append(fallbackNode);
        }
    }

    markLoading();

    if(media&&String(media.tagName||'').toUpperCase()==='IMG'){
        const listenerOpts=abortSignal?{signal:abortSignal}:undefined;
        const handleLoad=()=>{
            if(media.naturalWidth>0){
                markReady();
                if(onLoad)onLoad(media);
            }else{
                markEmpty();
                if(onError)onError(media);
            }
        };
        const handleError=()=>{
            markEmpty();
            if(onError)onError(media);
        };
        media.addEventListener('load',handleLoad,listenerOpts);
        media.addEventListener('error',handleError,listenerOpts);
        const hasSrc=Boolean(media.getAttribute?.('src')||media.currentSrc||media.src);
        if(hasSrc&&media.complete&&media.naturalWidth>0){
            markReady();
            if(onLoad)queueMicrotask(()=>onLoad(media));
        }
    }

    return {frame,media,markLoading,markReady,markEmpty};
}

function bindReactive(value,apply,abortSignal){
    if(value&&typeof value==='object'&&value.isSignal){
        return effect(()=>apply(value.get()),abortSignal);
    }
    if(typeof value==='function'){
        return effect(()=>apply(value()),abortSignal);
    }
    apply(value);
    return null;
}

export function createUI(abortSignal){
    function el(tag,attrs={},...children){
        const node=document.createElement(tag);
        if(attrs){
            for(const [key,val] of Object.entries(attrs)){
                if(val===undefined||val===null)continue;
                if(key.startsWith('on')&&typeof val==='function'){
                    node.addEventListener(key.slice(2).toLowerCase(),val,abortSignal?{signal:abortSignal}:{});
                }else if(key==='class'||key==='className'){
                    bindReactive(val,v=>{node.className=v||'';},abortSignal);
                }else if(key==='disabled'||key==='hidden'||key==='checked'||key==='readOnly'||key==='required'){
                    bindReactive(val,v=>{node[key]=Boolean(v);},abortSignal);
                }else if(key==='value'){
                    bindReactive(val,v=>{
                        const str=String(v??'');
                        if(tag.toLowerCase()==='option')node.setAttribute('value',str);
                        else if(node.value!==str)node.value=str;
                    },abortSignal);
                }else if(key==='dataset'&&typeof val==='object'){
                    for(const [dk,dv] of Object.entries(val))node.dataset[dk]=String(dv);
                }else{
                    bindReactive(val,v=>{
                        if(v===false||v===null||v===undefined)node.removeAttribute(key);
                        else node.setAttribute(key,v===true?'':String(v));
                    },abortSignal);
                }
            }
        }
        const appendChild=child=>{
            if(child===null||child===undefined||child===false)return;
            if(Array.isArray(child)){for(const c of child)appendChild(c);return;}
            if(child instanceof Node){node.append(child);return;}
            if((child&&child.isSignal)||typeof child==='function'){
                const textNode=document.createTextNode('');
                node.append(textNode);
                bindReactive(child,v=>{textNode.textContent=String(v??'');},abortSignal);
                return;
            }
            node.append(document.createTextNode(String(child)));
        };
        for(const child of children)appendChild(child);
        return node;
    }

    const buttonVariants={
        primary:'bg-mint text-deep border-mint hover:opacity-90',
        secondary:'bg-surface text-ink border-edge hover:border-mint',
        warn:'bg-surface text-gold border-gold hover:border-mint',
        danger:'bg-danger-bg text-danger border-danger hover:opacity-90',
        ghost:'bg-transparent text-muted border-transparent hover:text-mint'
    };
    const buttonSizes={
        sm:'px-2.5 py-1 text-xs rounded-sm',
        md:'px-3.5 py-2 text-sm rounded-md'
    };

    function button({label,busyLabel,variant='secondary',size='md',type='button',disabled,busy,onClick,className='',...attrs}){
        const internalBusy=signal(false);
        const isBusy=()=>Boolean(internalBusy.get()||(busy?.isSignal?busy.get():typeof busy==='function'?busy():busy));
        const isDisabled=()=>Boolean(isBusy()||(disabled?.isSignal?disabled.get():typeof disabled==='function'?disabled():disabled));
        const base='inline-flex items-center justify-center gap-2 border font-semibold cursor-pointer disabled:opacity-55 disabled:cursor-default';
        const cls=`${base} ${buttonVariants[variant]||buttonVariants.secondary} ${buttonSizes[size]||buttonSizes.md} ${className}`.trim();
        return el('button',{
            type,
            class:cls,
            disabled:isDisabled,
            'aria-busy':()=>isBusy()?'true':false,
            onClick:onClick?async event=>{
                if(isDisabled())return;
                const res=onClick(event);
                if(res&&typeof res.then==='function'){
                    internalBusy.set(true);
                    try{await res;}finally{internalBusy.set(false);}
                }
            }:undefined,
            ...attrs
        },()=>isBusy()&&busyLabel?(busyLabel.isSignal?busyLabel.get():busyLabel):(label?.isSignal?label.get():typeof label==='function'?label():label));
    }

    function badge({label,tone='neutral',className=''}){
        return el('span',{
            class:('cf-badge '+className).trim(),
            'data-tone':()=>tone?.isSignal?tone.get():tone
        },label);
    }

    function input({value,onInput,invalid,disabled,type='text',className='',...attrs}){
        const base='w-full rounded-md border bg-bg px-3 py-2 text-sm text-ink placeholder:text-muted focus-visible:outline-2 focus-visible:outline-gold';
        const node=el('input',{
            type,
            value,
            disabled,
            'aria-invalid':()=>(invalid?.isSignal?invalid.get():typeof invalid==='function'?invalid():invalid)?'true':false,
            class:()=>{
                const bad=Boolean(invalid?.isSignal?invalid.get():typeof invalid==='function'?invalid():invalid);
                return `${base} ${bad?'border-gold':'border-edge'} ${className}`.trim();
            },
            onInput:event=>{
                if(value?.isSignal)value.set(event.target.value);
                if(onInput)onInput(event.target.value,event);
            },
            ...attrs
        });
        return node;
    }

    function select({domain,options=[],value,onChange,disabled,className='',...attrs}){
        visualFor(domain);
        const node=el('select',{
            'data-domain':domain,
            disabled,
            class:`rounded-md border border-edge bg-bg px-3 py-2 text-sm font-semibold text-ink hover:border-mint ${className}`.trim(),
            onChange:event=>{
                if(value?.isSignal)value.set(event.target.value);
                if(onChange)onChange(event.target.value,event);
            },
            ...attrs
        },options.map(opt=>{
            const [val,text]=Array.isArray(opt)?opt:[opt.value,opt.label];
            return el('option',{value:val,'data-detail':opt.detail,disabled:opt.disabled},text);
        }));
        if(value!==undefined)bindReactive(value,v=>{node.value=String(v??'');},abortSignal);
        return node;
    }

    function tokenInput({tokenSignal,errorSignal,busySignal,placeholder='Paste one-time token or invitation link…'}){
        const revealed=signal(false);
        const inputNode=input({
            type:()=>revealed.get()?'text':'password',
            value:tokenSignal,
            disabled:busySignal,
            invalid:()=>Boolean(errorSignal.get()),
            required:true,
            autocomplete:'off',
            spellcheck:'false',
            placeholder,
            className:'font-mono flex-1 min-w-0',
            onInput:raw=>{
                if(errorSignal.peek())errorSignal.set('');
                const cleaned=extractInviteToken(raw);
                if(cleaned&&cleaned!==raw&&raw.length>24){
                    tokenSignal.set(cleaned);
                    inputNode.value=cleaned;
                }
            }
        });
        const toggleBtn=button({
            size:'sm',
            variant:'secondary',
            disabled:busySignal,
            label:()=>revealed.get()?'Hide':'Show',
            'aria-pressed':()=>String(revealed.get()),
            'aria-label':'Toggle token visibility',
            onClick:()=>{revealed.update(v=>!v);inputNode.focus();}
        });
        const pasteBtn=button({
            size:'sm',
            variant:'secondary',
            disabled:busySignal,
            label:'Paste',
            'aria-label':'Paste workspace token from clipboard',
            onClick:async()=>{
                try{
                    const clip=await navigator.clipboard.readText();
                    const cleaned=extractInviteToken(clip);
                    if(cleaned){
                        errorSignal.set('');
                        tokenSignal.set(cleaned);
                        inputNode.value=cleaned;
                        inputNode.focus();
                    }
                }catch{
                    errorSignal.set('Clipboard read blocked by browser; paste directly into the field.');
                    inputNode.focus();
                }
            }
        });
        const row=el('div',{class:'flex flex-wrap items-center gap-2'},inputNode,toggleBtn,pasteBtn);
        return {row,inputNode};
    }

    function mediaFrame({
        src,
        alt='',
        width,
        height,
        loading='lazy',
        decoding='async',
        variant='tile',
        fallbackLabel='Preview unavailable',
        fallbackClass='cf-media-fallback',
        keepMediaOnError=false,
        className='',
        imgClassName='',
        canvas=null,
        onLoad,
        onError
    }={}){
        const media=canvas
            ?el('canvas',{width:canvas.width||256,height:canvas.height||256,'aria-hidden':canvas.ariaHidden??'true',class:imgClassName||undefined})
            :el('img',{loading,decoding,width,height,alt,class:imgClassName||undefined});
        const frame=el('div',{class:`cf-media-frame cf-media-${variant} ${className}`.trim()},media);
        const ctrl=wireAssetMedia(frame,media,{fallbackLabel,fallbackClass,keepMediaOnError,onLoad,onError,abortSignal});
        if(!canvas&&src)media.src=src;
        return ctrl;
    }

    function skeletonTiles(count=12,{variant='thumb',className=''}={}){
        const thumbCls=variant==='square'?'cf-skeleton-square':'cf-skeleton-thumb';
        const items=[];
        for(let i=0;i<count;i++){
            items.push(el('div',{class:`cf-skeleton-tile ${className}`.trim(),'aria-hidden':'true'},
                el('div',{class:`cf-skeleton-block ${thumbCls}`}),
                el('div',{class:'cf-skeleton-line'}),
                el('div',{class:'cf-skeleton-line-sm'})
            ));
        }
        return items;
    }

    function skeletonCards(count=2,{lines=3,withMedia=false,className=''}={}){
        const items=[];
        for(let i=0;i<count;i++){
            const body=[];
            if(withMedia)body.push(el('div',{class:'cf-skeleton-block cf-skeleton-media'}));
            for(let j=0;j<lines;j++){
                body.push(el('div',{class:j===lines-1?'cf-skeleton-line-sm':'cf-skeleton-line'}));
            }
            items.push(el('div',{class:`cf-skeleton-card ${className}`.trim(),'aria-hidden':'true'},...body));
        }
        return items;
    }

    function loadState({state='loading',title,detail='',retryLabel='Retry',onRetry,className=''}={}){
        const isError=state==='error';
        return el('div',{
            role:isError?'alert':'status',
            class:`cf-state-banner ${isError?'error':''} ${className}`.trim(),
            dataset:{tone:state}
        },
            el('div',{class:'grid gap-1 min-w-0'},
                title?el('strong',{class:'text-sm font-semibold'},title):null,
                detail?el('span',{class:'text-xs text-muted'},detail):null
            ),
            onRetry?button({size:'sm',variant:isError?'warn':'secondary',label:retryLabel,onClick:onRetry}):null
        );
    }

    return {
        el,button,badge,input,select,tokenInput,
        wireAssetMedia:(frame,media,opts={})=>wireAssetMedia(frame,media,{...opts,abortSignal}),
        mediaFrame,skeletonTiles,skeletonCards,loadState,
        signal,computed,effect:fn=>effect(fn,abortSignal)
    };
}

export function createAuthController(request){
    const state=signal({status:'loading',person:null,authenticated:false,localDev:null,editor:null});

    async function refresh(abortSignal){
        const info=await request('/api/identity',undefined,abortSignal);
        const next={
            status:info.person?'authenticated':'anonymous',
            person:info.person||null,
            authenticated:Boolean(info.authenticated),
            localDev:info.localDev||null,
            editor:info.editor||null
        };
        state.set(next);
        return next;
    }

    async function login(rawToken,abortSignal){
        const cleaned=extractInviteToken(rawToken);
        if(!cleaned)throw new Error('Enter a workspace access token');
        const res=await request('/api/login',{token:cleaned},abortSignal);
        const current=state.peek();
        const next={status:'authenticated',person:res.person,authenticated:true,localDev:current.localDev,editor:current.editor};
        state.set(next);
        return res.person;
    }

    async function logout(abortSignal){
        await request('/api/logout',{},abortSignal);
        return refresh(abortSignal);
    }

    async function updateDevAccess(patch,abortSignal){
        await request('/api/dev-access',patch,abortSignal);
        return refresh(abortSignal);
    }

    function openTeamDialog({onAuthChange}={}){
        const existing=document.getElementById('cf-team-dialog');
        if(existing)existing.remove();
        const controller=new AbortController();
        const ui=createUI(controller.signal);
        const people=signal([]);
        const loading=signal(true);
        const errorMsg=signal('');
        const minted=signal(null);
        const copied=signal('');
        const newName=signal('');
        const newRole=signal('author');
        const newTtl=signal('120');

        async function loadPeople(){
            loading.set(true);
            errorMsg.set('');
            try{
                const res=await request('/api/invitations',undefined,controller.signal);
                people.set(res.people||[]);
            }catch(err){
                errorMsg.set(err.message);
            }finally{
                loading.set(false);
            }
        }

        const listHost=ui.el('div',{
            class:'grid gap-2 max-h-64 overflow-y-auto pr-1',
            tabindex:'0',
            role:'region',
            'aria-label':'Registered workspace identities'
        });
        ui.effect(()=>{
            const rows=people.get();
            listHost.replaceChildren(...(rows.length?rows.map(member=>{
                const statusTone=member.revoked?'danger':member.hasActiveSession?'mint':member.inviteExpiresAt?'gold':'neutral';
                const statusText=member.revoked?'Revoked':member.hasActiveSession?'Active session':
                    member.inviteExpiresAt?'Invite pending':'Idle';
                return ui.el('div',{class:'flex flex-wrap items-center justify-between gap-3 rounded-md border border-edge bg-bg p-3'},
                    ui.el('div',{class:'grid gap-1 min-w-0'},
                        ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                            ui.el('strong',{class:'text-sm font-semibold text-ink'},member.name),
                            ui.badge({label:member.role,tone:member.role==='author'?'mint':'neutral'}),
                            ...(member.kind==='person'?[]:[ui.badge({label:member.kind==='agent'?'Bearer agent':'Passwordless',tone:'gold'})]),
                            ui.badge({label:statusText,tone:statusTone})
                        ),
                        ui.el('span',{class:'font-mono text-xs text-muted'},member.id.slice(0,12))
                    ),
                    member.revoked?null:ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                        ui.button({
                            size:'sm',
                            label:'Renew invite',
                            busyLabel:'Renewing…',
                            onClick:async()=>{
                                errorMsg.set('');copied.set('');
                                try{
                                    const inv=await request('/api/invitations/renew',{person:member.id,expiresInMinutes:Number(newTtl.peek())||120},controller.signal);
                                    minted.set(inv);
                                    await loadPeople();
                                }catch(err){errorMsg.set(err.message);}
                            }
                        }),
                        member.id===state.peek().person?.id?null:ui.button({
                            size:'sm',
                            variant:'danger',
                            label:'Revoke',
                            busyLabel:'Revoking…',
                            onClick:async()=>{
                                errorMsg.set('');
                                try{
                                    await request('/api/invitations/revoke',{person:member.id},controller.signal);
                                    await loadPeople();
                                }catch(err){errorMsg.set(err.message);}
                            }
                        })
                    )
                );
            }):[ui.el('p',{class:'m-0 text-sm text-muted'},loading.get()?'Loading workspace members…':'No members registered yet.')]));
        });

        const mintedHost=ui.el('div');
        ui.effect(()=>{
            const inv=minted.get();
            if(!inv){mintedHost.replaceChildren();return;}
            const isBearer=inv.authScheme==='Bearer';
            const magicUrl=`${location.origin}/#invite=${encodeURIComponent(inv.token)}`;
            const authHeader=`Authorization: Bearer ${inv.token}`;
            const copyText=async(val,label)=>{
                try{await navigator.clipboard.writeText(val);copied.set(label+' copied to clipboard.');}
                catch{copied.set(val);}
            };
            mintedHost.replaceChildren(
                ui.el('div',{class:'grid gap-2 rounded-lg border border-mint bg-cue p-4'},
                    ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                        ui.el('strong',{class:'text-sm font-semibold text-mint'},
                            isBearer?`Agent Bearer token for ${inv.name} (${inv.role})`:`One-time invite for ${inv.name} (${inv.role})`
                        ),
                        ui.badge({label:isBearer?`Valid ${inv.expiresInHours}h · Bearer`:`Valid ${inv.expiresInMinutes} min`,tone:'mint'})
                    ),
                    ui.el('code',{class:'block rounded-sm border border-edge bg-bg p-2.5 font-mono text-xs text-ink'},inv.token),
                    ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                        ui.button({size:'sm',variant:'primary',label:'Copy token',onClick:()=>copyText(inv.token,'Token')}),
                        isBearer
                            ?ui.button({size:'sm',variant:'secondary',label:'Copy Authorization header',onClick:()=>copyText(authHeader,'Authorization header')})
                            :ui.button({size:'sm',variant:'secondary',label:'Copy 1-click sign-in link',onClick:()=>copyText(magicUrl,'Sign-in link')}),
                        ui.el('span',{role:'status',class:'text-xs text-mint'},copied)
                    )
                )
            );
        });

        const devHost=ui.el('div');
        ui.effect(()=>{
            const authSnap=state.get();
            const dev=authSnap.localDev;
            if(!dev?.available){devHost.replaceChildren();return;}
            const activeRole=dev.role||'author';
            devHost.replaceChildren(
                ui.el('div',{class:'grid gap-3 rounded-lg border border-mint bg-cue p-4'},
                    ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                        ui.el('div',{class:'grid gap-0.5'},
                            ui.el('strong',{class:'text-sm font-semibold text-mint'},'Durable local dev passwordless access'),
                            ui.el('span',{class:'font-mono text-xs text-muted'},'.forge-workspace/dev-access.json · Loopback 127.0.0.1 only')
                        ),
                        ui.badge({label:dev.enabled?`Active · ${activeRole}`:'Paused (tokens required)',tone:dev.enabled?'mint':'gold'})
                    ),
                    ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                        ui.button({
                            size:'sm',
                            variant:dev.enabled&&activeRole==='author'?'primary':'secondary',
                            label:'Use Author persona',
                            onClick:async()=>{
                                errorMsg.set('');
                                try{
                                    await updateDevAccess({enabled:true,role:'author'},controller.signal);
                                    if(onAuthChange)await onAuthChange();
                                    await loadPeople();
                                }catch(err){errorMsg.set(err.message);}
                            }
                        }),
                        ui.button({
                            size:'sm',
                            variant:dev.enabled&&activeRole==='reviewer'?'primary':'secondary',
                            label:'Use Reviewer persona',
                            onClick:async()=>{
                                errorMsg.set('');
                                try{
                                    await updateDevAccess({enabled:true,role:'reviewer'},controller.signal);
                                    if(onAuthChange)await onAuthChange();
                                }catch(err){errorMsg.set(err.message);}
                            }
                        }),
                        dev.enabled?ui.button({
                            size:'sm',
                            variant:'warn',
                            label:'Require one-time tokens',
                            onClick:async()=>{
                                errorMsg.set('');
                                try{
                                    await updateDevAccess({enabled:false},controller.signal);
                                    dialog.close();
                                    if(onAuthChange)await onAuthChange();
                                }catch(err){errorMsg.set(err.message);}
                            }
                        }):ui.button({
                            size:'sm',
                            variant:'primary',
                            label:'Enable passwordless access',
                            onClick:async()=>{
                                errorMsg.set('');
                                try{
                                    await updateDevAccess({enabled:true},controller.signal);
                                    if(onAuthChange)await onAuthChange();
                                    await loadPeople();
                                }catch(err){errorMsg.set(err.message);}
                            }
                        })
                    )
                )
            );
        });

        const dialog=ui.el('dialog',{id:'cf-team-dialog',class:'cf-dialog',onClose:()=>controller.abort()},
            ui.el('div',{class:'grid gap-4 p-6'},
                ui.el('div',{class:'flex items-start justify-between gap-3 border-b border-edge pb-3'},
                    ui.el('div',{class:'grid gap-1'},
                        ui.el('span',{class:'font-mono text-xs uppercase text-mint'},'Workspace access'),
                        ui.el('h2',{class:'m-0 text-lg font-semibold text-ink'},'Team, roles & local dev access')
                    ),
                    ui.button({size:'sm',label:'Close',onClick:()=>dialog.close()})
                ),
                devHost,
                ui.el('form',{
                    class:'grid gap-3 rounded-lg border border-edge bg-elevated p-4 m-0 max-w-none',
                    onSubmit:async event=>{
                        event.preventDefault();
                        errorMsg.set('');copied.set('');
                        const name=newName.peek().trim();
                        if(!name){errorMsg.set('Enter a member name.');return;}
                        try{
                            const inv=await request('/api/invitations',{
                                name,role:newRole.peek(),expiresInMinutes:Number(newTtl.peek())||120
                            },controller.signal);
                            newName.set('');
                            minted.set(inv);
                            await loadPeople();
                        }catch(err){errorMsg.set(err.message);}
                    }
                },
                    ui.el('div',{class:'text-xs font-semibold text-ink'},'Create a one-time invitation'),
                    ui.el('div',{class:'grid gap-3 sm:grid-cols-2'},
                        ui.el('label',{class:'grid gap-1 text-xs text-muted'},'Member name',
                            ui.input({value:newName,placeholder:'Person or agent…',required:true})
                        ),
                        ui.el('div',{class:'grid grid-cols-2 gap-2'},
                            ui.el('label',{class:'grid gap-1 text-xs text-muted'},'Role',
                                ui.select({domain:'actor',value:newRole,options:[['author','Author'],['reviewer','Reviewer']]})
                            ),
                            ui.el('label',{class:'grid gap-1 text-xs text-muted'},'Valid for',
                                ui.select({domain:'job',value:newTtl,options:[['15','15 min'],['120','2 hours'],['1440','24 hours'],['10080','7 days']]})
                            )
                        )
                    ),
                    ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                        ui.el('span',{class:'text-xs text-muted'},'Browser invite (12h cookie) or revocable CLI/HTTP Bearer token'),
                        ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                            ui.button({
                                size:'sm',
                                variant:'secondary',
                                label:'Mint agent Bearer token',
                                busyLabel:'Minting…',
                                onClick:async()=>{
                                    errorMsg.set('');copied.set('');
                                    const name=newName.peek().trim();
                                    if(!name){errorMsg.set('Enter a member or agent name.');return;}
                                    const hours=Math.max(1,Math.round((Number(newTtl.peek())||10080)/60));
                                    try{
                                        const tok=await request('/api/invitations/agent-token',{
                                            name,role:newRole.peek(),expiresInHours:hours
                                        },controller.signal);
                                        newName.set('');
                                        minted.set(tok);
                                        await loadPeople();
                                    }catch(err){errorMsg.set(err.message);}
                                }
                            }),
                            ui.button({type:'submit',variant:'primary',size:'sm',label:'Create invite',busyLabel:'Creating…'})
                        )
                    )
                ),
                mintedHost,
                ui.el('p',{
                    role:'alert',
                    hidden:()=>!errorMsg.get(),
                    class:'m-0 rounded-md border border-gold bg-bg px-3 py-2 text-xs text-gold'
                },errorMsg),
                ui.el('div',{class:'grid gap-2'},
                    ui.el('div',{class:'flex items-center justify-between'},
                        ui.el('span',{class:'text-xs font-semibold text-muted'},'Registered workspace identities'),
                        ui.button({size:'sm',variant:'ghost',label:'Refresh',onClick:loadPeople})
                    ),
                    listHost
                )
            )
        );
        document.body.append(dialog);
        dialog.showModal();
        if(state.peek().person?.role==='author')void loadPeople();
        else loading.set(false);
        return dialog;
    }

    function renderSignInCard(host,{onSuccess,destination='',showPublicLinks=false,abortSignal}={}){
        const ui=createUI(abortSignal);
        const autoToken=consumeHashInviteToken();
        const tokenSignal=signal(autoToken||'');
        const errorSignal=signal('');
        const busySignal=signal(false);

        const {row:tokenRow,inputNode}=ui.tokenInput({tokenSignal,errorSignal,busySignal});

        async function submitLogin(){
            if(busySignal.peek())return;
            const raw=inputNode.value||tokenSignal.peek();
            const cleaned=extractInviteToken(raw);
            if(!cleaned){
                errorSignal.set('Paste a valid one-time workspace token.');
                inputNode.focus();
                return;
            }
            busySignal.set(true);
            errorSignal.set('');
            try{
                const person=await login(cleaned,abortSignal);
                if(onSuccess)await onSuccess(person);
            }catch(err){
                errorSignal.set(`${err.message}. Ask an author for a fresh invite or mint one via CLI.`);
                inputNode.focus();
            }finally{
                busySignal.set(false);
            }
        }

        const form=ui.el('form',{
            class:'grid gap-4 rounded-xl border border-edge bg-surface p-6 m-0 max-w-none',
            onSubmit:event=>{
                event.preventDefault();
                void submitLogin();
            }
        },
            ui.el('div',{class:'grid gap-1.5'},
                ui.el('div',{class:'flex flex-wrap items-center justify-between gap-2'},
                    ui.el('span',{class:'font-mono text-xs uppercase text-mint'},'Workspace access'),
                    destination?ui.badge({label:`Destination preserved: ${destination}`,tone:'mint'}):ui.badge({label:'12-hour local session',tone:'neutral'})
                ),
                ui.el('h1',{class:'m-0 text-2xl font-semibold text-ink'},'Sign in to Content Forge'),
                ui.el('div',{class:'text-sm text-muted'},'Paste your one-time invitation token, JSON output, or sign-in link. Your active route and filters stay intact.')
            ),
            ui.el('div',{class:'grid gap-2'},
                ui.el('label',{for:'cf-workspace-token',class:'text-xs font-semibold text-ink'},'One-time workspace token'),
                tokenRow
            ),
            ui.el('p',{
                role:'status',
                hidden:()=>!errorSignal.get(),
                class:'m-0 rounded-md border border-gold bg-bg px-3.5 py-2.5 text-sm text-gold'
            },errorSignal),
            ui.el('div',{class:'flex flex-wrap items-center justify-between gap-3 pt-1'},
                ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                    ui.button({
                        type:'submit',
                        variant:'primary',
                        disabled:busySignal,
                        label:()=>busySignal.get()?'Signing in…':'Sign in to workspace →'
                    }),
                    state.peek().localDev?.available?ui.button({
                        type:'button',
                        variant:'secondary',
                        disabled:busySignal,
                        label:'Enable passwordless local dev',
                        busyLabel:'Enabling…',
                        onClick:async()=>{
                            errorSignal.set('');
                            try{
                                const next=await updateDevAccess({enabled:true,role:'author'},abortSignal);
                                if(onSuccess&&next.person)await onSuccess(next.person);
                            }catch(err){errorSignal.set(err.message);}
                        }
                    }):null
                ),
                showPublicLinks?ui.el('div',{class:'flex flex-wrap items-center gap-2'},
                    ui.el('a',{href:'/journey#sample',class:'inline-flex items-center rounded-md border border-edge bg-bg px-3 py-2 text-xs font-semibold text-ink hover:border-mint'},'Try public sample'),
                    ui.el('a',{href:'/docs',class:'inline-flex items-center rounded-md border border-edge bg-bg px-3 py-2 text-xs font-semibold text-muted hover:border-mint'},'Docs')
                ):ui.el('a',{href:'/docs',class:'inline-flex items-center rounded-md border border-edge bg-bg px-3 py-2 text-xs font-semibold text-muted hover:border-mint'},'Documentation')
            ),
            ui.el('details',{class:'m-0 border-t border-edge pt-3 text-xs text-muted'},
                ui.el('summary',{class:'cursor-pointer font-semibold text-mint'},'Need a fresh local operator token?'),
                ui.el('div',{class:'mt-2 grid gap-2'},
                    ui.el('span',{},'Run this command in your repository root, then paste the whole output or token above:'),
                    ui.el('code',{class:'block rounded-sm border border-edge bg-bg p-2.5 font-mono text-xs text-ink'},'node scripts/workspace.mjs invite --author "Multi-mod author" --role author')
                )
            )
        );
        inputNode.id='cf-workspace-token';
        const wrapper=ui.el('section',{class:'mx-auto my-6 max-w-xl grid gap-4'},form);
        host.replaceChildren(wrapper);
        if(autoToken)void submitLogin();
        else queueMicrotask(()=>inputNode.focus({preventScroll:true}));
        return {form,inputNode,tokenSignal,errorSignal};
    }

    return {state,refresh,login,logout,updateDevAccess,openTeamDialog,renderSignInCard};
}
