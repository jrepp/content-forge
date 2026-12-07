// Copyright (C) 2026 Jacob Repp
// SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
export const designFields=['silhouette','material','palette','behavior','references','guidance'];
export function readDesign(path){try{const value=JSON.parse(readFileSync(path,'utf8'));if(value.schema!==1||!value.assets||Array.isArray(value.assets))throw new Error('Invalid design database');return value;}catch(error){if(error.code==='ENOENT')return {schema:1,assets:{}};throw error;}}
export function designKey(entry){return `${entry.kind}:${entry.id}`;}
export function saveDesign(path,entry,body){
    if(!body||typeof body!=='object'||!Number.isSafeInteger(body.version)||body.version<0||!body.properties||typeof body.properties!=='object'||Array.isArray(body.properties))throw new Error('Invalid design record');
    if(Object.keys(body.properties).some(k=>!designFields.includes(k)))throw new Error('Unknown design property');
    const properties={};for(const field of designFields){const value=body.properties[field]??'';if(typeof value!=='string'||value.length>2000)throw new Error('Design properties must be text of at most 2000 characters');properties[field]=value.trim();}
    const db=readDesign(path),key=designKey(entry),previous=db.assets[key];
    if((previous?.version||0)!==body.version){const error=new Error('Design properties changed; reload before saving');error.code='CONFLICT';throw error;}
    const record={version:body.version+1,updatedAt:new Date().toISOString(),properties};
    db.assets[key]={...record,history:[...(previous?.history||[]),...(previous?[{version:previous.version,updatedAt:previous.updatedAt,properties:previous.properties}]:[])]};
    mkdirSync(dirname(path),{recursive:true});const tmp=`${path}.${randomUUID()}.tmp`;writeFileSync(tmp,JSON.stringify(db,null,2)+'\n');renameSync(tmp,path);return record;
}
