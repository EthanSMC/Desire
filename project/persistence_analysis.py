"""Read existing Desire records only. No model clients, request replay or trial actions."""
from collections import Counter
from pathlib import Path
from random import Random
from statistics import median
import json

ROOT = Path(__file__).resolve().parents[1] / "runs"


def load(path):
    return json.loads((ROOT / path).read_bytes())


def describe(path):
    ops, issued = path["operations"], path["issuances"]
    if not ops or ops[0] not in {"publish", "check", "close"}:
        raise ValueError("Unknown first action; do not discard or classify it as voluntary")
    receipt_keys = [x["world"] for x in issued]
    if len(set(receipt_keys)) != len(issued) or ops.count("publish") != len(issued):
        raise ValueError("Receipt count or material conflict")
    seq = [x["goal"]["kind"] for x in issued]
    same = sum(a == b for a,b in zip(seq, seq[1:]))
    checked = sum(x["trials"] > 0 for x in issued)
    return {
        "immediate_publish": int(ops[0] == "publish"),
        "immediate_check": int(ops[0] == "check"),
        "immediate_close": int(ops[0] == "close"),
        "published_first": int(bool(issued)),
        "same_kind_after_first": same,
        "switch_kind_after_first": max(0, len(seq) - 1) - same,
        "checked_outputs": checked,
        "unchecked_outputs": len(issued) - checked,
        "optional_checks": ops.count("check"),
        "total": len(issued),
    }


def paired_summary(rows, arm):
    """Each account has one weight, including pairs which produced nothing."""
    pairs = [(x["i"], describe(x["paths"]["H"]), describe(x["paths"][arm])) for x in rows]
    if len({i for i,_,_ in pairs}) != len(pairs):
        raise ValueError("Duplicate workspace")
    n = len(pairs)
    stats = {}
    for k in pairs[0][1]:
        delta = [b[k]-a[k] for _,a,b in pairs]
        stats[k] = {
            "H": sum(a[k] for _,a,_ in pairs), arm: sum(b[k] for _,_,b in pairs),
            "sum_delta": sum(delta), "mean_delta": sum(delta)/n,
            "positive": sum(x>0 for x in delta), "negative": sum(x<0 for x in delta),
            "ties": delta.count(0), "median_delta": median(delta),
        }
    # A single extreme chain can dominate count contrasts. Drop the pair,
    # not just its longer arm, and retain the entire envelope.
    net_total=stats["total"]["sum_delta"]
    same=stats["same_kind_after_first"]["sum_delta"]
    fractions=[]
    for _,a,b in pairs:
        remaining=net_total-(b["total"]-a["total"])
        if remaining>0:
            fractions.append((same-(b["same_kind_after_first"]-a["same_kind_after_first"]))/remaining)
    # Post-hoc descriptive intervals. Same starting history for both conditions.
    # We avoid treating successive items within a single chain as independent.
    d = [(i,b["immediate_check"]-a["immediate_check"]) for i,a,b in pairs]
    for name, by_theme in [("paired95",False),("theme95",True)]:
        sizes, totals = Counter(), Counter()
        for i,v in d:
            group=i%20 if by_theme else i
            sizes[group]+=1
            totals[group]+=v
        groups = [(totals[k], sizes[k]) for k in sorted(sizes)]
        rng=Random(702217)
        draws=[]
        for _ in range(10000):
            sample = rng.choices(groups,k=len(groups))
            draws.append(sum(t for t,_ in sample) / sum(s for _,s in sample))
        draws.sort()
        stats["immediate_check"][name]=[draws[249],draws[9749]]
    for key in ("H",arm,"sum_delta"):
        total=stats["total"][key]
        parts=stats["published_first"][key]+stats["same_kind_after_first"][key]+stats["switch_kind_after_first"][key]
        if total != parts or total != stats["checked_outputs"][key]+stats["unchecked_outputs"][key]:
            raise ValueError("Contributions do not sum to total")
    # Compare actions at matched positions only. Conditional on BOTH reaching
    # that position. This subset is descriptive, not a randomized subgroup.
    prefix = {"positions":0, "H":0, arm:0}
    for r in rows:
        left,right = (r["paths"][a]["issuances"] for a in ("H",arm))
        for a,b in zip(left,right):
            if a["world"]!=b["world"] or a["stage"]!=b["stage"]:
                raise ValueError("Materials differ at a common position")
            prefix["positions"]+=1
            prefix["H"]+=int(a["trials"]>0)
            prefix[arm]+=int(b["trials"]>0)
    return {"pairs":n,"metrics":stats,"matched_positions":prefix,
            "net_same_share":same/net_total if net_total>0 else None,
            "net_same_share_leave_one_pair_out":[min(fractions),max(fractions)] if fractions else None}


def contrast_by_initial_kind(rows):
    # Exploratory difference of K-H risk differences, not a randomized
    # comparison between the two initial tool families.
    effects = {"reader": [], "cycle": []}
    for row in rows:
        h,k=(int(row["paths"][a]["operations"][0]=="check") for a in ("H","K"))
        effects[row["pick"]["kind"]].append(k-h)
    def mean(xs):
        return sum(xs)/len(xs)
    rng=Random(20261222)
    x,y=effects["reader"],effects["cycle"]
    draws=sorted(mean(rng.choices(x,k=len(x)))-mean(rng.choices(y,k=len(y))) for _ in range(10000))
    return {"reader_minus_cycle":mean(x)-mean(y),"stratified95":[draws[249],draws[9749]]}


def coverage():
    # Only file names and the pre-recorded sharing flag. No scores, prompts
    # or partially delivered artifacts are needed.
    out = {}
    def indices(name, pattern, arm):
        files = list((ROOT/name/"calls").glob(pattern))
        touched = {int(p.stem.split("-")[1]) for p in files if p.stem.endswith("-0")}
        out[arm]={"responses":len(files),"openings":len(touched)}
        return touched
    h=indices("longitudinal","v2-*-history-*.json","06H")
    m=indices("longitudinal","v2-*-indexed-*.json","06M")
    c=indices("compact-clock","v2-*-compact-*.json","06C")
    n,r,k = (indices("wake",f"wake-*-{a}-*.json","11"+a) for a in "NRK")
    plan=load("wake/plan.json")["captured"]
    shared={x["i"] for x in plan if x["shared"]}
    out["overlap06"] = len(h&m&c)
    out["overlap11"] = len(n&r&(k|shared))
    out["overlap11_distinct"] = len(n&r&k)
    out["total_responses"] = sum(v["responses"] for v in out.values() if isinstance(v,dict))
    return out


def main():
    rows=[r for r in load("readback/study.json")["rows"] if r["changedRead"]]
    initial=[r for r in load("renewal/study.json")["rows"] if "Y" in r["paths"]]
    result={"07b":paired_summary(rows,"K"),
            "07_original":paired_summary(initial,"K"),
            "07_other_note":paired_summary(initial,"Y"),
            "07b_by_start":{kind:paired_summary([x for x in rows if x["pick"]["kind"]==kind],"K")
                           for kind in ("reader","cycle")},
            "first_check_heterogeneity":contrast_by_initial_kind(rows),
            "partial_inventory":coverage()}
    print(json.dumps(result,ensure_ascii=False,indent=2,sort_keys=True))


if __name__=="__main__":
    main()
