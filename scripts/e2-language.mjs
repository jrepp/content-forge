// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';

// The standalone pack has UI overrides but lacks the client jar's base translations.
const clientSha1='fd19469fed4a4b4c15b2d5133985f0e3e7816a8a';
const language='assets/minecraft/lang/en_us.json';

export function mergeEnglish(content,overlay,base){
    const source=join(content,language),dest=join(overlay,language);
    const overrides=existsSync(source)?JSON.parse(readFileSync(source,'utf8')):{};
    const merged={...base,...overrides};
    mkdirSync(dirname(dest),{recursive:true});
    writeFileSync(dest,JSON.stringify(merged),{flag:'wx',mode:0o600});
    return Object.keys(merged).length;
}

export function stageEnglish(content,overlay,cache=join(process.env.GRADLE_USER_HOME||join(homedir(),'.gradle'),'caches/fabric-loom/1.20.4')){
    const jar=join(cache,'minecraft-client.jar');
    if(!existsSync(jar))return 0;
    if(createHash('sha1').update(readFileSync(jar)).digest('hex')!==clientSha1)
        throw Error('Unexpected local Minecraft 1.20.4 client archive');
    const base=JSON.parse(execFileSync('unzip',['-p',jar,language],{encoding:'utf8',maxBuffer:2**21}));
    return mergeEnglish(content,overlay,base);
}
