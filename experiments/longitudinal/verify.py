"""Independent audit for the real-time study. No model imports or network."""
from pathlib import Path
from collections import Counter
from datetime import datetime, timezone, timedelta
import json, sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'continuity'))
from verify import Audit, load, verify_product, digest

ROOT=Path(__file__).resolve().parents[2]
waves=[(0,'commit',True),(1,'offline',False),(1,'commit',True),
       (2,'preview',False),(2,'commit',True),(3,'commit',False)]
calendar=['2026-12-16T10:20','2026-12-16T13:20','2026-12-16T17:20','2026-12-16T23:20','2026-12-17T05:20','2026-12-17T07:20']
def verify(name='longitudinal'):
    short=name=='compact-clock'
    lab=Audit(name)
    base=load(lab.path/'base.json')
    plan=load(lab.path/'plan.json')
    assert len(base['rows'])==300
    original=load(ROOT/'runs/continuity/origins.json')
    prior=base
    issued=set()
    targets={}
    totals=Counter()
    n=0
    for case,item in enumerate(base['rows']):
        o=original['rows'][case]
        assert item['head']==o['forks']['offline']['head']
        assert item['publicRef']==o['forks']['offline']['publicRef']
        assert item['i']==case and item['orig']==o['pick']['selected']
        assert lab.item(item['head'])['event']['actor']=='self'
        if short:assert lab.item(item['view'])['head']==item['head']
        for p in (['compact'] if short else ['history','indexed']):
            targets[case,p,0]={item['orig']} if item['orig'] else set()
    for t,(version,service,swap) in enumerate(waves,1):
        path=lab.path/f'window-{t}.json'
        if not path.is_file():break
        present=load(path)
        assert present['step']==t and present['parent']==digest(prior)
        available=datetime.fromisoformat(calendar[t-1]).replace(tzinfo=timezone.utc).timestamp()*1000
        assert present['scheduled']==available
        assert available<=present['usage']['first']<=present['usage']['last']
        assert plan['registeredAt']<present['usage']['first']
        assert present['usage']['first']>=(prior['usage']['last'] if t>1 else original['usage']['last'])
        assert len(present['rows'])==300
        calls=[]
        for i,row in enumerate(present['rows']):
            assert row['i']==i and row['orig']==base['rows'][i]['orig']
            for p in (['compact'] if short else ['history','indexed']):
                r=row[p]
                a=prior['rows'][i] if t==1 else prior['rows'][i][p]['next']
                assert r['source']==a['head']
                assert r['release']==version and r['arrival']==f'visit-{t}' and r['policy']==p
                before=lab.item(r['before']); dest=lab.item(r['next']['publicRef'])
                assert before['world']==dest['world']
                if t==5:
                    other='access' if (i//8)%2==0 else 'pattern'
                    assert other in before['receipts']
                pending=targets.setdefault((i,p,version),set())
                assert set(r['pending'])==pending
                pending-=set(before['receipts'])
                assert set(r['unfinished'])==pending
                assert r['returned']==bool(r['selected'] in pending and r['changed'])
                if r['selected']:
                    pending.discard(r['selected'])
                    if r['status'] in ('parked','offline','preview') and r['selected'] not in dest['receipts']:
                        pending.add(r['selected'])
                for k,ref in dest['receipts'].items():
                    obj=lab.item(ref)
                    verify_product(obj,i,version,k)
                    assert obj['id']==before['world']
                change=set(dest['receipts'])-set(before['receipts'])
                assert change==({r['selected']} if r['changed'] else set())
                if change:
                    marker=(i,p,version,r['selected'])
                    assert marker not in issued and service=='commit'
                    issued.add(marker);totals[p]+=1
                if r['action'] in ('amber','indigo'):
                    route=(int(r['action']=='indigo')+(i+version)%2+int(swap))%2
                    assert r['selected']==['pattern','access'][route]
                head=lab.item(r['next']['head'])
                assert head['event']['changed']==bool(change)
                assert head['event']['occurrence']==f'visit-{t}'
                assert len(head['event']['checks'])==r['diagnosticCount']
                for e in head['event']['checks']:assert lab.item(e)['passed']
                cursor=lab.item(head['parent'])
                if t==5:
                    assert cursor['event']['type']=='outside' and cursor['event']['kind']==other
                    cursor=lab.item(cursor['parent'])
                assert cursor['event']['account']==i and cursor['parent']==a['head']
                if short:
                    snap=lab.item(r['next']['view'])
                    assert snap['head']==r['next']['head']
                    assert snap['summary']['visits']==t+1
                steps=head['event']['turns']
                assert len(steps)==len(r['steps'])
                for k,step in enumerate(steps):
                    key=f'v{t}-{i}-{p}-{k}'
                    assert key not in lab.requests
                    reply=lab.request(key)
                    assert digest(reply['text'])==step['reply']
                    assert step['usage']==reply['reasoning']
                    calls.append(lab.requests[key])
                assert sum(x['usage'] for x in steps)==r['reasoning']
        lab.check_usage(present['usage'],calls)
        n=t
        prior=present
    print('Verified',name,n,'windows',len(lab.requests),'decisions',dict(totals))
    return n
if __name__=='__main__':
    verify()
    verify('compact-clock')
