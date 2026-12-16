"""Create a separate, allow-listed local archive of the continuity research."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
from tempfile import TemporaryDirectory
from hashlib import sha256
import json,os,re,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
OUTPUT=ROOT/'runs/Desire-Continuity-replication.zip'
STUDIES=['pausing','span','tendency','receipts','continuity','availability','transfer','opportunity','longitudinal','wording','renewal','readback','coverage','depth','authorship','wake']
INPUTS=STUDIES+['forecast','compact-clock','durability']
EXTENSIONS={'.js','.mjs','.py','.md'}
EXTRA=['experiments/flash-api.js','experiments/fit/tasks.js','experiments/memory/analysis.js',
       'experiments/memory/stats.js','experiments/memory/world.js','project/replicate.py']
HELP="""Desire · 选择、反馈和长期运行研究

请解压到新的空目录。在解压根目录运行 python3 -B experiments/continuity/audit.py
建议使用支持 Object.groupBy 的新版 Node.js 及 Python 3.10 或以上。复算只用内置库。
无需 npm 安装、模型密钥或网络。审计用已有回答还原每条请求、动作、工件和状态。
不执行 collect。目录中保留了原始研究代码，collect 是会调用付费服务的采集模式。
摘要采用 SHA-256。所有实验资料均为本地合成环境中的证据。不要把模拟工作台的运行时间
与模型实际活跃时间混淆。抽样重复使用了起点，不能把模型调用数当成独立样本。
05 首次统计曾发生格式转换错误，复算采用 experiments/continuity/REPAIR.md 所述的离线修订。
查看各 experiments 子目录的设计文件，以及 runs 中相应目录的 CSV 和 JSON。
没有附上密钥、私人对话、后台任务、系统配置、真实用户项目或依赖目录。
"""
TOKEN=re.compile(rb'(?:sk-[a-zA-Z0-9_-]{20,}|(?i:bearer)\s+[a-zA-Z0-9._-]{18,})')
def safe(path):
    return bool(path.parts) and not path.is_absolute() and all(not s.startswith('.') and '\\' not in s for s in path.parts)
def select(root=ROOT):
    files=set(map(Path,EXTRA))
    for folder in ['src/continuity','src/renewal','experiments/durability',*('experiments/'+s for s in STUDIES)]:
        path=root/folder
        assert path.is_dir() and not path.is_symlink()
        for item in path.rglob('*'):
            if item.suffix in EXTENSIONS and item.is_file():files.add(item.relative_to(root))
    for name in INPUTS:
        path=root/'runs'/name
        assert path.is_dir() and not path.is_symlink()
        assert not list(path.glob('*.lock')),'Active collection '+name
        for item in path.rglob('*'):
            rel=item.relative_to(path)
            if (len(rel.parts)==1 and item.suffix in ('.json','.csv')) or (
                rel.parts[0] in ('store','calls') and item.suffix=='.json'):
                files.add(item.relative_to(root))
    for item in files:
        local=root/item
        assert safe(item) and local.is_file() and not local.is_symlink() and local.resolve()==local
    return sorted(files)
def validate_data(name,raw):
    assert not TOKEN.search(raw),'Key-like content in '+name
    if name.startswith('runs/'):
        assert b'/Users/' not in raw and b'DEEPSEEK_API_KEY' not in raw and b'reasoning_content' not in raw,name
    if '/calls/' in name:
        reply=json.loads(raw)['reply']
        assert set(reply)<=set('model text input output reasoning cached finish'.split())
def add(z,name,raw):
    spec=ZipInfo(name,date_time=(2026,12,16,0,0,0))
    spec.external_attr=0o100600<<16
    z.writestr(spec,raw,compress_type=ZIP_DEFLATED,compresslevel=6)
def complete():
    for d in ('wording','renewal','readback','coverage','depth','authorship','wake'):
        assert (ROOT/'runs'/d/'study.json').is_file() and (ROOT/'runs'/d/'usage.json').is_file()
    assert json.loads((ROOT/'runs/longitudinal/summary.json').read_bytes())['complete']
    assert (ROOT/'runs/forecast/score-6.json').is_file()
    assert (ROOT/'runs/receipts/analysis-5.json').is_file()
    assert (ROOT/'runs/tendency/study.json').is_file()
    assert (ROOT/'runs/span/study.json').is_file()
    assert (ROOT/'runs/continuity/costs.json').is_file()
    for d in ('longitudinal','compact-clock'):
        assert len(list((ROOT/'runs'/d).glob('window-*.json')))==6
def pack():
    complete()
    files=select()
    with TemporaryDirectory(dir=OUTPUT.parent) as temp:
        tmp=Path(temp)/'candidate.zip'
        manifest={}
        with ZipFile(tmp,'w',allowZip64=True) as z:
            for path in files:
                name=str(path)
                raw=(ROOT/path).read_bytes()
                validate_data(name,raw)
                add(z,name,raw)
                manifest[name]=sha256(raw).hexdigest()
            add(z,'START.txt',HELP.encode())
            add(z,'SHA256SUMS.json',(json.dumps(manifest,sort_keys=True,indent=1)+'\n').encode())
        os.chmod(tmp,0o600)
        validate(tmp)
        os.replace(tmp,OUTPUT)
    print('Included',len(files),'files, zip bytes',OUTPUT.stat().st_size)
def validate(file,extract=None):
    with ZipFile(file) as z:
        sums=json.loads(z.read('SHA256SUMS.json'))
        names=z.namelist()
        assert len(names)==len(set(names)) and set(names)==set(sums)|{'START.txt','SHA256SUMS.json'}
        assert z.read('START.txt')==HELP.encode()
        assert set(sums)=={str(p) for p in select()}
        for name,sig in sums.items():
            assert safe(Path(name))
            raw=z.read(name)
            validate_data(name,raw)
            assert sha256(raw).hexdigest()==sig and raw==(ROOT/name).read_bytes(),name
            if extract:
                copy=extract/name
                copy.parent.mkdir(parents=True,exist_ok=True)
                copy.write_bytes(raw)
    print('Local allow-list, file names, contents and hashes verified.',flush=True)
def check_copy():
    with TemporaryDirectory() as scratch:
        test=Path(scratch)
        validate(OUTPUT,test)
        subprocess.run([sys.executable,'-B','experiments/continuity/audit.py'],cwd=test,check=True,
                       env={'PATH':os.environ['PATH'],'PYTHONIOENCODING':'utf-8'})
    print('Offline reproduction from a clean extracted copy passed.')
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Python assertions required')
    {'build':pack,'check':lambda:validate(OUTPUT),'replay':check_copy}[sys.argv[1]]()
