"""Replay the two primary protocols and their diagnostic follow-ups, offline."""
from pathlib import Path
import hashlib
import os
import subprocess
import json
import sys
from shutil import which

root=Path(__file__).resolve().parents[1]
node=which('node')
if not node: raise SystemExit('Node.js 24 or newer is needed for the replay.')
manifest=root/'SHA256SUMS.json'
if manifest.exists():
    expected=json.loads(manifest.read_text())
    for path,key in expected.items():
        if hashlib.sha256((root/path).read_bytes()).hexdigest()!=key:
            raise SystemExit('Checksum mismatch: '+path)
    print(f'Validated {len(expected)} archived files.',flush=True)
commands=[
    ['state/run.js','replay'],
    ['state/order.js','replay'],
    ['state/export.js'],
    ['memory/run.js','replay'],
    ['memory/repair.js','replay'],
    ['memory/export.js'],
    ['memory/mentions.js'],
]
env={k:v for k,v in os.environ.items() if k not in ('DEEPSEEK_API_KEY','NODE_OPTIONS')}
for program,*args in commands:
    print('Verifying',program,flush=True)
    subprocess.run([node,'--import',str(root/'research/replay-offline.mjs'),str(root/'experiments'/program),*args],
                   cwd=root,env=env,check=True,stdout=subprocess.DEVNULL)
for file in ['state_verify.py','memory_verify.py']:
    subprocess.run([sys.executable,str(root/'research'/file)],cwd=root,env=env,check=True)
print('Offline reproduction passed.')
