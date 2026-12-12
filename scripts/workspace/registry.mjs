// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {uvCommand,uvPython} from '../python.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {registryPlan} from '../registry-plan.mjs';
import {sha256} from '../asset-files.mjs';

const scanner=fileURLToPath(new URL('modpack-registry.py',import.meta.url));

export class Registry {
    constructor(config){
        this.config=config;
        const dir=join(config.repoRoot,'.forge-workspace');
        mkdirSync(dir,{recursive:true});
        this.db=new DatabaseSync(join(dir,'registry.sqlite'));
        this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
            CREATE TABLE IF NOT EXISTS scans(id INTEGER PRIMARY KEY, created TEXT, author TEXT, snapshot TEXT);
            CREATE TABLE IF NOT EXISTS inventories(id TEXT PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS files(inventory TEXT,target TEXT,sha256 TEXT,size INTEGER);
            CREATE INDEX IF NOT EXISTS by_inventory ON files(inventory,target);
            CREATE INDEX IF NOT EXISTS by_target ON files(target);`);
    }
    close(){this.db.close();}
    async scan(author){
        if(this.busy)throw Error('A scan is in progress');
        this.busy=true;
        try{
            const plan=registryPlan(this.config);
            const input=JSON.stringify(plan);
            const result=promisify(execFile)(uvCommand,[...uvPython,scanner],{maxBuffer:256*1024*1024,timeout:180000});
            result.child.stdin.on('error',()=>{});result.child.stdin.end(input);
            const {packs}=JSON.parse((await result).stdout);
            const insert=this.db.prepare('INSERT INTO files VALUES(?,?,?,?)');
            const add=this.db.prepare('INSERT OR IGNORE INTO inventories VALUES(?)');
            this.db.exec('BEGIN IMMEDIATE');
            try{
                for(const p of packs){
                    const {minecraft,loader,java}=plan.packs.find(row=>row.id===p.id);
                    Object.assign(p,{minecraft,loader,java});
                    for(const m of p.mods){
                        const files=m.content;
                        delete m.content;
                        m.count=files.length;
                        m.inventory=sha256(Buffer.from(JSON.stringify(files)));
                        if(add.run(m.inventory).changes)
                            for(const f of files)insert.run(m.inventory,f.target,f.sha256,f.size);
                    }
                }
                const row=this.db.prepare('INSERT INTO scans(created,author,snapshot) VALUES(?,?,?)').run(new Date().toISOString(),author,JSON.stringify(packs));
                this.db.exec('COMMIT');
                return row.lastInsertRowid;
            }catch(e){this.db.exec('ROLLBACK');throw e;}
        }finally{this.busy=false;}
    }
    query({scan,pack,mod,q='',offset=0,limit=60}={},full=false){
        const scans=this.db.prepare('SELECT id,created,author FROM scans ORDER BY id DESC').all();
        if(!scans.length)return {scans,packs:[],rows:[],total:0};
        const id=Number(scan||scans[0].id);
        const row=this.db.prepare('SELECT snapshot FROM scans WHERE id=?').get(id);
        if(!row)throw Error('Unknown registry scan');
        if(!Number.isSafeInteger(+offset)||+offset<0||!Number.isInteger(+limit)||+limit<1||+limit>500)throw Error('Invalid page');
        const packs=JSON.parse(row.snapshot),members=[];
        for(const p of packs)if(!pack||p.id===pack)
            for(const m of p.mods)if(!mod||m.id===mod)members.push({pack:p.id,mod:m.id,inventory:m.inventory,source:m.origin||m.source});
        const sql=` FROM json_each(?) j JOIN files f ON f.inventory=json_extract(j.value,'$.inventory')
            WHERE instr(lower(f.target),lower(?)) OR instr(f.sha256,lower(?))`;
        const params=[JSON.stringify(members),q,q];
        const total=this.db.prepare('SELECT count(*) AS n'+sql).get(...params).n;
        const rows=this.db.prepare(`SELECT json_extract(j.value,'$.pack') pack,json_extract(j.value,'$.mod') mod,
            json_extract(j.value,'$.source') source,f.target,f.sha256,f.size`+sql+' ORDER BY j.key,f.target LIMIT ? OFFSET ?')
            .all(...params,full?-1:+limit,full?0:+offset);
        return {scan:id,scans,packs,total,rows};
    }
}
