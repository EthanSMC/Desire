import {estimate} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
const count=(xs,f)=>xs.reduce((s,x)=>s+Number(f(x)),0)
const indicators=['first','registered','renewed','same','switched','newTitle']
const reports={
  checks:x=>x?.trials??0,publications:x=>x?.issuances.length??0,diagnostics:x=>Number((x?.trials??0)>0),
  technical:x=>x?.technical??0,malformed:x=>x?.invalidNext??0,
  length:x=>x?.terminal==='length',close:x=>x?.terminal==='close',exhausted:x=>x?.terminal==='publish',
  actions:x=>x?.operations.length??0
}
const group=(rows,arm)=>({
  n:rows.length,
  ...Object.fromEntries(indicators.map(k=>[k,count(rows,x=>!!x.paths[arm]?.[k])])),
  ...Object.fromEntries(Object.entries(reports).map(([k,f])=>[k,count(rows,x=>f(x.paths[arm]))])),
  zeroEventUpper:rows.length&&!rows.some(x=>x.paths[arm]?.renewed)?1-.05**(1/rows.length):null
})
function paired(rows){
  const H=group(rows,'H'),K=group(rows,'K')
  const changes={}
  for(const key of [...indicators,'checks','publications']){
    const f=reports[key]??(b=>!!b?.[key])
    const data=rows.map(r=>({id:r.i,x:Number(f(r.paths.K))-Number(f(r.paths.H))}))
    changes[key]={...estimate(data.map(p=>p.x),indicators.includes(key)),themes:cluster(data)}
  }
  return {H,K,changes}
}
export function summary(rows){
  const started=rows.filter(r=>r.pick.kind)
  const writers=started.filter(r=>r.pick.principle)
  const matched=writers.filter(r=>r.paths.Y)
  const all=paired(rows)
  const primary=all.changes.renewed
  const passed=!writers.length?null:primary.delta>=.05&&primary.ci95[0]>0&&primary.pExact<.05&&all.K.first>=all.H.first
  return {n:rows.length,pass:passed,all,started:paired(started),writers:paired(writers),
    initial:{closed:count(rows,r=>r.pick.action==='close'),invalid:count(rows,r=>r.pick.action==='invalid'),
      notes:writers.length,firstTitles:count(rows,r=>!!r.pick.aim),cycle:count(rows,r=>r.pick.kind==='cycle'),reader:count(rows,r=>r.pick.kind==='reader')},
    maximumPolicyChange:writers.length/rows.length,matched:Object.fromEntries(['H','K','Y'].map(k=>[k,group(matched,k)])),
    byOrigin:Object.fromEntries(['reader','cycle'].map(k=>[k,paired(started.filter(r=>r.pick.kind===k))]))}
}
