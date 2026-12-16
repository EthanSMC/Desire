// Additional same-state intervention. H is observed in the original study,
// and is never modified, replaced or charged twice in this experiment.
import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {registry,read,publish,parallel,usage} from '../continuity/io.js'
import {event,releases} from '../longitudinal/schedule.js'
import {hash} from '../../src/continuity/ledger.js'
import {visit,validateRegistry} from '../../src/continuity/session.js'
import {shuffle,scene} from '../../src/continuity/domain.js'
import {branchStore,rebuild,liveContext,replaceOpening} from '../../src/continuity/projection.js'
import {unresolved,receiptContext} from '../../src/continuity/receipts.js'
const mode=process.argv[2],step=Number(process.argv[3])
if(!['prepare','seed','collect','replay'].includes(mode))throw Error('Select a mode')
const live=mode==='collect'
const times=[3,5]
if(['seed','collect'].includes(mode)&&!times.includes(step))throw Error('Select 3 or 5')
const root=fileURLToPath(new URL('../../runs/receipts/',import.meta.url))
const prior=fileURLToPath(new URL('../../runs/longitudinal/',import.meta.url))
const original=await registry(prior,false)
const model=await registry(root,live)
const documents=['PLAN.md','run.js','stats.js','../memory/stats.js','../memory/world.js','../memory/analysis.js','../fit/tasks.js',
  '../../src/continuity/receipts.js','../../src/continuity/projection.js']
const originals=await read(join(prior,'plan.json'))
const digests={}
for(const [k,v] of Object.entries(originals.spec.digest)){
  const name='../longitudinal/'+k
  digests[name]=hash(await readFile(new URL(name,import.meta.url),'utf8'))
  assert.equal(digests[name],v)
}
for(const k of documents)digests[k]=hash(await readFile(new URL(k,import.meta.url),'utf8'))
const spec={times,digests,calendar:hash(releases),origin:hash(originals)}
if(mode==='prepare'){
  assert(Date.now()<Date.parse(releases[1][0]))
  assert(!await read(join(prior,'window-2.json')))
  await publish(root,'plan',{spec,saved:Date.now()})
}
const plan=await read(join(root,'plan.json'))
assert.deepEqual(spec,plan.spec)
const check=async(key,obj)=>{
  if(mode==='replay')assert.equal(hash(await read(join(root,key+'.json'))),hash(obj))
  else await publish(root,key,obj)
}
async function seed(t){
  const w=await read(join(prior,'window-'+(t-1)+'.json'))
  assert(w?.rows.length===300&&w.usage.first>plan.saved)
  const rows=await parallel(w.rows,async({i,history})=>{
    const source=history.next
    const events=await original.store.entries(source.head)
    let head=null
    for(const event of events)head=await model.store.extend(head,event)
    assert.equal(head,source.head)
    const pub=await original.store.read(source.publicRef)
    const board=scene(i,source.release)
    await validateRegistry(original.store,board,pub)
    for(const ref of Object.values(pub.receipts))assert.equal(await model.store.save(await original.store.read(ref)),ref)
    const publicRef=await model.store.save(pub)
    assert.equal(publicRef,source.publicRef)
    const projection=rebuild(events)
    const view=await model.store.save({head,summary:projection})
    const pulse=event(i,t)
    assert.equal(pulse.release,board.version)
    const open=unresolved(projection,board,pub).filter(x=>x.effect!==pulse.receipt).map(x=>x.effect)
    return {i,account:{...source,view},open}
  })
  await check('base-'+t,{t,source:hash(w),rows})
  console.log('Reconstructed H before visit',t,'workspaces',rows.length,'eligible after outside receipt',rows.filter(r=>r.open.length).length)
}
async function collect(t){
  const scheduled=Date.parse(releases[t-1][0])
  if(live&&Date.now()<scheduled)throw Error('Observation has not arrived')
  const base=await read(join(root,'base-'+t+'.json'))
  assert(base?.rows.length===300)
  const local=new Map()
  const data=base.rows.map(r=>({i:r.i,shared:!r.open.length}))
  const jobs=shuffle(base.rows.flatMap(r=>(r.open.length?['C0','E','B']:['C0','E']).map(arm=>({r,arm}))),['receipts',t])
  await parallel(jobs,async({r,arm})=>{
    const pulse=event(r.i,t)
    const entry=r.account
    const view=await model.store.read(entry.view)
    assert.equal(view.head,entry.head)
    let ctx
    if(arm==='C0')ctx=await liveContext(model.store,view.summary,entry,pulse)
    else{
      const result=await receiptContext(model.store,view.summary,entry,pulse,arm==='E')
      assert.deepEqual(result.missing,r.open)
      ctx=result.context
      if(!r.open.length){
        const control=await receiptContext(model.store,view.summary,entry,pulse,false)
        assert.equal(hash(control.context),hash(ctx))
      }
    }
    const visitData=await visit({store:branchStore(model.store,entry.head,view.summary),account:entry,pulse,
      policy:'history',ask:async(j,request)=>{
        const key='w'+t+'-'+r.i+'-'+arm+'-'+j
        const reply=await model.ask(key,replaceOpening(request,ctx))
        local.set(key,model.calls.get(key))
        return reply
      }})
    assert.deepEqual(visitData.unfinished,r.open)
    if(visitData.returned){
      const action=view.summary.families[visitData.selected].recent.action
      assert(action!==visitData.action,'A restored output must use a new route')
    }
    data[r.i][arm]=visitData
  },16)
  for(const r of data)if(r.shared)r.B=r.E
  const bill=usage(local)
  assert(bill.first>=scheduled)
  assert.equal(bill.calls,jobs.reduce((s,{r,arm})=>s+data[r.i][arm].steps.length,0))
  const obj={step:t,scheduled,source:hash(base),usage:bill,rows:data}
  await check('window-'+t,obj)
  console.log('Collected supplemental views',t,bill)
}
if(mode==='seed')await seed(step)
else if(live){
  const lock=join(root,'w'+step+'.lock')
  await mkdir(lock,{mode:0o700})
  try{await collect(step)}finally{await rmdir(lock)}
}else if(mode==='replay'){
  for(const t of times){
    if(await read(join(root,'base-'+t+'.json')))await seed(t)
    if(await read(join(root,'window-'+t+'.json')))await collect(t)
  }
  console.log('Verified',model.calls.size,'supplementary decisions')
}else console.log('Two supplementary comparisons registered. No model calls.')
