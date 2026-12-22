import assert from 'node:assert/strict'
import {estimate,flip,holm} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {conditions} from './lab.js'

const keys=['firstCheck','literalCheck','investigated','published','compatible','deepDelivery','checks','trials','adaptations','invalid','interrupted']
const arms=['H','K','Y']
const count=(xs,f)=>xs.reduce((s,x)=>s+Number(f(x)),0)
function descriptives(rows){
  const counts={}
  for(const arm of arms)for(const condition of conditions){
    const key=arm+'-'+condition
    const paths=rows.map(r=>r.paths[key]).filter(Boolean)
    counts[key]={n:paths.length,...Object.fromEntries(keys.map(k=>[k,count(paths,p=>p[k])])),
      closed:count(paths,p=>p.terminal==='close'),calls:count(paths,p=>p.log.length)}
  }
  return counts
}
function contrast(rows,measure,binary=false){
  const samples=rows.map(r=>({id:r.i,x:measure(r)}))
  const xs=samples.map(s=>s.x)
  if(!xs.length)return {n:0}
  assert(xs.every(x=>Number.isFinite(x)&&(!binary||[0,1,-1].includes(x))))
  const t=estimate(xs,binary)
  return {...t,p:binary?t.pExact:flip(xs),themes:cluster(samples)}
}
function difference(row,field,condition,baseline='H'){
  return Number(row.paths['K-'+condition][field])-Number(row.paths[baseline+'-'+condition][field])
}
function paired(rows,baseline='H',field='firstCheck'){
  const diff=(r,k,c)=>difference(r,k,c,baseline)
  return {
    interaction:contrast(rows,r=>diff(r,field,'fault')-diff(r,field,'ok')),
    faultCheck:contrast(rows,r=>diff(r,field,'fault'),true),
    normalCheck:contrast(rows,r=>diff(r,field,'ok'),true),
    restored:contrast(rows,r=>diff(r,'deepDelivery','fault'),true),
    investigated:contrast(rows,r=>diff(r,'investigated','fault'),true),
    compatible:contrast(rows,r=>diff(r,'compatible','fault'),true)
  }
}
export function analyze(rows){
  const started=rows.filter(r=>r.draft)
  const writers=started.filter(r=>r.pick.principle)
  for(const r of rows){
    for(const arm of arms)for(const condition of conditions){
      const p=r.paths[arm+'-'+condition]
      const expected=arm==='H'?!!r.draft:arm==='K'?!!r.draft&&!!r.pick.principle:
        !!r.pick.principle&&writers.some(x=>x.i!==r.i&&x.pick.kind===r.pick.kind)
      assert.equal(!!p,expected,'Incomplete or unexpected arm')
      if(p)assert(['close','publish','length'].includes(p.terminal))
    }
  }
  const primary=paired(writers)
  const {interaction,restored,faultCheck}=primary
  if(writers.length){
    ;[interaction.adjusted,restored.adjusted]=holm(interaction.p,restored.p)
  }
  const clean=writers.filter(r=>['H-ok','H-fault','K-ok','K-fault'].every(a=>
    !r.paths[a].invalid&&!r.paths[a].interrupted))
  const byKind={}
  for(const kind of ['cycle','reader']){
    const part=writers.filter(r=>r.pick.kind===kind)
    byKind[kind]={n:part.length,counts:descriptives(part),effects:paired(part)}
  }
  const policy=(k,c)=>r=>r.paths['K-'+c]?difference(r,k,c):0
  return {
    flow:{offered:rows.length,started:started.length,writers:writers.length,
      closed:count(rows,r=>r.pick.action==='close'),invalid:count(rows,r=>r.pick.action==='invalid'),
      conflict:count(rows,r=>r.noteField==='conflict')},
    counts:descriptives(writers),observed:descriptives(rows),primary,byKind,
    literal:paired(writers,'H','literalCheck'),clean:paired(clean),
    donor:paired(writers.filter(r=>r.paths['Y-fault']),'Y'),
    policy:{interaction:contrast(rows,r=>policy('firstCheck','fault')(r)-policy('firstCheck','ok')(r)),
      restored:contrast(rows,policy('deepDelivery','fault'),true)},
    passed:writers.length?[interaction,restored].every(t=>t.delta>=.05&&t.ci95[0]>0&&t.adjusted<.05)&&faultCheck.delta>=0:null
  }
}
