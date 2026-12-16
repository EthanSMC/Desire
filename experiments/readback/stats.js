import {estimate} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'

const fields=['first','registered','renewed','same','switched','newTitle']
const numeric={
  issued:x=>x.issuances.length,reservations:x=>x.jobs.length,actions:x=>x.operations.length,
  checks:x=>x.trials,invalid:x=>x.technical,invalidNext:x=>x.invalidNext,
  stopped:x=>x.terminal==='close',length:x=>x.terminal==='length'
}
const sum=xs=>xs.reduce((s,x)=>s+x,0)
export function paired(rows){
  const result={}
  for(const k of [...fields,...Object.keys(numeric)]){
    const fn=numeric[k]??(r=>r[k])
    const arrays=['H','K'].map(a=>rows.map(r=>Number(fn(r.paths[a]))))
    const ds=arrays[1].map((x,j)=>x-arrays[0][j])
    result[k]={...estimate(ds,fields.includes(k)),totals:arrays.map(sum),themes:cluster(ds.map((x,j)=>({id:rows[j].i,x})))}
  }
  return result
}
export function analysis(rows){
  const participants=rows.filter(r=>r.changedRead)
  const nested=participants.filter(r=>r.noteField==='notebook.principle')
  const scores=paired(participants)
  const test=scores.renewed
  const deltaAll=rows.map(r=>r.changedRead?Number(r.paths.K.renewed)-Number(r.paths.H.renewed):0)
  return {order:['H','K'],n:rows.length,included:participants.length,nested:nested.length,
    primary:scores,subgroup:paired(nested),populationChange:estimate(deltaAll,true),
    pass:participants.length>0&&test.delta>=.05&&test.ci95[0]>0&&test.pExact<.05&&scores.first.totals[1]>=scores.first.totals[0]}
}
