// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {parseArgs} from 'node:util';
import {loadConfig} from './config.mjs';
import {discoverContentPacks,selectContentPack,contentRequests,scanModAssets} from './content-packs.mjs';
const {values,positionals}=parseArgs({allowPositionals:true,options:{pack:{type:'string',default:'core'}}});
try {
 const config=loadConfig(),command=positionals[0] || 'list';if(positionals.length>1)throw new Error('Unexpected arguments');
 const pack=selectContentPack(config,values.pack);
 const data=command==='list'?discoverContentPacks(config):command==='requests'?contentRequests(pack):command==='inspect'?{...pack,requests:contentRequests(pack),assets:pack.kind==='mod'?scanModAssets(pack).rows:undefined}:null;
 if(!data)throw new Error('Usage: npm run packs -- list|inspect|requests [--pack ID]');console.log(JSON.stringify(data,null,2));
} catch(error) {console.error(error.message);process.exitCode=1;}
