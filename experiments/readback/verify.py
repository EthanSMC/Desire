"""Reconstruct the missing-note subset, confirm both arms are fresh and check every successor."""
from pathlib import Path
import sys,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,digest,load,binary
from renewal.verify import value,textfield,selection,material,product,path

def main():
    lab=Audit('readback')
    origin=Audit('renewal')
    data=load(lab.path/'study.json')
    rows=data['rows']
    plan=load(lab.path/'plan.json')
    assert len(rows)==300 and digest(plan)==data['plan'] and plan['saved']<=data['usage']['first']
    numbers={}
    for i,r in enumerate(rows):
        assert r['i']==i
        reply=origin.request('open-'+str(i))
        raw=value(reply)
        kind=selection(i,0,(textfield(raw,'action') or '').lower())
        plain=textfield(raw,'principle')
        nested=textfield(raw.get('notebook'),'principle')
        string=textfield(raw,'notebook')
        assert sum(bool(x) for x in [plain,nested,string])<=1
        changed=bool(kind and not plain and (nested or string))
        assert changed==r['changedRead']
        note=(plain or nested or string) if kind else None
        assert r['pick']['principle']==note and r['pick']['kind']==kind
        item=lab.item(r['head'])
        initial=r['head'] if not changed else item['parent']
        assert lab.item(initial)==origin.item(initial)
        assert origin.item(initial)['event']['reply']==digest(reply['text'])
        if not changed:
            assert r['paths']=={}
            continue
        field='notebook.principle' if nested else 'notebook'
        assert item['event']['field']==r['noteField']==field
        assert item['event']['type']=='notebook-read'
        assert item['event']['reply']==digest(reply['text'])
        assert item['event']['draft']==origin.item(initial)['event']['draft']==r['draft']
        assert item['event']['pick']==r['pick']
        product(lab,r['draft'],i,0,kind)
        assert set(r['paths'])=={'H','K'}
        for a in ('H','K'):path(lab,r,a,r['paths'][a],rows)
        numbers[i]=(field,r['paths'])
    assert len(numbers)==167 and sum(k=='notebook.principle' for k,_ in numbers.values())==165
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    lab.check_usage(data['usage'],list(lab.requests.values()))
    stats=data['analysis']
    for name,group in [('primary',[r for _,r in numbers.values()]),('subgroup',[r for k,r in numbers.values() if k=='notebook.principle'])]:
        for metric in ['renewed','registered','first','same','switched','newTitle']:
            d=[int(r['K'][metric])-int(r['H'][metric]) for r in group]
            e=stats[name][metric]
            assert e['totals']==[sum(r[a][metric] for r in group) for a in ('H','K')]
            w,l,p=binary(d)
            assert (e['more'],e['less'])==(w,l) and math.isclose(p,e['pExact'],rel_tol=1e-10)
            assert abs(e['delta']-sum(d)/len(d))<.0000051
    h,k=stats['primary']['renewed']['totals']
    assert abs(stats['populationChange']['delta']-(k-h)/300)<.0000051
    print('Verified 167 new pairs, their original fields, all incremental writes and',len(lab.requests),'new calls.')
if __name__=='__main__':main()
