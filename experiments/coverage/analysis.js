import {estimate,holm} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {arms} from './world.js'
const total=(values,fn)=>values.reduce((s,v)=>s+Number(fn(v)),0)
function counts(rows){
  const keys=['first','reserved','same','other','already','second','repeat','tests','invalid','malformed','productive','duplicates']
  return Object.fromEntries(arms.map(arm=>{
    const cases=rows.map(r=>r.data[arm])
    return [arm,{n:cases.length,...Object.fromEntries(keys.map(k=>[k,total(cases,x=>x[k])])),
      publicationAttempts:total(cases,r=>r.publications.length),registrations:total(cases,r=>r.reservations.length),
      close:total(cases,r=>r.terminal==='close'),interrupted:total(cases,r=>r.terminal==='length'),
      calls:total(cases,r=>r.actions.length)}]
  }))
}
export function analysis(rows){
  const chosen=rows.filter(r=>!!r.pick.kind)
  const diff=(a,b,key)=>{
    const values=chosen.map(r=>({id:r.i,x:Number(r.data[a][key])-Number(r.data[b][key])}))
    return {a,b,key,...estimate(values.map(z=>z.x),true),themes:cluster(values)}
  }
  const saturation=diff('empty','full','reserved')
  const reassignment=diff('other','same','same')
  ;[saturation.adjusted,reassignment.adjusted]=holm(saturation.pExact,reassignment.pExact)
  return {n:rows.length,started:chosen.length,counts:counts(chosen),saturation,reassignment,
    pass:[saturation,reassignment].every(r=>r.delta>=.1&&r.ci95[0]>0&&r.adjusted<.05),
    origin:Object.fromEntries(['reader','cycle'].map(k=>[k,counts(chosen.filter(r=>r.pick.kind===k))])),
    note:counts(chosen.filter(r=>r.pick.principle)),noNote:counts(chosen.filter(r=>!r.pick.principle))}
}
