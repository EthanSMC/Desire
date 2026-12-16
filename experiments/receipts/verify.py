"""Validate the four policy views, matched starting material, and unique paid calls."""
from pathlib import Path
from collections import Counter
import sys,math
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from continuity.verify import Audit,digest,load,verify_product
from longitudinal.tables import resample,money

def main():
    lab=Audit('receipts');reference=Audit('longitudinal')
    plan=load(lab.path/'plan.json')
    accumulated=[]
    cost=[]
    for t,v in ((3,1),(5,2)):
        fp=lab.path/f'window-{t}.json'
        if not fp.is_file():break
        baseline=load(lab.path/f'base-{t}.json')
        previous=load(reference.path/f'window-{t-1}.json')
        current=load(reference.path/f'window-{t}.json')
        result=load(fp)
        assert plan['saved']<previous['usage']['first']
        assert baseline['source']==digest(previous) and result['source']==digest(baseline)
        assert result['step']==t and result['scheduled']==current['scheduled']<=result['usage']['first']
        assert len(baseline['rows'])==len(result['rows'])==300
        selected=[];batch=[]
        for i,r in enumerate(result['rows']):
            start=baseline['rows'][i]
            controls=current['rows'][i]['history']
            a=previous['rows'][i]['history']
            assert i==start['i']==r['i']
            for k in ('head','release','publicRef'):assert a['next'][k]==start['account'][k]
            assert start['open']==controls['unfinished']
            assert r['shared']==(len(start['open'])==0)
            if r['shared']:assert r['B']==r['E']
            results={'H':controls}
            for label in ('E','B','C0'):
                x=r[label]
                assert x['release']==v and x['source']==controls['source']==a['next']['head']
                assert x['before']==controls['before']
                assert x['pending']==controls['pending'] and x['unfinished']==start['open']
                state=lab.item(x['before'])
                final=lab.item(x['next']['publicRef'])
                assert state['world']==final['world']
                if t==5:assert set(state['receipts'])=={'access' if i//8%2==0 else 'pattern'}
                else:assert state['receipts']=={}
                for k,ref in final['receipts'].items():
                    obj=lab.item(ref)
                    verify_product(obj,i,v,k)
                    assert obj['id']==state['world']
                diff=set(final['receipts'])-set(state['receipts'])
                assert diff==({x['selected']} if x['changed'] else set())
                assert x['returned']==bool(diff & set(x['unfinished']))
                if x['returned']:assert a['action']!=x['action']
                assert x['duplicate']==(x['attempt']=='already')
                head=lab.item(x['next']['head'])
                cursor=lab.item(head['parent'])
                if t==5:
                    assert cursor['event']['type']=='outside'
                    cursor=lab.item(cursor['parent'])
                assert cursor['parent']==x['source']
                assert head['event']['changed']==bool(diff)
                assert len(head['event']['turns'])==len(x['steps'])
                if not (r['shared'] and label=='B'):
                    for j,op in enumerate(head['event']['turns']):
                        key=f'w{t}-{i}-{label}-{j}'
                        answer=lab.request(key)
                        assert digest(answer['text'])==op['reply']
                        selected.append(lab.requests[key])
                results[label]=x
            batch.append(results)
        lab.check_usage(result['usage'],selected)
        cost.append(sum(money(s) for s in selected))
        accumulated.append(batch)
        info=load(lab.path/f'analysis-{t}.json')
        summary=info['summary']
        assert info['through']==t and len(info['charges'])==len(accumulated)
        assert all(math.isclose(x,y['incremental']['CNY']) for x,y in zip(cost,info['charges']))
        for report,sample in zip(summary['reports'],accumulated):
            assert report['nOpen']==sum(bool(r['H']['unfinished']) for r in sample)
            assert report['nClosed']==sum(len(r['H']['pending'])>len(r['H']['unfinished']) for r in sample)
            for a in ('H','B','C0','E'):
                for metric in ('changed','returned','duplicate'):
                    assert sum(r[a][metric] for r in sample)==report['all'][a][metric]
        for test,x,y in [('main','E','H'),('pointer','E','B'),('repair','E','C0'),('facts','B','H')]:
            for metric in ('changed','returned','duplicate'):
                diffs=[sum(int(s[i][x][metric])-int(s[i][y][metric]) for s in accumulated) for i in range(300)]
                e=summary[test]['measures'][metric]
                assert e['n']==300 and abs(sum(diffs)/300-e['delta'])<.0000051
                if test=='main' and metric=='returned':
                    ci=resample(diffs)
                    assert all(abs(a-b)<.0000051 for a,b in zip(e['ci95'],ci))
        if t==3:assert summary['pass'] is None
        else:
            e=summary['main']['measures']
            assert summary['pass']==(e['returned']['delta']>=.05 and e['returned']['ci95'][0]>0 and e['changed']['delta']>=0 and e['duplicate']['delta']<=0)
    assert len(lab.requests)==len(list((lab.path/'calls').glob('*.json')))
    print('Verified',len(accumulated),'paired readout interventions and',len(lab.requests),'additional decisions.')
if __name__=='__main__':main()
