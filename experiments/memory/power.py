"""Exact conditional McNemar power for planning *new* paired samples. No API."""
from functools import lru_cache
from math import lgamma, log, exp, fsum
from pathlib import Path
import json

ALPHA = .025  # conservative first Holm cutoff, two equal-priority tests


def pmf(n, k, p):
    if k < 0 or k > n:
        return 0.
    if p in (0,1):
        return float(k == p*n)
    return exp(lgamma(n+1)-lgamma(k+1)-lgamma(n-k+1)+k*log(p)+(n-k)*log(1-p))


def cdf(n, k, p):
    if k<0: return 0.
    if k>=n: return 1.
    if p==0: return 1.
    if p==1: return 0.
    if k > n*p: return max(0., 1.-cdf(n,n-k-1,1.-p))
    a=pmf(n,k,p)
    total=a
    for j in range(k,0,-1):
        a*= j/(n-j+1)*(1.-p)/p
        total+=a
        if a<1e-17: break
    return total


@lru_cache(None)
def critical(m):
    # Low tail of the exact two-sided conditional null rejection region.
    low,hi=-1,m//2+1
    while hi-low>1:
        k=(low+hi)//2
        if 2*cdf(m,k,.5)<=ALPHA: low=k
        else: hi=k
    return low


@lru_cache(None)
def conditional(m,p):
    k=critical(m)
    if k<0:return 0.
    # Count only rejection in the hypothesized direction.
    return cdf(m,k,1-p)


def power(n, discordance, diff):
    assert 0<=diff<=discordance<=1 and discordance>0
    p=(discordance+diff)/(2*discordance)
    # m ~ Binomial(n, discordance), conditionally a win has probability p.
    ms=((m,pmf(n,m,discordance)) for m in range(n+1))
    return fsum(prob*conditional(m,p) for m,prob in ms if prob>1e-15)


def plan(discordance, diff=.05):
    # First conservative 50-block grid crossing. Not a claim of exact minimality.
    candidates=[50]
    while power(candidates[-1],discordance,diff)<.90:
        candidates.append(2*candidates[-1])
    low=0
    hi=candidates[-1]//50
    while hi-low>1:
        mid=(low+hi)//2
        if power(mid*50,discordance,diff)<.9: low=mid
        else: hi=mid
    return hi*50


def main():
    for n in range(1,60):
        assert abs(sum(pmf(n,i,.2) for i in range(n+1))-1)<1e-10
        assert 2*cdf(n,critical(n),.5)<=ALPHA+1e-12
        assert 2*cdf(n,critical(n)+1,.5)>ALPHA
    assert 2*power(300,.2,0)<=ALPHA+1e-10
    results=[]
    for q in [.1,.2,.3,.4]:
        target=plan(q)
        results.append(dict(discordance=q, power_at_300=round(power(300,q,.05),5),
          power_at_200=round(power(200,q,.05),5),pairs_for_90=target,
          nominal_power=round(power(target,q,.05),5)))
    output={'test':'two-sided exact paired test, correct direction', 'alpha':ALPHA, 'effect':.05,
      'note':'Per-contrast significance only. Does not guarantee observed effect above the engineering threshold.',
      'rows':results}
    path=Path(__file__).with_name('power.json')
    path.write_text(json.dumps(output,indent=2)+'\n')
    print(json.dumps(output,indent=2))


if __name__=='__main__': main()
