"""One manually requested phase on an independently authorized test machine.

Preparation, status and audit never pass credentials to a subprocess. No
background jobs, no clock simulation, no reads from an existing run tree.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

REPO = Path(__file__).resolve().parents[2]
OFFSETS = (1, 4, 8, 14, 20, 22)
COMMON = (
    'src/continuity/ledger.js', 'src/continuity/domain.js',
    'experiments/flash-api.js', 'experiments/continuity/io.js',
    'experiments/continuity/offline.mjs', 'experiments/continuity/readonly.mjs',
    'experiments/fit/tasks.js', 'experiments/memory/analysis.js',
    'experiments/memory/stats.js', 'experiments/memory/world.js',
    'experiments/replication/batch.py', 'experiments/replication/README.md'
)
EXTRA = {
    '06R': ('experiments/continuity/seed.js', 'experiments/continuity/DESIGN.md',
            'experiments/continuity/verify.py', 'experiments/continuity/evidence.js',
            *('src/continuity/'+key+'.js' for key in
              ('needs','readout','projection','receipts','session'))),
    '11R': ('src/renewal/world.js','src/renewal/single.js','src/renewal/notebook.js',
            'src/renewal/stream.js','src/renewal/demand.js','experiments/continuity/verify.py',
            'experiments/renewal/verify.py','experiments/wake/verify.py','experiments/wake/stats.js',
            'experiments/replication/WAKE.md','experiments/replication/cohort.js',
            'experiments/replication/restart.js','experiments/replication/verify_restart.py'),
    '12': ('src/renewal/world.js','src/renewal/single.js','src/renewal/notebook.js',
           'experiments/continuity/verify.py','experiments/renewal/verify.py')
}
FOLDERS = {'06R': ('longitudinal','receipts'), '11R': (), '12': ('adaptation',)}
SUFFIXES = {'.js','.mjs','.md','.py'}
TAG = re.compile(r'[A-Za-z0-9][A-Za-z0-9_-]*')
SAFE_ENV = ('PATH','HOME','USERPROFILE','SYSTEMROOT','SystemRoot','TEMP','TMP','TMPDIR',
            'LANG','LC_ALL','COMSPEC','PATHEXT')
def require(ok, reason):
    if not ok: raise ValueError(reason)

def sha(value):
    return hashlib.sha256(value).hexdigest()

def read(path):
    return json.loads(path.read_bytes())

def exclusive(path, value):
    with path.open('x',encoding='utf-8') as file:
        json.dump(value,file,ensure_ascii=False,sort_keys=True,indent=2)
        file.flush()
        os.fsync(file.fileno())

def clock_ms():
    return time.time_ns()//1_000_000

def calendar(start):
    require(re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z',start),'Use a UTC minute, YYYY-MM-DDTHH:MM:00Z')
    t=datetime.strptime(start,'%Y-%m-%dT%H:%M:00Z').replace(tzinfo=timezone.utc)
    return [int((t+timedelta(hours=n)).timestamp()*1000) for n in (0,*OFFSETS)]

def utc(ms):
    return datetime.fromtimestamp(ms/1000,timezone.utc).strftime('%Y-%m-%dT%H:%M:00Z')

def change_calendar(path, text, releases):
    if path.endswith('/schedule.js'):
        revised,count=re.subn(r"'2026-12-1[67]T\d\d:\d\d:00Z'",lambda _,it=iter(releases):repr(utc(next(it))),text)
        require(count==6,'Unexpected JS calendar')
        return revised
    if path.endswith('longitudinal/verify.py'):
        dates=repr([utc(t)[:16] for t in releases])
        revised,count=re.subn(r'^calendar=\[.*?\]$', 'calendar='+dates,text,flags=re.M)
        require(count==1,'Unexpected verification calendar')
        return revised
    return text

def isolate_key(text):
    # Drop the old environment and .env.local fallback entirely in this copy.
    start=text.index('import { setTimeout as pause }')
    left=text.index('export function readKey()')
    right=text.index('export function flash(')
    guard="""export function readKey() {
  const key=process.env.DESIRE_LAPTOP_API_KEY?.trim()
  if(process.env.DESIRE_EXECUTION_SITE!=='ethan-laptop' || !process.env.DESIRE_BATCH_TAG ||
     !key || !/^[!-~]{16,256}$/.test(key))throw Error('Independent Laptop credential required')
  return key
}

