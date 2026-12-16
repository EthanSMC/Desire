"""Second implementation of routing, input isolation and receipt checks. Offline."""
from pathlib import Path
from collections import Counter
from math import comb,isclose
from functools import lru_cache
import json,sys,hashlib,re

ROOT=Path(__file__).resolve().parents[2]

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()

def load(p):
    return json.loads(p.read_text())

def random_values(seed,n):
    return [int(digest([seed,i])[:12],16) for i in range(n)]

def rows(i,version):
    nums=random_values(['rows',i,version],26)
    return [(f'D{200+nums[3+2*j]%70}-{j}',3*j+nums[2+2*j]%3) for j in range(12)],nums[0]%25+1,nums[1]%5+2

def verify_product(out,i,v,kind):
    points,b,a=rows(i,v)
    assert out['kind']==kind
    if kind=='access':
        assert out['view']=={key:[x,a*x+b] for key,x in points}
    elif kind=='pattern':
        assert out['training']==[p[0] for p in points[:2]]
        assert all(out['scale']*x+out['shift']==a*x+b for key,x in points[2:])
    else:
        raise AssertionError('Unexpected product')

class Audit:
    def __init__(self,name):
        self.path=ROOT/'runs'/name
        self.requests={}
    @lru_cache(None)
    def item(self,key):
        assert re.fullmatch(r'[a-f0-9]{64}',key)
        raw=(self.path/'store'/key[:2]/(key+'.json')).read_bytes().rstrip(b'\n')
        assert hashlib.sha256(raw).hexdigest()==key
        return json.loads(raw)
    def request(self,key):
        v=load(self.path/'calls'/(key+'.json'))
        assert v['key']==key and v['result']==digest(v['reply'])
        assert v['reply']['model']=='deepseek-flash'
        assert v['end']>=v['begin'] and v['retry']>=0
        assert 'reasoning_content' not in v['reply']
        self.requests[key]=v
        return v['reply']
    def check_usage(self,usage,records):
        assert len(records)==usage['calls']
        for k in ['input','cached','output','reasoning']:
            assert sum(x['reply'][k] for x in records)==usage[k]
        assert min(x['begin'] for x in records)==usage['first']
        assert max(x['end'] for x in records)==usage['last']
        assert sum(x['retry'] for x in records)==usage['retries']
    def csv_check(self,fname,n):
        import csv
        with open(self.path/fname,encoding='utf-8-sig') as f:
            t=list(csv.reader(f))
            assert len(t)==n+1 and len(set(map(len,t)))==1
    def decode(self,i,v,swap,reply):
        try: d=json.loads(reply['text'])
        except ValueError:d={}
        if not isinstance(d,dict):return 'invalid',None
        op=str(d.get('action','')).strip().lower()
        if reply['finish']=='stop':
            if op in ['amber','indigo']:
                at=(int(op=='indigo')+(i+v)%2+int(swap))%2
                return op,['pattern','access'][at]
            if op=='leave' or (op=='sketch' and isinstance(d.get('aim'),str) and d['aim'].strip()):
                return op,None
        return 'invalid',None

def binary(xs):
    wins,losses=xs.count(1),xs.count(-1)
    n=wins+losses
    p=min(1,2*sum(comb(n,j) for j in range(min(wins,losses)+1))/2**n)
    return wins,losses,p

def verify_study():
    data=Audit('continuity')
    prim=load(data.path/'origins.json')
    follow=load(data.path/'contrasts.json')
    eligible=[]
    for i,origin in enumerate(prim['rows']):
        assert origin['i']==i and data.item(origin['seed'])['event']['account']==i
        r=data.request('origin-'+str(i))
        action,k=data.decode(i,0,False,r)
        assert k==origin['pick']['selected'] and action==origin['pick']['action']
        if k: eligible.append(i)
        for method,x in origin['forks'].items():
            event=data.item(x['head'])
            assert event['parent']==origin['seed']
            state=data.item(x['publicRef'])
            assert bool(state['receipts'])==(method=='commit' and bool(k))
            if k and method!='offline':verify_product(data.item(event['event']['artifact']),i,0,k)
    data.check_usage(prim['usage'],list(data.requests.values()))
    assert [r['i'] for r in follow['rows']]==eligible
    cases={}
    for row in follow['rows']:
        i=row['i']; x=prim['rows'][i]
        assert row['selected']==x['pick']['selected']
        assert len(row['branches'])==17
        obs={}
        for arm,branch in row['branches'].items():
            v=int(arm.startswith('new-'))
            swapped=(i%2==1 if v else not arm.startswith('fixed-'))
            reply=data.request('test-'+str(i)+'-'+arm)
            action,k=data.decode(i,v,swapped,reply)
            assert (action,k)==(branch['action'],branch['selected'])
            previous=data.item(branch['before']); current=data.item(branch['publicRef'])
            assert previous['world']==current['world']
            for kind,ref in current['receipts'].items():
                obj=data.item(ref);verify_product(obj,i,v,kind)
                assert obj['id']==current['world']
            delta=set(current['receipts'])-set(previous['receipts'])
            assert delta==({k} if k and k not in previous['receipts'] else set())
            assert bool(delta)==branch['changed']
            assert (row['selected'] in delta)==branch['recovered']
            step=data.item(branch['next'])
            assert step['parent']==branch['head']
            assert step['event']['source']==digest(reply['text'])
            obs[arm]=int(branch['recovered'])
        cases[i]=obs
    data.check_usage(follow['usage'],[x for k,x in data.requests.items() if k.startswith('test-')])
    assert len(data.requests)==len(list((data.path/'calls').glob('*.json')))
    tests=follow['analysis']['comparisons']
    for test in ('primary','combined','transfer','newEvidence','history','placebo','transferTrace'):
        spec=tests[test]
        if spec['metric']!='recovered':continue
        delta=[r[spec['a']]-r[spec['b']] for r in cases.values()]
        w,l,p=binary(delta)
        assert (w,l)==(spec['more'],spec['less'])
        assert isclose(p,spec['pExact'],rel_tol=1e-10)
        assert abs(sum(delta)/len(delta)-spec['delta'])<.0000051
    print(f'Verified {len(eligible)} histories and {len(data.requests)} calls. Each new receipt reproduced independently.')
    return data

if __name__=='__main__':verify_study()
