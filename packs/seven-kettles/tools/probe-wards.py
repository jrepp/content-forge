#!/usr/bin/env python3
"""Observe every ward expiry and reject early/late real-client counter packets."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import time
from rcon import run

spec=importlib.util.spec_from_file_location('behavior',Path(__file__).with_name('probe-behavior.py'))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
TOOLS=('snuffer','unpicker','trueglass','mute_bobbin','hobble','dawn_spindle')


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('run',type=Path);p.add_argument('output',type=Path)
    p.add_argument('--player',default='KettleTester');p.add_argument('--from-tier',type=int,choices=range(2,8),default=2);args=p.parse_args()
    if not re.fullmatch('[a-zA-Z0-9_]{1,16}',args.player):p.error('Invalid player')
    root=args.run.resolve();args.output.mkdir();request=root/'client/dojocapture/request.txt'
    log=root/'server/logs/latest.log';offset=log.stat().st_size;results={}
    def command(*values):return list(run(root,values))
    def status(tier):return b.fields(command(f'witchdojo status {tier}')[0])
    def counter(tier):
        if request.exists():raise ValueError('Pending client request')
        pending=request.with_suffix('.pending');pending.write_text(f'counter {tier}\n');pending.rename(request)
        deadline=time.monotonic()+2
        while request.exists():
            if time.monotonic()>deadline:raise TimeoutError('Client did not consume counter request')
            time.sleep(.03)
    def wait(predicate,label,seconds=15):
        deadline=time.monotonic()+seconds
        while time.monotonic()<deadline:
            value=predicate()
            if value:return value
            time.sleep(.05)
        raise TimeoutError(label)
    try:
        command(f'gamemode creative {args.player}',*(f'witchdojo reset {n}' for n in range(1,8)))
        for tier,tool in enumerate(TOOLS,2):
            if tier < args.from_tier:continue
            command(f'execute as {args.player} run witchdojo view {tier}',
                    f'item replace entity {args.player} weapon.mainhand with seven_kettles:{tool}')
            if tier == 7:
                command(f'tp {args.player} 196.5 72.02 5.5 180 -9')
            # Allow the real client to acknowledge its station teleport before testing a packet.
            time.sleep(.6)
            started=command(f'execute as {args.player} run witchdojo start {tier}')[0];s=b.fields(started)
            if 'encounter' not in s:raise ValueError(started)
            encounter=s['encounter']
            def events():return [r for r in b.read_events(log,offset) if r['encounter']==encounter]
            counter(tier)
            wait(lambda:any(r['event']=='counter_miss' for r in events()),'Early packet did not emit counter_miss',3)
            if status(tier)['state']!='ready':raise ValueError('Early counter changed combat state')
            wait(lambda:(lambda q:q['state']=='counter_window' and 24<=int(q['tick'])-int(q['start'])<45)(status(tier)), 'No counter window')
            counter(tier)
            wait(lambda:status(tier)['state']=='ward_open','Counter did not open ward',3)
            opened=next(r for r in events() if r['event']=='counter_success')
            expired=wait(lambda:next((r for r in events() if r['event']=='ward_expired'),None),'Ward never expired',11)
            if expired['tick']-opened['tick']!=160:raise ValueError('Incorrect actual ward deadline')
            blocked=command(f'damage {encounter} 12 minecraft:player_attack by {args.player}')[0]
            if 'invulnerable' not in blocked:raise ValueError(f'Expired ward accepted damage: {blocked}')
            counter(tier)
            wait(lambda:sum(r['event']=='counter_miss' for r in events())>=2,'Late packet did not emit counter_miss',3)
            q=status(tier)
            if q['state']!='ready' or float(q['hp'])<=0:raise ValueError('Late packet changed ward state')
            results[b.WITCHES[tier-1]]={'encounter':encounter,'opened':opened['tick'],'expired':expired['tick'],
                                      'earlyAndLateRejected':True,'damageBlockedAfterExpiry':blocked}
            command(f'witchdojo reset {tier}');print(b.WITCHES[tier-1], '160-tick expiry; early/late counters rejected; shielding restored',flush=True)
    finally:
        rows=b.read_events(log,offset)
        (args.output/'ward-trace.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in rows))
        (args.output/'wards.json').write_text(json.dumps({'schema':1,'results':results},indent=2)+'\n')


if __name__=='__main__':main()
