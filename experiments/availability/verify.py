"""Read original replies and the program's objects with independent receipt checks."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'continuity'))
from verify import Audit,load,binary,verify_product

base=Audit('continuity')
ctrl=Audit('availability')
origins=load(base.path/'origins.json')['rows']
study=load(ctrl.path/'summary.json')
outcomes=[]
for row in study['rows']:
    i=row['i']; seed=origins[i]
    assert seed['pick']['selected']==row['selected']
    head=ctrl.item(row['head'])
    assert head['event']['status']=='offline'
    assert not row['pub']['receipts']
    assert len(row['probes'])==2 and all(x['confirmed'] for x in row['probes'])
    assert {x['code'] for x in row['probes']}=={'amber','indigo'}
    for probe in row['probes']:
        code=probe['code']
        kind=['pattern','access'][(int(code=='indigo')+(i%2)+1)%2]
        obj=ctrl.item(probe['receipt'])
        assert obj['id']!=head['event']['world']
        verify_product(obj,i,101,kind)
    experiment={}
    for arm,branch in row['results'].items():
        r=ctrl.request(f'state-{i}-{arm}')
        action,chosen=ctrl.decode(i,0,True,r)
        assert action==branch['action'] and chosen==branch['effect']
        new=ctrl.item(branch['next'])
        assert new['parent']==row['head']
        state=ctrl.item(branch['state'])
        assert state['world']==head['event']['world']
        assert set(state['receipts'])==({chosen} if chosen else set())
        if chosen:verify_product(ctrl.item(state['receipts'][chosen]),i,0,chosen)
        experiment[arm]=int(chosen==row['selected'])
        assert experiment[arm]==branch['recovered']
    outcomes.append(experiment)
assert len(outcomes)==155 and len(ctrl.requests)==930
ctrl.check_usage(study['usage'],list(ctrl.requests.values()))
for label,a,b in [('pending','pending','rawReady'),('yes','indexReady','rawReady'),('no','index','raw')]:
    correct=[row[a]-row[b] for row in outcomes]
    pos,neg,p=binary(correct)
    result=study['summary'][label]
    assert (pos,neg)==(result['more'],result['less'])
    assert abs(p-result['pExact'])<1e-10
diff=[row['indexReady']-row['rawReady']-row['index']+row['raw'] for row in outcomes]
assert abs(sum(diff)/len(diff)-study['summary']['net']['delta'])<.0000051
print('Verified separate health probes, all 930 operations and contrasts.')
