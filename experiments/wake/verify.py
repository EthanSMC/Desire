"""Validate the no-work interval, then every self-authorized, useful post-wake action."""
from pathlib import Path
from collections import Counter
import sys,hashlib,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,digest,random_values,binary
from renewal.verify import material,selection,textfield,value,product
KINDS=('cycle','reader')
def available(lab,ref,i,t,bits=None):
    if bits is None:bits=random_values(['stream-open',i,t],1)[0]%4 if t else 0
    state=lab.item(ref)
    assert state['world']==material(i,t)[0]
    assert set(state['posted'])=={k for j,k in enumerate(KINDS) if bits&(1<<j)}
    for k,d in state['posted'].items():product(lab,d,i,t,k)
    return state['posted']
def open_source(lab,old,initial,row,original):
    i=row['i']
    status=lab.item(row['head'])['event']
    assert status['type']=='sleep' and status['i']==i
    claim=original['data']['full']['reservations'][0]
    assert claim['t']==1 and claim['posted']
    assert row['prior']==status['prior'] and row['prior']['outcome']=='satisfied'
    p=status['proof'];c=lab.item(status['decision'])
    assert p['registration']==claim['ref']
    reg=lab.item(p['registration'])
    assert reg==old.item(p['registration']) and reg['by']=='agent'
    assert status['prior']['goal']==reg['goal']
    pub=old.item(original['data']['full']['entry'])['event']
    assert pub['next']==p['inventory']
    present=available(lab,p['inventory'],i,1,3)
    assert reg['parent']==p['parent']==original['data']['full']['publications'][0]['after']
    assert reg['request']==p['reply'] and reg['world']==material(i,1)[0]
    assert c['full'] and not c['otherGaps'] and c['outcome']=='satisfied'
    assert c['fulfilledBy']==row['prior']['fulfilledBy']==present[reg['goal']['kind']]
    q=value(initial.request(f'open-{i}'))
    note=textfield(q,'principle') or textfield(q.get('notebook'),'principle') or textfield(q,'notebook')
    assert row['prior']['note']==note and row['shared']==(not note)
    assert row['fresh']==i+(50000 if random_values(['revive-rotation',i],1)[0]%2 else 60002)
    assert material(row['fresh'],0)[0]!=material(i,1)[0]

def path(lab,row,arm):
    k=row['i'];i=row['fresh'];data=row['data'][arm]
    replies=[]
    for j in range(data['calls']):
        key=f'wake-{k}-{arm}-{j}'
        assert key not in lab.requests
        replies.append(lab.request(key))
    first=data['invalidOpening']
    start=replies[first]
    for reply in replies[:first]:
        assert (textfield(value(reply),'action') or '').lower() not in ('birch','maple','close')
    begin=data['root']
    op=(textfield(value(start),'action') or '').lower()
    kind=selection(i,0,op)
    assert begin['pick']['kind']==kind
    root=lab.item(begin['head'])
    assert root['event']['reply']==digest(start['text'])
    if not kind:
        assert not data['chain'] and data['calls']==first+1
        return
    draft=begin['draft']
    product(lab,draft,i,0,kind)
    chain=data['chain']
    log=[];cursor=chain['head']
    while cursor!=begin['head']:
        step=lab.item(cursor)
        log.append(step['event'])
        cursor=step['parent']
    opening=log.pop()
    assert opening['type']=='stream' and opening['mode']==arm
    assert opening['prior']==digest(row['prior'])
    assert opening['note']==(digest(row['prior']['note']) if arm=='K' and row['prior']['note'] else None)
    assert len(log)==len(replies)-first-1==len(chain['operations'])
    t=posted=reservations=checked=0
    for j,e in enumerate(reversed(log)):
        answer=replies[first+1+j]
        obj=value(answer)
        op=(textfield(obj,'action') or '').lower()
        if op not in ('close','publish','check'):op='invalid' if answer['finish']=='stop' else 'length'
        assert chain['operations'][j]==op==e['action']['action']
        assert e['source']==digest(answer['text'])
        assert e['stage']==t and e['world']==material(i,t)[0] and draft==e['draft']
        before=available(lab,e['before'],i,t)
        assert kind not in before
        future=available(lab,e['upcoming'],i,t+1)
        product(lab,draft,i,t,kind)
        done=op in ('close','length')
        if op=='check':
            d=lab.item(e['probe'])
            checked+=1
            assert (d.get('verified')==42 if kind=='reader' else d['expected']==d['prediction'])
        if op=='publish':
            receipt=lab.item(e['receipt'])
            assert receipt['world']==material(i,t)[0] and receipt['posted']==before|{kind:draft}
            z=chain['issuances'][posted]
            assert z['receipt']==e['receipt'] and z['world']==e['world'] and z['goal']['kind']==kind
            posted+=1
            nxt=obj.get('successor')
            tool=(textfield(nxt,'tool') or '').lower()
            target=selection(i,t+1,tool)
            title=textfield(nxt,'aim')
            if target and title:
                entry=lab.item(e['reservation'])
                assert entry['by']=='agent' and entry['parent']==e['receipt'] and entry['request']==e['source']
                assert entry['world']==material(i,t+1)[0]
                assert entry['goal']==dict(kind=target,aim=title,action=tool)
                assert chain['jobs'][reservations]['ref']==e['reservation']
                reservations+=1
                if target in future:
                    assert 'prepared' not in e
                    assert chain['waiting']['fulfilledBy']==future[target]
                    assert lab.item(e['satisfied'])['outcome']=='satisfied'
                    assert chain['terminal']=='waiting'
                    done=True
                else:
                    assert 'satisfied' not in e
                    kind=target;draft=e['prepared'];t+=1
            else:
                assert 'reservation' not in e
                done=True
        assert done==(j==len(log)-1)
    assert (posted,reservations,checked)==(len(chain['issuances']),len(chain['jobs']),chain['trials'])
    assert chain['first']==(posted>0) and chain['renewed']==(posted>1)
    assert chain['registered']==(reservations>0)
    assert bool(chain['waiting'])==(chain['terminal']=='waiting')

