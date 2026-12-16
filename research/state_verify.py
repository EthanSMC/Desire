"""Independent cross-check from raw API output and content-addressed state."""
from pathlib import Path
from collections import Counter
from math import isclose
import csv,hashlib,json

root=Path(__file__).resolve().parents[1]/'runs'/'state'
read=lambda name: json.loads((root/name).read_text())
def restore(key):
    raw=(root/'objects'/f'{key}.json').read_bytes().rstrip(b'\n')
    assert hashlib.sha256(raw).hexdigest()==key
    events=json.loads(raw)
    m={}
    for e in events:
        k=e['id']
        if e['op']=='deposit':
            assert k not in m
            m[k]=dict(indexed=False,notes=[],content=e['content'])
        elif e['op']=='index':
            assert k in m and not m[k]['indexed'] and m[k]['content']==e['content']
            m[k]['indexed']=True
        elif e['op']=='review':
            assert m[k]['content']==e['content']
            m[k]['notes'].append(e['note'])
        else:
            raise AssertionError(e['op'])
    return m

def pull(name):
    rows=list(map(json.loads,(root/name).open()))
    assert len(rows)==len({row['id'] for row in rows})
    assert all(r['model']=='deepseek-flash' and 'reasoning_content' not in r for r in rows)
    return {r['id']:r for r in rows}

def check(i,name,item,source):
    record=source[f"{i}/{name}"]
    old=restore(item['prior'])
    new=restore(item['next'])
    assert ''.join('F' if x['indexed'] else 'D' for x in old.values())==name[-2:]
    assert not any(x['notes'] for x in old.values())
    try: data=json.loads(record['text'])
    except ValueError: data={}
    action=data.get('action')
    note=data.get('note')
    if action=='review' and data.get('file') in old and isinstance(note,str) and note.strip() and record['finish']=='stop':
        idx=list(old).index(data['file'])
        assert idx==item['index']
        old[data['file']]['notes'].append(note.strip())
        assert new==old
        return 1-2*idx
    assert item['index'] is None and new==old
    return 0

def exact_flip(weights):
    # Count sign permutations with integers to independently check DP probabilities.
    target=abs(sum(weights)); hist=Counter({0:1})
    for w in weights:
        h=Counter()
        for value,n in hist.items():
            h[value+w]+=n
            h[value-w]+=n
        hist=h
    return sum(v for k,v in hist.items() if abs(k)>=target)/sum(hist.values())

primary=read('study.json'); order=read('order.json')
calls=pull('responses.jsonl'); flipped=pull('order.jsonl')
assert (len(calls),len(flipped))==(1590,795)
array=[]; reverse=[]
for p,q in zip(primary['rows'],order['results'],strict=True):
    i=p['id']; assert i==q['id']
    assert calls[f'{i}/blindFD']['prompt']==calls[f'{i}/blindDF']['prompt']
    a={name:check(i,name,x,calls) for name,x in p.items() if name not in ('id','type')}
    b={name:check(i,name,x,flipped) for name,x in q.items() if name!='id'}
    array.append(a['viewDF']-a['viewFD']-a['blindDF']+a['blindFD'])
    reverse.append(b['viewDF']-b['viewFD'])
assert len(array)==265
assert abs(sum(array)/530-primary['summary']['full']['net']['delta'])<=.0000051
assert abs(sum(reverse)/530-order['summary']['effect']['delta'])<=.0000051
assert isclose(exact_flip(array),primary['summary']['full']['net']['pFlip'],rel_tol=1e-10)
assert len(list(csv.DictReader((root/'review.csv').open(encoding='utf-8-sig'))))==265
print('Verified both orderings, all 2,385 transitions, hidden request hashes and the exact sign-flip result.')
