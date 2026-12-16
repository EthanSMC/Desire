import {estimate,holm} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {source,options} from '../../src/renewal/world.js'
export const arms=['N','R','K']
const count=(rs,fn)=>rs.reduce((s,r)=>s+Number(fn(r)),0)
export function stats(rows){
  const metrics={
    started:x=>!!x.root.pick.kind,first:x=>!!x.chain?.first,renewed:x=>!!x.chain?.renewed,
    registered:x=>!!x.chain?.registered,waiting:x=>!!x.chain?.waiting,
    same:(x,r)=>x.chain?.issuances[0]?.goal.kind===r.prior.goal.kind,
    chosenSame:(x,r)=>x.root.pick.kind===r.prior.goal.kind,
    closed:x=>x.root.pick.action==='close',
    invalid:x=>x.invalidOpening+(x.chain?.technical??0),length:x=>x.interrupted,
    publications:x=>x.chain?.issuances.length??0,trials:x=>x.chain?.trials??0,calls:x=>x.calls
  }
  function summarize(rr){
    return {n:rr.length,counts:Object.fromEntries(arms.map(a=>[a,
      Object.fromEntries(Object.entries(metrics).map(([k,f])=>[k,count(rr,r=>f(r.data[a],r))]))]))}
  }
  function change(a,b,k){
    const f=metrics[k]
    const deltas=rows.map(r=>({id:r.i,x:Number(f(r.data[a],r))-Number(f(r.data[b],r))}))
    return {a,b,k,...estimate(deltas.map(x=>x.x),true),themes:cluster(deltas)}
  }
  const all=summarize(rows)
  const packageEffect=change('K','N','first'),note=change('K','R','first')
  ;[packageEffect.adjusted,note.adjusted]=holm(packageEffect.pExact,note.pExact)
  const moved=r=>options(source(r.fresh,0)).find(t=>t.kind===r.prior.goal.kind).name!==r.prior.goal.action
  return {all,packageEffect,note,record:change('R','N','first'),same:change('K','R','same'),
    switched:summarize(rows.filter(moved)),fixed:summarize(rows.filter(r=>!moved(r))),
    saved:summarize(rows.filter(r=>r.prior.note)),common:summarize(rows.filter(r=>r.shared)),
    passed:[packageEffect,note].every(t=>t.delta>=.05&&t.ci95[0]>0&&t.adjusted<.05)}
}
