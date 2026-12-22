"""Verify eligibility from outputs, branch coverage and actual delays; no model or network."""
from pathlib import Path
import sys,math,csv
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,digest,binary,random_values
from renewal.verify import material,product,selection,value,textfield
from wake.verify import path,available

def main():
    lab=Audit('restart')
    plan=load(lab.path/'plan.json')
    pause=load(lab.path/'paused.json')
    data=load(lab.path/'study.json')
    manifest=load(lab.path.parents[1]/'batch.json')
    assert digest(manifest)==plan['spec']['batch'] and pause['plan']==digest(plan)
    assert data['base']==digest(pause) and len(pause['records'])==300
    assert plan['locked']<manifest['start']<=pause['entry']['first']<=pause['entry']['last']<=pause['pausedAt']
    assert pause['openAt']==pause['pausedAt']+7200000
    eligible={}
    for j,x in enumerate(pause['records']):
        i=x['root']['i']
        expected=j+60000
        while random_values(['stream-open',expected,1],1)[0]%4!=3:expected+=300
        assert i==plan['spec']['ids'][j]==expected
        answers=[lab.request(f'seed-{i}-{s}') for s in range(x['calls'])]
        opening=answers[x['invalidOpening']]
        raw=value(opening)
        kind=selection(i,0,(textfield(raw,'action') or '').lower())
        assert x['root']['pick']['kind']==kind
        assert lab.item(x['root']['head'])['event']['reply']==digest(opening['text'])
        if not kind:
            assert not x['chain']
            continue
        product(lab,x['root']['draft'],i,0,kind)
        chain=x['chain']
        assert len(chain['issuances'])<=1 and len(chain['jobs'])<=1
        assert len(answers)==1+x['invalidOpening']+len(chain['operations'])
        if not chain['waiting']:
            assert not chain['jobs']
            continue
        assert chain['terminal']=='waiting' and len(chain['issuances'])==len(chain['jobs'])==1
        last=lab.item(chain['head'])['event']
        assert last['stage']==0 and 'prepared' not in last and last['source']==digest(answers[-1]['text'])
        assert value(answers[-1])['action'].strip().lower()=='publish'
        nxt=value(answers[-1])['successor']
        own=lab.item(last['reservation'])
        assert own['parent']==last['receipt'] and own['request']==last['source'] and own['by']=='agent'
        assert own['goal']['aim']==textfield(nxt,'aim') and own['world']==material(i,1)[0]
        assert selection(i,1,textfield(nxt,'tool').lower())==own['goal']['kind']
        assert available(lab,last['receipt'],i,0,1 if kind=='cycle' else 2)[kind]==x['root']['draft']
        covered=available(lab,last['upcoming'],i,1,3)
        assert covered[own['goal']['kind']]==chain['waiting']['fulfilledBy']
        assert chain['waiting']['goal']==own['goal'] and chain['waiting']['note']==x['root']['pick']['principle']
        eligible[i]=chain
    lab.check_usage(pause['entry'],list(lab.requests.values()))
    assert len(eligible)==len(pause['captured'])==len(data['rows'])
    assert set(eligible)=={r['i'] for r in data['rows']}
    assert len({r['fresh'] for r in data['rows']})==len(eligible)
    summary=[]
    for n,(a,r) in enumerate(zip(pause['captured'],data['rows'],strict=True)):
        assert {k:v for k,v in r.items() if k!='data'}==a
        i=r['i']
        assert r['fresh']==i+(5000000 if n%2==0 else 6000002)
        assert eligible[i]['head']==r['head'] and eligible[i]['waiting']==r['prior']
        assert r['shared']==(not r['prior']['note'])
        for arm in 'NRK':
            if r['shared'] and arm=='K':assert r['data']['K']==r['data']['R']
            else:path(lab,r,arm)
            x=r['data'][arm]
            trace=x['chain'] or {}
            chosen=x['root']['pick']['kind']
            summary.append([n+1,arm,int(arm=='K' and r['shared']),int(not r['shared']),
                r['prior']['goal']['kind'],chosen,int(bool(trace.get('first'))),
                len(trace.get('issuances',[])),int(bool(trace.get('waiting'))),
                trace.get('trials',0),x['calls'],int(x['interrupted'])])
    calls=[v for k,v in lab.requests.items() if k.startswith('wake-')]
    if eligible:
        lab.check_usage(data['usage'],calls)
        assert min(x['begin'] for x in calls)>=pause['openAt']
        tests=[]
        for metric,other in [('packageEffect','N'),('note','R')]:
            def score(r,a):return int(bool((r['data'][a]['chain'] or {}).get('first')))
            ds=[score(r,'K')-score(r,other) for r in data['rows']]
            a,b,p=binary(ds)
            e=data['analysis'][metric]
            assert (e['more'],e['less'])==(a,b) and math.isclose(p,e['pExact'],rel_tol=1e-10)
            assert abs(sum(ds)/len(ds)-e['delta'])<.0000051
            tests.append((p,e['adjusted']))
        (p1,a1),(p2,a2)=sorted(tests)
        assert math.isclose(a1,min(1,2*p1)) and math.isclose(a2,min(1,max(p2,2*p1)))
    else:assert not calls and data['analysis']['passed'] is None
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    with (lab.path/'anonymous.csv').open('w',encoding='utf-8-sig',newline='') as out:
        w=csv.writer(out)
        w.writerow(('pair','arm','sharedWithR','noteAvailable','priorKind','choice','first','deliveries',
                    'heldAgain','checks','callsIfAlone','interrupted'))
        w.writerows(summary)
    print('Verified 300 openings,',len(eligible),'dormant registrations and',len(calls),'new decisions.')

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions required')
    main()
