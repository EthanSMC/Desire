// Run a single, operator-initiated observation window. This program never
// schedules another wake-up. All durable data stays under the study root.
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { readFile, mkdir, rmdir } from 'node:fs/promises'
import { hash, Store } from '../../src/continuity/ledger.js'
import { shuffle } from '../../src/continuity/domain.js'
import { policies,visit } from '../../src/continuity/session.js'
import { event,releases } from './schedule.js'
import { registry,publish,usage,parallel,read } from '../continuity/io.js'
import assert from 'node:assert/strict'

const [mode,raw]=process.argv.slice(2)
const step=Number(raw)
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose prepare, collect or replay')
if(mode==='collect'&&!releases[step-1])throw Error('Choose the observation window explicitly')
const root=fileURLToPath(new URL('../../runs/longitudinal/',import.meta.url))
const source=fileURLToPath(new URL('../../runs/continuity/',import.meta.url))
const incoming=await read(join(source,'origins.json'))
const files=['run.js','schedule.js','PLAN.md','../flash-api.js','../continuity/io.js',
  ...['ledger','domain','needs','session','readout'].map(k=>'../../src/continuity/'+k+'.js')]
const digest={}
for(const f of files)digest[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const spec={digest,initial:hash(incoming),sample:incoming.rows.length,releases}
const current=await read(join(root,'plan.json'))
if(mode==='prepare'&&!current)await publish(root,'plan',{spec,registeredAt:Date.now()})
else assert.deepEqual(current.spec,spec)
const {store,calls,ask}=await registry(root,mode==='collect')
const parent=new Store(join(source,'store'))
const check=async (name,data)=>{
  if(mode==='replay'){
    const saved=await read(join(root,name+'.json'))
    assert.equal(hash(saved),hash(data),name+' replay mismatch')
  }else await publish(root,name,data)
}
async function createBase(){
  const rows=await parallel(incoming.rows,async r=>{
    const old=r.forks.offline
    const sourceRecords=await parent.entries(old.head)
    let head=null
    for(const record of sourceRecords) head=await store.extend(head,record)
    const state=await parent.read(old.publicRef)
    const publicRef=await store.save(state)
    assert.equal(head,old.head)
    assert.equal(publicRef,old.publicRef)
    return {i:r.i,orig:r.pick.selected,head,publicRef,release:0}
  })
  await check('base',{rows})
}
async function sample(t) {
  const planned=Date.parse(releases[t-1][0])
  if(mode==='collect'&&Date.now()<planned)throw Error('This observation has not arrived yet.')
  const prior=await read(join(root,t===1?'base.json':'window-'+(t-1)+'.json'))
  assert.equal(prior?.rows?.length,300)
  const accounts=prior.rows
  const jobs=shuffle(accounts,['ordered',t]).flatMap(a=>shuffle(policies,['assign',a.i,t]).map(policy=>({a,policy})))
  const data=accounts.map(a=>({i:a.i,orig:a.orig}))
  const localCalls=new Map()
  await parallel(jobs,async({a,policy})=>{
    const account=t===1?a:a[policy].next
    const label='v'+t+'-'+a.i+'-'+policy+'-'
    const item=await visit({store,account,policy,pulse:event(a.i,t),ask: async (j,req)=>{
      const key=label+j
      const reply=await ask(key,req)
      localCalls.set(key,calls.get(key))
      return reply
    }})
    const sourceHead=await store.entries(account.head)
    assert.equal(sourceHead[0].account,a.i)
    data[a.i][policy]=item
  },20)
  const tally=usage(localCalls)
  assert(tally.first>=planned)
  assert.equal(tally.length,data.reduce((s,r)=>s+policies.filter(key=>r[key].terminal==='length').length,0))
  const record={step:t,scheduled:planned,parent:hash(prior),usage:tally,rows:data}
  await check('window-'+t,record)
  console.log('Window',t,'starting',new Date(tally.first).toISOString(),'ending',new Date(tally.last).toISOString(),tally)
  for(const p of policies)console.log(p, Object.entries(Object.groupBy(data,r=>r[p].terminal)).map(([k,v])=>[k,v.length]))
}

if(mode==='prepare') {
  await createBase()
  console.log('Committed origins',incoming.rows.length,'scheduled events',releases.length,'No model calls.')
} else if(mode==='collect'){
  const lock=join(root,'window-'+step+'.lock')
  await mkdir(lock,{mode:0o700})
  try {await sample(step)}finally{await rmdir(lock)}
} else {
  await createBase()
  for(let t=1;t<=releases.length;t++){
    const saved=await read(join(root,'window-'+t+'.json'))
    if(saved===null)break
    await sample(t)
  }
  console.log('All available windows verified against their inputs. Offline calls replayed:',calls.size)
}
