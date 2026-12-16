"""No network, no API key and no regeneration: compare all saved artifacts."""
import subprocess, sys, os
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]
def call(*args):
    env={'PATH':os.environ['PATH'],'PYTHONIOENCODING':'utf-8','PYTHONDONTWRITEBYTECODE':'1'}
    output=subprocess.run(list(args),env=env,cwd=ROOT,stdout=subprocess.PIPE,text=True,check=True)
    return output.stdout
def main():
    if not __debug__:raise RuntimeError('Do not disable assertions')
    for folder,program in [
        ('continuity','seed'),('continuity','derive'),('availability','run'),
        ('transfer','run'),('opportunity','run'),('longitudinal','run'),('longitudinal','compact')
    ]:
        call('node','--import','./experiments/continuity/readonly.mjs',f'experiments/{folder}/{program}.js','replay')
        print('已逐项比对请求、回答、工件与最终状态',folder,program,flush=True)
    call('node','--import','./experiments/continuity/offline.mjs','experiments/continuity/decompose.js','replay')
    for name in ('continuity','availability','transfer','opportunity','longitudinal'):
        print(call(sys.executable,'-B',f'experiments/{name}/verify.py').strip(),flush=True)
    print(call(sys.executable,'-B','experiments/longitudinal/predict.py','replay').strip(),flush=True)
    if (ROOT/'runs/longitudinal/window-1.json').exists():
        print(call(sys.executable,'-B','experiments/longitudinal/tables.py').strip(),flush=True)
    if (ROOT/'runs/receipts/plan.json').is_file():
        call('node','--import','./experiments/continuity/readonly.mjs','experiments/receipts/run.js','replay')
        call('node','--import','./experiments/continuity/offline.mjs','experiments/receipts/results.js','replay')
        print(call(sys.executable,'-B','experiments/receipts/verify.py').strip(),flush=True)
    if (ROOT/'runs/renewal/fields.json').is_file():
        call('node','--import','./experiments/continuity/offline.mjs','experiments/renewal/fields.js','replay')
    for study in ['wording','renewal','readback','coverage','depth','authorship','wake']:
        folder=ROOT/'runs'/study
        if not (folder/'study.json').is_file():continue
        call('node','--import','./experiments/continuity/readonly.mjs',f'experiments/{study}/run.js','replay')
        print(call(sys.executable,'-B',f'experiments/{study}/verify.py').strip(),flush=True)
        print(call('node','--import','./experiments/continuity/offline.mjs',f'experiments/{study}/export.js','replay').strip(),flush=True)
        if study=='depth':call('node','--import','./experiments/continuity/offline.mjs','experiments/depth/diagnostics.js','replay')
        if study=='depth' and (folder/'pre-retry.json').is_file():
            print(call(sys.executable,'-B','experiments/depth/resume.py','replay').strip(),flush=True)
        if study=='renewal':
            print(call('node','--import','./experiments/continuity/offline.mjs','experiments/renewal/profile.js','replay').strip(),flush=True)
    if (ROOT/'runs/wake/plan.json').is_file() and not (ROOT/'runs/wake/study.json').is_file():
        call('node','--import','./experiments/continuity/readonly.mjs','experiments/wake/run.js','replay')
        print(call(sys.executable,'-B','experiments/wake/verify.py').strip(),flush=True)
    if (ROOT/'runs/pausing/summary.json').is_file():
        call('node','--import','./experiments/continuity/offline.mjs','experiments/pausing/replay.js','replay')
        print(call(sys.executable,'-B','experiments/pausing/verify.py').strip(),flush=True)
    if (ROOT/'runs/tendency/plan.json').is_file():
        call('node','--import','./experiments/continuity/offline.mjs','experiments/tendency/run.js','replay')
        print(call(sys.executable,'-B','experiments/tendency/verify.py').strip(),flush=True)
    if (ROOT/'runs/span/plan.json').is_file():
        call('node','--import','./experiments/continuity/offline.mjs','experiments/span/run.js','replay')
        print(call(sys.executable,'-B','experiments/span/verify.py').strip(),flush=True)
    if (ROOT/'runs/continuity/costs.json').is_file():
        call('node','--import','./experiments/continuity/offline.mjs','experiments/continuity/meter.js','replay')
    from verify import Audit,load
    for folder,filename,total in [('continuity','origins',300),('continuity','conditions',2635),('availability','health',930),
          ('transfer','initial',300),('opportunity','frames',1200)]:
        Audit(folder).csv_check(filename+'.csv',total)
    extra=Audit('opportunity')
    extra.csv_check('recovery.csv',sum(len(r['next']) for r in load(extra.path/'study.json')['rows']))
    print('导出表行数与研究分母一致。全程离线，无重采样请求。')
if __name__=='__main__':main()
