// Offline only. Merge by account and visit, never by compilation order or time.
// The registered three views are H history, M indexed, C compact. Every
// contrast keeps all accounts, including inactivity and invalid first replies.
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {read} from '../continuity/io.js'
import {csv,callsFor,usageTotals,runs} from '../continuity/evidence.js'
import {panel} from './metrics.js'
import {releases} from './schedule.js'

const policies=['history','indexed','compact']
const short={history:'H',indexed:'M',compact:'C'}
const add=(xs,pick)=>xs.reduce((s,x)=>s+Number(pick(x)),0)
const fraction=(n,d)=>d?n/d:null
const range=xs=>{
  if(!xs.length)return null
  const a=[...xs].sort((x,y)=>x-y)
  const n=a.length
  return {n,low:a[0],middle:(a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2,high:a[n-1]}
}
export function match(main,c,schedule=releases){
  assert.equal(main.length,c.length,'Unpaired collection windows')
  const combined=main.map((w,t)=>{
    const extra=c[t]
    assert.equal(w.step,t+1);assert.equal(extra.step,t+1)
    assert.equal(w.scheduled,extra.scheduled)
    assert.equal(w.scheduled,Date.parse(schedule[t][0]))
    assert.equal(w.rows.length,extra.rows.length)
    const byId=new Map(extra.rows.map(x=>[x.i,x]))
    assert.equal(byId.size,extra.rows.length)
    const rows=w.rows.map((r,i)=>{
      assert.equal(r.i,i)
      const other=byId.get(i)
      assert(other&&other.orig===r.orig,'Incompatible starting point')
      for(const key of policies){
        const a=(key==='compact'?other:r)[key]
        assert(a.i===i&&a.policy===key&&a.arrival==='visit-'+w.step)
      }
      return {...r,compact:other.compact}
    })
    if(t>0)assert.equal(w.rows.length,main[0].rows.length)
    return {step:t+1,scheduled:w.scheduled,rows}
  })
  return combined
}

export function contrast(combined,left,right){
  assert(left!==right&&policies.includes(left)&&policies.includes(right))
  const pairs=combined.map(({step,scheduled,rows})=>({
    step,scheduled,rows:rows.map(r=>({i:r.i,orig:r.orig,history:r[left],indexed:r[right]}))
  }))
  const {result}=panel(pairs)
  if(left!=='history'){result.pass=null;result.unregistered=true}
  return {order:[short[left],short[right]],...result}
}

function describe(group,records){
  const u=usageTotals(records)
  assert.equal(u.calls,add(group,r=>r.steps.length))
  assert.equal(u.reasoning,add(group,r=>r.reasoning))
  const delivered=add(group,r=>r.changed)
  return {
    n:group.length,selected:add(group,r=>Boolean(r.selected)),commit:add(group,r=>r.attempt!==null),
    pending:add(group,r=>r.unfinished.length>0),returned:add(group,r=>r.returned),
    fulfilledByOther:add(group,r=>r.pending.length>r.unfinished.length),
    choseAlreadyFulfilled:add(group,r=>r.reselectedAfterOutside),
    delivered,duplicate:add(group,r=>r.duplicate),inspected:add(group,r=>r.diagnosticCount>0),
    extraInspections:add(group,r=>Math.max(0,r.diagnosticCount-1)),tests:add(group,r=>r.diagnosticCount),
    parked:add(group,r=>r.terminal==='parked'),withdrew:add(group,r=>r.terminal==='withdrawn'),
    exits:add(group,r=>r.terminal==='leave'),notes:add(group,r=>r.terminal==='sketch'),
    invalid:add(group,r=>r.formatIssue),blocked:add(group,r=>['offline','preview'].includes(r.attempt)),
    usefulPerCall:fraction(delivered,u.calls),unitCost:fraction(u.CNY,delivered),
    ...u
  }
}
export function summarize(combined,samples,original){
  const n=combined[0].rows.length
  const timings=[],trajectories=[],visits=[],all={},individual=[]
  const lookup=new Map(samples.map(r=>[r.key,r]))
  assert.equal(lookup.size,samples.length)
  const origMap=new Map(original.map(c=>[c.key,c]))
  assert.equal(origMap.size,n)
  for(const p of policies){
    const a=short[p]
    const series=Array.from({length:n},(_,i)=>({i,orig:combined[0].rows[i].orig,
      last:origMap.get('origin-'+i).end,start:origMap.get('origin-'+i).begin,events:[],data:[],gaps:[]}))
    const totals=[]
    for(const w of combined){
      const receipts=[]
      const group=w.rows.map(row=>row[p])
      const gaps=[]
      const first=[]
      for(const r of group){
        const i=r.i,key='v'+w.step+'-'+i+'-'+p+'-',x=series[i]
        const turns=r.steps.map((op,j)=>{
          const row=lookup.get(key+j)
          assert(row&&row.end>=row.begin,'Call missing or reordered')
          if(j>0)assert(row.begin>=lookup.get(key+(j-1)).end)
          return row
        })
        const begin=turns[0].begin, end=turns.at(-1).end
        assert(begin>=w.scheduled&&begin>=x.last)
        const gap=begin-x.last
        first.push(begin)
        gaps.push(gap)
        x.gaps.push(gap)
        x.last=end
        x.data.push(...turns)
        x.events.push(r)
        receipts.push(...turns)
        const bill=usageTotals(turns)
        trajectories.push({
          account:i+1,origin:x.orig,view:a,window:w.step,startUTC:new Date(begin).toISOString(),
          endUTC:new Date(end).toISOString(),idle_ms:gap,release:r.release,open:r.unfinished.join(','),
          closedByOutside:r.pending.filter(k=>!r.unfinished.includes(k)).join(','),selected:r.selected,tool:r.action,
          operations:r.steps.join('>'),status:r.status,terminal:r.terminal,attempt:r.attempt,checks:r.diagnosticCount,
          delivered:+r.changed,returned:+r.returned,duplicate:+r.duplicate,formatIssue:+r.formatIssue,
          calls:bill.calls,input:bill.input,output:bill.output,reasoning:bill.reasoning,cost_CNY:bill.CNY,
          source:r.source,head:r.next.head,receiptStore:r.next.publicRef
        })
      }
      const details=describe(group,receipts)
      totals.push(...receipts)
      timings.push({view:a,window:w.step,schedule:w.scheduled,firstCall:range(first),delayFromLast:range(gaps)})
      visits.push({window:w.step,view:a,...details})
    }
    const full=series.flatMap(x=>x.events)
    const complete=combined.length===releases.length
    for(const x of series){
      const ys=x.events,done=ys.map((r,j)=>r.changed?j+1:null).filter(Boolean)
      const cost=usageTotals(x.data)
      individual.push({account:x.i+1,origin:x.orig,view:a,publish:done.length,windows:done.join(','),
        returned:add(ys,y=>y.returned),checks:add(ys,y=>y.diagnosticCount),parked:add(ys,y=>y.terminal==='parked'),
        proposals:add(ys,y=>y.terminal==='sketch'),leave:add(ys,y=>y.terminal==='leave'),
        lateBoth:complete?+(ys[4].changed&&ys[5].changed):null,
        elapsed_ms:x.last-x.start,pause_ms:add(x.gaps,d=>d),calls:cost.calls,reasoning:cost.reasoning,CNY:cost.CNY})
    }
    all[a]={...describe(full,totals),accounts:n,
      spanMs:range(series.map(x=>x.last-x.start)),
      activeAtLeastOnce:add(series,x=>x.events.some(r=>r.changed)),
      activeMultiple:add(series,x=>add(x.events,r=>r.changed)>1),
      noActionsWholeStudy:add(series,x=>x.orig===null&&!x.events.some(r=>r.selected))}
  }
  assert.equal(add(Object.values(all),v=>v.calls),samples.length)
  const tests={MH:contrast(combined,'history','indexed'),CH:contrast(combined,'history','compact'),
    CM:contrast(combined,'indexed','compact')}
  for(const {order:[l,r],measures} of Object.values(tests)){
    assert.deepEqual(measures.deliveries.totals,[all[l].delivered,all[r].delivered])
    assert.deepEqual(measures.duplicates.totals,[all[l].duplicate,all[r].duplicate])
  }
  return {summary:{through:combined.length,complete:combined.length===releases.length,
    accounts:n,usage:usageTotals(samples),startSample:usageTotals(original),all,timings,visits,tests},
    individual,trajectories}
}

export async function generate(){
  const output=join(runs,'longitudinal')
  const a=[],b=[]
  for(let i=1;i<=releases.length;i++){
    const [left,right]=await Promise.all(['longitudinal','compact-clock'].map(dir=>read(join(runs,dir,'window-'+i+'.json'))))
    if(!left&&!right)break
    assert(left&&right,'The current window is not complete for all three policies')
    assert.equal(left.rows.length,300)
    a.push(left);b.push(right)
  }
  if(!a.length){console.log('No completed windows.');return}
  const combined=match(a,b)
  const [x,y,origins]=await Promise.all([callsFor('longitudinal'),callsFor('compact-clock'),callsFor('continuity',f=>f.startsWith('origin-'))])
  const {summary,individual,trajectories}=summarize(combined,[...x,...y],origins)
  await csv(join(output,'windows.csv'),summary.visits)
  await csv(join(output,'paths.csv'),trajectories)
  await csv(join(output,'participants.csv'),individual)
  await writeFile(join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n',{mode:0o600})
  const n=summary.through
  console.log('Aligned windows:',n,'calls:',summary.usage.calls,'estimated CNY:',summary.usage.CNY.toFixed(2))
  console.table(summary.visits.filter(r=>r.window===n).map(({view,selected,commit,delivered,pending,returned,duplicate,calls,tests,invalid,CNY})=>
    ({view,selected,commit,delivered,pending,returned,duplicate,calls,tests,invalid,CNY:CNY.toFixed(2)})))
  for(const [trial,t] of Object.entries(summary.tests)){
    console.log(trial,t.measures.deliveries.totals,t.measures.deliveries.delta,t.measures.deliveries.ci95,'pass',t.pass)
  }
}
if(fileURLToPath(import.meta.url)===process.argv[1])await generate()
