// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {global as app, useScope, useAbortSignal, suspend, until, sleep} from 'effection';

import {createStore,get,set} from 'idb-keyval';
import {signal,computed,effect,extractInviteToken,wireAssetMedia,createUI,createAuthController} from './reactive-ui.js';
import {
    DOMAIN_SCHEMA_VERSION,
    ENTITY_TYPES,
    EVIDENCE_TIERS,
    FORGE_COMMANDS,
    evidenceTierById,
    projectAssetTarget,
    parseForgeRef,
    normalizeSelection,
    applicableCommands,
    formatCliCommand,
    JOURNEY_STAGES,
    projectToJourney
} from '../domain.js';
import {createPicker} from './domain-visuals.js';
import {PLACES,journeyLocation,movedRoute,syncNavigation} from './journey-navigation.js';
import * as paintAgent from '../paint-agent.js';
import * as colorTheory from '../color-theory.js';

const drafts=createStore('content-forge','drafts');
const tools=new Map(), mounted=new WeakMap();
const events=new EventTarget();

function register(id,start){
    if(tools.has(id))throw Error('Duplicate tool '+id);
    tools.set(id,start);
}

async function request(path,body,signal){
    const options=body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
    const response=await fetch(path,{...options,signal});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||'Workspace unavailable');
    return result;
}

const assetURL=({pack,target})=>'/api/asset-images?'+new URLSearchParams({pack,target});
const paintURL=({pack,target})=>'/paint?'+new URLSearchParams({pack,target});
const auth=createAuthController(request);

const SELECTION_STORAGE_KEY='forge.selection.v1';
function loadInitialSelection(){
    try{
        const raw=JSON.parse(sessionStorage.getItem(SELECTION_STORAGE_KEY)||'[]');
        return Array.isArray(raw)?normalizeSelection(raw):[];
    }catch{
        return [];
    }
}
const selectionItems=signal(loadInitialSelection());
function commitSelection(nextRefs){
    const normalized=normalizeSelection(nextRefs);
    selectionItems.set(normalized);
    try{
        sessionStorage.setItem(SELECTION_STORAGE_KEY,JSON.stringify(normalized.map(r=>r.uri)));
    }catch{}
    events.dispatchEvent(new CustomEvent('selection:changed',{detail:{selection:normalized}}));
    return normalized;
}
const selection=Object.freeze({
    items:selectionItems,
    peek:()=>selectionItems.peek(),
    has(input){
        try{
            const uri=parseForgeRef(input).uri;
            return selectionItems.get().some(r=>r.uri===uri);
        }catch{return false;}
    },
    add(inputs){
        const added=normalizeSelection(Array.isArray(inputs)?inputs:[inputs]);
        return commitSelection([...selectionItems.peek(),...added]);
    },
    remove(inputs){
        const toDrop=new Set(normalizeSelection(Array.isArray(inputs)?inputs:[inputs]).map(r=>r.uri));
        return commitSelection(selectionItems.peek().filter(r=>!toDrop.has(r.uri)));
    },
    toggle(input){
        const ref=parseForgeRef(input);
        const cur=selectionItems.peek();
        return cur.some(r=>r.uri===ref.uri)
            ?commitSelection(cur.filter(r=>r.uri!==ref.uri))
            :commitSelection([...cur,ref]);
    },
    replaceScope(predicate,nextInputs){
        const kept=selectionItems.peek().filter(r=>!predicate(r));
        const added=normalizeSelection(nextInputs);
        return commitSelection([...kept,...added]);
    },
    clear(){
        return commitSelection([]);
    }
});

