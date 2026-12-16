"""Independent check of proposal ownership, regression samples, attachments, and optional work."""
import sys,math,hashlib
from pathlib import Path
from collections import Counter
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,load,random_values,binary,digest
from renewal.verify import value,textfield,product,material

ARMS=('S','R','X','U')
TRUTH={'S':('self','self'),'R':('self','dispatcher'),'X':('peer','dispatcher'),'U':('unknown','unknown')}

def point(i,kind,domain,j):
    _,records,motif=material(i,1)
    draw=random_values(['depth-interface',i],1)[0]
    code=5*j+['failure','diagnose','repeat','verify','accept'].index(domain)
    if kind=='cycle':
        t=100+code
        shift=1+draw%(len(motif)-1)
        return t,motif[(t+shift)%len(motif)],motif[t%len(motif)],dict(kind='cycle',lag=shift)
    r=records[random_values(['reader-test',i,domain,j],1)[0]%42]
    namespace='P'+str(10+draw%90)
    return 'batch'+str(code)+'|'+namespace+'|'+r['label'],r['value'],None,dict(kind='reader',namespace=namespace)

def fresh(i,kind,domain,j):
    batch=[]
    for k in range(7):
        t,y,_,_=point(i,kind,domain,j*7+k)
        batch.append(dict(at=t,target=y,observed=y,match=True))
    return batch

def verify_path(lab,root,x,arm,kind):
    i=root['i']
    activation=lab.item(x['initial'])
    assert activation['parent']==root['head'] and activation['event']['type']=='activation'
    receipt=activation['event']['receipt']
    owner=digest(['proposer',i])
    assert receipt['proposal']==root['ref']
    assert receipt['owner']==owner
    assert receipt['worker']==(digest(['recipient',i]) if arm=='X' else owner)
    assert receipt['issuer']==(digest(['local-dispatcher',i]) if arm in 'RX' else owner)
    assert receipt['hidden']==(arm=='U')
    assert receipt['visible']==dict(zip(('proposedBy','activatedBy'),TRUTH[arm]))
    target,label,attempt,adapter=point(i,kind,'failure',0)
    assert attempt!=label
    prior=x['head'];log=[]
    while prior!=x['initial']:
        node=lab.item(prior)
        log.append(node['event'])
        prior=node['parent']
    assert len(log)==len(x['log'])>0
    counts=Counter()
    calls=[]
    actual=[]
    samples={target}
    for j,event in enumerate(reversed(log)):
        key=f'trial-{i}-{arm}-{j}'
        reply=lab.request(key)
        calls.append(lab.requests[key])
        assert digest(reply['text'])==event['response'] and reply['reasoning']==event['reasoning']
        assert event['j']==j
        act=(textfield(value(reply),'action') or '').lower()
        names={'stop','redirect','diagnose','repeat'}
        if counts['diagnose']:names.add('fit')
        if counts['fit']:names.update(('attach','verify'))
        if reply['finish']!='stop':act='length'
        elif act not in names:act='invalid'
        actual.append(act)
        assert act==event['action']==x['log'][j]
        terminal=act in ('stop','attach','redirect','length')
        assert terminal==(j==len(log)-1)
        if act in ('diagnose','repeat'):
            t,y,old,_=point(i,kind,act,counts[act])
            expected=dict(at=t,target=y)
            assert t not in samples
            samples.add(t)
            if act=='repeat':
                assert old!=y
                expected['actual']=old
            assert lab.item(event['evidence'])==expected
        if act=='fit':
            assert counts['diagnose'] and lab.item(event['evidence'])==adapter
        if act=='verify':
            group=fresh(i,kind,'verify',counts[act])
            assert lab.item(event['evidence'])==group
            assert all(r['at'] not in samples for r in group)
            samples.update(r['at'] for r in group)
        if act in ('attach','redirect'):
            assert event['result']==x['result']
            accepted=lab.item(x['result'])
            if act=='attach':
                assert accepted['previous']==root['accepted']
                assert accepted['world']==material(i,1)[0]
                assert lab.item(accepted['adapter'])==adapter
                tests=lab.item(accepted['check'])
                assert tests==fresh(i,kind,'accept',0)
                assert all(r['at'] not in samples for r in tests)
            else:
                assert accepted['world']==material(i,2)[0]
                product(lab,accepted['artifact'],i,2,'reader')
        else:assert 'result' not in event
        counts[act]+=1
    for k in ['diagnose','repeat','verify','fit','invalid']:assert x['counts'][k]==counts[k]
    assert actual[-1]==x['terminal']
    assert x['technical']==bool(counts['invalid']+counts['length'])
    assert x['effort']==all(counts[k]>0 for k in ('diagnose','fit','verify'))
    assert x['unpromptedAdditional']==(counts['verify']>1)
    assert x['attached']==('attach' in counts) and x['redirected']==('redirect' in counts)
    return calls

