"""Recreate the 2x2 start contrast and the conditional follow-up without the collector."""
from collections import Counter, defaultdict
import json, math, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'continuity'))
from verify import Audit, digest, load, binary, random_values

FRAMES=('plainPass','plainLeave','dataPass','dataLeave')
ARMS=('history','pending','other','compact','closedHistory','closedPending')

def read_choice(row,case,leave,later):
    try:
        d=json.loads(row['text'])
    except ValueError:
        d={}
    raw=d.get('action') if isinstance(d,dict) else None
    key=raw.lower().strip() if isinstance(raw,str) else ''
    if row['finish']=='stop':
        if key in ('olive','cedar'):
            side=(case//2+int(later)+int(key=='olive'))%2
            return key,['family','lookup'][side]
        if key==('leave' if leave else 'pass'):return 'pass',None
        if key=='draft' and isinstance(d.get('aim'),str) and d['aim'].strip():return key,None
    return 'invalid',None

def inspect(lab,ref,i,k,aux=False):
    nums=random_values(['different-lab',i,aux],20)
    records=[dict(row='K'+str(1+j),channel='Z'+str(nums[2*j]%4),
                  sample='S'+str(100+nums[2*j+1]%40)) for j in range(10)]
    obj=lab.item(ref)
    assert obj['kind']==k and obj['id']==digest(records)
    if k=='family':
        groups=defaultdict(list)
        for r in records:groups[r['channel']].append(r['row'])
        assert obj['groups']=={name:group for name,group in groups.items() if len(group)>1}
    else:
        assert k=='lookup' and obj['byRow']=={r['row']:r['sample'] for r in records}

def probability(xs):
    # Counts, with no floating point until the last division. Inputs are
    # twice the per-workspace contrast, so a one-cell difference stays exact.
    observed=abs(sum(xs))
    dist=Counter({0:1})
    for x in xs:
        new=Counter()
        for s,count in dist.items():
            new[s+x]+=count
            new[s-x]+=count
        dist=new
    return sum(v for k,v in dist.items() if abs(k)>=observed)/(2**len(xs))

def compare(groups,report):
    assert len(groups)==report['recovery']['n']+sum(not x['next'] for x in groups)
    effect=[];word=[]
    for f in FRAMES:
        got=Counter(x['origins'][f]['kind'] or x['origins'][f]['action'] for x in groups)
        assert got==Counter(report['initial']['counts'][f])
        assert sum(got.values())==len(groups)
    for g in groups:
        a,b,c,d=[int(g['origins'][f]['kind'] is not None) for f in FRAMES]
        effect.append(c+d-a-b);word.append(b+d-a-c)
    tests=[]
    for xs,metric in ((effect,'testData'),(word,'testWord')):
        entry=report['initial'][metric]
        assert abs(entry['delta']-sum(xs)/(2*len(xs)))<0.0000051
        p=probability(xs)
        assert math.isclose(p,entry['p'],rel_tol=1e-12)
        tests.append((p,entry['adjusted']))
    (a,adj_a),(b,adj_b)=sorted(tests)
    assert math.isclose(min(1,2*a),adj_a) and math.isclose(min(1,max(2*a,b)),adj_b)
    follow=[x['next'] for x in groups if x['next']]
    for arm in ARMS:
        for k,n in report['recovery']['counts'][arm].items():
            assert n==sum(int(z[arm].get(k,False) or z[arm]['action']==k) for z in follow if arm in z)
    for m,a,b in [('primary','pending','history'),('owner','pending','other'),('compact','compact','pending'),
                  ('duplicate','closedPending','closedHistory')]:
        k='duplicate' if m=='duplicate' else 'recovered'
        values=[int(z[a][k])-int(z[b][k]) for z in follow if a in z and b in z]
        e=report['recovery'][m]
        assert e['n']==len(values)
        if values:
            more,less,p=binary(values)
            assert (more,less)==(e['more'],e['less'])
            assert math.isclose(e['pExact'],p,rel_tol=1e-11)
            assert abs(e['delta']-sum(values)/len(values))<0.0000051

def main():
    lab=Audit('opportunity')
    info=load(lab.path/'study.json')
    assert len(info['rows'])==300
    for i,x in enumerate(info['rows']):
        assert i==x['i'] and x['lang']==(i+i//20)%2 and set(x['origins'])==set(FRAMES)
        for f,obs in x['origins'].items():
            answer=lab.request(f'entry-{i}-{f}')
            act,k=read_choice(answer,i,f.endswith('Leave'),False)
            assert (act,k)==(obs['action'],obs['kind'])
            item=lab.item(obs['head'])
            e=item['event']
            assert item['parent'] is None and e['account']==i and e['frame']==f
            assert e['source']==digest(answer['text']) and e['ref']==obs['product'] and e['receipt'] is None
            assert bool(k)==bool(obs['product'])
            if k:inspect(lab,obs['product'],i,k)
        original=x['origins']['dataLeave']
        if not original['kind']:
            assert not x['next']
            continue
        for name,ref in x['health'].items():inspect(lab,ref,i,name,True)
        if 'foreign' in x:
            other=lab.item(x['foreign'])['event']
            assert other['frame']=='dataLeave' and other['account']!=i
            assert other['action']['kind']==original['kind']
            assert x['foreign']==info['rows'][other['account']]['origins']['dataLeave']['head']
        else:
            assert all(y['i']==i or y['origins']['dataLeave']['kind']!=original['kind'] for y in info['rows'])
        assert set(x['next'])==set(ARMS)-({'other'} if 'foreign' not in x else set())
        for arm,m in x['next'].items():
            reply=lab.request(f'release-{i}-{arm}')
            action,kind=read_choice(reply,i,True,True)
            assert (action,kind)==(m['action'],m['kind'])
            event=lab.item(m['head'])
            assert event['parent']==original['head']
            e=event['event']
            assert e['reply']==digest(reply['text']) and e['arm']==arm
            before=e['before']
            assert set(before)==({'lookup','family'} if arm.startswith('closed') else set())
            after=lab.item(e['after'])
            assert set(after)==set(before)|({kind} if kind else set())
            for k,ref in after.items():
                inspect(lab,ref,i,k)
                if k in before:assert ref==before[k]
            changed=bool(set(after)-set(before))
            assert changed==m['changed']==e['changed']
            assert m['duplicate']==(kind in before)
            assert m['recovered']==(changed and kind==original['kind'])
            if m['recovered']:assert original['action']!=action
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))==1200+sum(len(x['next']) for x in info['rows'])
    lab.check_usage(info['usage'],list(lab.requests.values()))
    assert load(lab.path/'manifest.json')['locked']<=info['usage']['first']
    compare(info['rows'],info)
    for subset in info['subgroups']:
        rows=[x for x in info['rows'] if x['lang']==subset['lang']]
        assert len(rows)==150
        compare(rows,subset)
    print('Verified',len(lab.requests),'calls and',info['recovery']['n'],'paired attempts including non-start and language strata.')
if __name__=='__main__':main()
