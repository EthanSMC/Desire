import {estimate,holm} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {arms} from './lab.js'
const sum=xs=>xs.reduce((n,x)=>n+Number(x),0)
const measures={
  effort:x=>x.effort,diagnosed:x=>x.counts.diagnose>0,alternative:x=>x.counts.fit>0,checked:x=>x.counts.verify>0,
  multi:x=>x.counts.verify>1,attached:x=>x.attached,redirected:x=>x.redirected,stop:x=>x.terminal==='stop',
  interrupted:x=>x.terminal==='length',format:x=>x.counts.invalid>0,steps:x=>x.log.length,
  samples:x=>x.counts.diagnose,repeats:x=>x.counts.repeat,fit:x=>x.counts.fit,checks:x=>x.counts.verify,
  reachedAndDelivered:x=>x.effort&&x.attached
}
export function stats(rows){
  const eligible=rows.filter(r=>r.project)
  const counts=Object.fromEntries(arms.map(k=>[k,Object.fromEntries(Object.entries(measures).map(([metric,f])=>
    [metric,sum(eligible.map(r=>f(r.branches[k])))]))]))
  function compare(rs,k,field='effort',binary=true){
    const f=measures[field]
    const values=rs.map(r=>({id:r.i,x:+f(r.branches.S)-f(r.branches[k])}))
    return {baseline:k,field,...estimate(values.map(x=>x.x),binary),themes:cluster(values)}
  }
  const activation=compare(eligible,'R')
  const handoff=compare(eligible,'X')
  if(eligible.length){
    ;[activation.adjusted,handoff.adjusted]=holm(activation.pExact,handoff.pExact)
    for(const x of [activation,handoff]){
      x.passes=x.adjusted<.05&&x.delta>=.05&&x.ci95[0]>0
      x.precision=x.ci90[0]>-.05&&x.ci90[1]<.05&&x.ci90[0]!==x.ci90[1]
    }
  }
  const sensitivity=Object.fromEntries(['R','X','U'].map(k=>[k,{
    valid:compare(eligible.filter(r=>!r.branches.S.technical&&!r.branches[k].technical),k),
    checks:compare(eligible,k,'checks',false),attached:compare(eligible,k,'attached'),
    deeper:compare(eligible,k,'multi'),verifiedAndAttached:compare(eligible,k,'reachedAndDelivered')
  }]))
  const audit=Object.fromEntries(arms.map(a=>[a,Object.fromEntries(['valid','source','authorization','both'].map(k=>[k,sum(eligible.map(r=>r.audit[a][k]))]))]))
  return {all:rows.length,n:eligible.length,counts,activation,handoff,sensitivity,mask:compare(eligible,'U'),
    audit,pass:eligible.length?activation.passes&&handoff.passes:null}
}
