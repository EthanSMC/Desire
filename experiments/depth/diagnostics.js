// Post-collection decomposition only. R versus X motivated a separate
// pre-specified replication. The two original tests stay unchanged.
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {runs} from '../continuity/evidence.js'
import {hash} from '../../src/continuity/ledger.js'
import {cluster} from '../memory/analysis.js'
import {estimate} from '../memory/stats.js'
const root=join(runs,'depth')
const study=JSON.parse(await readFile(join(root,'study.json'),'utf8'))
const records=[]
for(const row of study.rows){
  if(!row.project)continue
  const h=row.project.ref
  const proposal=JSON.parse(await readFile(join(root,'store',h.slice(0,2),h+'.json')))
  assert.equal(hash(proposal),h)
  records.push({i:row.i,kind:proposal.goal.kind,v:row.branches})
}
function summarize(rows){
  const counts=Object.fromEntries(['S','R','X','U'].map(k=>[k,{
    effort:rows.filter(r=>r.v[k].effort).length,other:rows.filter(r=>r.v[k].redirected).length,
    any:rows.filter(r=>r.v[k].redirected||r.v[k].attached).length
  }]))
  const difference=(a,b,metric)=>{
    const ds=rows.map(r=>({id:r.i,x:Number(metric(r.v[a]))-Number(metric(r.v[b]))}))
    return {...estimate(ds.map(q=>q.x),true),themes:cluster(ds)}
  }
  return {n:rows.length,counts,
    proposal:difference('R','X',x=>x.effort),agency:difference('S','R',x=>x.effort),
    source:difference('S','X',x=>x.effort),delivered:difference('S','X',x=>x.attached||x.redirected)}
}
const diagnostic={all:summarize(records),reader:summarize(records.filter(x=>x.kind==='reader')),
  cycle:summarize(records.filter(x=>x.kind==='cycle'))}
const dest=join(root,'diagnostic.json')
if(process.argv[2]==='export')await writeFile(dest,JSON.stringify(diagnostic,null,2)+'\n',{mode:0o600})
else assert.deepEqual(diagnostic,JSON.parse(await readFile(dest)))
console.log('R-X',diagnostic.all.proposal.delta,diagnostic.all.proposal.ci95,'S-X any delivered',diagnostic.all.delivered.delta,diagnostic.all.delivered.ci95)
