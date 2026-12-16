// The supplemental compact contrast is scheduled manually on the same
// arrival times, without modifying either registered longitudinal policy.
import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {Store,hash} from '../../src/continuity/ledger.js'
import {rebuild,liveContext,replaceOpening,branchStore,advance} from '../../src/continuity/projection.js'
import {visit} from '../../src/continuity/session.js'
import {shuffle} from '../../src/continuity/domain.js'
import {registry,publish,usage,parallel,read} from '../continuity/io.js'
import {releases,event} from './schedule.js'
const [mode,raw]=process.argv.slice(2)
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose a mode')
const step=Number(raw)
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/compact-clock/',import.meta.url))
const previous=fileURLToPath(new URL('../../runs/longitudinal/',import.meta.url))
const prior=new Store(join(previous,'store'))
const base=await read(join(previous,'base.json'))
const dirPlan=await read(join(previous,'plan.json'))
const digest={...dirPlan.spec.digest}
for(const name of ['COMPACT.md','compact.js','../../src/continuity/projection.js']){
  digest[name]=hash(await readFile(new URL(name,import.meta.url),'utf8'))
}
for(const [name,h] of Object.entries(digest))assert.equal(hash(await readFile(new URL(name,import.meta.url),'utf8')),h)
const spec={base:hash(base),registered:hash(dirPlan),digest}
const existing=await read(join(root,'plan.json'))
if(mode==='prepare'&&!existing)await publish(root,'plan',{spec,registeredAt:Date.now()})
else assert.equal(hash(existing.spec),hash(spec))
const {store,calls,ask}=await registry(root,live)
const check=async(name,data)=>{
  if(mode==='replay')assert.equal(hash(data),hash(await read(join(root,name+'.json'))))
  else await publish(root,name,data)
}
async function prepare(){
  const rows=await parallel(base.rows,async r=>{
    let head=null
    const all=await prior.entries(r.head)
    for (const e of all)head=await store.extend(head,e)
    const publicRef=await store.save(await prior.read(r.publicRef))
    assert.equal(head,r.head)
    assert.equal(publicRef,r.publicRef)
    return {...r,view:await store.save({head,summary:rebuild(all)})}
  })
  await check('base',{rows})
}
async function sample(t){
  if(!releases[t-1])throw Error('Unknown observation')
  const planned=Date.parse(releases[t-1][0])
  if(live&&Date.now()<planned)throw Error('Event not yet available')
  const initial=await read(join(root,t===1?'base.json':'window-'+(t-1)+'.json'))
  assert.equal(initial.rows.length,300)
  const windowCalls=new Map()
  const rows=await parallel(shuffle(initial.rows,['separate',t]),async row=>{
    const spec=event(row.i,t)
    const entry=t===1?row:row.compact.next
    const saved=await store.read(entry.view)
    assert.equal(saved.head,entry.head)
    const ctx=await liveContext(store,saved.summary,entry,spec)
    const compact=await visit({store:branchStore(store,entry.head,saved.summary),account:entry,
      policy:'history',pulse:spec,ask:async (n,req)=>{
        const key='v'+t+'-'+row.i+'-compact-'+n
        const result=await ask(key,replaceOpening(req,ctx))
        windowCalls.set(key,calls.get(key))
        return result
      }})
    compact.policy='compact'
    const summary=await advance(store,saved.summary,entry.head,compact.next.head)
    assert.equal(hash(summary),hash(rebuild(await store.entries(compact.next.head))))
    compact.next.view=await store.save({head:compact.next.head,summary})
    return {i:row.i,orig:row.orig,compact}
  },10)
  rows.sort((x,y)=>x.i-y.i)
  const tally=usage(windowCalls)
  assert(tally.first>=planned)
  await check('window-'+t,{step:t,scheduled:planned,parent:hash(initial),usage:tally,rows})
  console.log(t,tally,'new deliveries',rows.filter(r=>r.compact.changed).length)
}
if(mode==='prepare'){
  await prepare()
  console.log('Restored and validated',base.rows.length,'origin states')
}else if(live){
  const lock=join(root,'window-'+step+'.lock')
  await mkdir(lock,{mode:0o700})
  try{await sample(step)}finally{await rmdir(lock)}
}else{
  await prepare()
  for(let t=1;t<=releases.length;t++){
    if(!(await read(join(root,'window-'+t+'.json'))))break
    await sample(t)
  }
  console.log('Verified every available compact checkpoint and reply',calls.size)
}
