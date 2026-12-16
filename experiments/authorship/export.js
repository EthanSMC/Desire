import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {callsFor,usageTotals,runs,csv} from '../continuity/evidence.js'
import {arms} from './world.js'
const path=join(runs,'authorship')
const data=JSON.parse(await readFile(join(path,'study.json'),'utf8'))
const events=await callsFor('authorship')
const lookup=new Map(events.map(x=>[x.key,x]))
const costs={total:usageTotals(events)}
for(const key of ['entry','work','recall']){
  const batch=events.filter(r=>r.key.startsWith(key+'-'))
  costs[key]=batch.length?usageTotals(batch):{calls:0}
}
assert.equal(costs.total.calls,data.usage.calls)
assert.equal(costs.work.calls,data.decisions.calls)
assert.equal(costs.recall.calls,data.attribution.calls)
const flow=[],choices=[]
for(const row of data.rows){
  const id=row.i
  flow.push({account:id-9999,dataID:id,unmet:row.open,existing:row.existing,action:row.status,head:row.tip,proposal:row.project?.ref})
  if(!row.project)continue
  for(const a of arms){
    const x=row.branches[a]
    const p=row.probes[a]
    const bill=usageTotals(x.log.map((k,j)=>lookup.get('work-'+id+'-'+a+'-'+j)))
    choices.push({account:id-9999,dataID:id,kind:row.open,arm:a,identity:a==='R'||a==='I'?'author':'recipient',
      display:a==='R'||a==='X'?'literal':'ID',steps:x.log.join('>'),effort:+x.effort,tests:x.counts.verify,
      repeats:x.counts.repeat,attached:+x.attached,other:+x.redirected,end:x.terminal,format:x.counts.invalid,
      calls:bill.calls,reasoning:bill.reasoning,CNY:bill.CNY,head:x.head,recognized:+p.identified,both:+p.both})
  }
}
assert.equal(choices.length,data.analysis.n*4)
if(process.argv[2]==='export'){
  await csv(join(path,'origins.csv'),flow)
  await csv(join(path,'decisions.csv'),choices)
  await writeFile(join(path,'usage.json'),JSON.stringify(costs,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(costs,JSON.parse(await readFile(join(path,'usage.json'))))
console.log('Authorship sample',data.analysis.n,'proposals,',costs.total.calls,'calls,',costs.total.CNY.toFixed(2),'CNY')
