// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {inspectSource,MAX_SOURCE_BYTES} from './store.mjs';
import {sha256} from '../asset-files.mjs';
import {readPngSize} from '../../producers/raster/png.mjs';

export const DRAFT_PACK='@draft';
const check=(ok,message)=>{if(!ok)throw Error(message);};
export class CharacterDrafts{
    constructor(store){
        this.store=store;
        this.db=store.db;
        this.db.exec(`CREATE TABLE IF NOT EXISTS character_drafts(
            revision INTEGER PRIMARY KEY, actor TEXT NOT NULL, source BLOB NOT NULL, hash TEXT NOT NULL,
            front INTEGER NOT NULL, author TEXT NOT NULL, created TEXT NOT NULL, origin TEXT);
            CREATE INDEX IF NOT EXISTS character_draft_heads ON character_drafts(actor,revision DESC);`);
    }
    ids(){
        return this.db.prepare('SELECT DISTINCT actor FROM character_drafts ORDER BY actor').all().map(r=>r.actor);
    }
    head(id){
        return this.db.prepare('SELECT revision, hash, front, author, created, origin FROM character_drafts WHERE actor=? ORDER BY revision DESC LIMIT 1').get(id);
    }
    read(id,revision){
        const row=revision?this.db.prepare('SELECT * FROM character_drafts WHERE actor=? AND revision=?').get(id,revision):
            this.db.prepare('SELECT * FROM character_drafts WHERE actor=? ORDER BY revision DESC LIMIT 1').get(id);
        check(row&&sha256(row.source)===row.hash,'Unknown or corrupt draft revision');
        return {pack:DRAFT_PACK,id,source:Buffer.from(row.source),sourceSha256:row.hash,front:row.front,revision:row.revision,
            origin:row.origin?JSON.parse(row.origin):null};
    }
    history(id){
        return this.db.prepare('SELECT revision, hash, front, author, created FROM character_drafts WHERE actor=? ORDER BY revision DESC').all(id);
    }
    importSource({id,front,encoded,expected,commit,origin},person,characters){
        check(person.role==='author','Author access required');
        check(typeof id==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(id),'Choose a lowercase character ID with letters, numbers or underscores');
        check(front===0||front===180,'Choose a front angle');
        check(typeof encoded==='string'&&encoded.length<=Math.ceil(MAX_SOURCE_BYTES/3)*4,'Choose a project up to 8 MiB');
        const bytes=Buffer.from(encoded,'base64');
        check(bytes.toString('base64')===encoded,'Invalid project bytes');
        const model=JSON.parse(bytes.toString('utf8')),codec=model.meta?.model_format;
        check(['bedrock','free'].includes(codec),'Use a bedrock or free project with embedded textures');
        const info=inspectSource(bytes,codec);
        check(model.textures.length>0&&model.textures.length<=32,'Expected 1–32 embedded textures');
        for(const texture of model.textures){
            const {width,height}=readPngSize(Buffer.from(texture.source.split(',')[1],'base64'));
            check(width>0&&height>0&&width<=4096&&height<=4096,'Texture dimensions exceed the preview budget');
        }
        check(model.elements.length<=4096&&model.elements.some(e=>e.type==='cube'),'Expected a cube model with up to 4096 elements');
        const clips=model.animations;
        check(Array.isArray(clips)&&clips.length>0&&clips.length<=32&&clips.every(c=>typeof c.name==='string'&&
            c.name.length&&c.name.length<=256&&c.name!=='@turn'&&Number.isFinite(c.length)&&c.length>0&&c.length<=60)&&
            new Set(clips.map(c=>c.name)).size===clips.length,'Expected 1–32 uniquely named timed animations up to 60 seconds');
        let link=null;
        if(origin){
            check(origin.pack!==DRAFT_PACK,'Choose an original pack actor');
            const {actor}=characters.lookup(origin.pack,origin.id);
            check(actor.sourceSha256===origin.source,'Original source changed. Reopen the character.');
            link={pack:actor.pack,id:actor.id,source:actor.sourceSha256};
        }
        const current=this.head(id);
        const preview={id,codec,front,hash:info.sha256,expected:current?.revision??0,origin:link,
            textures:model.textures.length,clips:clips.map(c=>c.name)};
        if(!commit)return preview;
        check(commit===info.sha256,'Inspect the selected bytes again');
        return this.store.transaction(()=>{
            check(expected===(this.head(id)?.revision??0),'Another author updated this draft. Inspect again.');
            if(current?.hash===info.sha256&&current.front===front&&current.origin===(link?JSON.stringify(link):null))
                return {...preview,revision:current.revision};
            const result=this.db.prepare('INSERT INTO character_drafts(actor,source,hash,front,author,created,origin) VALUES (?,?,?,?,?,?,?)')
                .run(id,bytes,info.sha256,front,person.name,new Date().toISOString(),link?JSON.stringify(link):null);
            return {...preview,revision:result.lastInsertRowid};
        });
    }
}
