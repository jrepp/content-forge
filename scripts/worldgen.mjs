// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {gunzipSync} from 'node:zlib';

const check = (ok, message) => { if (!ok) throw Error(message); };

// Bounded binary NBT reader for Java structure templates. No filesystem access.
export function decodeStructure(input) {
    const buf = input[0] === 31 ? gunzipSync(input,{maxOutputLength:16*1024*1024}) : input;
    let offset=0, budget=1500000;
    function take(n) {
        check(n>=0 && offset+n<=buf.length,'Truncated structure NBT');
        offset+=n;
        return offset-n;
    }
    const byte=()=>buf[take(1)], int=()=>buf.readInt32BE(take(4));
    function string() {
        const length=buf.readUInt16BE(take(2));
        return buf.toString('utf8',take(length),offset);
    }
    function value(type,depth) {
        check(--budget>=0 && depth<48,'NBT exceeds node or depth limit');
        switch(type) {
            case 1:return buf.readInt8(take(1));
            case 2:return buf.readInt16BE(take(2));
            case 3:return int();
            case 4:return buf.readBigInt64BE(take(8)).toString();
            case 5:return buf.readFloatBE(take(4));
            case 6:return buf.readDoubleBE(take(8));
            case 8:return string();
            case 10: {
                const obj=Object.create(null);
                for(let t=byte();t;t=byte()) {
                    const key=string();
                    check(!Object.hasOwn(obj,key),'Duplicate NBT field');
                    obj[key]=value(t,depth+1);
                }
                return obj;
            }
            case 7:case 9:case 11:case 12: {
                const item=type===9?byte():({7:1,11:3,12:4})[type], length=int();
                check(length>=0 && length<=Math.min(budget,262144),'Invalid NBT list length');
                return Array.from({length},()=>value(item,depth+1));
            }
            default:throw Error('Invalid NBT type');
        }
    }
    check(byte()===10,'Expected structure NBT compound');
    string();
    const root=value(10,0);
    const {size,palette,blocks,entities=[]}=root;
    check(offset===buf.length && Array.isArray(size) && size.length===3 &&
        size.every(n=>Number.isInteger(n)&&n>0&&n<=512),'Invalid structure size or trailing bytes');
    check(Array.isArray(palette) && palette.length<=4096 && Array.isArray(blocks) && Array.isArray(entities),'Expected single structure palette, blocks and entities');
    const counts=new Map(), seen=new Set();
    for(const {state,pos} of blocks) {
        check(Number.isInteger(state) && typeof palette[state]?.Name==='string' &&
            Array.isArray(pos) && pos.length===3 && pos.every((n,i)=>Number.isInteger(n)&&n>=0&&n<size[i]),'Invalid block position or palette index');
        const key=pos.join(',');
        check(!seen.has(key),'Duplicate structure position');seen.add(key);
        const id=palette[state].Name;
        if(!isAir(id))counts.set(id,(counts.get(id)||0)+1);
    }
    const items=entities.map(e=>e.nbt?.item?.id).filter(Boolean);
    const metrics={kind:'structure',size,blocks:[...counts.values()].reduce((a,b)=>a+b,0),entities:entities.length,
        palette:Object.fromEntries(counts),items,dataVersion:root.DataVersion};
    return {palette,blocks,metrics};
}
export const isAir=id=>/^minecraft:(air|cave_air|void_air|structure_void)$/.test(id);
export function resource(id,folder,ext='json') {
    check(typeof id==='string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id) &&
        id.split(/[:/]/).every(s=>s && s!=='.' && s!=='..'),'Invalid resource identifier '+id);
    const [ns,path]=id.split(':');
    return (folder.startsWith('models/')||folder==='blockstates'?'assets':'data')+'/'+ns+'/'+folder+'/'+path+'.'+ext;
}
export function dataRefs(target,bytes,namespaces) {
    const refs=new Set();
    const add=(id,folder,ext)=>{
        if(typeof id==='string' && namespaces.includes(id.split(':')[0]))refs.add(resource(id,folder,ext));
    };
    if(target.endsWith('.nbt')) {
        const {metrics}=decodeStructure(bytes);
        for(const name of Object.keys(metrics.palette))add(name,'blockstates');
        for(const id of metrics.items)add(id,'models/item');
    } else if(target.endsWith('.mcfunction')) {
        for(const line of bytes.toString('utf8').split(/\r?\n/)) {
            const trimmed=line.trim();
            if(!trimmed||trimmed.startsWith('#'))continue;
            const m=trimmed.match(/(?:^|\s)function\s+([a-z0-9_.-]+:[a-z0-9_./-]+)/);
            if(m)add(m[1],'functions','mcfunction');
        }
    } else {
        const doc=JSON.parse(bytes);
        if(target.includes('/worldgen/structure_set/')) {
            for(const s of doc.structures)add(s.structure,'worldgen/structure');
            add(doc.placement?.exclusion_zone?.other_set,'worldgen/structure_set');
        } else if(target.includes('/worldgen/structure/')) {
            add(doc.start_pool,'worldgen/template_pool');
            for(const biome of [doc.biomes].flat()){
                if(biome?.startsWith('#'))add(biome.slice(1),'tags/worldgen/biome');
                else add(biome,'worldgen/biome');
            }
        } else if(target.includes('/worldgen/template_pool/')) {
            add(doc.fallback,'worldgen/template_pool');
            function element(e) {
                add(e.location,'structures','nbt');
                add(e.processors,'worldgen/processor_list');
                for(const child of e.elements||[])element(child);
            }
            for(const row of doc.elements)element(row.element);
        } else if(target.includes('/recipes/')) {
            add(doc.result?.item,'models/item');
            for(const i of [...(doc.ingredients||[]),...Object.values(doc.key||{})].flat()) {
                add(i.item,'models/item');add(i.tag,'tags/items');
            }
        } else if(target.includes('/loot_tables/')) {
            for(const p of doc.pools||[])for(const e of p.entries||[])if(e.type==='minecraft:item')add(e.name,'models/item');
        }
    }
    return refs;
}
