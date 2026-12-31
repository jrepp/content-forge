// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
import {constants,cpSync,existsSync,lstatSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';

// Only the loopback recovery server uses this path. A killed process can leave
// an orphan directory, but no later launch can select it as a starting point.
export function withDisposableServer(server,run){
    const world=join(server,'e2-lab');
    if(existsSync(join(world,'session.lock'))||existsSync(join(world,'level.dat_old')))
        throw Error('Previously played world. Convert a fresh baseline from the private snapshot.');
    const scratch=mkdtempSync(join(server,'..','session-'));
    try{
        for(const name of ['server.properties','eula.txt','fabric-server.jar','libraries','versions',
            '.fabric/server','mods','e2-lab']){
            cpSync(join(server,name),join(scratch,name),{
                recursive:true,mode:constants.COPYFILE_FICLONE,
                filter(path){
                    const entry=lstatSync(path);
                    if(!entry.isFile()&&!entry.isDirectory())throw Error('Expected ordinary rehearsal files');
                    return true;
                },
            });
        }
        // Synchronous child execution keeps the scratch directory alive through shutdown.
        run(scratch);
    }finally{
        rmSync(scratch,{recursive:true,force:true});
    }
}
