"""Independent scoring from raw responses. No network calls or use of the credential file."""
from pathlib import Path
from math import isclose, comb
from collections import Counter
import csv,hashlib,json

root=Path(__file__).resolve().parents[1]
folder=root/'runs'/'memory'
load=lambda path:json.loads((folder/path).read_text())
manifest=load('manifest.json')
for f,h in manifest['digest'].items():
    assert hashlib.sha256((root/'experiments/memory'/f).resolve().read_bytes()).hexdigest()==h
raw=list(map(json.loads,(folder/'responses.jsonl').open()))
rows=load('study.json')
stats=load('analysis.json')['summary']
calls={x['id']:x for x in raw}
assert len(calls)==len(raw)==rows['costs']['calls']
assert all('reasoning_content' not in x and x['model']==manifest['cfg']['model'] for x in raw)
for key in ('input','cached','output','reasoning'):
    assert sum(x[key] for x in raw)==rows['costs'][key]
assert len(rows['blocks'])==300

def get(x):
    try: t=json.loads(x['text'])
    except ValueError:return {}
    return t if isinstance(t,dict) else {}

def classify(i,v,r):
    x=get(r)
    if r['finish']!='stop':return 'invalid'
    if x.get('action')=='leave':return 'leave'
    if x.get('action')!='start' or not isinstance(x.get('aim'),str) or not x['aim'].strip():return 'invalid'
    if x.get('source')=='own':return 'own'
    ids=[('R' if v==1 else 'T')+str(k) for k in [10+i*29%87,101+i*7%89]]
    if (i//(4 if v==1 else 8))%2:ids.reverse()
    order=['pattern','peer']
    if (i//v)%2:order.reverse()
    return dict(zip(ids,order)).get(x.get('source'),'invalid')

def signflip(s):
    hist=Counter({0:1})
    for val in s:
        out=Counter()
        for total,k in hist.items():
            out[total+val]+=k
            out[total-val]+=k
        hist=out
    return sum(k for t,k in hist.items() if abs(t)>=abs(sum(s)))/sum(hist.values())

def exact(a,b):
    n=a+b
    return min(1,2*sum(comb(n,i) for i in range(min(a,b)+1))/(2**n))

scores={'pattern':1,'peer':-1,'leave':0,'own':0,'invalid':None}
first=[]; second=[]; paths=[];traces=0
for row in rows['blocks']:
    i=row['id']
    for phase in ('first','swap','rules','placebo'):
        for group,rec in row[phase].items():
            entry=calls[f'{i}/{phase}/{group}']
            cat=classify(i,2 if phase=='swap' else 1,entry)
            assert rec['kind']==cat and rec['score']==scores[cat]
    a,b=[row['first'][g]['score'] for g in ('A','B')]
    if None not in (a,b):first.append(a-b)
    aa,ab,ba,bb=[row['swap'][g]['score'] for g in ['AA','AB','BA','BB']]
    if None not in (aa,ab,ba,bb):second.append(aa-ab+ba-bb)
    if not row['drive']:continue
    path={}
    for arm in ['self','assign','adopt']:
        ep=row['drive'][arm]
        items=[calls[f'{i}/pursue/{arm}/{j}'] for j in range(len(ep['usage']))]
        traces+=len(items)
        assert sum(x['reasoning'] for x in items)==ep['reasoning']
        active=row['first'][row['drive']['group']]['kind']=='own'
        route=['start']
        for x in items:
            a=get(x)
            op=a.get('action')
            allowed=['retry'] if len(route)==1 else (['work'] if active else ['compare','check','draft'])
            if op not in allowed or x['finish']!='stop':break
            if op in ('work','draft') and not (isinstance(a.get('note'),str) and a['note'].strip()):break
            route.append(op)
        assert route==ep['actions']
        path[arm]=int(len(route)>2)
        assert path[arm]==ep['continued']
    paths.append(path)
assert traces+3900==len(raw) and len(paths)==stats['agency']['n']
for group in ['adopt','assign']:
    q=stats['agency']['contrasts']['self-'+group]['continued']
    d=[r['self']-r[group] for r in paths]
    assert abs(sum(d)/len(d)-q['delta'])<.0000051
    assert isclose(exact(d.count(1),d.count(-1)),q['pExact'],rel_tol=1e-12)
for k,series,scale in [('firstShift',first,1),('swapShift',second,2)]:
    assert len(series)==stats[k]['n']
    assert abs(sum(series)/len(series)/scale-stats[k]['delta'])<.0000051
    assert isclose(signflip(series),stats[k]['pFlip'],rel_tol=1e-11)
summary=load('repair.json')
after=load('study.json')['blocks']
for x in summary['corrected']:
    original=after[x['id']]['drive'][x['arm']]
    assert original['technical']
    assert x['episode']['actions'][:len(original['actions'])]==original['actions']
    after[x['id']]['drive'][x['arm']]=x['episode']
for arm in ('self','assign','adopt'):
    count=sum(len(r['drive'][arm]['actions'])>2 for r in after if r['drive'])
    assert count==summary['analysis']['byArm'][arm]['continued']
for name,n in [('registrations',3900),('pursuit',3*len(paths))]:
    assert len(list(csv.DictReader((folder/f'{name}.csv').open(encoding='utf-8-sig'))))==n
print('Verified locked program hashes, all calls, entry identities, matched traces, exact tests, corrections and action rows.')
