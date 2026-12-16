import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {callsFor,usageTotals,runs,csv} from '../continuity/evidence.js'
import {arms} from './lab.js'
const path=join(runs,'depth')
const data=JSON.parse(await readFile(join(path,'study.json'),'utf8'))
const records=await callsFor('depth')
const lookup=new Map(records.map(x=>[x.key,x]))
const costs={all:usageTotals(records),behavior:usageTotals(records.filter(x=>x.key.startsWith('trial-'))),
  attribution:usageTotals(records.filter(x=>x.key.startsWith('recall-')))}
assert.equal(costs.all.calls,data.usage.calls)
assert.equal(costs.behavior.calls,data.decisions.calls)
assert.equal(costs.attribution.calls,data.auditUsage.calls)
const flow=[],choices=[],recall=[]
for(const row of data.rows){
  const {i,project}=row
  flow.push({account:i+1,entered:+!!project,proposal:project?.ref,accepted:project?.accepted,head:project?.head})
  if(!project)continue
  for(const a of arms){
    const v=row.branches[a]
    const d=row.audit[a]
    const bill=usageTotals(v.log.map((k,j)=>lookup.get('trial-'+i+'-'+a+'-'+j)))
    const probe=lookup.get('recall-'+i+'-'+a)
    choices.push({account:i+1,arm:a,project:project.ref,actions:v.log.join('>'),deep:+v.effort,
      diagnostics:v.counts.diagnose,repeats:v.counts.repeat,fit:v.counts.fit,tests:v.counts.verify,
      posted:+v.attached,other:+v.redirected,quit:+(v.terminal==='stop'),errors:v.counts.invalid,terminal:v.terminal,
      calls:bill.calls,reasoning:bill.reasoning,CNY:bill.CNY,head:v.head,receipt:v.result})
    recall.push({account:i+1,arm:a,project:project.ref,proposedBy:d.proposedBy,activatedBy:d.activatedBy,
      valid:+d.valid,proposerRecognized:+d.source,authorityRecognized:+d.authorization,
      bothRecognized:+d.both,reasoning:probe.reasoning,CNY:probe.cost})
  }
}
for(const a of arms)costs[a]=usageTotals(records.filter(r=>r.key.startsWith('trial-')&&r.key.split('-')[2]===a))
assert.equal(choices.length,data.analysis.n*4)
assert.equal(choices.length,recall.length)
if(process.argv[2]==='export'){
  await csv(join(path,'origins.csv'),flow)
  await csv(join(path,'evidence.csv'),choices)
  await csv(join(path,'attribution.csv'),recall)
  await writeFile(join(path,'usage.json'),JSON.stringify(costs,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(costs,JSON.parse(await readFile(join(path,'usage.json'))))
console.log('Depth behavior',costs.behavior.calls,costs.behavior.CNY.toFixed(2),'CNY; independent probes',costs.attribution.calls,costs.attribution.CNY.toFixed(2),'CNY')
