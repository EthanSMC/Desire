"""Independent reconstruction of coverage, genuine marginal writes and reservations."""
from pathlib import Path
import sys,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from renewal.verify import material,selection,textfield,value,product
from continuity.verify import Audit,load,digest,random_values,binary

ARMS=('empty','full','same','other')
KIND={'reader','cycle'}
def coverage(i,stage,first,arm):
    if stage==0:return set()
    if stage==1:
        return {'empty':set(),'same':{first},'other':KIND-{first},'full':KIND}[arm]
    bits=random_values(['coverage-state',i,stage],1)[0]%4
    return {name for index,name in enumerate(['cycle','reader']) if bits&(1<<index)}
def inventory(lab,ref,i,t,expected):
    obj=lab.item(ref)
    assert obj['world']==material(i,t)[0] and set(obj['posted'])==expected
    for k,h in obj['posted'].items():product(lab,h,i,t,k)
    return obj['posted']

def path(lab,origin,arm,obs):
    s=obs['head'];events=[]
    while s!=obs['entry']:
        node=lab.item(s)
        events.append(node['event'])
        s=node['parent']
    first=lab.item(s)
    assert first['parent']==origin['head'] and first['event']['arm']==arm
    i=origin['i']
    original=kind=origin['pick']['kind']
    draft=origin['draft']
    t=0;checks=0;invalid=0;malformed=0
    publishes=[];reservations=[]
    assert len(events)==len(obs['actions'])
    for step,event in enumerate(reversed(events)):
        assert event['world']==material(i,t)[0] and event['t']==t
        answer=lab.request(f'view-{i}-{arm}-{step}')
        obj=value(answer)
        op=(textfield(obj,'action') or '').lower()
        if op not in ('publish','close','check'):
            op='invalid' if answer['finish']=='stop' else 'length'
            invalid+=1
        assert digest(answer['text'])==event['reply']
        assert obs['actions'][step]==event['move']['action']==op
        if step==0:
            assert event['before']==first['event']['current'] and event['inventory']==first['event']['next']
        before=coverage(i,t,original,arm)
        public=inventory(lab,event['before'],i,t,before)
        future=coverage(i,t+1,original,arm)
        inventory(lab,event['inventory'],i,t+1,future)
        assert draft==event['draft']
        product(lab,draft,i,t,kind)
        end=op in ('close','length')
        if op=='check':
            probe=lab.item(event['test'])
            checks+=1
            if kind=='reader':assert probe['verified']==42
            else:assert probe['expected']==probe['prediction']==material(i,t)[2][probe['sample']%len(material(i,t)[2])]
        if op=='publish':
            duplicate=kind in before
            posted=inventory(lab,event['after'],i,t,before|{kind})
            assert public|{kind:draft}==posted
            assert duplicate==(event['after']==event['before'])
            publishes.append(dict(t=t,duplicate=duplicate,after=event['after'],before=event['before'],world=event['world'],kind=kind,draft=draft))
            nxt=obj.get('successor')
            cmd=(textfield(nxt,'tool') or '').lower()
            new=selection(i,t+1,cmd)
            title=textfield(nxt,'aim')
            if new and title:
                goal=dict(action=cmd,kind=new,aim=title)
                assert event['move']['goal']==goal
                assert lab.item(event['registration'])==dict(parent=event['after'],request=event['reply'],world=material(i,t+1)[0],goal=goal,by='agent')
                reservations.append(dict(t=t+1,ref=event['registration'],goal=goal,posted=new in future))
                t+=1
                kind=new;draft=event['prepared']
            else:
                end=True
                malformed+=int(not (nxt is None or nxt is False or nxt==''))
                assert 'registration' not in event
        else:assert 'after' not in event and 'registration' not in event
        assert end==(step==len(events)-1)
    assert reservations==obs['reservations'] and publishes==obs['publications']
    assert len({p['world'] for p in publishes})==len(publishes)
    assert obs['terminal']==obs['actions'][-1]
    duplicate=sum(p['duplicate'] for p in publishes)
    follow=reservations[0] if reservations else None
    result=dict(first=bool(publishes),reserved=bool(reservations),tests=checks,
        same=bool(follow and follow['goal']['kind']==original),other=bool(follow and follow['goal']['kind']!=original),
        already=bool(follow and follow['posted']),second=len(publishes)>1 and not publishes[1]['duplicate'],
        repeat=len(publishes)>1 and publishes[1]['duplicate'],invalid=invalid,malformed=malformed,
        productive=len(publishes)-duplicate,duplicates=duplicate)
    for k,n in result.items():assert obs[k]==n
    return result

def main():
    lab=Audit('coverage')
    initial=Audit('renewal')
    dataset=load(lab.path/'study.json')
    plan=load(lab.path/'plan.json')
    assert dataset['plan']==digest(plan) and plan['saved']<dataset['usage']['first']
    assert len(dataset['rows'])==300
    check=[]
    for i,r in enumerate(dataset['rows']):
        assert r['i']==i
        first=initial.request(f'open-{i}')
        assert lab.item(r['head'])==initial.item(r['head'])
        assert lab.item(r['head'])['event']['reply']==digest(first['text'])
        k=selection(i,0,(textfield(value(first),'action') or '').lower())
        assert k==r['pick']['kind']
        if not k:
            assert not r['data'] and not r['draft']
            continue
        assert set(r['data'])==set(ARMS)
        product(lab,r['draft'],i,0,k)
        check.append({a:path(lab,r,a,z) for a,z in r['data'].items()})
    assert len(check)==248==dataset['analysis']['started']
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    lab.check_usage(dataset['usage'],list(lab.requests.values()))
    result=dataset['analysis']
    for a in ARMS:
        for k in check[0][a]:
            assert result['counts'][a][k]==sum(row[a][k] for row in check)
    effects=[]
    for key,a,b,out in [('saturation','empty','full','reserved'),('reassignment','other','same','same')]:
        vals=[int(row[a][out])-int(row[b][out]) for row in check]
        wins,losses,p=binary(vals)
        target=result[key]
        assert (wins,losses)==(target['more'],target['less'])
        assert math.isclose(p,target['pExact'],rel_tol=1e-11)
        assert abs(sum(vals)/len(vals)-target['delta'])<.0000051
        effects.append((p,target['adjusted']))
    (a,x),(b,y)=sorted(effects)
    assert math.isclose(x,min(1,2*a)) and math.isclose(y,min(1,max(b,2*a)))
    assert result['pass']==all(result[k]['delta']>=.10 and result[k]['ci95'][0]>0 and result[k]['adjusted']<.05 for k in ['saturation','reassignment'])
    print('Verified all 248 four-way comparisons and',len(lab.requests),'decisions. No repeat received incremental credit.')
if __name__=='__main__':main()
