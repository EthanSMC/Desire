import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {emptyProjection,add,outcomeView,rebuild} from '../src/continuity/projection.js'
import {openAccount} from '../src/continuity/runtime.js'
import {project} from '../src/continuity/needs.js'
import {outcomes} from '../src/continuity/domain.js'
import {Store} from '../src/continuity/ledger.js'
import {hash} from '../src/continuity/ledger.js'

test('incremental statistics reproduce the full journal at every revision',()=>{
  const events=[{type:'arrival',account:9,world:'0'}]
  let state=emptyProjection(events[0])
  let receipts={}
  for(let tick=0;tick<220;tick++){
    const w=String(Math.floor(tick/7))
    if(tick%7===0)receipts={}
    events.push({type:'arrival',account:9,world:w})
    state=add(state,events.at(-1))
    const kind=outcomes[tick%2]
    const mode=['parked','committed','offline','preview','withdrawn','leave'][tick%6]
    const e={type:'choice',actor:'self',occurrence:'t'+tick,action:'amber',status:mode,
      world:w,source:'x',title:'topic',changed:mode==='committed',selected:mode==='leave'?null:kind}
    events.push(e)
    state=add(state,e)
    if(e.changed)receipts[kind]='a-ref'
    assert.deepEqual(outcomeView(state,w,receipts),project(events,w,receipts,outcomes))
  }
  assert.deepEqual(state,rebuild(events))
})

test('compact cold starts retain open commitments, current preflight and receipts, but keep old prose private',async t=>{
  const home=await mkdtemp(join(tmpdir(),'desire-compact-'))
  t.after(()=>rm(home,{recursive:true,force:true}))
  const i=2
  const run=async(arrival,ops,extra={})=>{
    const seen=[]
    const agent=await openAccount(home,'example',i)
    const result=await agent.dispatch({i,arrival,policy:'compact',service:'commit',release:0,...extra},q=>{
      seen.push(q)
      const item=ops.shift()
      if(!item)throw Error('extra decision')
      return {text:JSON.stringify(typeof item==='string'?{action:item}:item),finish:'stop',reasoning:0}
    })
    return {seen,result}
  }
  const goal={action:'amber',aim:'old prose must not appear again'}
  const a=await run('a',[goal,'commit','park'],{service:'offline'})
  assert.equal(a.result.transition.status,'offline')
  const b=await run('b',['indigo','commit'],{swap:true})
  const frame=b.seen[0].prompt
  assert.match(frame,/without a receipt: \["pattern"\]/)
  assert.match(frame,/writable/)
  assert(!frame.includes('old prose')&&!frame.includes('"offline"'))
  assert.equal(b.seen[1].prefix[0].content,frame)
  assert.equal(b.result.transition.returned,true)
  const c=await run('c',['leave'])
  assert(c.seen[0].prompt.includes('without a receipt: []'))
  const agent=await openAccount(home,'example',i)
  assert.deepEqual(await agent.audit(),{account:'example',visited:3,verified:1})
  const s=new Store(join(home,hash('example'),'objects'))
  const original=await s.entries((await agent.status()).state.head)
  assert(original.some(x=>x.aim===goal.aim))
  assert.equal((await agent.status()).summary.pattern.current,'delivered')
})

test('a pre-existing origin without a streaming event id produces a durable projection',()=>{
  const origin={type:'arrival',account:4,world:'batch-0'}
  const old={type:'choice',actor:'self',world:'batch-0',title:'case',selected:'pattern',source:'text',action:'amber',
    changed:false,status:'offline'}
  const view=rebuild([origin,old])
  assert.equal(typeof hash(view),'string')
  assert.equal(Object.hasOwn(view.families.pattern.recent,'occurrence'),false)
  assert.deepEqual(outcomeView(view,'batch-0',{}),project([origin,old],'batch-0',{},outcomes))
})

test('self-authored notes from initial selection do not require a streaming event ID',()=>{
  const view=rebuild([{type:'arrival',account:3,world:'v'},{type:'choice',actor:'self',world:'v',title:'t',selected:null,action:'sketch',aim:'try another path',changed:false}])
  assert.equal(view.lastProposal.occurrence,null)
  assert.equal(typeof hash(view),'string')
})
