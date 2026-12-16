import assert from 'node:assert/strict'
import {join} from 'node:path'
import {read} from '../continuity/io.js'
import {csv,callsFor,usageTotals,runs} from '../continuity/evidence.js'
import {writeFile} from 'node:fs/promises'
import {panel,labels} from './stats.js'

const folder=join(runs,'receipts')
const produce=process.argv[2]==='export'
const visits=[]
const trajectories=[]
const charges=[]
const marks=[]
for(const t of [3,5]){
  const record=await read(join(folder,'window-'+t+'.json'))
  if(!record)break
  const anchor=await read(join(runs,'longitudinal','window-'+t+'.json'))
  const h=await callsFor('longitudinal',name=>name.startsWith('v'+t+'-')&&name.includes('-history-'))
  const calls=await callsFor('receipts',name=>name.startsWith('w'+t+'-'))
  const ids=new Map([...h,...calls].map(x=>[x.key,x]))
  assert.equal(record.usage.calls,calls.length)
  assert.equal(record.rows.length,300)
  const bills=Object.fromEntries(labels.map(k=>[k,[]]))
  const rows=record.rows.map((r,i)=>{
    assert.equal(i,r.i)
    const H=anchor.rows[i].history
    const row={...r,H}
    assert.equal(row.shared,!H.unfinished.length)
    if(row.shared)assert.deepEqual(row.B,row.E)
    for(const a of labels){
      const item=row[a]
      assert.equal(item.source,H.source)
      assert.equal(item.before,H.before)
      assert.deepEqual(item.unfinished,H.unfinished)
      assert.equal(item.arrival,H.arrival)
      const same=row.shared&&a==='B'
      const prefix=a==='H'?'v'+t+'-'+i+'-history-':'w'+t+'-'+i+'-'+(same?'E':a)+'-'
      const samples=item.steps.map((_,j)=>ids.get(prefix+j))
      assert(samples.every(Boolean))
      bills[a].push(...samples)
      const cost=usageTotals(samples)
      trajectories.push({window:t,account:i+1,arm:a,sharedWithE:+same,reusedH:+(a==='H'),
        prior:item.pending.join(','),remaining:item.unfinished.join(','),tool:item.action,selected:item.selected,
        returned:+item.returned,delivered:+item.changed,repeated:+item.duplicate,oldMet:+item.reselectedAfterOutside,
        checks:item.diagnosticCount,end:item.terminal,formatProblem:+item.formatIssue,actions:item.steps.join('>'),
        calls:cost.calls,CNYifRunAlone:cost.CNY,head:item.next.head})
    }
    return row
  })
  const standalone=Object.fromEntries(labels.map(k=>[k,usageTotals(bills[k])]))
  charges.push({step:t,incremental:usageTotals(calls),standalone})
  assert.equal(Object.values(bills).flat().length-h.length-rows.filter(r=>r.shared).reduce((s,r)=>s+r.B.steps.length,0),calls.length)
  visits.push({step:t,rows})
  const summary=panel(visits)
  const info={through:t,summary,charges}
  const dest=join(folder,'analysis-'+t+'.json')
  if(produce&&!(await read(dest)))await writeFile(dest,JSON.stringify(info,null,2)+'\n',{mode:0o600})
  assert.deepEqual(await read(dest),info)
  const z=summary.reports.at(-1)
  marks.push({window:t,opened:z.nOpen,closed:z.nClosed,...Object.fromEntries(labels.map(k=>[k,z.all[k].returned]))})
  console.log('Receipt intervention',t,'paired totals',marks.at(-1),'E-H',summary.main.measures.returned.delta,
    summary.main.measures.returned.ci95,'pass',summary.pass)
}
if(produce&&trajectories.length)await csv(join(folder,'visits.csv'),trajectories)
