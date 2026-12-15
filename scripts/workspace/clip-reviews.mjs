// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {sha256} from '../asset-files.mjs';
import {discoverContentPacks} from '../content-packs.mjs';
import {bounded} from './native-render.mjs';
import {DRAFT_PACK} from './character-drafts.mjs';

const digest=value=>sha256(JSON.stringify(value));
const check=(ok,message)=>{if(!ok)throw Error(message);};
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<0.001;
export function paired(views){
    const [a,b]=views;
    return views.length===2&&a.backend==='blockbench'&&b.backend==='minosoft'&&
        a.length>0&&near(a.length,b.length)&&a.times?.length===8&&b.times?.length===8&&
        a.times.every((t,i)=>near(t,b.times[i])&&t>=0&&t<a.length&&(!i||t>a.times[i-1]));
}
function poseViews(clip,track,index){
    check(track==='keys'||track==='samples','Invalid pose track');
    const views=track==='keys'?clip.keyViews:clip.views;
    check(Number.isInteger(index)&&index>=0&&views?.length&&views.every(v=>index<v.times.length),'Invalid pose');
    return views;
}
function clipsFor(sheets,source){
    const clips=new Map();
    for(const s of sheets){
        check(s.sourceSha256===source,'Source changed while loading. Refresh.');
        for(const entry of [...s.clips,s.turnaround]){
            const turn=entry===s.turnaround,name=turn?'@turn':entry.name;
            check(typeof name==='string'&&name.length>0&&name.length<=256,'Invalid clip name');
            const clip=clips.get(name)??{name,views:[]};
            if(!turn&&s.backend==='blockbench')clip.playback=entry.loop;
            const times=turn?entry.yaws??entry.views?.map(v=>v.angle):entry.times??entry.samples?.map(v=>v.seconds);
            if(times?.length!==8||!times.every(Number.isFinite))continue;
            check(!clip.views.some(v=>v.backend===s.backend),'Duplicate clip name');
            clip.views.push({backend:s.backend,renderer:s.rendererSha256??s.renderer,inputs:s.inputs,
                sheet:entry.sheet,sha256:entry.sha256,times,length:turn?null:entry.length});
            if(!turn&&entry.keys){
                clip.keyViews??=[];
                clip.keyViews.push({...clip.views.at(-1),...entry.keys});
            }
            if(entry.cues?.length)clip.cues=entry.cues;
            if(entry.keyIssue)clip.keyIssue=entry.keyIssue;
            clips.set(name,clip);
        }
    }
    return [...clips.values()].map(clip=>{
        const keys=clip.keyViews;
        if(keys?.length>1)check(keys.every(v=>v.times.length===keys[0].times.length&&
            v.times.every((t,i)=>near(t,keys[0].times[i]))),'Mismatched key times');
        return {...clip,source,paired:paired(clip.views),fingerprint:digest({source,clip})};
    });
}

