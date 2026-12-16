"""Build the local project timeline from audited table rows; no browser or API dependency."""
from pathlib import Path
from datetime import datetime
import json,csv,sys,os,math
ROOT=Path(__file__).resolve().parents[1]
BASE=ROOT/'runs/longitudinal'
DEST=ROOT/'project/local/clock.html'
TEMPLATE=ROOT/'project/clock-template.html'
VIEWS=('H','M','C')
FIELDS={'H':'history','M':'indexed','C':'compact'}
def load(path):
    return json.loads(path.read_bytes())
def stage_data(summary):
    through=summary['through']
    metrics=['selected','delivered','returned','exits','pending','parked','calls','CNY','invalid','tests','duplicate']
    waves=[{k:{m:round(row[m],5) for m in metrics}
            for row in summary['visits'] if row['window']==t for k in [row['view']]} for t in range(1,through+1)]
    tests={k:{'gap':t['measures']['deliveries']['delta'],'ci':t['measures']['deliveries']['ci95'],
          'pass':t['pass']} for k,t in summary['tests'].items() if k!='CM'}
    return waves,tests

def build():
    summary=load(BASE/'summary.json')
    origins=load(ROOT/'runs/continuity/origins.json')
    n,t=summary['accounts'],summary['through']
    assert n==len(origins['rows'])==300
    assert 1<=t<=6
    waves,tests=stage_data(summary)
    data=[dict(origin=[r['pick']['action'],r['pick']['selected']],waves=[[None]*3 for _ in range(t)]) for r in origins['rows']]
    where={'H':BASE,'M':BASE,'C':ROOT/'runs/compact-clock'}
    grand=0
    with (BASE/'paths.csv').open(encoding='utf-8-sig',newline='') as f:
        for p in csv.DictReader(f):
            a=p['view']
            raw=p['window'];k=int(raw)-1
            j=VIEWS.index(a);i=int(p['account'])-1
            nsteps=int(p['calls'])
            parts=p['operations'].split('>')
            assert nsteps==len(parts)
            records=[load(where[a]/'calls'/f'v{raw}-{i}-{FIELDS[a]}-{r}.json') for r in range(nsteps)]
            span=records[-1]['end']-records[0]['begin']
            network=sum(r['end']-r['begin'] for r in records)
            assert network<=span and abs(datetime.fromisoformat(p['startUTC'].replace('Z','+00:00')).timestamp()*1000-records[0]['begin'])<1
            assert data[i]['waves'][k][j] is None
            data[i]['waves'][k][j]=[p['selected'],p['terminal'],p['status'],p['operations'],int(p['delivered']),
                int(p['returned']),p['open'],p['closedByOutside'],records[0]['begin'],int(p['idle_ms']),network,
                round(float(p['cost_CNY']),6),int(p['checks']),p['head'][:12],int(p['formatIssue']),span]
            grand+=nsteps
    assert grand==summary['usage']['calls']
    for k,w in enumerate(waves):
        for j,a in enumerate(VIEWS):
            sample=[row['waves'][k][j] for row in data]
            assert all(sample)
            assert sum(x[4] for x in sample)==w[a]['delivered']
            assert sum(x[5] for x in sample)==w[a]['returned']
            assert sum(x[12] for x in sample)==w[a]['tests']
            assert sum(len(x[3].split('>')) for x in sample)==w[a]['calls']
            assert abs(sum(x[11] for x in sample)-w[a]['CNY'])<.0002
    return dict(n=n,through=t,tests=tests,waves=waves,accounts=data,
                begin=origins['usage']['first'],end=summary['usage']['end'],calls=grand)
def render(data):
    template=TEMPLATE.read_text()
    assert template.count('@@EVIDENCE@@')==1
    raw=json.dumps(data,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
    return template.replace('@@EVIDENCE@@',raw)
def main():
    mode=sys.argv[1] if len(sys.argv)>1 else 'verify'
    assert mode in ('export','verify')
    data=build()
    page=render(data)
    if mode=='export':
        DEST.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        tmp=DEST.with_suffix('.partial')
        tmp.write_text(page,encoding='utf-8')
        os.chmod(tmp,0o600)
        os.replace(tmp,DEST)
    assert DEST.read_text(encoding='utf-8')==page
    assert 'reasoning_content' not in page and 'DEEPSEEK_API_KEY' not in page and 'https://' not in page
    print('Checked',data['n'],'accounts,',data['through'],'windows and',data['calls'],'model calls in local timeline.')
if __name__=='__main__':main()