const domain=Object.freeze({
    schema:DOMAIN_SCHEMA_VERSION,
    ENTITY_TYPES,
    EVIDENCE_TIERS,
    FORGE_COMMANDS,
    evidenceTierById,
    projectAssetTarget,
    parseForgeRef,
    normalizeSelection,
    applicableCommands,
    formatCliCommand,
    JOURNEY_STAGES,
    projectToJourney,
    inspect:(ref,sig)=>request('/api/domain/inspect?'+new URLSearchParams({ref:parseForgeRef(ref).uri}),undefined,sig),
    query:(kind,filters={},sig)=>request('/api/domain/query?'+new URLSearchParams({domain:kind,...filters}),undefined,sig),
    async act(command,refs,params={},sig){
        const list=normalizeSelection(refs);
        const out=await request('/api/domain/act',{
            command,
            selection:list.map(r=>r.uri),
            params
        },sig);
        events.dispatchEvent(new CustomEvent('domain:acted',{detail:out}));
        return out;
    },
    async batch(spec,sig){
        const payload=Array.isArray(spec)?{steps:spec,stopOnError:true}:spec;
        const out=await request('/api/domain/batch',payload,sig);
        events.dispatchEvent(new CustomEvent('domain:acted',{detail:out}));
        return out;
    }
});

function services(id,root,scope,signalObj){
    const ui=createUI(signalObj);
    return {
        id,root,signal:signalObj,events,assetURL,paintURL,ui,auth,selection,domain,
        find:selector=>root.querySelector(selector),
        mount:(child,node,input)=>{
            signalObj.throwIfAborted();
            if(node===root)throw Error('Child needs its own mount point');
            return mount(child,node,input,scope);
        },
        cleanup(fn){
            if(signalObj.aborted)return fn();
            scope.run(function*(){
                try{yield* suspend();}
                finally{fn();}
            });
        },
        listen:(node,type,fn)=>node.addEventListener(type,fn,{signal:signalObj}),
        on:(type,fn)=>events.addEventListener(type,event=>fn(event.detail),{signal:signalObj}),
        emit:(type,detail)=>{if(!signalObj.aborted)events.dispatchEvent(new CustomEvent(type,{detail}));},
        request:(path,body)=>request(path,body,signalObj),
        async texture(asset){
            const response=await fetch(assetURL(asset),{signal:signalObj});
            if(!response.ok)throw Error('Could not open texture · Check workspace access');
            return response.blob();
        },
        loadDraft:key=>get([id,key],drafts),
        saveDraft:(key,value)=>{signalObj.throwIfAborted();return set([id,key],value,drafts);},
        read:key=>localStorage.getItem('forge.'+id+'.'+key),
        write:(key,value)=>{signalObj.throwIfAborted();localStorage.setItem('forge.'+id+'.'+key,value);},
        navigate:(url,replace=false)=>{
            signalObj.throwIfAborted();
            if(replace){history.replaceState(null,'',url);syncNavigation();}
            else location.assign(url);
        },
        yield:()=>scope.run(()=>sleep(0))
    };
}

// The caller waits for setup. Effection keeps the task and its resources alive
// until the host is reused, the route changes, or an enclosing scope exits.
function mount(id,root,props={},owner=app){
    const start=tools.get(id);
    if(!start)throw Error('Unknown tool '+id);
    if(!root)throw Error('Missing mount point for '+id);
    const previous=mounted.get(root);
    const ready=Promise.withResolvers();
    const task=owner.run(function*(){
        try{
            if(previous)yield* previous.halt();
            const scope=yield* useScope();
            const signal=yield* useAbortSignal();
            const result=yield* until(Promise.resolve(start(services(id,root,scope,signal),props)));
            ready.resolve(result);
            yield* suspend();
        }catch(error){
            ready.reject(error);
        }finally{
            ready.resolve();
        }
    });
    mounted.set(root,task);
    return ready.promise;
}

// A folded view keeps its old address: send it on before a page script reads the location.
function followMovedRoute(){
    const to=movedRoute(location);
    if(to)location.replace(to);
    return Boolean(to);
}
if(typeof document!=='undefined'){
    if(!followMovedRoute())syncNavigation();
    addEventListener('hashchange',()=>{if(!followMovedRoute())syncNavigation();});
    addEventListener('popstate',syncNavigation);
}

globalThis.ContentForge=Object.freeze({createPicker,syncNavigation,places:PLACES,journeyLocation,movedRoute,register,mount,request,events,assetURL,paintURL,
    signal,computed,effect,extractInviteToken,wireAssetMedia,createUI,auth,selection,domain,paintAgent,colorTheory,
    unmount:root=>mounted.get(root)?.halt()});
