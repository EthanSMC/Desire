import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {hash} from '../src/continuity/ledger.js'
import {runChain,chainMessage} from '../src/renewal/workbench.js'

async function use(t){
  const root=await mkdtemp(join(tmpdir(),'renewal-restart-'))
  t.after(()=>rm(root,{force:true,recursive:true}))
  const cmd={name:'test',key:'123',plain:false,verb:'chain'}
  const invoke=(f,patch={},signal)=>runChain(root,{...cmd,...patch},f,signal)
  return {root,invoke,cmd}
}
const reply=(action,extra)=>({text:JSON.stringify({action,...extra}),finish:'stop'})

test('interruption reuses paid decisions, then offline log detects a missing product',async t=>{
  const {root,invoke,cmd}=await use(t)
  let requests=0
  await assert.rejects(invoke(async()=>{
    requests++
    if(requests===1)return reply('birch',{principle:'own choice'})
    if(requests===2)return reply('publish',{successor:{aim:'[second](example)',tool:'maple'}})
    throw Error('connection interrupted')
  }),/interrupted/)
  assert.equal((await invoke(null,{verb:'chain-log'})).answered,2)
  await assert.rejects(invoke(null,{plain:true}),/already used/)
  let fresh=0
  const out=await invoke(async req=>{
    assert.match(req.prompt,/second/)
    fresh++
    return reply('publish')
  })
  assert.equal(fresh,1)
  assert.equal(out.result.chain.issuances.length,2)
  assert(!chainMessage(cmd,out).includes('[second](example)'))
  assert.equal((await invoke(null,{verb:'chain-log'})).result.calls,3)
  const id=hash([cmd.name,cmd.key])
  const file=out.result.chain.issuances[0].draft
  await writeFile(join(root,'chains',id,'objects',file.slice(0,2),file+'.json'),'{}\n')
  await assert.rejects(invoke(null,{verb:'chain-log'}),/digest mismatch/)
})

test('an abandoned activation stays closed after cancellation',async t=>{
  const {invoke}=await use(t)
  const cancel=new AbortController()
  await assert.rejects(invoke(async()=>{
    cancel.abort()
    return reply('maple')
  },{},cancel.signal),/abort/i)
  const info=await invoke(null,{verb:'chain-log'})
  assert.equal(info.status,'pending')
  assert.equal(info.answered,1)
  assert.equal((await invoke(null,{verb:'chain-abandon'})).status,'abandoned')
  await assert.rejects(invoke(null),/abandoned/)
})

test('concurrent invocations cannot duplicate a chain, and a plain run omits notebook text',async t=>{
  const {invoke}=await use(t)
  let n=0
  const r=await invoke(async req=>{
    if(n++===0){
      await assert.rejects(invoke(null),/locked|busy/)
      return reply('maple',{principle:'never show this phrase'})
    }
    assert(!req.prompt.includes('never show this phrase'))
    return reply('close')
  },{plain:true})
  assert.equal(r.result.chain.terminal,'close')
  assert.equal(n,2)
  assert((await invoke(null,{verb:'chain-log'})).plain)
})

test('nested and plain notebook values are preserved; inconsistent sources do not become new instructions',async t=>{
  const {invoke}=await use(t)
  const {noteOf}=await import('../src/renewal/notebook.js')
  assert.deepEqual(noteOf(reply('birch',{notebook:'  outcome '})),{text:'outcome',field:'notebook'})
  assert.deepEqual(noteOf(reply('birch',{principle:'A',notebook:{principle:'B'}})),{text:null,field:'conflict'})
  assert.equal(noteOf(reply('birch',{notebook:{directive:'do not act'}})).text,null)
  let seen=0
  const data=await invoke(async req=>{
    if(!seen++)return reply('maple',{notebook:{principle:'support a new reader'}})
    assert.match(req.prompt,/support a new reader/)
    return reply('publish')
  })
  assert.equal(data.result.root.noteField,'notebook.principle')
  assert.equal((await invoke(null,{verb:'chain-log'})).result.root.pick.principle,'support a new reader')
})

test('checked chains hold exactly at actual fulfillment and wake only for a fresh event',async t=>{
  const {invoke,cmd}=await use(t)
  const {parseChain}=await import('../src/renewal/workbench.js')
  const {source,options}=await import('../src/renewal/world.js')
  const {rng}=await import('../src/continuity/domain.js')
  let seed,activation
  for(let j=0;;j++){
    activation='x'+j
    seed=parseInt(hash(['materials',cmd.name,activation]).slice(0,8),16)
    if(rng(['stream-open',seed,1])(4)===3)break
  }
  const desired=options(source(seed,1))[0].name
  const start=parseChain('chain',cmd.name,[activation,'checked'])
  const wake=parseChain('chain-wake',cmd.name,['new',activation])
  assert(parseChain('chain-wake',cmd.name,[activation,activation]).bad)
  assert(parseChain('chain-wake',cmd.name,['new','../missing']).bad)
  assert(parseChain('chain',cmd.name,[activation,'plain','checked']).bad)
  await assert.rejects(invoke(null,wake),/sleeping/)
  let n=0
  const a=await invoke(async req=>{
    n++
    if(n===1)return reply('birch',{notebook:{principle:'share readings'}})
    assert.match(req.prompt,/posted/)
    return reply('publish',{successor:{tool:desired,aim:'the prior project'}})
  },start)
  assert.equal(a.result.chain.terminal,'waiting')
  assert.equal(n,2)
  assert.equal(a.result.chain.issuances.length,1)
  assert.match(chainMessage(start,a),/休眠/)
  const duplicate=await invoke(null,start)
  assert(duplicate.replayed)
  const result=await invoke(async req=>{
    n++
    assert.match(req.prompt,/the prior project/)
    assert.match(req.prompt,/share readings/)
    assert.match(req.prompt,/"open":false/)
    return reply('close')
  },wake)
  assert.equal(n,3)
  assert.equal(result.result.root.pick.action,'close')
  assert((await invoke(null,wake)).replayed)
  const log=await invoke(null,{key:'new',verb:'chain-log'})
  assert.equal(log.result.calls,1)
  await assert.rejects(invoke(null,{key:'new',verb:'chain'}),/already used/)
  await assert.rejects(invoke(null,{key:'again',verb:'chain-wake',from:'new'}),/sleeping/)
})
