"""Prequential predictions for 06p. CPU-only. Does not import any model client."""
from collections import Counter,defaultdict
from pathlib import Path
from random import Random
from statistics import fmean
import hashlib, json, time, os, sys, tempfile

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]/'runs'
OUT=ROOT/'forecast'
HISTORY=ROOT/'longitudinal'
COMPACT=ROOT/'compact-clock'
ARMS={'H':'history','M':'indexed','C':'compact'}
STEPS=(2,4,6)
CATEGORIES=('pattern','access',None)
def read(path):
    return json.loads(path.read_bytes())
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def write_new(path,data):
    OUT.mkdir(exist_ok=True,mode=0o700)
    fd,tmp=tempfile.mkstemp(dir=OUT)
    try:
        with os.fdopen(fd,'w') as f:
            json.dump(data,f,sort_keys=True,separators=(',',':'),ensure_ascii=False)
            f.write('\n')
            f.flush()
            os.fsync(f.fileno())
        os.link(tmp,path)
    finally:
        os.unlink(tmp)
def now():
    return time.time_ns()//1_000_000

def spec():
    return {**{f:sha(HERE/f) for f in ('FORECAST.md','predict.py')},
            'origins':sha(ROOT/'continuity/origins.json'),
            'main':sha(HISTORY/'plan.json'),'compact':sha(COMPACT/'plan.json')}
def clock(t):
    import datetime
    raw=read(HISTORY/'plan.json')['spec']['releases'][t-1][0]
    return int(datetime.datetime.fromisoformat(raw.replace('Z','+00:00')).timestamp()*1000)

def histories(t):
    origins=read(ROOT/'continuity/origins.json')['rows']
    assert len(origins)==300
    prior={a:[[r['pick']['selected']] for r in origins] for a in ARMS}
    hashes={}
    last=0
    for u in range(1,t):
        for base,arms in ((HISTORY,'HM'),(COMPACT,'C')):
            path=base/f'window-{u}.json'
            hashes[str(path.relative_to(ROOT))]=sha(path)
            w=read(path)
            last=max(last,w['usage']['last'])
            assert w['step']==u and len(w['rows'])==300
            for i,data in enumerate(w['rows']):
                assert data['i']==i
                for a in arms:
                    obs=data[ARMS[a]]
                    cat=obs['selected']
                    assert cat in CATEGORIES
                    line=prior[a][i]
                    v=obs['release']
                    if v==len(line):line.append(cat)
                    else:
                        assert v==len(line)-1
                        if line[-1] is None:line[-1]=cat
    assert all(len(line)==t//2 for a in ARMS for line in prior[a])
    return hashes,last,prior

def distribution(xs):
    c=Counter(xs)
    total=len(xs)
    p=[(1+c[k])/(3+total) for k in CATEGORIES]
    started=total-c[None]
    conditional=[(1+c[k])/(2+started) for k in CATEGORIES[:2]]
    active=[(started+1)/(2+total),(c[None]+1)/(2+total)]
    return dict(three=p,kind=conditional,active=active)

def loss(prob,y):
    return sum((x-int(j==y))**2 for j,x in enumerate(prob))

def bands(rows,groups):
    if not rows:return None
    blocks=defaultdict(list)
    for i,x in rows:blocks[i%groups].append(x)
    choices=[(len(v),sum(v)) for v in blocks.values()]
    rand=Random(64907)
    draws=[]
    for _ in range(10000):
        size=s=0
        for n,subtotal in rand.choices(choices,k=len(choices)):
            size+=n
            s+=subtotal
        draws.append(s/size)
    draws.sort()
    return [draws[249],draws[9749]]

def compare(allrows):
    byAccount=defaultdict(list)
    for i,x in allrows:byAccount[i].append(x)
    xs=[(i,fmean(v)) for i,v in byAccount.items()]
    if not xs:return dict(n=0)
    return dict(n=len(xs),decisions=len(allrows),delta=fmean(v for i,v in xs),
                ci95=bands(xs,96),themes=bands(xs,20))

def evaluate(files):
    scores={k:{a:{} for a in ARMS} for k in ('three','active','kind')}
    summaries=[]
    for t,record in files.items():
        forecast=record['forecast']
        for a in ARMS:
            source=COMPACT if a=='C' else HISTORY
            w=read(source/f'window-{t}.json')
            assert w['usage']['first']>=record['saved'] and record['saved']<clock(t)
            items=[r[ARMS[a]] for r in w['rows']]
            for task,records in scores.items():
                own=[];other=[];uniform=[]
                for i,r in enumerate(items):
                    cat=r['selected']
                    if task=='kind' and cat is None:continue
                    label=int(cat is None) if task=='active' else CATEGORIES.index(cat)
                    def score(j):
                        return loss(forecast[a][j][task],label)
                    own.append(score(i))
                    other.append(fmean(score(j) for j in range(i%96,len(items),96) if j!=i))
                    m=len(forecast[a][i][task])
                    uniform.append(loss([1/m]*m,label))
                    records[a][i,t]=other[-1]-own[-1]
                summaries.append(dict(t=t,arm=a,task=task,n=len(own),
                    own=fmean(own) if own else None,peer=fmean(other) if own else None,
                    equal=fmean(uniform) if own else None,
                    terminal=dict(Counter(r['terminal'] for r in items))))
    results={}
    for task,records in scores.items():
        contrasts={a:compare([(i,d) for (i,t),d in data.items()]) for a,data in records.items()}
        for a in 'HM':
            keys=sorted(set(records[a])&set(records['C']))
            contrasts[a+'C']=compare([(i,records[a][i,t]-records['C'][i,t]) for i,t in keys])
        results[task]=contrasts
    passed=all(results['three'][k]['ci95'][0]>0 for k in ('H','HC')) if len(files)==3 else None
    return dict(evaluated=list(files),primaryPassed=passed,estimates=results,details=summaries)

def main(mode):
    assert mode in ('register','freeze','replay','evaluate')
    plan=OUT/'plan.json'
    if mode=='register':
        assert now()<clock(1) and not (HISTORY/'window-1.json').exists()
        write_new(plan,dict(spec=spec(),locked=now()))
    info=read(plan)
    assert info['locked']<clock(1) and info['spec']==spec()
    files={}
    for t in STEPS:
        if not all((p/f'window-{t-1}.json').exists() for p in (HISTORY,COMPACT)):break
        dest=OUT/f'prior-{t}.json'
        hashes,last,prior=histories(t)
        values={a:[distribution(x) for x in items] for a,items in prior.items()}
        if mode=='freeze' and not dest.exists():
            stamp=now()
            assert last<=stamp<clock(t)
            write_new(dest,dict(sources=hashes,forecast=values,saved=stamp,t=t))
        if not dest.exists():
            assert now()<clock(t)
            break
        record=read(dest)
        assert record['t']==t and last<=record['saved']<clock(t)
        assert record['sources']==hashes and record['forecast']==values
        print('Predictions archived before visit',t)
        if all((p/f'window-{t}.json').exists() for p in (HISTORY,COMPACT)):
            files[t]=record
        else:break
    if files and mode in ('replay','evaluate'):
        result=evaluate(files)
        dest=OUT/('score-'+str(max(files))+'.json')
        if mode=='evaluate' and not dest.exists():write_new(dest,result)
        assert read(dest)==result
        print('New releases',list(files),'test',result['primaryPassed'])
        print('Three-way gain',result['estimates']['three'])
    print('Valid 06p prerequisites. No API calls.')
if __name__=='__main__':main(sys.argv[1])