export class ClipReviews{
    constructor(store,characters){
        this.store=store;
        this.characters=characters;
        this.db=store.db;
        this.db.exec(`CREATE TABLE IF NOT EXISTS clip_events(
            seq INTEGER PRIMARY KEY, event TEXT UNIQUE, pack TEXT, actor TEXT, clip TEXT, record TEXT);
            CREATE INDEX IF NOT EXISTS clip_history ON clip_events(pack,actor,clip,seq);
            CREATE TABLE IF NOT EXISTS clip_proofs(hash TEXT PRIMARY KEY, png BLOB NOT NULL);
            CREATE TABLE IF NOT EXISTS clip_assignments(
                pack TEXT, actor TEXT, clip TEXT, record TEXT NOT NULL, PRIMARY KEY(pack,actor,clip));`);
    }
    people(person){
        check(person.role==='author','Author access required');
        return this.db.prepare('SELECT id,name,role FROM workspace_people WHERE revoked=0 ORDER BY name,rowid DESC').all();
    }
    assign({pack,id,name,index,question,assignee,fingerprint,previous,head,track='samples'},person){
        check(person.role==='author','Author access required');
        check(typeof question==='string'&&question.length<=1000&&(!assignee||question.trim()),'Enter a review question');
        return this.store.transaction(()=>{
            const clip=this.actor(pack,id).clips.find(c=>c.name===name);
            check(clip&&clip.fingerprint===fingerprint&&clip.head===head&&previous===(clip.assignment?.event??null),'Review changed. Refresh first.');
            poseViews(clip,track,index);
            if(assignee===null){
                this.db.prepare('DELETE FROM clip_assignments WHERE pack=? AND actor=? AND clip=?').run(pack,id,name);
                return {assignment:null};
            }
            const target=this.people(person).find(p=>p.id===assignee);
            check(target,'Choose an active workspace member');
            const assignment={event:randomUUID(),index,track,question:question.trim(),assignee,reviewer:target.name,
                author:person.name,at:new Date().toISOString(),fingerprint};
            this.db.prepare('INSERT OR REPLACE INTO clip_assignments VALUES (?,?,?,?)').run(pack,id,name,JSON.stringify(assignment));
            return {assignment};
        });
    }
    history(pack,id){
        return this.db.prepare('SELECT record FROM clip_events WHERE pack=? AND actor=? ORDER BY seq DESC')
            .all(pack,id).map(row=>JSON.parse(row.record));
    }
    actor(pack,id){
        const {actor}=this.characters.lookup(pack,id);
        const {sheets,issues,job}=this.characters.list({pack,id});
        const history=this.history(pack,id);
        const clips=clipsFor(sheets,actor.sourceSha256);
        // Optional playback is a convenience copy, never part of review evidence.
        for(const clip of clips){
            const play=sheets.find(s=>s.backend==='blockbench')?.clips.find(c=>c.name===clip.name)?.playback;
            if(play)clip.movie={backend:'blockbench',sheet:play.file,sha256:play.sha256};
        }
        const assignments=new Map(this.db.prepare('SELECT clip,record FROM clip_assignments WHERE pack=? AND actor=?')
            .all(pack,id).map(r=>[r.clip,JSON.parse(r.record)]));
        for(const c of clips){
            c.assignment=assignments.get(c.name)??null;
            const last=history.find(r=>r.name===c.name);
            c.head=last?.event??null;
            c.open=last?.open??null;
            c.changed=!!last&&last.fingerprint!==c.fingerprint;
            const finding=c.open&&history.find(r=>r.event===c.open);
            const before=finding?.views.find(v=>v.inputs)?.inputs,after=c.views.find(v=>v.inputs)?.inputs;
            c.canResolve=!!finding&&c.paired&&(finding.source!==c.source||
                !!(before&&after&&digest(before)!==digest(after)));
            c.passable=c.paired&&job?.state!=='running'&&(!c.open||!!c.canResolve);
            c.status=c.open?(c.canResolve?'Recheck':'Needs work'):c.changed?'Changed':last?.decision??
                (c.paired?'Ready':c.views.length<2?'Partial':c.name==='@turn'?'Turnaround':'Different times');
        }
        return {pack,id,source:actor.sourceSha256,front:actor.front,issues,job,clips,history,
            ...(pack===DRAFT_PACK?{origin:actor.origin,revisions:this.characters.drafts.history(id)}:{})};
    }
    list(){
        const items=[],issues=[];
        const packs=discoverContentPacks(this.characters.config,(name,e)=>issues.push(name+' · '+e.message));
        const draftIds=this.characters.drafts?.ids()??[];
        if(draftIds.length)packs.push({id:DRAFT_PACK,name:'Workspace drafts'});
        for(const p of packs){
            try{
                const ids=p.id===DRAFT_PACK?draftIds:p.id==='core'?['wizard']:p.sourceIndex?
                    Object.keys(JSON.parse(bounded(p.sources,relative(p.sources,p.sourceIndex),262144)).entities):[];
                for(const id of ids){
                    try{
                        const {clips,issues,job}=this.actor(p.id,id);
                        items.push({pack:p.id,id,issues,job,clips:clips.map(({name,status,paired,head,assignment,changed,views,keyViews,movie,fingerprint})=>({movie,fingerprint,
                            keyViews:keyViews?.map(({backend,sheet,sha256,times})=>({backend,sheet,sha256,times})),
                            name,status,paired,head,assignment,changed,
                            views:views.map(({backend,sheet,sha256,times,length})=>({backend,sheet,sha256,times,length}))
                        }))});
                    }catch(e){issues.push(p.id+'/'+id+' · '+e.message);}
                }
            }catch(e){issues.push(p.id+' · '+e.message);}
        }
        return {items,issues,packs:packs.map(({id,name})=>({id,name}))};
    }
    record(input,person){
        const {pack,id,name,index,decision,note,head,fingerprint,resolve,track='samples'}=input;
        check(['author','reviewer'].includes(person.role),'Review access required');
        check(['Pass clip','Needs work','Defer'].includes(decision),'Invalid decision');
        check(typeof note==='string'&&note.length<=4000&&(decision!=='Needs work'||note.trim()),'Describe the issue in 1–4000 characters');
        return this.store.transaction(()=>{
            const c=this.actor(pack,id).clips.find(c=>c.name===name);
            check(c&&fingerprint===c.fingerprint&&head===c.head,'Evidence or decision changed. Refresh before reviewing again.');
            check((input.assignment??null)===(c.assignment?.event??null),'Assignment changed. Refresh before reviewing again.');
            const views=poseViews(c,track,index);
            if(decision==='Pass clip'){
                check(views.length===2,'Passing requires current paired motion');
                check(c.passable,'Passing requires current paired motion and any requested change');
                if(c.open)check(resolve===c.open,'Confirm resolution of the previous finding');
            }
            const event=randomUUID();
            for(const v of views){
                const png=this.characters.image({pack,id,...v});
                this.db.prepare('INSERT OR IGNORE INTO clip_proofs VALUES (?,?)').run(v.sha256,png);
            }
            const record={event,previous:head,pack,id,name,source:c.source,views,track,fingerprint,index,
                decision,note:note.trim(),reviewer:person.name,person:person.id,at:new Date().toISOString(),
                assignment:c.assignment,open:decision==='Needs work'?event:decision==='Defer'?c.open:null};
            if(c.assignment?.assignee===person.id&&decision!=='Defer')
                this.db.prepare('DELETE FROM clip_assignments WHERE pack=? AND actor=? AND clip=?').run(pack,id,name);
            this.db.prepare('INSERT INTO clip_events(event,pack,actor,clip,record) VALUES (?,?,?,?,?)')
                .run(event,pack,id,name,JSON.stringify(record));
            return record;
        });
    }
    proof(hash){
        const bytes=this.db.prepare('SELECT png FROM clip_proofs WHERE hash=?').get(hash)?.png;
        check(bytes&&sha256(bytes)===hash,'Unknown or corrupted proof');
        return Buffer.from(bytes);
    }
}
