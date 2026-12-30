// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
// Promote verified construction assembly outputs into out/ with full .producers.json lineage.
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadConfig,repoRoot} from './config.mjs';
import {sha256,containedPath} from './asset-files.mjs';
import {auditPack} from './audit.mjs';

export function promoteConstructionAssembly({
    assemblyPointer=join(repoRoot,'work/construction/assembly.json'),
    outDir=loadConfig().outDir
}={}){
    if(!existsSync(assemblyPointer))throw new Error(`Missing construction assembly pointer: ${assemblyPointer}`);
    const assembly=JSON.parse(readFileSync(assemblyPointer,'utf8'));
    const pkgRoot=assembly.output;
    if(!pkgRoot||!existsSync(pkgRoot))throw new Error(`Missing assembled construction directory: ${pkgRoot}`);
    const provPath=join(pkgRoot,'provenance.json');
    const provenance=JSON.parse(readFileSync(provPath,'utf8'));
    const pkgAudit=auditPack(pkgRoot);
    if(pkgAudit.issues.length){
        throw new Error(`Refusing to promote construction assembly with ${pkgAudit.issues.length} audit issues`);
    }

    const producersPath=join(outDir,'.producers.json');
    const producers=existsSync(producersPath)?JSON.parse(readFileSync(producersPath,'utf8')):{};

    let added=0,updated=0,unchanged=0;
    for(const entry of provenance.targets||[]){
        const srcPath=containedPath(pkgRoot,entry.target);
        const bytes=readFileSync(srcPath);
        if(sha256(bytes)!==entry.sha256){
            throw new Error(`Provenance hash mismatch in assembly for ${entry.target}`);
        }
        const destPath=containedPath(outDir,entry.target);
        if(!existsSync(destPath)){
            mkdirSync(dirname(destPath),{recursive:true});
            writeFileSync(destPath,bytes);
            added++;
        }else if(sha256(readFileSync(destPath))!==entry.sha256){
            writeFileSync(destPath,bytes);
            updated++;
        }else{
            unchanged++;
        }
        producers[entry.target]={
            producer:entry.producer||'content-forge',
            recipe:entry.recipe||'construction:property-template-v1'
        };
    }
    writeFileSync(producersPath,JSON.stringify(producers)+'\n');
    return {
        schema:1,
        assembly:pkgRoot,
        fingerprint:assembly.fingerprint,
        total:provenance.targets.length,
        added,
        updated,
        unchanged
    };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    const report=promoteConstructionAssembly();
    console.log(JSON.stringify(report,null,2));
}
