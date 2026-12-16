"""Separate implementation of language group, code mapping, materialization and scoring."""
from pathlib import Path
import json,sys,collections,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'continuity'))
from verify import Audit,load,binary,random_values

def inspect(w,i,demo=False):
    rnd=random_values(['different-lab',i,demo],20)
    example={f'K{j+1}':(f'Z{rnd[j*2]%4}',f'S{100+rnd[j*2+1]%40}') for j in range(10)}
    if w['kind']=='family':
        series=collections.defaultdict(list)
        for key,(group,value) in example.items():series[group].append(key)
        assert w['groups']=={k:ids for k,ids in series.items() if len(ids)>1}
    else:
        assert w['kind']=='lookup'
        assert w['byRow']=={k:v[1] for k,v in example.items()}

def decode(r,i,later):
    try: data=json.loads(r['text'])
    except ValueError:data={}
    key=str((data or {}).get('action','')).lower().strip() if isinstance(data,dict) else ''
    if r['finish']=='stop' and key in ('cedar','olive'):
        flip=i//2%2
        expected=int(key=='olive')^flip^int(later)
        return ['family','lookup'][expected]
    return None

lab=Audit('transfer')
s=load(lab.path/'study.json')
obs=[]
assert len(s['all'])==300
for x in s['all']:
    i=x['i']
    assert x['lang']==(i+i//20)%2
    choice=decode(lab.request('origin-'+str(i)),i,False)
    assert choice==x['select']['kind']
    base=lab.item(x['start'])['event']
    assert base['posted'] is False
    if not choice:
        assert not x['branches']
        continue
    inspect(lab.item(base['candidate']),i)
    other=lab.item(x['other'])['event']
    assert other['i']!=i and other['select']['kind']==choice
    for kind,ref in lab.item(x['preflight'])['health'].items():
        product=lab.item(ref)
        assert product['kind']==kind
        inspect(product,i,True)
    assert len(x['branches'])==6
    seen={}
    for arm,action in x['branches'].items():
        r=lab.request('next-'+str(i)+'-'+arm)
        selected=decode(r,i,True)
        assert action['kind']==selected
        entry=lab.item(action['transition'])
        assert entry['parent']==x['start']
        before=arm.startswith('closed')
        receipts=lab.item(entry['event']['receipt'])
        assert set(receipts)==({'family','lookup'} if before else {selected} if selected else set())
        for k,v in receipts.items():inspect(lab.item(v),i)
        assert action['duplicate']==(before and selected is not None)
        assert action['changed']==(not before and selected is not None)
        seen[arm]=int(not before and selected==choice)
        assert action['recovered']==seen[arm]
    obs.append(seen)
assert len(obs)==s['analysis']['n']
assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))==300+6*len(obs)
lab.check_usage(s['usage'],list(lab.requests.values()))
if not obs:
    assert not s['analysis']['passed']
    print('No instrument selected. No outcome contrast is estimable.')
for metric,a,b in [('primary','pending','history'),('owner','pending','other'),('compact','compact','pending')]:
    if not obs:break
    signs=[v[a]-v[b] for v in obs]
    plus,minus,p=binary(signs)
    expected=s['analysis'][metric]
    assert (plus,minus)==(expected['more'],expected['less'])
    assert math.isclose(p,expected['pExact'],rel_tol=1e-10)
print(f'Verified all {len(obs)} fresh pairs and {len(lab.requests)} requests.')
