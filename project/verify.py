"""Offline audit of the original Desire batches, without updating local results."""
from collections import defaultdict
import csv
from hashlib import sha256
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BATCHES = ("flash-pilot", "fit", "fit-named", "fit-single", "fit-300",
           "drive", "state", "memory")


def check(ok, message):
    if not ok:
        raise ValueError(message)


def check_links():
    count = 0
    for folder in ("", "project", "research", "experiments"):
        files = ROOT.glob("*.md") if not folder else (ROOT / folder).rglob("*.md")
        for doc in files:
            for link in re.findall(r'\]\(([^)]+)\)', doc.read_text(encoding="utf-8")):
                url = urlsplit(link)
                if url.scheme or not url.path:
                    continue
                target = (doc.parent / unquote(url.path)).resolve()
                check(target.is_relative_to(ROOT) and target.exists(),
                      f"{doc.relative_to(ROOT)} 需要本机文件 {url.path}")
                count += 1
    print(f"项目资料 · {count} 个相对链接均能找到文件或目录。", flush=True)


def check_archive():
    with ZipFile(ROOT / "runs/Desire-replication.zip") as z:
        manifest = json.loads(z.read("SHA256SUMS.json"))
        files = z.namelist()
        check(len(files) == len(set(files)) and
              set(files) == set(manifest) | {"SHA256SUMS.json", "START.txt"},
              "复算包的文件与清单不匹配")
        z.read("START.txt")
        for name, digest in manifest.items():
            path = (ROOT / name).resolve()
            check(path.is_relative_to(ROOT) and not name.startswith("project/")
                  and not any(p.startswith(".") for p in Path(name).parts),
                  f"复算包中有不应收录的路径 {name}")
            check(sha256(z.read(name)).hexdigest() == digest, f"压缩包校验失败 {name}")
            check(sha256(path.read_bytes()).hexdigest() == digest,
                  f"当前项目与归档版本存在差异 {name}")
    print(f"复算包 · {len(manifest):,} 个文件与校验清单及本机版本一致。", flush=True)


def table(relative):
    with (ROOT / "runs" / relative).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def check_pairs():
    screened = table("fit-300/screening.csv")
    pairs = table("fit-300/pairs.csv")
    paths = table("drive/resolved-paths.csv")
    reviewed = table("state/review.csv")
    ids = [p["候选号"] for p in pairs]
    check(len(screened) == 494 and len(set(ids)) == len(ids) == 300 and
          ids == [r["候选号"] for r in screened if r["纳入"] == "是"],
          "候选筛选与配对不符")
    check(len(paths) == 2 * len(pairs), "调查路径缺失或多余")
    complete = {}
    for i, p in enumerate(pairs):
        both = True
        for arm, row in zip(("首选", "另一项"), paths[2*i:2*i+2]):
            check(row["分支"] == arm and row["项目"] == p[arm+"项目"] and
                  row["配对"] == p["序号"] == str(i+1) and row["原候选编号"] == ids[i],
                  f"第 {i+1} 对的调查与筛选记录不符")
            both &= row["完成调查并提交"] == "是"
        if both:
            complete[ids[i]] = {p["首选项目"], p["另一项项目"]}
    check(len(reviewed) == len(complete) == 265 and
          {r["候选编号"]: {r["第一份"], r["第二份"]} for r in reviewed} == complete,
          "归档的报告与双方均完成的项目不符")
    embedded = html.unescape((ROOT / "project/local/drive.html").read_text(encoding="utf-8"))
    match = re.search(r'<script type="application/json" id="dx-pairs">(.*?)</script>', embedded, re.S)
    compact = json.loads((ROOT / "runs/drive/resolved-compact.json").read_bytes())
    check(match and json.loads(match[1]) == compact and [str(p["id"]) for p in compact] == ids,
          "交互回放与恢复后的调查记录不符")
    print("调查 · 494 对候选、300 对入选、600 场回放和 265 对归档逐项对应。", flush=True)


def check_proposals():
    registrations = table("memory/registrations.csv")
    paths = table("memory/pursuit.csv")
    goals = {(r["场景"], r["分支"]): r["登记文本"] for r in registrations
             if r["阶段"] == "初次" and r["登记文本"]}
    groups = defaultdict(list)
    for row in paths:
        key = (row["场景"], row["经历组"])
        check(goals.get(key) == row["同一项目原文"], f"场景 {key[0]} 的提案原文不同")
        groups[key].append(row["分支"])
    check(len(registrations) == 3900 and len(groups) == 264 and
          {k[0] for k in goals} == {k[0] for k in groups} and
          all(sorted(arms) == ["adopt", "assign", "self"] for arms in groups.values()),
          "立项与三组追踪路径不符")
    print("记忆 · 3,900 条登记、264 份入选提案、792 条路径逐项对应。", flush=True)


def replay(temp):
    # Only copy replay inputs and reference outputs. No environment files, chat,
    # node_modules or private notebook are required inside this directory.
    shutil.copyfile(ROOT / "package.json", temp / "package.json")
    for folder in ("src", "experiments", "research", *("runs/" + b for b in BATCHES)):
        for path in (ROOT / folder).rglob("*"):
            if path.suffix not in {".js", ".mjs", ".py", ".md", ".json", ".jsonl", ".csv"}:
                continue
            relative = path.relative_to(ROOT)
            if path.is_symlink() or any(s.startswith(".") for s in relative.parts):
                continue
            dest = temp / relative
            dest.parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(path, dest)
    env = {"PATH": os.environ["PATH"], "PYTHONIOENCODING": "utf-8"}
    node = ["node", "--import", "./research/replay-offline.mjs"]
    stages = (
        ("Llama 与 Flash", ["replay.js", "flash-run.js replay"]),
        ("初始答题与扩样", ["fit/run.js replay", "fit/run.js replay named",
                         "fit/run.js replay single", "fit/analyze.js",
                         "fit/scale.js replay", "fit/results.js"]),
        ("调查与格式恢复", ["drive/run.js replay", "drive/summarize.js",
                        "drive/recover.js replay", "drive/summarize.js resolved"]),
    )
    for label, commands in stages:
        for command in commands:
            subprocess.run([*node, *("experiments/" + command).split()], cwd=temp,
                           env=env, check=True, stdout=subprocess.DEVNULL)
        print(f"{label} · 离线重放通过。", flush=True)
    for program in ("research/reproduce.py", "experiments/memory/power.py"):
        subprocess.run([sys.executable, program], cwd=temp, env=env, check=True,
                       stdout=subprocess.DEVNULL)
    # Detect any re-export that silently differs from the saved artifact.
    for path in [*(temp / "runs").rglob("*"), temp / "experiments/memory/power.json"]:
        if path.is_file():
            original = ROOT / path.relative_to(temp)
            check(original.is_file() and path.read_bytes() == original.read_bytes(),
                  f"离线复算与保存结果不同 {path.relative_to(temp)}")
    print("状态、记忆与样本量 · 双重复核通过，导出文件与保存结果一致。", flush=True)


if __name__ == "__main__":
    try:
        check_pairs()
        check_proposals()
        check_archive()
        with TemporaryDirectory(prefix="desire-replay-") as work:
            replay(Path(work))
        check_links()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"核验未通过 · {error}")
    print("本地项目核验通过。未调用模型，原始数据未改写。")
