"""Rebuild derived tables for any completed studies. Never start an API call."""
from pathlib import Path
import subprocess, os, sys
ROOT=Path(__file__).resolve().parents[2]
DATA=ROOT/'runs'
def run(program,mode='export'):
    subprocess.run(['node','--import','./experiments/continuity/offline.mjs','experiments/'+program+'.js',mode],
        env={'PATH':os.environ['PATH']},cwd=ROOT,check=True)
def main():
    if not __debug__:raise RuntimeError('Use standard Python without -O')
    for name in ('continuity/evidence','continuity/decompose'):run(name)
    if (DATA/'renewal/calls/open-0.json').exists() and len(list((DATA/'renewal/calls').glob('open-*.json')))==300:
        run('renewal/fields')
    closed=True
    for name in ('wording','renewal','readback','coverage','depth','authorship','wake'):
        if not (DATA/name/'study.json').exists():
            closed=False
            continue
        run(name+'/export')
        if name=='depth':run('depth/diagnostics')
        if name=='depth' and (DATA/'depth/pre-retry.json').is_file():
            subprocess.run([sys.executable,'-B','experiments/depth/resume.py','export'],cwd=ROOT,check=True)
        if name=='coverage':run('pausing/replay')
        if name=='renewal':run('renewal/profile')
        if name=='readback' and (DATA/'tendency/plan.json').exists():run('tendency/run','analyze')
        if name=='readback' and (DATA/'span/plan.json').exists():run('span/run','analyze')
    activity=('longitudinal','compact-clock','receipts')
    if any(list((DATA/name).glob('*.lock')) for name in activity):
        print('Real-time window still open. No interim data have been imputed.')
        return
    run('longitudinal/report')
    if (DATA/'receipts/window-3.json').exists():run('receipts/results')
    if closed and (DATA/'compact-clock/window-6.json').exists() and (DATA/'receipts/window-5.json').exists():
        run('continuity/meter')
    else:print('Amounts available from closed datasets only. Use node experiments/continuity/meter.js to view request counts in flight.')
if __name__=='__main__':main()
