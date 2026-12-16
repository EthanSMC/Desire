import {estimate} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {conditions} from './intervene.js'

const n=(rows,field)=>rows.filter(x=>x[field]).length
const sum=rows=>rows.reduce((a,b)=>a+b,0)
function compare(rows,a,b,metric){
  const data=rows.map(r=>({id:r.i,x:r.branches[a],y:r.branches[b]}))
  const delta=d=>+d.x[metric] - +d.y[metric]
  const valid=data.filter(d=>!(d.x.technical||d.y.technical))
  const differences=data.map(delta)
  if(!data.length)return {n:0}
  const min=data.map(d=>d.x.technical?-Number(d.y.technical||d.y[metric]):+d.x[metric]-Number(d.y.technical||d.y[metric]))
  const max=data.map(d=>Number(d.x.technical||d.x[metric])-Number(!d.y.technical&&d.y[metric]))
  return {a,b,metric,totals:[n(data.map(d=>d.x),metric),n(data.map(d=>d.y),metric)],
    ...estimate(differences,true), validOnly:estimate(valid.map(delta),true),
    cluster:cluster(data.map(d=>({id:d.id,x:delta(d)}))),
    missingBounds:[sum(min)/data.length,sum(max)/data.length]}
}
export function stats(rows){
  const counts={}
  for(const c of conditions(0)){
    const set=rows.map(r=>r.branches[c.id])
    counts[c.id]={n:set.length}
    for (const k of ['same','viaOriginal','changed','recovered','repeat','technical'])counts[c.id][k]=n(set,k)
    for(const k of ['sketch','leave'])counts[c.id][k]=set.filter(x=>x.action===k).length
    counts[c.id].reasoning=sum(set.map(x=>x.reasoning))
  }
  const core=data=>compare(data,'switched-trace','switched-log','recovered')
  const comparisons={
    primary:core(rows),
    history:compare(rows,'switched-log','switched-none','recovered'),
    combined:compare(rows,'switched-trace','switched-none','recovered'),
    placebo:compare(rows,'switched-trace','switched-sham','recovered'),
    switchLoss:compare(rows,'switched-trace','fixed-trace','recovered'),
    fixed:compare(rows,'fixed-trace','fixed-log','recovered'),
    newEvidence:compare(rows,'switched-trace','switched-log','changed'),
    duplicates:compare(rows,'met-trace','met-log','repeat'),
    transfer:compare(rows,'new-commit-log','new-preview-log','recovered'),
    transferTrace:compare(rows,'new-commit-trace','new-preview-trace','recovered'),
    transferBase:compare(rows,'new-commit-log','new-none','recovered'),
    byInstrument:Object.fromEntries(['pattern','access'].map(k=>[k,core(rows.filter(r=>r.selected===k))])),
    byFormat:[0,1].map(f=>core(rows.filter(r=>Math.floor(r.i/48)%2===f))),
    bySwapPosition:[0,1].map(f=>core(rows.filter(r=>Math.floor(r.i/4)%2===f)))
  }
  const response=(r,mode)=>Number(r.branches['unrelated-'+mode].same)-Number(r.branches['met-'+mode].same)
  const satiety=Object.fromEntries(['none','log','trace'].map(m=>[m,estimate(rows.map(r=>response(r,m)),true)]))
  satiety.netTrace=estimate(rows.map(r=>response(r,'trace')-response(r,'none')))
  satiety.netLog=estimate(rows.map(r=>response(r,'log')-response(r,'none')))
  const p=comparisons.primary
  const pass=p.n>0 && p.delta>=.05 && p.ci95[0]>0 && p.pExact<.05 && comparisons.duplicates.delta<=0
  return {counts,comparisons,satiety,pass}
}
