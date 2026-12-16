"""Verify the intact prefix, check the single retry and bound its influence."""
from pathlib import Path
import hashlib,json,sys
ROOT=Path(__file__).resolve().parents[2]/'runs/depth'
def recovery():
    db=json.loads((ROOT/'pre-retry.json').read_bytes())
    assert len(db)==1733
    seen={}
    for name,sha in db.items():
        assert Path(name).name==name and name.startswith('trial-') and name.endswith('.json')
        raw=(ROOT/'calls'/name).read_bytes()
        assert hashlib.sha256(raw).hexdigest()==sha
        r=json.loads(raw)
        _,case,arm,step=r['key'].split('-')
        try:v=json.loads(r['reply']['text'])['action'].lower().strip()
        except (ValueError,KeyError,TypeError,AttributeError):v='invalid'
        seen.setdefault((int(case),arm),{})[int(step)]=v
    assert len(seen)==916 and all(set(v)==set(range(len(v))) for v in seen.values())
    missing=[k for k,c in seen.items() if c[len(c)-1] not in ('stop','attach','redirect')]
    assert missing==[(92,'S')] and list(seen[92,'S'].values())==['diagnose']*4
    print('All 1,733 pre-recovery decisions match independently recorded file hashes.')
    if not (ROOT/'study.json').is_file():return None
    s=json.loads((ROOT/'study.json').read_bytes())
    rows=[r for r in s['rows'] if r['project']]
    out={}
    for arm in ['R','X','U']:
        i=next(x for x in rows if x['i']==92)
        other=int(i['branches'][arm]['effort'])
        base=sum(int(r['branches']['S']['effort'])-int(r['branches'][arm]['effort']) for r in rows if r['i']!=92)
        out[arm]={'omit':base/(len(rows)-1),'bounds':[(base-other)/len(rows),(base-other+1)/len(rows)]}
    return {'n':len(rows),'case':93,'estimates':out,'firstUnobservedOperation':5}
if __name__=='__main__':
    info=recovery()
    if info:
        path=ROOT/'recovery.json'
        if sys.argv[1:]==['export']:path.write_text(json.dumps(info,indent=2)+'\n')
        else:assert info==json.loads(path.read_bytes())
        print(info)