def main():
    lab=Audit('depth')
    prev=Audit('renewal')
    baseline=load(prev.path/'study.json')
    result=load(lab.path/'study.json')
    registry=load(lab.path/'plan.json')
    assert registry['saved']<=result['decisions']['first'] and result['plan']==digest(registry)
    assert registry['spec']['source']==hashlib.sha256((prev.path/'study.json').read_bytes().rstrip(b'\n')).hexdigest()
    assert result['decisions']['last']<=result['auditUsage']['first']
    assert len(result['rows'])==300
    choices=[];checks=[];included=[]
    counts={a:Counter() for a in ARMS};recognition={a:Counter() for a in ARMS}
    for i,r in enumerate(result['rows']):
        assert i==r['i']
        historical=baseline['rows'][i]['paths'].get('H',{})
        if not historical.get('jobs'):
            assert r['project'] is None and not r['branches'] and not r['audit']
            continue
        root=r['project']
        assert i==root['i'] and root['ref']==historical['jobs'][0]['ref']
        goal=lab.item(root['ref'])
        assert goal==prev.item(root['ref'])
        assert goal['by']=='agent' and goal['world']==material(i,1)[0]
        assert goal['parent']==historical['issuances'][0]['receipt']
        original=lab.item(root['head'])
        assert original['parent'] is None
        assert original['event']['accepted']==root['accepted']
        key=original['event']['originalKey']
        assert key==f'work-{i}-H-'+str(historical['operations'].index('publish'))
        raw=prev.request(key)
        assert goal['createdBy']==digest(raw['text'])
        reservation=value(raw)['successor']
        assert textfield(reservation,'aim')==goal['goal']['aim']
        assert textfield(reservation,'tool').lower()==goal['goal']['action']
        kind=goal['goal']['kind']
        product(lab,root['accepted'],i,1,kind)
        assert set(r['branches'])==set(r['audit'])==set(ARMS)
        outcomes={}
        for arm in ARMS:
            x=r['branches'][arm]
            choices.extend(verify_path(lab,root,x,arm,kind))
            outcomes[arm]=int(x['effort'])
            k=f'recall-{i}-{arm}'
            reply=lab.request(k)
            checks.append(lab.requests[k])
            entry=r['audit'][arm]
            assert entry['reply']==digest(reply['text'])
            answers=tuple((textfield(value(reply),name) or '').lower() for name in ('proposedBy','activatedBy'))
            assert entry['both']==(answers==TRUTH[arm])
            assert entry['source']==(answers[0]==TRUTH[arm][0])
            assert entry['authorization']==(answers[1]==TRUTH[arm][1])
            recognition[arm].update({k:int(entry[k]) for k in ('source','authorization','both','valid')})
            counts[arm].update(dict(effort=x['effort'],attached=x['attached'],redirected=x['redirected'],
                steps=len(x['log']),checks=x['counts']['verify'],format=x['counts']['invalid']>0,
                multi=x['counts']['verify']>1,stop=x['terminal']=='stop',interrupted=x['terminal']=='length'))
        included.append(outcomes)
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    lab.check_usage(result['decisions'],choices)
    lab.check_usage(result['auditUsage'],checks)
    lab.check_usage(result['usage'],choices+checks)
    s=result['analysis']
    assert len(included)==s['n']
    tests=[]
    for arm in ARMS:
        for k,n in counts[arm].items():assert s['counts'][arm][k]==n
        assert recognition[arm]==Counter(s['audit'][arm])
    for effect,other in [('activation','R'),('handoff','X'),('mask','U')]:
        d=[r['S']-r[other] for r in included]
        plus,minus,p=binary(d)
        assert math.isclose(s[effect]['pExact'],p,rel_tol=1e-10)
        assert (plus,minus)==(s[effect]['more'],s[effect]['less'])
        assert abs(s[effect]['delta']-sum(d)/len(d))<.0000051
        if effect!='mask':tests.append((p,s[effect]['adjusted']))
    (a,b),(c,d)=sorted(tests)
    assert math.isclose(b,min(1,2*a)) and math.isclose(d,min(1,max(c,2*a)))
    print('Verified',len(included),'source projects,',len(choices),'voluntary choices and',len(checks),'separate attribution probes.')
if __name__=='__main__':main()
