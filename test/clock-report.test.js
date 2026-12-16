import {test} from 'node:test'
import assert from 'node:assert/strict'
import {match,summarize} from '../experiments/longitudinal/report.js'
import {releases} from '../experiments/longitudinal/schedule.js'
import {peak,cny} from '../experiments/continuity/evidence.js'
function observations(){
  const t=Date.parse(releases[0][0])
  const start=[0,1].map(i=>({key:'origin-'+i,begin:t-200,end:t-150,input:1,output:2,cached:1,reasoning:1,retry:0,cost:.05}))
  const calls=[]
  const row=(i,policy)=>{
    calls.push({...start[i],key:'v1-'+i+'-'+policy+'-0',begin:t+1,end:t+100})
    const changed=i===0&&policy==='compact'
    return {i,policy,arrival:'visit-1',changed,duplicate:false,pending:[],unfinished:[],steps:['leave'],selected:changed?'access':null,
      terminal:changed?'commit':'leave',action:changed?'amber':'leave',attempt:changed?'commit':null,diagnosticCount:0,formatIssue:false,
      returned:false,reasoning:1,next:{head:'a',publicRef:'b'}}
  }
  const main=[{step:1,scheduled:t,rows:[0,1].map(i=>({i,orig:null,history:row(i,'history'),indexed:row(i,'indexed')}))}]
  const extra=[{step:1,scheduled:t,rows:[1,0].map(i=>({i,orig:null,compact:row(i,'compact')}))}]
  return {main,extra,start,calls}
}
test('joint comparison keeps reversed order matched and separates wall time from calls',()=>{
  const {main,extra,start,calls}=observations()
  const combined=match(main,extra)
  const {summary,individual,trajectories}=summarize(combined,calls,start)
  assert.equal(individual.length,6)
  assert.equal(trajectories.length,6)
  assert.equal(trajectories[0].idle_ms,151)
  assert.deepEqual(summary.tests.CH.order,['H','C'])
  assert.deepEqual(summary.tests.CH.measures.deliveries.totals,[0,1])
  assert.equal(summary.tests.CH.pass,null)
  assert.equal(summary.all.C.spanMs.middle,300)
  assert.equal(summary.all.H.unitCost,null)
  assert.equal(summary.all.C.unitCost,.1)
  assert.equal(summary.usage.calls,6)
  assert.equal(summary.startSample.calls,2)
  assert.throws(()=>summarize(combined,calls.slice(1),start))
  assert.throws(()=>summarize(combined,[...calls,calls[0]],start))
  extra[0].rows[1].i=1
  assert.throws(()=>match(main,extra))
})
test('billing uses weekday Shanghai times, cache hits and actual returned usage',()=>{
  const moment=h=>Date.parse('2026-12-16T'+h+':00+08:00')
  for(const t of ['09:00','11:59','14:00','17:59'])assert(peak(moment(t)))
  for(const t of ['08:59','12:00','13:59','18:00'])assert(!peak(moment(t)))
  assert(!peak(Date.parse('2026-12-19T10:30:00+08:00')))
  const price=begin=>cny({begin,reply:{input:2000000,cached:1000000,output:1000000}})
  assert.equal(price(moment('15:00')),10.04)
  assert.equal(price(moment('18:00')),5.02)
})
