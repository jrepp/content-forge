// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compile} from '@tailwindcss/node';
import {Scanner} from '@tailwindcss/oxide';

const workspaceDir=dirname(fileURLToPath(import.meta.url));
const cssEntry=join(workspaceDir,'design-system.css');

export {OVERTRUSS_DESIGN_TOKENS} from './design-tokens.mjs';

export async function compileWorkspaceDesignSystem({extraCandidates=[]}={}){
    const source=readFileSync(cssEntry,'utf8');
    const compiler=await compile(source,{
        base:workspaceDir,
        onDependency(){}
    });
    const scanner=new Scanner({
        sources:[
            {base:workspaceDir,pattern:'**/*.{html,js}',negated:false},
            ...compiler.sources
        ]
    });
    const candidates=new Set([...scanner.scan(),...extraCandidates]);
    return compiler.build([...candidates]);
}
