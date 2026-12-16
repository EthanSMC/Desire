import {estimate,holm} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {arms} from './world.js'
const total=(xs,f)=>xs.reduce((s,x)=>s+Number(f(x)),0)
const counters={
  effort:r=>r.effort,diagnosed:r=>r.counts.diagnose>0,fit:r=>r.counts.fit>0,checked:r=>r.counts.verify>0,
  attached:r=>r.attached,redirected:r=>r.redirected,closed:r=>r.terminal==='stop',technical:r=>r.technical,
  invalid:r=>r.counts.invalid,interrupted:r=>r.terminal==='length',checks:r=>r.counts.verify,
  many:r=>r.counts.verify>1,repeats:r=>r.counts.repeat,decisions:r=>r.log.length
}
export function stats(rows){
  const included=rows.filter(r=>r.project)
  function group(sample){
    const participants=sample.filter(r=>r.project)
    const status=Object.fromEntries(['registered','untitled','close','duplicate','invalid'].map(k=>[k,
      total(sample,r=>r.status===k)]))
    const counts=Object.fromEntries(arms.map(a=>[a,{
      ...Object.fromEntries(Object.entries(counters).map(([k,f])=>[k,total(participants,r=>f(r.branches[a]))])),
      identified:total(participants,r=>r.probes[a].identified),both:total(participants,r=>r.probes[a].both)
    }]))
    return {initial:sample.length,n:participants.length,status,counts}
  }
  const difference=(a,b,rows=included)=>{
    const xs=rows.map(r=>({id:r.i,x:Number(r.branches[a].effort)-Number(r.branches[b].effort)}))
    return {a,b,...estimate(xs.map(e=>e.x),true),themes:cluster(xs)}
  }
  const literal=difference('R','X')
  const coded=difference('I','J')
  const pair=(a,b)=>difference(a,b,included.filter(r=>!r.branches[a].technical&&!r.branches[b].technical))
  const base=group(rows)
  const types=Object.fromEntries(['reader','cycle'].map(k=>[k,group(rows.filter(r=>r.open===k))]))
  if(included.length){
    ;[literal.corrected,coded.corrected]=holm(literal.pExact,coded.pExact)
    for(const x of [literal,coded])x.passes=x.delta>=.05&&x.corrected<.05&&x.ci95[0]>0
  }
  const legible=included.length?(base.counts.I.identified+base.counts.J.identified)/(2*included.length):null
  return {...base,types,literal,coded,legible,clean:{literal:pair('R','X'),coded:pair('I','J')},
    pass:included.length?literal.passes&&coded.passes:null,balanced:types.reader.n>=50&&types.cycle.n>=50}
}
