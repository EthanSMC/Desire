"""One offline, read-only snapshot, including right-censored workspace bounds."""
from pathlib import Path
from collections import Counter,defaultdict
from datetime import timezone,datetime,timedelta
import sys,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from renewal.verify import material,selection,textfield,value,product
from continuity.verify import Audit,digest,load
def price(row):
    time=datetime.fromtimestamp(row['begin']/1000,timezone(timedelta(hours=8)))
    busy=time.weekday()<5 and (9<=time.hour<12 or 14<=time.hour<18)
    u=row['reply']
    return (2*(u['input']-u['cached'])+.04*u['cached']+8*u['output'])/(1e6 if busy else 2e6)
def inspect(lab,i,first,events):
    kind=first
    events=sorted(events.items())
    n=0;done=False;attempted=0;inspected=0;last=None
    for j,(position,row) in enumerate(events):
        if position!=j:break # a call just appeared during directory enumeration
        assert not done
        reply=row['reply']
        last=row['end']
        obj=value(reply)
        op=(textfield(obj,'action') or '').lower()
        if op=='check':inspected+=1
        if op=='publish':
            wid,rows,motif=material(i,n)
            refs=[('cycle',digest(dict(source=wid,kind='cycle',motif=motif))),
                  ('reader',digest(dict(source=wid,kind='reader',lookup={r['label']:r['value'] for r in rows})))]
            available=False
            for k,ref in refs:
                if k!=kind:continue
                receipt=digest(dict(artifact=ref,publicFor=wid))
                try:
                    state=lab.item(receipt)
                except FileNotFoundError:continue
                assert state['artifact']==ref and state['publicFor']==wid
                product(lab,ref,i,n,k)
                available=True
                break
            if not available:break
            n+=1
            nxt=obj.get('successor')
            tool=(textfield(nxt,'tool') or '').lower()
            kind=selection(i,n,tool)
            if not kind or not textfield(nxt,'aim'):done=True
            else:attempted+=1
        if op=='close' or reply['finish']!='stop':done=True
    success=int(n>=2)
    return {'lower':success,'upper':int(bool(success or not done)),'done':done,'n':n,
            'reserved':attempted,'tests':inspected,'last':last,'calls':len(events)}
def snapshot():
    lab=Audit('renewal')
    records={};groups=defaultdict(dict);authors=set();started=set();kinds={}
    for f in (lab.path/'calls').glob('*.json'):
        row=load(f)
        parts=f.stem.split('-')
        records[f.stem]=row
        i=int(parts[1])
        if parts[0]=='open':
            obj=value(row['reply'])
            if selection(i,0,(textfield(obj,'action') or '').lower()):
                started.add(i)
                kinds[i]=selection(i,0,(textfield(obj,'action') or '').lower())
                if textfield(obj,'principle'):authors.add(i)
        else:groups[i,parts[2]][int(parts[3])]=row
    costs=sum(price(r) for r in records.values())
    active={k:inspect(lab,k[0],kinds[k[0]],v) for k,v in groups.items() if k[0] in kinds}
    progress=dict(calls=len(records),cost=round(costs,3),opened=sum(k.startswith('open-') for k in records),
                  drafts=len(started),notes=len(authors),begun=len(active),complete=sum(x['done'] for x in active.values()),
                  published=sum(v['n'] for v in active.values()),registered=sum(v['reserved'] for v in active.values()),
                  longest=max((x['n'] for x in active.values()),default=0))
    if progress['opened']==300:
        missing={'lower':0,'upper':1}
        bounds={}
        matches={i for i in authors if any(j!=i and kinds[j]==kinds[i] for j in authors)}
        for a in 'HKY':
            pairs=[active.get((i,'H' if i not in authors else a),missing) for i in (started if a!='Y' else matches)]
            bounds[a]=[sum(x[k] for x in pairs) for k in ('lower','upper')]
        effect=[sum(active.get((i,'K'),missing)[k]-active.get((i,'H'),missing)[l] for i in authors)
                for k,l in [('lower','upper'),('upper','lower')]]
        progress.update(branchesDue=len(started)+len(authors)+len(matches),
            confirmedAndPossible=bounds,possibleGap=effect)
    return progress
if __name__=='__main__':print(json.dumps(snapshot(),ensure_ascii=False))