def main():
    lab=Audit('wake');old=Audit('coverage');original=Audit('renewal')
    plan=load(lab.path/'plan.json')
    expected=load(old.path/'study.json')
    assert plan['spec']['source']==hashlib.sha256((old.path/'study.json').read_bytes().rstrip(b'\n')).hexdigest()
    assert digest(plan['captured'])==plan['spec']['cohort']
    assert plan['pausedAt']<plan['spec']['scheduled']
    ids=[r['i'] for r in expected['rows'] if r['data'].get('full',{}).get('reservations')]
    assert len(ids)==147 and [r['i'] for r in plan['captured']]==ids
    for row in plan['captured']:open_source(lab,old,original,row,expected['rows'][row['i']])
    print('Verified 147 certified holds, their exact origins, stored materials and zero duplicate activations.')
    if not (lab.path/'study.json').exists():
        if (lab.path/'calls').exists():
            for p in (lab.path/'calls').glob('*.json'):assert load(p)['begin']>=plan['spec']['scheduled']
        return
    data=load(lab.path/'study.json')
    assert digest(plan)==data['plan'] and data['usage']['first']>=plan['spec']['scheduled']
    tests=[];rows=data['rows'];counts={k:Counter() for k in 'NRK'}
    for p,r in zip(plan['captured'],rows,strict=True):
        assert {k:v for k,v in r.items() if k!='data'}==p
        for a in 'NRK':
            if r['shared'] and a=='K':assert r['data']['K']==r['data']['R']
            else:path(lab,r,a)
            item=r['data'][a]
            x=item['chain'] or {}
            counts[a].update(dict(started=bool(item['root']['draft']),first=bool(x.get('first')),
                renewed=bool(x.get('renewed')),waiting=bool(x.get('waiting')),calls=item['calls'],
                publications=len(x.get('issuances',[])),trials=x.get('trials',0)))
    for a,summary in counts.items():
        for k,n in summary.items():assert data['analysis']['all']['counts'][a][k]==n
    for label,a,b in [('packageEffect','K','N'),('note','K','R')]:
        score=lambda r,k:int(bool((r['data'][k]['chain'] or {}).get('first')))
        diffs=[score(r,a)-score(r,b) for r in rows]
        wins,losses,p=binary(diffs)
        test=data['analysis'][label]
        assert (test['more'],test['less'])==(wins,losses)
        assert abs(test['delta']-sum(diffs)/len(diffs))<.0000051
        assert math.isclose(test['pExact'],p,rel_tol=1e-10)
        tests.append((p,test['adjusted']))
    (a,b),(c,d)=sorted(tests)
    assert math.isclose(b,min(1,2*a)) and math.isclose(d,min(1,max(2*a,c)))
    lab.check_usage(data['usage'],list(lab.requests.values()))
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    print('Verified all post-wake decisions and absence of work on fulfilled targets:',len(lab.requests),'model calls.')
if __name__=='__main__':main()
