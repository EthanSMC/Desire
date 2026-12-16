"""Analyse one completed visit on demand, offline. This cannot start or schedule a collection."""
from pathlib import Path
import os,sys,subprocess,json
ROOT=Path(__file__).resolve().parents[2]
def once(*args):
    subprocess.run(list(args),check=True,cwd=ROOT,env={'PATH':os.environ['PATH'],'PYTHONIOENCODING':'utf-8'})
def main():
    step=int(sys.argv[1])
    assert step in range(1,7)
    for d in ('longitudinal','compact-clock'):
        path=ROOT/'runs'/d
        assert not list(path.glob('*.lock')),'Still collecting '+d
        assert {f.name for f in path.glob('window-*.json')}=={f'window-{j}.json' for j in range(1,step+1)}
        assert len(json.loads((path/f'window-{step}.json').read_bytes())['rows'])==300
    if step%2:once(sys.executable,'-B','experiments/longitudinal/predict.py','freeze')
    once(sys.executable,'-B','experiments/longitudinal/verify.py')
    once('node','--import','./experiments/continuity/offline.mjs','experiments/longitudinal/report.js')
    if not step%2:once(sys.executable,'-B','experiments/longitudinal/predict.py','evaluate')
    once(sys.executable,'-B','experiments/longitudinal/tables.py')
if __name__=='__main__':main()
