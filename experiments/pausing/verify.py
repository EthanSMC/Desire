"""Independently recompute first covered target, prefix lengths, real receipt and cost tradeoffs."""
import sys,math,csv
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load
from longitudinal.tables import money
from coverage.verify import coverage

def main():
    lab=Audit('coverage')
    out=lab.path.parent/'pausing'
    stats=load(out/'summary.json')
    rows=load(lab.path/'study.json')['rows']
    with (out/'decisions.csv').open(encoding='utf-8-sig',newline='') as f:
        table={(int(x['account'])-1,x['arm'],x['rule']):x for x in csv.DictReader(f)}
    assert len(table)==992*3
    total={k:[0,0,0,0.] for k in ('actual','full','target')}
    for r in rows:
        if not r['pick']['kind']:continue
        i=r['i']
        for arm,v in r['data'].items():
            first=r['pick']['kind']
            prices=[money(load(lab.path/'calls'/f'view-{i}-{arm}-{j}.json')) for j in range(len(v['actions']))]
            for policy in total:
                limit=None
                for request in v['reservations']:
                    t=request['t']
                    present=coverage(i,t,first,arm)
                    if policy=='target' and request['goal']['kind'] in present or policy=='full' and len(present)==2:
                        limit=t;break
                committed=v['publications'][:limit]
                calls=len(v['actions']) if limit is None else [j+1 for j,x in enumerate(v['actions']) if x=='publish'][limit-1]
                new=sum(not x['duplicate'] for x in committed)
                duplicate=len(committed)-new
                charge=sum(prices[:calls])
                entry=table[i,arm,policy]
                assert entry['firstHeld']==('' if limit is None else str(limit))
                assert (int(entry['calls']),int(entry['useful']),int(entry['duplicates']))==(calls,new,duplicate)
                assert math.isclose(float(entry['cost']),charge)
                assert int(entry['missedUseful'])==v['productive']-new and int(entry['preventedRepeats'])==v['duplicates']-duplicate
                assert int(entry['avoidedCalls'])==len(prices)-calls
                for j,n in enumerate([calls,new,duplicate,charge]):total[policy][j]+=n
    for policy,measures in total.items():
        for metric,n in zip(('calls','useful','duplicates','cost'),measures):
            assert math.isclose(stats['all'][policy][metric],n)
    print('Verified all 992 policy replays, including lost downstream value after pausing.')
if __name__=='__main__':main()
