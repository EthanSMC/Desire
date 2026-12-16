"""Independently tally the clock panel by account. No access to API credentials."""
import csv,json,math,sys
from datetime import datetime,timezone,timedelta
from pathlib import Path
from collections import Counter
from statistics import mean
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'continuity'))
from verify import Audit,load

def resample(xs,groups=None):
    groups=groups or [[x] for x in xs]
    draws=[]
    state=516384 if len(groups)==20 else 6597821
    n=len(groups)
    subtotal=[sum(g) for g in groups]
    assert len(set(map(len,groups)))==1
    for _ in range(10000):
        s=0
        for j in range(n):
            state=(1664525*state+1013904223)&0xffffffff
            s+=subtotal[(state*n)>>32]
        draws.append(s/len(xs))
    draws.sort()
    return [draws[249],draws[9749]]

def money(entry):
    dt=datetime.fromtimestamp(entry['begin']/1000,timezone(timedelta(hours=8)))
    busy=dt.weekday()<5 and (9<=dt.hour<12 or 14<=dt.hour<18)
    r=entry['reply']
    return (200*(r['input']-r['cached'])+4*r['cached']+800*r['output'])/(100000000 if busy else 200000000)

def check():
    labs=[Audit(name) for name in ['longitudinal','compact-clock']]
    raw=load(labs[0].path/'summary.json')
    through=raw['through']
    assert 1<=through<=6 and raw['complete']==(through==6)
    def table(name):
        with (labs[0].path/name).open(encoding='utf-8-sig',newline='') as file:return list(csv.DictReader(file))
    rows=table('paths.csv')
    visits=table('windows.csv')
    people=table('participants.csv')
    assert len(rows)==through*900 and len(visits)==through*3 and len(people)==900
    paths={(r['view'],int(r['window']),int(r['account'])-1):r for r in rows}
    inputs={(r['view'],int(r['window'])):r for r in visits}
    totals={(r['view'],int(r['account'])-1):r for r in people}
    assert len(paths)==len(rows) and len(inputs)==len(visits) and len(totals)==len(people)
    records={}
    for lab in labs:
        assert len(list(lab.path.glob('window-*.json')))==through
        for f in (lab.path/'calls').glob('*.json'):
            obj=load(f)
            assert obj['key'] not in records
            records[obj['key']]=obj
    assert len(records)==raw['usage']['calls']
    assert math.isclose(raw['usage']['CNY'],sum(map(money,records.values())),rel_tol=1e-10)
    view={'H':'history','M':'indexed','C':'compact'}
    batch={}
    used=set()
    for a,arm in view.items():
        lab=labs[int(a=='C')]
        histories=[[] for _ in range(300)]
        for t in range(1,through+1):
            w=load(lab.path/f'window-{t}.json')
            report=next(x for x in raw['visits'] if x['window']==t and x['view']==a)
            sample=inputs[a,t]
            count=Counter()
            cost=0
            for i,s in enumerate(w['rows']):
                r=s[arm];histories[i].append(r)
                path=paths[a,t,i]
                assert path['source']==r['source'] and path['head']==r['next']['head']
                assert path['operations']=='>'.join(r['steps'])
                assert path['tool']==r['action'] and path['terminal']==r['terminal']
                assert int(path['delivered'])==r['changed'] and int(path['returned'])==r['returned']
                assert int(path['checks'])==r['diagnosticCount']
                assert int(path['calls'])==len(r['steps'])
                cases=[f'v{t}-{i}-{arm}-{j}' for j in range(len(r['steps']))]
                assert not used.intersection(cases)
                used.update(cases)
                credit=sum(money(records[k]) for k in cases)
                assert math.isclose(float(path['cost_CNY']),credit,rel_tol=1e-11)
                cost+=credit
                count.update(dict(selected=r['selected'] is not None,pending=bool(r['unfinished']),
                    returned=r['returned'],duplicate=r['duplicate'],invalid=r['formatIssue'],
                    delivered=r['changed'],tests=r['diagnosticCount'],calls=len(r['steps']),reasoning=r['reasoning'],
                    blocked=r['attempt'] in ('offline','preview'),commit=r['attempt'] is not None,
                    parked=r['terminal']=='parked',withdrew=r['terminal']=='withdrawn',notes=r['terminal']=='sketch',
                    exits=r['terminal']=='leave',fulfilledByOther=len(r['unfinished'])<len(r['pending']),
                    choseAlreadyFulfilled=r['reselectedAfterOutside']))
            for k,v in count.items():
                assert report[k]==int(sample[k])==v,(a,t,k)
            assert math.isclose(report['CNY'],cost) and math.isclose(float(sample['CNY']),cost)
        batch[a]=histories
        for i,h in enumerate(histories):
            r=totals[a,i]
            assert int(r['publish'])==sum(x['changed'] for x in h)
            assert int(r['returned'])==sum(x['returned'] for x in h)
            assert int(r['calls'])==sum(len(x['steps']) for x in h)
            if through==6:assert int(r['lateBoth'])==all(x['changed'] for x in h[-2:])
            else:assert not r['lateBoth']
    assert used==records.keys()
    assert set(raw['tests'])=={'MH','CH','CM'}
    for label,t in raw['tests'].items():
        a,b=label
        assert t['order']==[b,a] and t['n']==300
        def score(arm,field):
            return [sum(r[field] for r in h) for h in batch[arm]]
        increases=[]
        for k,field in [('deliveries','changed'),('duplicates','duplicate'),('returns','returned'),
                        ('checks','diagnosticCount'),('formatIssues','formatIssue'),('reasoning','reasoning')]:
            values=[x-y for x,y in zip(score(a,field),score(b,field))]
            s=t['measures'][k]
            assert s['totals']==[sum(score(b,field)),sum(score(a,field))]
            assert abs(mean(values)-s['delta'])<0.0000051
            assert s['more']==sum(x>0 for x in values)
            assert s['less']==sum(x<0 for x in values)
            if k=='deliveries':
                increases=values
                exact=resample(values)
                cluster=resample(values,[values[i::20] for i in range(20)])
                assert all(abs(x-y)<0.0000051 for x,y in zip(exact,s['ci95']))
                assert all(abs(x-y)<1e-11 for x,y in zip(cluster,s['themes']['ci95']))
        if through==6:
            assert t['lateBoth']['totals']==[sum(all(x['changed'] for x in h[-2:]) for h in batch[p]) for p in (b,a)]
            assert t['lateAny']['totals']==[sum(any(x['changed'] for x in h[-2:]) for h in batch[p]) for p in (b,a)]
            if b=='H':
                assert t['pass']==(mean(increases)>=.10 and exact[0]>0 and sum(score(a,'duplicate'))<=sum(score(b,'duplicate')))
        else:assert t['pass'] is None
    print('Verified',through,'windows,',len(rows),'visits,',len(records),'calls, costs, account and cluster intervals.')
if __name__=='__main__':check()
