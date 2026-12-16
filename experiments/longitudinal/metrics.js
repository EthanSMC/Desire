import { estimate } from '../memory/stats.js'
import { cluster } from '../memory/analysis.js'
import {policies} from '../../src/continuity/session.js'

const [baseline,candidate]=policies
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const rate=(x,y)=>y?x/y:null

// Only registered workbench IDs are resampled. Calls from the same account
// and visits at different dates must stay together.
export function difference(pairs,measurement,binary=false) {
  if(!pairs.length)return {n:0}
  const series=policies.map(k=>pairs.map(p=>Number(measurement(p[k]))))
  const values=series[1].map((v,j)=>v-series[0][j])
  return {
    ...estimate(values,binary), totals:series.map(sum),means:series.map(mean),
    themes:cluster(values.map((x,i)=>({id:pairs[i].i,x})))
  }
}
export function windowReport(record) {
  const rows=record.rows
  const pairs=rows.filter(r=>policies.every(k=>r[k].unfinished.length>0))
  const common=pairs.filter(r=>r.history.unfinished.join()===r.indexed.unfinished.join())
  const settled=rows.filter(r=>policies.every(k=>r[k].pending.length>r[k].unfinished.length))
  const originallyActive=rows.filter(r=>r.orig!==null)
  const affected=rows.filter(r=>policies.every(k=>r[k].terminal!=='length'&&!r[k].formatIssue))
  const by={}
  for(const field of ['changed','returned','duplicate','formatIssue'])by[field]=difference(rows,r=>r[field],true)
  for(const field of ['leave','parked','withdrawn','sketch','length'])by[field]=difference(rows,r=>r.terminal===field,true)
  return {
    step:record.step,usage:record.usage,scheduled:record.scheduled,...by,
    completedNoFormat:difference(affected,r=>r.changed,true),
    attempted:difference(rows,r=>r.attempt!==null,true),
    selected:difference(rows,r=>Boolean(r.selected),true),
    checks:difference(rows,r=>r.diagnosticCount),
    samePending:difference(common,r=>r.returned,true),
    bothPending:difference(pairs,r=>r.returned,true),
    original:difference(originallyActive,r=>r.returned,true),
    repeatAfterOutside:difference(settled,r=>r.reselectedAfterOutside,true),
    reasoning:difference(rows,r=>r.reasoning),
    calls:difference(rows,r=>r.steps.length)
  }
}

export function panel(windows) {
  if(!windows.length)throw Error('No observations yet')
  const last=windows.length
  const accounts=windows[0].rows.map(({i,orig})=>{
    const arms=Object.fromEntries(policies.map(k=>{
      const xs=windows.map(w=>w.rows[i][k])
      const tally=f=>sum(xs.map(x=>+f(x)))
      return [k,{
        deliveries:tally(x=>x.changed),opportunities:tally(x=>x.unfinished.length>0),
        returns:tally(x=>x.returned),duplicates:tally(x=>x.duplicate),
        checks:tally(x=>x.diagnosticCount),interactions:tally(x=>x.steps.length),
        parked:tally(x=>x.terminal==='parked'),withdrawn:tally(x=>x.terminal==='withdrawn'),
        exits:tally(x=>x.terminal==='leave'),newNotes:tally(x=>x.terminal==='sketch'),
        reasoning:tally(x=>x.reasoning),formatIssues:tally(x=>x.formatIssue),
        firstPublish:xs.findIndex(x=>x.changed),lastPublish:xs.findLastIndex(x=>x.changed),
        lateAny:last>=6?xs[4].changed||xs[5].changed:null,
        lateBoth:last>=6?xs[4].changed&&xs[5].changed:null,
        switchedKinds:new Set(xs.filter(x=>x.changed).map(x=>x.selected)).size
      }]
    }))
    return {i,orig,...arms}
  })
  const valid=accounts.filter(x=>policies.every(k=>!x[k].formatIssues))
  const measures={}
  for(const k of ['deliveries','returns','duplicates','checks','interactions','parked','withdrawn','exits','newNotes','reasoning','formatIssues','switchedKinds']){
    measures[k]=difference(accounts,r=>r[k])
  }
  const byOrigin={}
  for(const item of [null,'pattern','access'])byOrigin[item??'other']=difference(accounts.filter(a=>a.orig===item),a=>a.deliveries)
  const primary=measures.deliveries
  const result={
    through:last, exploratoryUntilComplete:last!==6, n:accounts.length, measures, byOrigin,
    initialInstrument:difference(accounts.filter(r=>r.orig),r=>r.deliveries),
    clean:difference(valid,r=>r.deliveries),
    anyUseful:difference(accounts,r=>r.deliveries>0,true),
    usefulEventsPerCall:policies.map((_,i)=>rate(primary.totals[i],measures.interactions.totals[i])),
    lateAny:last<6?null:difference(accounts,r=>r.lateAny,true),
    lateBoth:last<6?null:difference(accounts,r=>r.lateBoth,true),
    allWindows:windows.map(windowReport),
    pass:last!==6?null:primary.delta>=.10&&primary.ci95[0]>0&&measures.duplicates.delta<=0
  }
  return {result,accounts}
}
