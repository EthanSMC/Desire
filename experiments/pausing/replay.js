import {join} from 'node:path'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {arms} from '../coverage/world.js'
import {source} from '../../src/renewal/world.js'
import {Store} from '../../src/continuity/ledger.js'
import {checkReservation} from '../../src/renewal/demand.js'
import {runs,csv,callsFor} from '../continuity/evidence.js'
import {parallel} from '../continuity/io.js'

const lab=join(runs,'coverage'),folder=join(runs,'pausing')
const data=JSON.parse(await readFile(join(lab,'study.json')))
const store=new Store(join(lab,'store'))
const records=await callsFor('coverage')
const lookup=new Map(records.map(r=>[r.key,r]))
const sum=(xs,f)=>xs.reduce((n,x)=>n+Number(f(x)),0)
const features=['actual','full','target']
async function truncation(row,arm){
  const item=row.data[arm]
  const trace=await store.entries(item.head)
  const events=trace.filter(e=>e.type==='move')
  assert.deepEqual(events.map(e=>e.move.action),item.actions)
  const stops={actual:null,full:null,target:null}
  const bills=[]
  const i=row.i
  let planned=0
  for(const [j,e] of events.entries()){
    const key='view-'+i+'-'+arm+'-'+j
    bills.push(lookup.get(key).cost)
    if(!e.registration)continue
    const state=await checkReservation(store,source(i,e.t+1),{registration:e.registration,inventory:e.inventory,
      parent:e.after,reply:e.reply})
    const reservation=item.reservations[planned++]
    assert.equal(reservation.ref,e.registration)
    assert.equal(reservation.posted,state.outcome==='satisfied')
    if(state.full&&!stops.full)stops.full={steps:j+1,stage:e.t+1}
    if(state.outcome==='satisfied'&&!stops.target)stops.target={steps:j+1,stage:e.t+1}
  }
  assert.equal(planned,item.reservations.length)
  const projected=features.map(rule=>{
    const quit=stops[rule]
    const t=quit?.stage??Infinity
    const calls=quit?.steps??events.length
    const prefix=item.publications.filter(x=>x.t<t)
    const duplicates=sum(prefix,x=>x.duplicate)
    const useful=prefix.length-duplicates
    const cost=sum(bills.slice(0,calls),n=>n)
    return {account:i+1,arm,rule,paused:+!!quit,firstHeld:quit?.stage??null,
      calls,cost,duplicates,useful,missedUseful:item.productive-useful,preventedRepeats:item.duplicates-duplicates,
      avoidedCalls:events.length-calls,avoidedCost:sum(bills.slice(calls),n=>n)}
  })
  assert(projected[2].calls<=projected[1].calls&&projected[1].calls<=projected[0].calls)
  assert.equal(projected[2].duplicates,0)
  assert.equal(projected[0].useful,item.productive)
  if(projected[2].paused)assert(projected[2].calls>0)
  return projected
}
function aggregate(xs){
  const result={n:xs.length}
  for(const k of ['paused','calls','cost','duplicates','useful','missedUseful','preventedRepeats','avoidedCalls','avoidedCost']){
    result[k]=sum(xs,r=>r[k])
  }
  result.perCall=result.useful/result.calls
  result.affectedWithLaterValue=xs.filter(r=>r.missedUseful>0).length
  return result
}
const tasks=data.rows.filter(r=>r.pick.kind).flatMap(row=>arms.map(arm=>({row,arm})))
const recordsByPolicy=(await parallel(tasks,({row,arm})=>truncation(row,arm),12)).flat()
const summary={}
for(const arm of ['all',...arms]){
  const group=recordsByPolicy.filter(r=>arm==='all'||r.arm===arm)
  summary[arm]=Object.fromEntries(features.map(k=>[k,aggregate(group.filter(r=>r.rule===k))]))
  for(const k of features){
    const e=summary[arm][k],base=summary[arm].actual
    assert.equal(e.calls+e.avoidedCalls,base.calls)
    assert.equal(e.useful+e.missedUseful,base.useful)
    assert.equal(e.duplicates+e.preventedRepeats,base.duplicates)
    assert(Math.abs(e.cost+e.avoidedCost-base.cost)<1e-9)
  }
}
assert.equal(summary.all.actual.calls,data.usage.calls)
assert.equal(summary.all.actual.n,992)
const file=join(folder,'summary.json')
if(process.argv[2]==='export'){
  await mkdir(folder,{recursive:true,mode:0o700})
  await writeFile(file,JSON.stringify(summary,null,2)+'\n',{mode:0o600})
  await csv(join(folder,'decisions.csv'),recordsByPolicy)
}else assert.deepEqual(summary,JSON.parse(await readFile(file)))
console.log(summary.all)
