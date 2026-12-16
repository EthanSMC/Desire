"""Pack only the protocol, code, synthetic study data and human-readable outputs."""
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZIP_DEFLATED

root=Path(__file__).resolve().parents[1]
def names(directory,types):
    return [p for p in (root/directory).rglob('*') if p.is_file() and p.suffix in types and not p.is_symlink()]
paths=names('research',{'.py','.md','.mjs'})
paths+=names('experiments/memory',{'.js','.json','.md','.py'})
paths+=names('experiments/state',{'.js','.json','.md'})
paths+=names('runs/memory',{'.json','.jsonl','.csv'})
paths+=names('runs/state',{'.json','.jsonl','.csv'})
paths+=[root/p for p in [
    'output/pdf/Desire-Study-ZH.pdf','experiments/flash-api.js','experiments/fit/tasks.js',
    'runs/drive/study.json','runs/drive/recovery.json','DRIVE.md','FIT.md',
    'runs/drive/resolved-paths.csv','runs/drive/resolved-summary.json','runs/drive/summary.json',
    'runs/drive/paths.csv','runs/fit-300/pairs.csv','runs/fit-300/screening.csv',
    'runs/fit-300/study.json','runs/fit-300/summary.json','experiments/drive/PLAN.md','experiments/fit/PLAN.md',
    'test/memory.test.js','test/state.test.js'
]]
digest={}
target=root/'runs'/'Desire-replication.zip'
with ZipFile(target,'w',compression=ZIP_DEFLATED,compresslevel=6) as z:
    for p in sorted(set(paths)):
        name=p.relative_to(root).as_posix()
        assert not p.is_symlink() and not any(t.startswith('.') for t in p.relative_to(root).parts)
        data=p.read_bytes()
        if p.suffix!='.pdf' and (re.search(rb'sk-[0-9a-zA-Z_-]{20,}',data) or b'reasoning_content' in data and p.suffix in {'.json','.jsonl'}):
            raise ValueError('Unexpected private material: '+name)
        digest[name]=hashlib.sha256(data).hexdigest()
        z.writestr(name,data)
    start=('Desire · 本地研究复算包\n\n阅读 output/pdf/Desire-Study-ZH.pdf 或 research/RESULTS.md。\n'
           '在解压目录运行 python3 research/reproduce.py 。需要 Node.js 24 或更高及 Python 3.10 或更高。\n'
           '复算采用保存的模型返回。无需安装 npm 包、无需密钥、不会联网调用模型。\n'
           '如需分别检查测试，在解压目录运行 node --test 。不要把其他文件名中的 collect 当作离线命令。\n'
           '研究包含仿真决策和事件库，不含真实用户会话。只根据事件记录及实际操作复核 Agent 行为。\n')
    z.writestr('START.txt',start)
    z.writestr('SHA256SUMS.json',json.dumps(digest,indent=2)+'\n')
with ZipFile(target) as z:
    assert z.testzip() is None
print(len(digest),'files',target.stat().st_size,'bytes')
