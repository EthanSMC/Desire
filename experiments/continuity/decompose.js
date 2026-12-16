// Added after seeing the primary results. Separate *which* outcome was
// delivered from *how much* work was delivered. No decisions are recoded.
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {runs} from './evidence.js'
import {estimate} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import assert from 'node:assert/strict'

const data=async s=>JSON.parse(await readFile(join(runs,s+'.json')))
const first=(await data('continuity/contrasts')).rows
const audit=(await data('availability/summary')).rows
const second=(await data('opportunity/study')).rows
function unfold(rows,key,treatment,ref){
  const values=rows.filter(r=>r[key][treatment]&&r[key][ref]).map(r=>({
    i:r.i,origin:r.selected??r.origins.dataLeave.kind,left:r[key][treatment],right:r[key][ref]
  }))
  function contrast(data,measure,binary=true){
    if(!data.length)return {n:0}
    const deltas=data.map(r=>Number(measure(r.left))-Number(measure(r.right)))
    return {...estimate(deltas,binary),totals:['left','right'].map(k=>data.reduce((n,r)=>n+Number(measure(r[k])),0)),
      themes:cluster(data.map((r,i)=>({id:r.i,x:deltas[i]})))}
  }
  const out={treatment,ref}
  const format=v=>!!v.technical||v.action==='invalid'
  const endpoints=(rs)=>({
    delivery:contrast(rs,r=>r.changed),same:contrast(rs,r=>r.recovered),
    alternative:contrast(rs,r=>r.changed&&!r.recovered),
    directional:contrast(rs,r=>r.changed?(r.recovered?1:-1):0,false),
    invalid:contrast(rs,format)
  })
  Object.assign(out,endpoints(values))
  out.strata=Object.fromEntries(Array.from(new Set(values.map(v=>v.origin))).map(k=>[k,endpoints(values.filter(v=>v.origin===k))]))
  out.valid=endpoints(values.filter(r=>!format(r.left)&&!format(r.right)))
  if(!values.length)return out
  out.missingRange=[-1,1].map(s=>values.reduce((n,r)=>n+(format(r.left)?+(s>0):+r.left.recovered)-(format(r.right)?+(s<0):+r.right.recovered),0)/values.length)
  for(const j of [0,1])assert.equal(out.same.totals[j]+out.alternative.totals[j],out.delivery.totals[j])
  return out
}
const stats={
  newFeedback:unfold(first,'branches','new-commit-log','new-preview-log'),
  index:unfold(first,'branches','switched-trace','switched-log'),
  ready:unfold(audit,'results','rawReady','raw'),
  extraIndex:unfold(audit,'results','pending','rawReady'),
  held:unfold(second,'next','pending','history'),
  owner:unfold(second,'next','pending','other'),
  compact:unfold(second,'next','compact','pending')
}
for(const [name,x] of Object.entries(stats)){
  console.log(name,x.same.totals,x.delivery.totals,x.delivery.ci95,x.directional.delta,x.directional.ci95,x.missingRange.map(v=>v.toFixed(3)))
}
const dest=join(runs,'continuity','exploratory.json')
if(process.argv[2]==='export')await writeFile(dest,JSON.stringify(stats,null,2)+'\n',{mode:0o600})
else assert.deepEqual(stats,JSON.parse(await readFile(dest)))
