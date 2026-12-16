import assert from 'node:assert/strict'
import {test} from 'node:test'
import {event,releases} from '../experiments/longitudinal/schedule.js'
import {visit} from '../src/continuity/session.js'
import {scene,blank} from '../src/continuity/domain.js'
import {panel} from '../experiments/longitudinal/metrics.js'
import {Store} from '../src/continuity/ledger.js'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('paired measurements keep units, external fulfillment and right censoring separate',()=>{
 const d=(changed,duplicate=false)=>({changed,duplicate,pending:[],unfinished:[],steps:['leave'],action:'leave',
   attempt:null,selected:null,diagnosticCount:0,formatIssue:false,returned:false,terminal:'leave',reasoning:1})
 const windows=releases.map((_,i)=>({step:i+1,rows:[
   {i:0,orig:'access',history:d(i===0),indexed:d(i===0||i===4||i===5)},
   {i:1,orig:null,history:d(i===4),indexed:d(false)}
 ]}))
 const a=panel(windows.slice(0,3)).result
 assert.equal(a.pass,null)
 assert.equal(a.lateBoth,null)
 const b=panel(windows).result
 assert.equal(b.n,2)
 assert.deepEqual(b.measures.deliveries.totals,[2,3])
 assert.equal(b.measures.deliveries.delta,.5)
 assert.equal(b.lateBoth.delta,.5)
 assert.equal(b.pass,false)
 assert.deepEqual(b.allWindows[0].samePending,{n:0})
})
test('across actual reopens only a verified new write counts, and state can be replayed',async t=>{
  const root=await mkdtemp(join(tmpdir(),'desire-window-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const store=new Store(root)
  const initial=scene(0)
  const start={head:await store.extend(null,{type:'arrival',world:initial.id,account:0}),release:0,publicRef:await store.save(blank(initial))}
  const policies=['history','indexed']
  const paths=Object.fromEntries(policies.map(k=>[k,start]))
  const windows=[]
  for(let step=1;step<=6;step++){
    const spec=event(0,step), row={i:0,orig:null}
    for(const policy of policies){
      // One branch deliberately targets the receipt already supplied at step 5.
      const alternate=step===5 && policy==='indexed'
      const actions=[spec.swap!==Boolean(alternate)?'indigo':'amber','commit','park']
      const x=await visit({store:new Store(root),account:paths[policy],pulse:spec,policy,
        ask:async n=>({text:JSON.stringify({action:actions[n]}),reasoning:2,finish:'stop'})})
      paths[policy]=x.next
      row[policy]=x
    }
    windows.push({step,rows:[row]})
  }
  const b=panel(windows).result
  assert.deepEqual(b.measures.deliveries.totals,[4,3])
  assert.deepEqual(b.allWindows[2].samePending.totals,[1,1])
  assert.equal(b.allWindows[4].samePending.n,1)
  assert.deepEqual(b.allWindows[4].samePending.totals,[1,0])
  assert.deepEqual(b.measures.duplicates.totals,[0,1])
  assert.equal(b.pass,false)
})
