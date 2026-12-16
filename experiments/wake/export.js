import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {runs,csv,callsFor,usageTotals} from '../continuity/evidence.js'
import {options,source} from '../../src/renewal/world.js'
import {arms} from './stats.js'
const path=join(runs,'wake')
const input=JSON.parse(await readFile(join(path,'study.json'),'utf8'))
const plan=JSON.parse(await readFile(join(path,'plan.json'),'utf8'))
const records=await callsFor('wake')
const lookup=new Map(records.map(x=>[x.key,x]))
const costs={all:usageTotals(records),scheduled:plan.spec.scheduled,paused:plan.pausedAt}
const attempts=[]
for(const a of arms){
  const armCalls=[]
  for(const r of input.rows){
    const x=r.data[a],same=r.shared&&a==='K'
    const events=Array.from({length:x.calls},(_,j)=>lookup.get('wake-'+r.i+'-'+(same?'R':a)+'-'+j))
    armCalls.push(...events)
    const c=usageTotals(events)
    const switchTool=options(source(r.fresh,0)).find(t=>t.kind===r.prior.goal.kind).name!==r.prior.goal.action
    attempts.push({account:r.i+1,arm:a,sharedWithR:+same,was: r.prior.goal.kind,priorSettled:r.prior.fulfilledBy,
      noteAvailable:+!!r.prior.note,changedTool:+switchTool,newSource:r.fresh,selected:x.root.pick.kind,
      actions:[x.root.pick.action,...(x.chain?.operations??[])].join('>'),checks:x.chain?.trials??0,
      newReceipt:+!!x.chain?.first,originalKind:+(x.chain?.issuances[0]?.goal.kind===r.prior.goal.kind),
      reserved:+!!x.chain?.registered,deliveredSecond:+!!x.chain?.renewed,delivered:x.chain?.issuances.length??0,
      pausedAgain:+!!x.chain?.waiting,last:x.chain?.terminal??x.root.pick.action,
      format:x.invalidOpening+(x.chain?.technical??0),calls:c.calls,startUTC:new Date(c.begin).toISOString(),
      inactiveMs:c.begin-plan.pausedAt,costIfRunAlone:c.CNY,head:x.chain?.head??x.root.head})
  }
  costs[a]=usageTotals(armCalls)
}
assert.equal(attempts.length,441)
assert.equal(input.usage.calls,costs.all.calls)
assert.equal(attempts.filter(x=>!x.sharedWithR).reduce((n,x)=>n+x.calls,0),costs.all.calls)
if(process.argv[2]==='export'){
  await csv(join(path,'attempts.csv'),attempts)
  await writeFile(join(path,'usage.json'),JSON.stringify(costs,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(costs,JSON.parse(await readFile(join(path,'usage.json'))))
console.log('Reactivation after',((costs.all.begin-plan.pausedAt)/60000).toFixed(2),'real minutes,',records.length,'calls,',costs.all.CNY.toFixed(2),'CNY')
