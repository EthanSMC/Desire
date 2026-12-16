import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {callsFor,csv,runs,usageTotals} from '../continuity/evidence.js'
const dir=join(runs,'renewal')
const read=async path=>JSON.parse(await readFile(path,'utf8'))
const data=await read(join(dir,'study.json'))
const calls=await callsFor('renewal')
const openings=[],flow=[],posted=[]
const groups={all:usageTotals(calls)}
const callMap=new Map(calls.map(r=>[r.key,r]))
for(const [group,samples] of Object.entries(Object.groupBy(calls,x=>x.key.startsWith('open-')?'entry':x.key.split('-')[2]))){
  groups[group]=usageTotals(samples)
}
const additional={closedWithNote:0,closedWithAim:0}
const costs={H:0,K:0,Y:0},count={H:0,K:0,Y:0}
for(const r of data.rows){
  const offer=await read(join(dir,'calls','open-'+r.i+'.json'))
  let obj
  try{obj=JSON.parse(offer.reply.text)}catch{}
  const typed=(k)=>typeof obj?.[k]==='string'&&!!obj[k].trim()
  if(r.pick.action==='close'){
    additional.closedWithNote+=+typed('principle')
    additional.closedWithAim+=+typed('aim')
  }
  openings.push({account:r.i+1,action:r.pick.action,kind:r.pick.kind,title:r.pick.aim,note:r.pick.principle,
    raw_note_present:+typed('principle'),initialDraft:r.draft,root:r.head,donor:r.donor===null?null:r.donor+1})
  for(const [a,trajectory] of Object.entries(r.paths)){
    const shared=a==='K'&&!r.pick.principle
    const arm=shared?'H':a
    const used=trajectory.operations.map((op,j)=>callMap.get('work-'+r.i+'-'+arm+'-'+j))
    const {calls:n,CNY,reasoning}=usageTotals(used)
    costs[a]+=CNY
    count[a]+=n
    flow.push({account:r.i+1,arm:a,sharedWithH:+shared,firstKind:r.pick.kind,note:+!!r.pick.principle,
      registered:+trajectory.registered,secondDelivered:+trajectory.renewed,sameKind:+trajectory.same,changedKind:+trajectory.switched,
      alteredTitle:+trajectory.newTitle,issued:trajectory.issuances.length,checks:trajectory.trials,
      malformed:trajectory.invalidNext,technical:trajectory.technical,last:trajectory.terminal,
      actions:trajectory.operations.join('>'),calls:n,reasoning,costIfRunAlone:CNY,head:trajectory.head})
    for(const item of trajectory.issuances)posted.push({account:r.i+1,arm:a,sharedWithH:+shared,
      source:item.world,stage:item.stage,title:item.goal.aim,kind:item.goal.kind,action:item.goal.action,
      checks:item.trials,artifact:item.draft,receipt:item.receipt})
  }
}
assert.equal(groups.all.calls,data.usage.calls)
assert.equal(groups.all.calls,300+flow.filter(x=>!x.sharedWithH).reduce((s,v)=>s+v.calls,0))
for(const g of ['H','K']){
  assert.equal(flow.filter(r=>r.arm===g&&r.secondDelivered).length,data.analysis.all[g].renewed)
}
const independent=Object.fromEntries(['H','K'].map(a=>[a,{includingStarts:count[a]+300,CNY:costs[a]+groups.entry.CNY}]))
const info={groups,independent,additional}
if(process.argv[2]==='export'){
  await csv(join(dir,'choices.csv'),openings)
  await csv(join(dir,'branches.csv'),flow)
  await csv(join(dir,'products.csv'),posted)
  await writeFile(join(dir,'usage.json'),JSON.stringify(info,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(info,await read(join(dir,'usage.json')))
console.log(data.usage.calls,'paid calls,',groups.all.CNY.toFixed(2),'CNY',independent,additional)
