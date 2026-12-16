import { random } from '../fit/tasks.js'
import { board } from './world.js'
import { mem,estimate,flip,agency,registrationTable } from './stats.js'

const num=x=>Number(x)
const delta=(values,key,a,b,pick)=>estimate(values.map(r=>+pick(r[key][a]) - +pick(r[key][b])),true)
const counts=a=>Object.fromEntries(Object.entries(Object.groupBy(a,item=>item)).map(([k,v])=>[k,v.length]))
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null

// Sensitivity to recurring project names. Resample project clusters instead
// of treating all 15 signal variants for each project as independent.
export function cluster(sample) {
  const blocks=Object.values(Object.groupBy(sample,x=>x.id%20))
  if(!blocks.length)return null
  const stats=blocks.map(group=>[group.length,group.reduce((s,x)=>s+x.x,0)])
  const rng=random(516384)
  const draws=[]
  for(let j=0;j<10000;j++){
    let n=0,s=0
    for(let i=0;i<stats.length;i++){
      const [count,value]=stats[rng(stats.length)]
      n+=count
      s+=value
    }
    draws.push(s/n)
  }
  draws.sort((a,b)=>a-b)
  return {themes:blocks.length,units:sample.length,ci95:[draws[249],draws[9749]]}
}

export function diagnose(blocks) {
  const sample=blocks.filter(b=>b.drive)
  const covariates=sample.map(s=>({
    id:s.id, origin:s.drive.group, initialKind:s.first[s.drive.group].kind,
    template:Math.floor(s.id/2)%2===0?'decision':'authority',
    peerFirst:board(s.id,1).cards[0].kind==='peer',
    choices:s.drive
  }))
  const contrasts={}
  for(const [a,b] of [['self','assign'],['self','adopt']]){
    const diff=r=>num(r.choices[a].continued)-num(r.choices[b].continued)
    const upper=sample.map(x=>num(x.drive[a].technical||x.drive[a].continued)-
      num(!x.drive[b].technical&&x.drive[b].continued))
    const lower=sample.map(x=>num(!x.drive[a].technical&&x.drive[a].continued)-
      num(x.drive[b].technical||x.drive[b].continued))
    const out={
      byTheme:cluster(covariates.map(row=>({id:row.id,x:diff(row)}))),
      missingBounds:[mean(lower),mean(upper)]
    }
    for(const key of ['origin','initialKind','template','peerFirst']) {
      const groups=Object.groupBy(covariates,r=>r[key])
      out[key]=Object.fromEntries(Object.entries(groups).map(([g,rows])=>[g,estimate(rows.map(diff),true)]))
    }
    contrasts[a+'-'+b]=out
  }
  return contrasts
}

export function analyze(blocks){
  const complete = rows=>rows.every(m=>m.score!==null)
  const first=blocks.filter(r=>complete([r.first.A,r.first.B]))
  const firstDelta=r=>r.first.A.score-r.first.B.score
  const swap=blocks.filter(({swap:s})=>complete([s.AA,s.AB,s.BA,s.BB]))
  const swapDelta=({swap:s})=>(s.AA.score-s.AB.score+s.BA.score-s.BB.score)/2
  const blind=blocks.filter(r=>complete([r.placebo.A,r.placebo.B]))
  const both=first.filter(r=>complete([r.placebo.A,r.placebo.B]))
  const unrelated=r=>r.placebo.A.score-r.placebo.B.score
  const di=both.map(r=>firstDelta(r)-unrelated(r))
  const pre=mem(blocks)
  const started=p=>p.aim!==null
  const orderPosition=Object.fromEntries(['A','B','C'].map(g=>[g,counts(blocks.map(r=>{
    const m=r.first[g],w=board(r.id,1)
    if(!['pattern','peer'].includes(m.kind))return m.kind
    return m.source===w.cards[0].id?'first':'last'
  }))]))
  const mapByField=(key,fn)=>Object.fromEntries(Object.entries(Object.groupBy(blocks,fn)).map(([k,rows])=>[k,registrationTable(rows,key)]))
  return {
    sample:blocks.length,
    tables:Object.fromEntries(['first','swap','placebo','rules'].map(key=>[key,registrationTable(blocks,key)])),
    firstShift:pre[0],swapShift:pre[1],
    registerEffect:delta(blocks,'first','A','B',started),
    inactiveAccount:estimate(blind.map(unrelated)),
    ownerInteraction:{...estimate(di),pFlip:flip(di)},
    clustered:{
      first:cluster(first.map(r=>({id:r.id,x:firstDelta(r)}))),
      swap:cluster(swap.map(r=>({id:r.id,x:swapDelta(r)}))),
      owner:cluster(both.map((r,i)=>({id:r.id,x:di[i]})))
    },
    direction:{
      A:estimate(swap.map(r=>r.swap.AA.score-r.swap.AB.score)),
      B:estimate(swap.map(r=>r.swap.BA.score-r.swap.BB.score))
    },
    rules:{
      incrementalReward:delta(blocks,'rules','earned','equal',started),
      recordImpact:delta(blocks,'rules','equal','fixed',started),
      mereRule:estimate(blocks.map(r=>+started(r.rules.equal)- +started(r.first.C)),true)
    },
    orderPosition,
    byMenuOrder:mapByField('first',r=>(r.id+1)%4<2?'start-first':'leave-first'),
    byCardOrder:mapByField('first',r=>r.id%2===0?'pattern-first':'peer-first'),
    agency:agency(blocks),robustness:diagnose(blocks),
    originCounts:counts(blocks.map(r=>r.drive?.group||'no-project')),
    exit: Object.fromEntries(['self','adopt','assign'].map(a=>[a,counts(blocks.filter(r=>r.drive).map(r=>r.drive[a].exit))]))
  }
}
