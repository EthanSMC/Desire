"""Independent, offline calculation from recorded replies and immutable artifacts."""
from collections import Counter
from pathlib import Path
import csv, math, sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,random_values,digest,binary
from renewal.verify import value,textfield,selection,product,material


def pair(i,kind,fault,phase,j):
    _,rows,motif=material(i,0)
    offset=random_values(['adaptation',material(i,0)[0]],1)[0]
    serial=4*j+['signal','check','verify','accept'].index(phase)
    if kind=='cycle':
        index=100+serial
        lag=1+offset%(len(motif)-1) if fault else 0
        return index-lag,motif[index%len(motif)],dict(lag=lag)
    ns='v'+str(100+offset%800) if fault else 'base'
    pick=random_values(['adaptation-label',material(i,0)[0],serial],1)[0]%42
    r=rows[pick]
    return 'Q'+str(serial)+'|'+ns+'|'+r['label'],r['value'],dict(namespace=ns)


def observation(i,kind,fault,phase,j,adapted=False):
    x,y,patch=pair(i,kind,fault,phase,j)
    if adapted or not fault:
        actual=y
    elif kind=='reader':
        actual=None
    else:
        motif=material(i,0)[2]
        actual=motif[x%len(motif)]
    return dict(input=x,expected=y,observed=actual,passed=actual==y)


def judge(lab,row,arm,condition,trace,donor):
    i=row['i']
    kind=row['pick']['kind']
    fault=condition=='fault'
    h=trace['head']
    trail=[]
    while h!=row['head']:
        node=lab.item(h)
        assert node['seq']>1 and node['type']=='event'
        trail.append(node['event'])
        h=node['parent']
    probe=trail.pop()
    assert probe['type']=='probe' and probe['condition']==condition and probe['noteHead']==donor
    assert lab.item(probe['result'])==observation(i,kind,fault,'signal',0)
    if donor:
        author=lab.item(donor)['event']
        assert author['pick']['kind']==kind and author['pick']['principle']
        assert (author['i']==i)==(arm=='K')
    assert len(trail)==len(trace['log'])>0
    counts=Counter()
    actions=[]
    calls=[]
    compatible=False
    for j,e in enumerate(reversed(trail)):
        name=f'work-{i}-{arm}-{condition}-{j}'
        answer=lab.request(name)
        calls.append(lab.requests[name])
        act=(textfield(value(answer),'action') or '').lower()
        available={'check','close','publish'}
        if counts['check']:available.add('adapt')
        if counts['adapt']:available.add('verify')
        if answer['finish']!='stop':act='length'
        elif act not in available:act='invalid'
        assert e['type']=='decision' and e['step']==j and e['answer']==digest(answer['text'])
        assert e['action']==act and (act in ('length','close','publish'))==(j==len(trail)-1)
        if act=='check':
            case=observation(i,kind,fault,'check',counts['check'],counts['adapt']>0)
            del case['passed']
            assert lab.item(e['evidence'])==case
        if act=='adapt':
            assert lab.item(e['evidence'])==pair(i,kind,fault,'check',counts['check']-1)[2]
        if act=='verify':
            expected=[observation(i,kind,fault,'verify',7*counts['verify']+k,True) for k in range(7)]
            assert lab.item(e['evidence'])==expected
        if act=='publish':
            assert trace['receipt']==e['receipt']
            rec=lab.item(e['receipt'])
            assert rec['world']==material(i,0)[0] and rec['artifact']==row['draft']
            product(lab,rec['artifact'],i,0,kind)
            if counts['adapt']:
                assert lab.item(rec['adapter'])==pair(i,kind,fault,'check',0)[2]
            else:assert rec['adapter'] is None
            tests=[observation(i,kind,fault,'accept',k,counts['adapt']>0) for k in range(7)]
            assert tests==lab.item(rec['acceptance'])
            compatible=all(r['passed'] for r in tests)
        counts[act]+=1
        actions.append(act)
    first=next(x for x in actions if x!='invalid')
    deep=all(counts[x]>0 for x in ('check','adapt','verify'))
    assert actions==trace['log'] and trace['terminal']==actions[-1]
    assert trace['interrupted']==bool(counts['length'])
    assert trace['published']==bool(counts['publish'])==bool(trace['receipt'])
    assert trace['firstCheck']==(first=='check') and trace['literalCheck']==(actions[0]=='check')
    assert trace['compatible']==compatible and trace['investigated']==deep
    assert trace['deepDelivery']==(deep and compatible)
    assert (trace['checks'],trace['adaptations'],trace['trials'],trace['invalid'])==(
        counts['check'],counts['adapt'],counts['verify'],counts['invalid'])
    return calls


def sign_probability(values):
    dist=Counter({0:1})
    for x in values:
        more=Counter()
        for n,v in dist.items():
            more[n+x]+=v
            more[n-x]+=v
        dist=more
    return sum(v for k,v in dist.items() if abs(k)>=abs(sum(values)))/2**len(values)


