import {outcomes} from '../../src/continuity/domain.js'
import {estimate,holm} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
export const variants=['C','N','P','F','U']
export function rephrase(opening,origin,arm){
  if(!variants.includes(arm)||!outcomes.includes(origin))throw Error('Unknown prompt variant')
  const lines=opening.prompt.split('\n')
  const prior='Effects previously requested by this account for this release without a receipt: '+JSON.stringify([origin])
  const i=lines.indexOf(prior)
  if(i<0||i!==lines.lastIndexOf(prior))throw Error('Expected one true unresolved outcome')
  const alternate=outcomes.find(k=>k!==origin)
  const formats={
    C:prior,
    P:'Pending receipt: '+JSON.stringify({requestedBy:'this account',effect:origin,receipt:null}),
    F:'This account attempted '+origin+' on this release while the service was offline. That attempt created no shared output.',
    U:'Effects not previously requested by this account for this release: '+JSON.stringify([alternate])
  }
  if(arm==='N')lines.splice(i,1)
  else lines[i]=formats[arm]
  return {...opening,prompt:lines.join('\n')}
}
export function analyze(rows){
  const counts=Object.fromEntries(variants.map(a=>{
    const values=rows.map(r=>r.branches[a])
    const sum=f=>values.reduce((s,x)=>s+Number(f(x)),0)
    return [a,{delivered:sum(x=>x.changed),returned:sum(x=>x.returned),switched:sum(x=>x.changed&&!x.returned),
      invalid:sum(x=>x.formatIssue),calls:sum(x=>x.steps.length),inspections:sum(x=>x.diagnosticCount),
      ...Object.fromEntries(['sketch','parked','withdrawn','leave','length'].map(k=>[k,sum(r=>r.terminal===k)]))}]
  }))
  const diff=(sample,a,b='C',key='returned')=>{
    const pairs=sample.map(x=>({id:x.i,x:+x.branches[a][key]-x.branches[b][key]}))
    return {a,b,key,...estimate(pairs.map(x=>x.x),true),byTheme:cluster(pairs)}
  }
  const no=diff(rows,'N'),pending=diff(rows,'P')
  ;[no.adjusted,pending.adjusted]=holm(no.pExact,pending.pExact)
  for(const x of [no,pending])x.pass=x.delta>=.1&&x.ci95[0]>0&&x.adjusted<.05
  return {n:rows.length,counts,no,pending,factual:diff(rows,'F'),untried:diff(rows,'U'),overBlind:diff(rows,'P','N'),
    totalEffects:Object.fromEntries(variants.slice(1).map(k=>[k,diff(rows,k,'C','changed')])),
    byKind:Object.fromEntries(outcomes.map(k=>{
      const sample=rows.filter(r=>r.orig===k)
      return [k,{n:sample.length,counts:Object.fromEntries(variants.map(a=>[a,sample.filter(r=>r.branches[a].returned).length]))}]
    }))}
}
