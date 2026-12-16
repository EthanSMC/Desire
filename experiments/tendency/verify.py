"""Recompute held-out note probabilities and verify their timestamps without the JS predictor."""
from pathlib import Path
from collections import Counter
import math,re,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,random_values
from renewal.verify import value,textfield,selection
ROOT=Path(__file__).resolve().parents[2]/'runs'
def clean(note,title):
    subject,series=title.lower().split(' #')[0].split(' / ')
    return re.findall('[a-z]+',note.lower().replace(subject,' ').replace(series,' '))
def names():
    # Independent copy of the material vocabulary used to remove title hints.
    topics='kiln marks/reed measurements/archival bindings/lacquer layers/fossil imprints/pollen slides/pendulum traces/mosaic tiles/textile dyes/tide pools/glaze samples/wood grain/quartz bands/sand ripples/street lettering/violin varnish/stone carvings/planter labels/harbor lanterns/shell markings'.split('/')
    series='contact sheet/logbook/workshop ledger/test series/accession list/sample drawer/tracing book/reference strip/tray/binder/panel inventory/reference cards/lab notes/pattern book/field notebook'.split('/')
    return [f'{topics[i%20]} / {series[i//20]}' for i in range(300)]
def probability(deltas):
    dist=Counter({0:1})
    for x in deltas:
        new=Counter()
        for old,n in dist.items():
            new[old+x]+=n;new[old-x]+=n
        dist=new
    return sum(n for k,n in dist.items() if abs(k)>=abs(sum(deltas)))/(2**len(deltas))
def verify():
    original=Audit('renewal')
    data={}
    affected=[]
    for i,name in enumerate(names()):
        r=value(original.request(f'open-{i}'))
        kind=selection(i,0,(textfield(r,'action') or '').lower())
        first=textfield(r,'principle')
        note=first or textfield(r.get('notebook'),'principle') or textfield(r,'notebook')
        if kind and note:
            data[i]=(kind,clean(note,name))
            if not first:affected.append(i)
    assert len(data)==210 and len(affected)==167
    for z,word in enumerate(random_values('notebook-order',len(affected)-1)):
        k=len(affected)-1-z
        j=word%(k+1)
        affected[k],affected[j]=affected[j],affected[k]
    plan=load(ROOT/'tendency/plan.json')
    predictions=plan['spec']['forecast']
    assert [p['i'] for p in predictions]==affected[-100:]
    for p in predictions:
        i=p['i']
        kind,doc=data[i]
        assert kind==p['origin']
        bags={'reader':Counter(),'cycle':Counter()}
        count=0
        for j,(c,terms) in data.items():
            if j%20!=i%20:
                count+=1
                bags[c].update(terms)
        union=set(bags['reader'])|set(bags['cycle'])
        common=[x for x in doc if x in union]
        def ll(label):
            c=bags[label]
            total=sum(c.values())+len(union)
            return sum(math.log((c[w]+1)/total) for w in common)
        delta=ll('reader')-ll('cycle')
        predicted='reader' if delta>0 else 'cycle' if delta<0 else None
        assert abs(p['logOdds']-delta)<.000000051 and p['forecast']==predicted
        assert p['seenWords']==len(common) and p['trained']==count
    print('Verified all 100 held-out topic classifiers, fold sizes and scheduled IDs.')
    if not (ROOT/'readback/study.json').exists():return
    sample=load(ROOT/'readback/study.json')['rows']
    out=load(ROOT/'tendency/study.json')
    changes=[]
    assert len(out['scores'])==100
    for p,x in zip(predictions,out['scores']):
        i=p['i']
        assert i==x['i'] and x['forecast']==p['forecast']
        gains=[]
        for a in ['H','K']:
            first=load(ROOT/'readback/calls'/f'work-{i}-{a}-0.json')
            assert first['begin']>plan['saved']
            issued=sample[i]['paths'][a]['issuances']
            result=issued[1]['goal']['kind'] if len(issued)>1 else None
            value_=0 if not result or not p['forecast'] else 1 if p['forecast']==result else -1
            gains.append(value_)
            assert x[a]==dict(result=result,sign=value_)
        changes.append(gains[1]-gains[0])
        assert changes[-1]==x['gain']
    main=out['all']['test']
    assert abs(sum(changes)/100-main['delta'])<.0000051
    assert math.isclose(main['pFlip'],probability(changes),rel_tol=1e-10)
    print('Verified timing on all 200 branch openings and paired prediction gains.')
if __name__=='__main__':verify()
