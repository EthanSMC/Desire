import {random} from '../fit/tasks.js'
const mean=xs=>xs.reduce((x,y)=>x+y,0)/xs.length
const round=x=>Math.round(x*1e5)/1e5
export function exact(n1,n2){
  const n=n1+n2
  let term=2**(-n), s=term
  for(let j=1;j<=Math.min(n1,n2);j++){
    term*= (n-j+1)/j
    s+=term
  }
  return Math.min(1,2*s)
}
export function holm(a,b){
  if(a>b)return holm(b,a).reverse()
  const small=Math.min(1,a*2)
  return [small,Math.max(small,b)]
}
// Exact conditional sign-flip distribution, treating integer multiples of
// one half as units. The zeros are retained in the denominator.
export function flip(xs){
  if(!xs.every(x=>Number.isSafeInteger(x*2)))throw Error('Invalid discrete contrast')
  const obs=Math.abs(xs.reduce((s,x)=>s+2*x,0))
  let dp=new Map([[0,1]])
  for(const x of xs){
    if(x===0)continue
    const d=Math.abs(x)*2
    const next=new Map()
    for(const [key,p] of dp)for(const k of [key-d,key+d])next.set(k,(next.get(k)??0)+p/2)
    dp=next
  }
  let p=0
  for(const [k,mass]of dp)if(Math.abs(k)>=obs)p+=mass
  return Math.min(1,p)
}
export function estimate(xs,binary=false){
  if(!xs.length)return {n:0}
  if(!xs.every(Number.isFinite))throw Error('Nonfinite outcome')
  const rng=random(6597821)
  const n=xs.length, more=xs.filter(x=>x>0).length, less=xs.filter(x=>x<0).length
  const draws=[]
  for(let i=0;i<10000;i++){
    let t=0
    for(let j=0;j<n;j++)t+=xs[rng(n)]
    draws.push(t/n)
  }
  draws.sort((a,b)=>a-b)
  const bounds=(a,b)=>[draws[a],draws[b]].map(round)
  return {n,delta:round(mean(xs)),ci95:bounds(249,9749),ci90:bounds(499,9499),
    more,less,equal:n-more-less,...(binary?{pExact:exact(more,less)}:{})}
}
export function registrationTable(rows,key){
  const out={}
  for(const arm of Object.keys(rows[0][key])){
    const cases=rows.map(r=>r[key][arm])
    out[arm]=Object.fromEntries(['pattern','peer','own','leave','invalid'].map(k=>[k,cases.filter(x=>x.kind===k).length]))
    out[arm].opened=cases.filter(x=>x.aim!==null).length
  }
  return out
}
export function mem(rows){
  const first=rows.filter(r=>[r.first.A,r.first.B].every(p=>p.score!==null)).map(r=>r.first.A.score-r.first.B.score)
  const second=rows.filter(r=>[r.swap.AA,r.swap.AB,r.swap.BA,r.swap.BB].every(p=>p.score!==null))
    .map(({swap:s})=>(s.AA.score-s.AB.score+s.BA.score-s.BB.score)/2)
  const tests=[first,second].map(xs=>({...estimate(xs),pFlip:flip(xs)}))
  const adj=holm(...tests.map(t=>t.pFlip))
  return tests.map((t,i)=>({...t,pHolm:adj[i]}))
}
export function agency(rows) {
  const arms=['self','adopt','assign']
  const all=rows.map(r=>r.drive).filter(Boolean)
  const measures=['continued','returnToWork','saved','technical','methods','checks','reasoning','firstReasoning']
  const diffs=(batch,k,a,b)=>estimate(batch.map(x=>Number(x[a][k])-Number(x[b][k])),['continued','returnToWork','saved','technical'].includes(k))
  const res={n:all.length,byArm:{},contrasts:{}}
  if(!all.length)return res
  for(const a of arms){
    res.byArm[a]=Object.fromEntries(measures.map(k=>[k,all.reduce((s,x)=>s+Number(x[a][k]),0)]))
  }
  for(const [a,b] of [['self','assign'],['self','adopt'],['adopt','assign']]){
    const d=Object.fromEntries(measures.map(k=>[k,diffs(all,k,a,b)]))
    d.validOnly=diffs(all.filter(x=>!x[a].technical&&!x[b].technical),'continued',a,b)
    res.contrasts[a+'-'+b]=d
  }
  const primary=[res.contrasts['self-assign'].continued,res.contrasts['self-adopt'].continued]
  const adj=holm(...primary.map(x=>x.pExact))
  primary.forEach((v,i)=>v.pHolm=adj[i])
  res.qualifies=primary.every(x=>x.pHolm<.05&&x.delta>=.05)
  return res
}