"""
    return text[start:left]+guard+text[right:]

def inputs(kind):
    names=list(COMMON+EXTRA[kind])
    for folder in FOLDERS[kind]:
        for f in sorted((REPO/'experiments'/folder).iterdir()):
            if f.suffix in SUFFIXES and f.is_file():names.append(f.relative_to(REPO).as_posix())
    return names

def location(tag):
    require(TAG.fullmatch(tag),'Invalid batch name')
    root=REPO/'runs'/'replication'
    dest=root/tag
    require(dest.resolve()==dest,'No redirected output directories')
    return dest

def prepare(tag,kind,start):
    times=calendar(start)
    require(times[0]>clock_ms(),'Choose a future T0')
    dest=location(tag)
    dest.mkdir(mode=0o700,parents=True,exist_ok=False)
    original={};staged={}
    for name in inputs(kind):
        src=REPO/name
        require(src.resolve()==src and src.is_file(),'Unexpected input file')
        raw=src.read_bytes()
        code=raw.decode('utf8')
        if name=='experiments/flash-api.js':code=isolate_key(code)
        code=change_calendar(name,code,times[1:])
        out=dest/name
        out.parent.mkdir(parents=True,exist_ok=True)
        out.write_bytes(code.encode('utf8'))
        original[name]=sha(raw);staged[name]=sha(out.read_bytes())
    (dest/'package.json').write_bytes(b'{"type":"module","private":true}\n')
    staged['package.json']=sha((dest/'package.json').read_bytes())
    plan={'kind':kind,'tag':tag,'model':'deepseek-flash','locked':clock_ms(),'start':times[0],
          'releases':times[1:] if kind=='06R' else [],'original':original,'files':staged}
    require(plan['locked']<plan['start'],'Staging missed T0; start a fresh batch')
    exclusive(dest/'batch.json',plan)
    digest=sha((dest/'batch.json').read_bytes())
    exclusive(dest/'seal.json',{'digest':digest})
    if kind=='12': run(dest,'adaptation/run.js','prepare')
    if kind=='11R': run(dest,'replication/restart.js','prepare')
    print(json.dumps({'batch':tag,'digest':digest,'T0':utc(plan['start']),
                     'windows':[utc(x) for x in plan['releases']]}))

def load(tag):
    d=location(tag)
    plan=read(d/'batch.json')
    require(plan['tag']==tag and plan['kind'] in FOLDERS,'Unknown batch')
    require(sha((d/'batch.json').read_bytes())==read(d/'seal.json')['digest'],'Batch metadata changed')
    require(plan['locked']<plan['start'],'No prospective seal')
    require(set(plan['files'])==set(plan['original'])|{'package.json'},'Incomplete manifest')
    require(plan['files']['experiments/replication/batch.py']==sha(Path(__file__).read_bytes()),
            'Use the launcher revision that sealed this batch')
    for key,expected in plan['files'].items():
        f=d/key
        require(f.resolve()==f and f.is_relative_to(d) and sha(f.read_bytes())==expected,'Code mismatch: '+key)
    return d,plan

def environment(tag=None):
    env={k:os.environ[k] for k in SAFE_ENV if k in os.environ}
    env.update(PYTHONDONTWRITEBYTECODE='1',PYTHONIOENCODING='utf-8')
    if tag is not None:
        require(os.environ.get('DESIRE_EXECUTION_SITE')=='ethan-laptop','Only the independent Laptop executor may collect')
        key=os.environ.get('DESIRE_LAPTOP_API_KEY','').strip()
        require(bool(re.fullmatch('[!-~]{16,256}',key)),'Missing dedicated Laptop credential')
        env.update(DESIRE_EXECUTION_SITE='ethan-laptop',DESIRE_LAPTOP_API_KEY=key,DESIRE_BATCH_TAG=tag)
    return env

def command(script,*args,paid=False):
    if script.endswith('.py'):
        require(not paid,'Invalid Python transport')
        return [sys.executable,'-B','experiments/'+script,*args]
    guard='readonly' if args and args[0]=='replay' else 'offline'
    return ['node',*(() if paid else ('--import','./experiments/continuity/'+guard+'.mjs')),
            'experiments/'+script,*args]

def run(d,script,*args,paid=False):
    subprocess.run(command(script,*args,paid=paid),cwd=d,env=environment(d.name if paid else None),check=True)

def parallel_collect(d,jobs,t):
    env=environment(d.name)
    processes=[]
    try:
        for name in jobs:
            processes.append(subprocess.Popen(command(name,'collect',str(t),paid=True),cwd=d,env=env))
        statuses=[p.wait() for p in processes]
    except BaseException:
        for p in processes:
            if p.poll() is None:p.terminate()
        for p in processes:p.wait()
        raise
    require(all(code==0 for code in statuses),'Collection incomplete; keep saved answers, do not impute missing actions')

def open_window(meta,step,ms):
    times=[meta['start'],*meta['releases']]
    require(0<=step<len(times),'Unknown visit')
    require(ms>=times[step],'Too early for this visit')
    require(step+1==len(times) or ms<times[step+1],
            'A later visit is already due. Do not compress the calendar or backdate observations.')

def completed(d,step):
    return d/'runs'/('done-'+str(step)+'.json')

def collect_clock(d,meta,step):
    dest=completed(d,step)
    require(not dest.exists(),'Already recorded; use audit instead')
    require(step==0 or completed(d,step-1).is_file(),'Missing preceding phase')
    open_window(meta,step,clock_ms())
    if step==0:
        if not (d/'runs/continuity/origins.json').exists():run(d,'continuity/seed.js','collect',paid=True)
        origins=read(d/'runs/continuity/origins.json')
        require(origins['usage']['first']>=meta['start'] and len(origins['rows'])==300,'Wrong initial sample')
        for program in ('longitudinal/run.js','longitudinal/compact.js'):
            run(d,program,'prepare')
        # Avoid replacing sealed wall-clock metadata if setup was interrupted.
        if (d/'runs/receipts/plan.json').exists():run(d,'receipts/run.js','replay')
        else:run(d,'receipts/run.js','prepare')
        if (d/'runs/forecast/plan.json').exists():run(d,'longitudinal/predict.py','replay')
        else:run(d,'longitudinal/predict.py','register')
    else:
        if step%2==0:
            forecast=read(d/'runs/forecast'/f'prior-{step}.json')
            require(forecast['saved']<meta['releases'][step-1],'Prediction not sealed before the visit')
        jobs={'longitudinal':'longitudinal/run.js','compact-clock':'longitudinal/compact.js'}
        if step in (3,5):
            require((d/'runs/receipts'/f'base-{step}.json').exists(),'Missing shared history snapshot')
            jobs['receipts']='receipts/run.js'
        pending=[name for folder,name in jobs.items() if not (d/'runs'/folder/f'window-{step}.json').exists()]
        if pending:parallel_collect(d,pending,step)
        run(d,'longitudinal/process.py',str(step))
        if step in (2,4):run(d,'receipts/run.js','seed',str(step+1))
        if step in (3,5):
            run(d,'receipts/results.js','export')
            run(d,'receipts/verify.py')
    exclusive(dest,{'phase':step,'finished':clock_ms(),'scheduled':meta['start'] if step==0 else meta['releases'][step-1]})

def audit(d,meta):
    if meta['kind']=='11R':
        run(d,'replication/restart.js','replay')
        run(d,'replication/verify_restart.py')
        return
    if meta['kind']=='12':
        run(d,'adaptation/run.js','replay')
        run(d,'adaptation/verify.py')
        return
    require(completed(d,6).is_file(),'All six visits required for final scoring')
    for name in ('continuity/seed.js','longitudinal/run.js','longitudinal/compact.js','receipts/run.js','receipts/results.js'):
        run(d,name,'replay')
    for name in ('longitudinal/verify.py','longitudinal/tables.py','receipts/verify.py'):run(d,name)
    run(d,'longitudinal/predict.py','replay')

def main():
    require(__debug__,'Python assertions must be enabled')
    parser=argparse.ArgumentParser(description=__doc__)
    subs=parser.add_subparsers(dest='op',required=True)
    for mode in ('prepare','status','seed','visit','sample','wake','audit'):
        p=subs.add_parser(mode)
        p.add_argument('tag')
        if mode=='prepare':
            p.add_argument('kind',choices=['06R','11R','12'])
            p.add_argument('startUTC')
        if mode=='visit':p.add_argument('step',type=int,choices=range(1,7))
        if mode in ('seed','visit','sample','wake'):p.add_argument('--authorized-laptop',required=True,action='store_true')
    args=parser.parse_args()
    if args.op=='prepare':return prepare(args.tag,args.kind,args.startUTC)
    d,meta=load(args.tag)
    if args.op=='status':
        pause=d/'runs/restart/paused.json'
        if pause.exists():
            snapshot=read(pause)
            print(json.dumps({'dormant':len(snapshot['captured']),
                'earliestWakeUTC':datetime.fromtimestamp(snapshot['openAt']/1000,timezone.utc).isoformat(),
                'wakeComplete':(d/'runs/restart/study.json').exists()}))
        print(json.dumps({'batch':meta['tag'],'kind':meta['kind'],'digest':read(d/'seal.json')['digest'],
             'T0':utc(meta['start']),'windows':[utc(t) for t in meta['releases']],
             'completePhases':[i for i in range(7) if completed(d,i).exists()],
             'sampleComplete':(d/'runs/adaptation/study.json').is_file()}))
        return
    if args.op=='audit':return audit(d,meta)
    modes={'06R':('seed','visit'),'11R':('seed','wake'),'12':('sample',)}
    require(args.op in modes[meta['kind']],'Phase does not belong to this batch')
    lock=d/'collect.lock'
    lock.mkdir(mode=0o700)
    try:
        if meta['kind']=='11R':
            open_window(meta,0,clock_ms())
            paused=d/'runs/restart/paused.json'
            if args.op=='seed':require(not paused.exists(),'Cohort already sealed')
            else:
                require(paused.exists() and clock_ms()>=read(paused)['openAt'],'No fresh event yet')
                require(not (d/'runs/restart/study.json').exists(),'Already recorded')
            run(d,'replication/restart.js',args.op,paid=True)
        elif args.op=='sample':
            open_window(meta,0,clock_ms())
            require(not (d/'runs/adaptation/study.json').exists(),'Already recorded')
            run(d,'adaptation/run.js','collect',paid=True)
        else:collect_clock(d,meta,args.step if args.op=='visit' else 0)
    finally:lock.rmdir()

if __name__=='__main__':
    os.umask(0o077)
    main()
