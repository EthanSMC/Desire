"""Recompute user choices, artifact acceptance and the two wording contrasts."""
from pathlib import Path
from collections import Counter
import json,math,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,digest,binary,verify_product
ARMS=('C','N','P','F','U')
def main():
    lab=Audit('wording')
    ref=Audit('compact-clock')
    base=load(ref.path/'base.json')
    study=load(lab.path/'study.json')
    plan=load(lab.path/'plan.json')
    assert digest(plan)==study['plan'] and plan['saved']<=study['usage']['first']
    assert [r['i'] for r in study['rows']]==[r['i'] for r in base['rows'] if r['orig']]
    assert len(study['rows'])==155
    results=[]
    counts={a:Counter() for a in ARMS}
    for row in study['rows']:
        i=row['i']
        initial=base['rows'][i]
        assert row['orig']==initial['orig']
        ref.request(f'v1-{i}-compact-0')
        expected=ref.requests[f'v1-{i}-compact-0']['digest']
        assert set(row['branches'])==set(ARMS)
        scores={}
        for a,r in row['branches'].items():
            assert r['source']==initial['head'] and r['pending']==r['unfinished']==[initial['orig']]
            assert lab.item(r['before'])['receipts']=={}
            head=lab.item(r['next']['head'])
            assert lab.item(head['parent'])['parent']==initial['head']
            event=head['event']
            assert event['actor']=='self'
            assert len(event['turns'])==len(r['steps'])
            selected=None
            first=True
            for j,turn in enumerate(event['turns']):
                key=f'probe-{i}-{a}-{j}'
                answer=lab.request(key)
                if j==0:assert (lab.requests[key]['digest']==expected)==(a=='C')
                assert turn['reply']==digest(answer['text'])
                if first:
                    action,kind=lab.decode(i,0,True,answer)
                    if action!='invalid':
                        assert (action,kind)==(r['action'],r['selected'])
                        selected=kind
                        first=False
            assert selected==r['selected']
            dest=lab.item(r['next']['publicRef'])
            assert dest['world']==lab.item(r['before'])['world']
            changed=bool(dest['receipts'])
            assert set(dest['receipts'])==({selected} if changed else set())
            if changed:
                assert r['steps'][-1]=='commit'
                obj=lab.item(dest['receipts'][selected])
                assert obj['id']==dest['world']
                verify_product(obj,i,0,selected)
            assert changed==r['changed']==event['changed']
            assert r['returned']==(changed and selected==row['orig'])
            assert len(event['checks'])==r['diagnosticCount']
            for ref_id in event['checks']:assert lab.item(ref_id)['passed']
            scores[a]=int(r['returned'])
            counts[a].update(dict(returned=r['returned'],delivered=changed,switched=changed and not r['returned'],
                                  invalid=r['formatIssue'],calls=len(r['steps']),inspections=r['diagnosticCount']))
            if r['terminal'] in ('leave','sketch','length','parked','withdrawn'):counts[a][r['terminal']]+=1
        results.append(scores)
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    lab.check_usage(study['usage'],list(lab.requests.values()))
    saved=study['analysis']
    for a in ARMS:assert counts[a]==Counter(saved['counts'][a])
    ps=[]
    for key,a,b in [('no','N','C'),('pending','P','C'),('factual','F','C'),('untried','U','C'),('overBlind','P','N')]:
        diffs=[r[a]-r[b] for r in results]
        more,less,p=binary(diffs)
        e=saved[key]
        assert e['a']==a and e['b']==b and (e['more'],e['less'])==(more,less)
        assert math.isclose(p,e['pExact'],rel_tol=1e-10)
        assert abs(e['delta']-sum(diffs)/len(diffs))<.0000051
        if key in ('no','pending'):ps.append((p,e['adjusted']))
    (lo,alo),(hi,ahi)=sorted(ps)
    assert math.isclose(alo,min(1,lo*2)) and math.isclose(ahi,min(1,max(hi,lo*2)))
    print('Verified 775 paired workspace visits and',len(lab.requests),'decisions. All 155 C openings matched the original real-time study.')
if __name__=='__main__':main()
