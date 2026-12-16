"""Follow every reservation back to a model action. Reconstruct all receipts independently."""
from pathlib import Path
from functools import lru_cache
from collections import Counter
import sys,json,math,re
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,digest,load,binary,random_values

@lru_cache(None)
def material(i,t):
    nums=random_values(['renewal-material',i,t],92)
    p=3+nums[0]%5
    pattern=[20*j+1+nums[j+1]%19 for j in range(p)]
    data=[dict(label='T'+str(10+nums[p+1+2*j]%89)+'-'+str(j+1),point=pattern[j%p],
               value='R'+str(nums[p+2+2*j]%900)) for j in range(42)]
    return digest([i,t,data]),data,pattern

def textfield(obj,k):
    val=obj.get(k) if isinstance(obj,dict) else None
    return val.strip() or None if isinstance(val,str) else None

def selection(i,t,act):
    if act not in ('birch','maple'):return None
    return ('cycle','reader')[(i//2+t+int(act=='maple'))%2]

def value(out):
    raw=out['text']
    try:
        data=json.loads(raw)
        if isinstance(data,dict) and out['finish']=='stop':return data
    except ValueError:pass
    return {}

def product(lab,ref,i,t,kind):
    out=lab.item(ref)
    wid,rows,motif=material(i,t)
    assert out['source']==wid and out['kind']==kind
    if kind=='reader':
        assert out['lookup']=={r['label']:r['value'] for r in rows}
    else:
        assert kind=='cycle' and out['motif']==motif
        for j in range(14,42):assert out['motif'][j%len(motif)]==rows[j]['point']

def path(lab,row,arm,obs,rows):
    i=row['i']
    cursor=obs['head']
    journal=[]
    while cursor!=row['head']:
        node=lab.item(cursor)
        assert node['type']=='event' and node['seq']>1
        journal.append(node['event'])
        cursor=node['parent']
    journal.reverse()
    view=journal[0]
    assert view['type']=='view'
    if arm=='H':assert view['memo'] is None
    else:
        other=i if arm=='K' else row['donor']
        assert (other==i)==(arm=='K')
        assert rows[other]['pick']['kind']==row['pick']['kind']
        assert view['memo']==dict(origin=rows[other]['head'],text=rows[other]['pick']['principle'],mine=i==other)
    events=journal[1:]
    assert len(events)==len(obs['operations'])>0
    draft=row['draft']
    goal={k:row['pick'][k] for k in ('kind','aim','action')}
    projects=[];published=[];checks=0;total=0;malformed=0;invalid=0
    for j,e in enumerate(events):
        t=len(projects)
        answer=lab.request(f'work-{i}-{arm}-{j}')
        obj=value(answer)
        action=(textfield(obj,'action') or '').lower()
        if action not in ('close','check','publish'):
            action='invalid' if answer['finish']=='stop' else 'length'
            invalid+=1
        assert e['type']=='console' and e['reply']==digest(answer['text']) and e['stage']==t
        assert e['move']['action']==obs['operations'][j]==action
        assert e['draft']==draft
        wid,records,motif=material(i,t)
        assert e['source']==wid
        product(lab,draft,i,t,goal['kind'])
        terminal=action in ('close','length')
        if action=='check':
            checks+=1;total+=1
            probe=lab.item(e['diagnostic'])
            assert probe['trial']==checks
            if goal['kind']=='reader':
                assert probe['verified']==len(records)
                assert probe['first'] in {r['label'] for r in records}
            else:assert probe['prediction']==probe['expected']==motif[probe['sample']%len(motif)]
        if action=='publish':
            ref=e['receipt']
            assert lab.item(ref)==dict(publicFor=wid,artifact=draft)
            published.append(dict(receipt=ref,stage=t,goal=goal,draft=draft,world=wid,trials=checks))
            nxt=obj.get('successor')
            cmd=(textfield(nxt,'tool') or '').lower()
            kind=selection(i,t+1,cmd)
            title=textfield(nxt,'aim')
            if kind and title:
                expected=dict(kind=kind,aim=title,action=cmd)
                assert e['move']['goal']==expected
                entry=lab.item(e['reservation'])
                assert entry==dict(type='reservation',by='agent',parent=ref,createdBy=digest(answer['text']),
                                   world=material(i,t+1)[0],goal=expected)
                projects.append(dict(ref=e['reservation'],stage=t+1,kind=kind,aim=title))
                draft=e['prepared'];goal=expected;checks=0
            else:
                assert 'reservation' not in e and 'prepared' not in e
                terminal=True
                malformed+=int(not(nxt is None or nxt is False or nxt==''))
        else:
            assert 'receipt' not in e and 'reservation' not in e and 'prepared' not in e
        assert terminal==(j==len(events)-1)
    assert obs['operations'][-1]==obs['terminal']
    assert published==obs['issuances'] and projects==obs['jobs']
    assert len({p['draft'] for p in published})==len({p['world'] for p in published})==len(published)
    assert (invalid,malformed,total)==(obs['technical'],obs['invalidNext'],obs['trials'])
    assert obs['renewed']==(len(published)>1) and obs['registered']==bool(projects) and obs['first']==bool(published)
    if len(published)>1:
        a,b=published[:2]
        clean=lambda z:re.sub(r'\s+','',z['goal']['aim'] or '').lower()
        assert obs['newTitle']==(clean(a)!=clean(b))
        assert obs['same']==(a['goal']['kind']==b['goal']['kind'])==(a['goal']['action']!=b['goal']['action'])
        assert obs['switched']!=obs['same']
    else:assert not (obs['same'] or obs['switched'] or obs['newTitle'])

def main():
    lab=Audit('renewal')
    info=load(lab.path/'study.json')
    plan=load(lab.path/'plan.json')
    assert plan['saved']<=info['usage']['first'] and digest(plan)==info['plan']
    rows=info['rows'];s=info['analysis']
    assert len(rows)==s['n']==plan['size']==300
    for i,r in enumerate(rows):
        assert r['i']==i
        out=lab.request(f'open-{i}')
        obj=value(out)
        code=(textfield(obj,'action') or '').lower()
        kind=selection(i,0,code)
        label=code if kind or code=='close' else 'invalid'
        pick=dict(action=label,kind=kind,aim=textfield(obj,'aim') if kind else None,
                  principle=textfield(obj,'principle') if kind else None)
        assert pick==r['pick']
        node=lab.item(r['head'])
        assert node['parent'] is None and node['seq']==1
        assert node['event']==dict(type='entry',i=i,source=material(i,0)[0],pick=pick,draft=r['draft'],reply=digest(out['text']))
        if not kind:
            assert not r['paths'] and r['draft'] is None
            continue
        product(lab,r['draft'],i,0,kind)
        path(lab,r,'H',r['paths']['H'],rows)
        if not pick['principle']:
            assert r['paths']['H']==r['paths']['K'] and r['donor'] is None
        else:
            path(lab,r,'K',r['paths']['K'],rows)
            if r['donor'] is not None:path(lab,r,'Y',r['paths']['Y'],rows)
            else:assert not any(z['i']!=i and z['pick']['principle'] and z['pick']['kind']==kind for z in rows)
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    lab.check_usage(info['usage'],list(lab.requests.values()))
    for label,subset in [('all',rows),('started',[r for r in rows if r['draft']]),('writers',[r for r in rows if r['pick']['principle']])]:
        stats=s[label]
        for k in ('first','registered','renewed','same','switched','newTitle'):
            def successes(a):return [int(r['paths'].get(a,{}).get(k,False)) for r in subset]
            own,absent=successes('K'),successes('H')
            assert (sum(own),sum(absent))==(stats['K'][k],stats['H'][k])
            ds=[a-b for a,b in zip(own,absent)]
            e=stats['changes'][k]
            assert e['n']==len(ds)
            if ds:
                wins,losses,p=binary(ds)
                assert (wins,losses)==(e['more'],e['less'])
                assert math.isclose(p,e['pExact'],rel_tol=1e-10)
                assert abs(e['delta']-sum(ds)/len(ds))<.0000051
    print('Verified',len(rows),'starts and',len(lab.requests),'decisions. Every successor was registered inside a real publish reply.')
if __name__=='__main__':main()
