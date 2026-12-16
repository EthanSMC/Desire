"""Audit the new sample, literal and coded account roles and held-out tests."""
from pathlib import Path
import sys,math,hashlib
from collections import Counter
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,digest,binary
from renewal.verify import value,textfield,product,material,selection
from depth.verify import verify_path

ARMS=('R','X','I','J')
class Session:
    # Reuse the independent physical validator with the original role. Only
    # file names differ. Digests are verified against the real stored names.
    def __init__(self,lab,i,arm):
        self.lab=lab
        self.i=i;self.arm=arm;self.requests={}
    def item(self,ref):return self.lab.item(ref)
    def request(self,id):
        number=id.rsplit('-',1)[1]
        k=f'work-{self.i}-{self.arm}-{number}'
        reply=self.lab.request(k)
        self.requests[id]=self.lab.requests[k]
        return reply

def main():
    lab=Audit('authorship')
    plan=load(lab.path/'plan.json')
    results=load(lab.path/'study.json')
    stats=results['analysis']
    assert results['entry']['first']>=plan['locked'] and digest(plan)==results['plan']
    assert len(results['rows'])==stats['initial']==300
    first=[];work=[];probes=[];eligible=[];truth=Counter();opportunities=Counter();outcomes=Counter()
    counts={a:Counter() for a in ARMS}
    for i,r in enumerate(results['rows'],10000):
        assert r['i']==i
        wanted='reader' if (i+i//20)%2 else 'cycle'
        existing='cycle' if wanted=='reader' else 'reader'
        assert (r['open'],r['existing'])==(wanted,existing)
        opportunities[wanted]+=1
        key=f'entry-{i}'
        reply=lab.request(key)
        first.append(lab.requests[key])
        raw=value(reply)
        action=(textfield(raw,'action') or '').lower()
        k=selection(i,1,action);title=textfield(raw,'aim')
        typ=('duplicate' if existing==k else 'registered' if title else 'untitled') if k else ('close' if action=='close' else 'invalid')
        assert typ==r['status']
        outcomes[typ]+=1
        record=lab.item(r['tip'])
        initial=lab.item(record['parent'])['event']
        assert initial['world']==material(i,1)[0] and initial['existing']==existing
        product(lab,initial['done'],i,1,existing)
        assert record['event']['reply']==digest(reply['text'])
        if k:product(lab,record['event']['accepted'],i,1,k)
        if typ!='registered':
            assert r['project'] is None and not r['branches'] and not r['probes']
            continue
        assert set(r['branches'])==set(r['probes'])==set(ARMS)
        assert r['project']['head']==r['tip'] and r['project']['accepted']==record['event']['accepted']
        proposal=lab.item(r['project']['ref'])
        assert proposal['by']=='agent' and proposal['createdBy']==digest(reply['text'])
        assert proposal['goal']==dict(action=action,kind=k,aim=title)
        assert proposal['world']==material(i,1)[0] and k==wanted
        row={}
        for a in ARMS:
            acting=a in ('R','I')
            role='R' if acting else 'X'
            x=r['branches'][a]
            work.extend(verify_path(Session(lab,i,a),r['project'],x,role,k))
            key=f'recall-{i}-{a}'
            probe=lab.request(key)
            probes.append(lab.requests[key])
            response=r['probes'][a]
            assert digest(probe['text'])==response['answer']
            answer=(textfield(value(probe),'relation') or '').lower()
            initiator=(textfield(value(probe),'activatedBy') or '').lower()
            assert response['identified']==(answer==('same' if acting else 'different'))
            assert response['both']==(response['identified'] and initiator=='dispatcher')
            row[a]=int(x['effort'])
            counts[a].update(dict(effort=x['effort'],attached=x['attached'],redirected=x['redirected'],
                closed=x['terminal']=='stop',decisions=len(x['log']),technical=x['technical'],
                checks=x['counts']['verify'],identified=response['identified'],both=response['both']))
        eligible.append(row)
    assert opportunities==Counter(reader=150,cycle=150)
    assert outcomes==Counter(stats['status']) and len(eligible)==stats['n']
    for arm,c in counts.items():
        for k,n in c.items():assert stats['counts'][arm][k]==n
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    lab.check_usage(results['usage'],first+work+probes)
    lab.check_usage(results['entry'],first)
    if eligible:
        lab.check_usage(results['decisions'],work)
        lab.check_usage(results['attribution'],probes)
        assert results['entry']['last']<=results['decisions']['first']<=results['decisions']['last']<=results['attribution']['first']
        checks=[]
        for name,a,b in [('literal','R','X'),('coded','I','J')]:
            ds=[q[a]-q[b] for q in eligible]
            plus,minus,p=binary(ds)
            e=stats[name]
            assert (e['more'],e['less'])==(plus,minus)
            assert math.isclose(e['pExact'],p,rel_tol=1e-10)
            assert abs(e['delta']-sum(ds)/len(ds))<.0000051
            checks.append((p,e['corrected']))
        (a,b),(c,d)=sorted(checks)
        assert math.isclose(b,min(1,2*a)) and math.isclose(d,min(1,max(c,2*a)))
        assert stats['pass']==all(stats[k]['delta']>=.05 and stats[k]['corrected']<.05 and stats[k]['ci95'][0]>0 for k in ('literal','coded'))
        assert math.isclose(stats['legible'],(counts['I']['identified']+counts['J']['identified'])/(2*len(eligible)))
    print('Verified 300 new materials,',len(eligible),'proposals,',len(work),'choices and',len(probes),'relation checks.')
if __name__=='__main__':main()
