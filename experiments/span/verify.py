"""Recompute the prospective log-count contrast and calendar integrity."""
from pathlib import Path
import sys,math
from statistics import median
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import load,binary
from longitudinal.tables import resample
ROOT=Path(__file__).resolve().parents[2]/'runs'
def main():
    plan=load(ROOT/'span/plan.json')
    ids=plan['spec']['ids']
    assert ids==[p['i'] for p in load(ROOT/'tendency/plan.json')['spec']['forecast']][-50:]
    assert len(ids)==len(set(ids))==50
    if not (ROOT/'readback/study.json').exists():return
    sample=load(ROOT/'readback/study.json')['rows']
    data=load(ROOT/'span/study.json')
    assert [x['i'] for x in data['items']]==ids
    submitted=[]
    for case in data['items']:
        i=case['i']
        for a in ('H','K'):
            o=sample[i]['paths'][a]
            answer=load(ROOT/'readback/calls'/f'work-{i}-{a}-0.json')
            submitted.append(answer['begin'])
            assert case[a]['begin']==answer['begin']
            assert case[a]['n']==len(o['issuances'])
            assert case[a]['kinds']==len({x['goal']['kind'] for x in o['issuances']})
            assert case[a]['calls']==len(o['operations'])
            assert case[a]['checks']==o['operations'].count('check')
    assert data['prospective']==(min(submitted)>plan['saved'])
    for key in ('log','n','kinds','calls','checks'):
        def get(x):return math.log1p(x['n']) if key=='log' else x[key]
        diff=[get(c['K'])-get(c['H']) for c in data['items']]
        test=data[key]
        assert abs(test['delta']-sum(diff)/len(diff))<.0000051
        plus,minus,p=binary([int(v>0)-int(v<0) for v in diff])
        assert (plus,minus)==(test['more'],test['less'])
        assert math.isclose(p,test['signP'],rel_tol=1e-10)
        for a in ('H','K'):
            values=[get(c[a]) for c in data['items']]
            assert math.isclose(test[a]['sum'],sum(values))
            assert math.isclose(test[a]['median'],median(values))
        if key=='log':
            assert all(abs(a-b)<.0000051 for a,b in zip(test['ci95'],resample(diff)))
            bins={}
            for i,d in zip(ids,diff):bins.setdefault(i%20,[]).append(d)
            # Object.values on integer-indexed keys in the frozen JS
            # estimator enumerates theme IDs in numeric (not encounter) order.
            blocks=[bins[k] for k in sorted(bins)];draws=[];state=516384
            for _ in range(10000):
                n=0;s=0
                for _ in blocks:
                    state=(1664525*state+1013904223)&0xffffffff
                    b=blocks[(state*len(blocks))>>32]
                    n+=len(b);s+=sum(b)
                draws.append(s/n)
            draws.sort()
            assert all(math.isclose(a,b,abs_tol=1e-10) for a,b in zip(test['themes']['ci95'],[draws[249],draws[9749]]))
    print('Verified 50 held-out trajectory pairs, registration time and robustness of the log count.')
if __name__=='__main__':main()