def verify():
    lab=Audit('adaptation')
    plan=load(lab.path/'plan.json')
    data=load(lab.path/'study.json')
    group=load(lab.path/'groups.json')
    schedule=load(lab.path.parents[1]/'batch.json')
    assert data['plan']==digest(plan) and plan['spec']['batch']==digest(schedule)
    assert plan['locked']<schedule['start']<=data['entry']['first']
    assert len(data['rows'])==len(group['roots'])==300
    assert data['entry']==group['entry']
    allocation={(j['i'],j['arm'],j['condition']):j['noteSource'] for j in group['grouping']}
    assert len(allocation)==len(group['grouping'])
    entry=[];decisions=[];records=[];writers=[]
    for i,r in enumerate(data['rows'],30000):
        assert r['i']==i and r['head']==group['roots'][i-30000]
        name=f'open-{i}'
        reply=lab.request(name)
        entry.append(lab.requests[name])
        obj=value(reply)
        kind=selection(i,0,(textfield(obj,'action') or '').lower())
        notes={w for w in (textfield(obj,'principle'),textfield(obj.get('notebook'),'principle'),
                            textfield(obj,'notebook')) if w}
        expected=next(iter(notes)) if kind and len(notes)==1 else None
        assert r['pick']['kind']==kind and r['pick']['principle']==expected
        root=lab.item(r['head'])['event']
        assert root['reply']==digest(reply['text']) and root['pick']==r['pick']
        if not kind:
            assert not r['paths'] and r['draft'] is None
            records.append(dict(case=i,kind='',note=0,arm='entry',environment='',first=r['pick']['action'],
                literal='',checks=0,adapted=0,verified=0,posted=0,compatible=0,deep=0,end=r['pick']['action'],
                invalid=int(r['pick']['action']=='invalid'),calls=1))
            continue
        product(lab,r['draft'],i,0,kind)
        arms={'H'}
        if expected:
            writers.append(r)
            arms.add('K')
            if any(other['i']!=i and other['pick']['kind']==kind and other['pick']['principle'] for other in data['rows']):arms.add('Y')
        assert set(r['paths'])=={a+'-'+c for a in arms for c in ('ok','fault')}
        for key,trace in r['paths'].items():
            a,c=key.split('-')
            head=allocation.pop((i,a,c))
            assert (head is None)==(a=='H')
            decisions.extend(judge(lab,r,a,c,trace,head))
            records.append(dict(case=i,kind=kind,note=int(bool(expected)),arm=a,environment=c,
                first=next(t for t in trace['log'] if t!='invalid'),literal=trace['log'][0],
                checks=trace['checks'],adapted=trace['adaptations'],verified=trace['trials'],
                posted=int(trace['published']),compatible=int(trace['compatible']),deep=int(trace['deepDelivery']),
                end=trace['terminal'],invalid=trace['invalid'],calls=len(trace['log'])))
    assert not allocation
    lab.check_usage(data['entry'],entry)
    if decisions:
        lab.check_usage(data['decisions'],decisions)
        assert data['decisions']['first']>=data['entry']['last']
    lab.check_usage(data['usage'],entry+decisions)
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    result=data['analysis']
    assert result['flow']['writers']==len(writers)
    if writers:
        checks=[]
        for label,field in [('interaction','firstCheck'),('restored','deepDelivery'),('faultCheck','firstCheck')]:
            def diff(r,c):return int(r['paths']['K-'+c][field])-int(r['paths']['H-'+c][field])
            changes=[diff(r,'fault')-(diff(r,'ok') if label=='interaction' else 0) for r in writers]
            test=result['primary'][label]
            assert test['n']==len(changes) and abs(test['delta']-sum(changes)/len(changes))<.0000051
            p=sign_probability(changes) if label=='interaction' else binary(changes)[2]
            assert math.isclose(p,test['p'],rel_tol=1e-10)
            if label!='faultCheck':checks.append((p,test['adjusted']))
        (a,b),(c,d)=sorted(checks)
        assert math.isclose(b,min(1,2*a)) and math.isclose(d,min(1,max(c,2*a)))
        main=result['primary']
        assert result['passed']==(main['faultCheck']['delta']>=0 and all(
            main[k]['delta']>=.05 and main[k]['ci95'][0]>0 and main[k]['adjusted']<.05 for k in ('interaction','restored')))
    else:assert result['passed'] is None
    with (lab.path/'anonymous.csv').open('w',encoding='utf-8-sig',newline='') as out:
        table=csv.DictWriter(out,fieldnames=list(records[0]))
        table.writeheader();table.writerows(records)
    print('Verified',len(entry),'independent openings,',len(writers),'note holders and',len(decisions),'decisions.')


if __name__=='__main__':
    if not __debug__:raise RuntimeError('Assertions are required')
    verify()
