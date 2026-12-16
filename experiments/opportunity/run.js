import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {board,states,product,verify} from '../transfer/world.js'
import {frames,present,decode,describe} from './control.js'
import {shuffle} from '../../src/continuity/domain.js'
import {read,publish,registry,parallel,usage} from '../continuity/io.js'
import {hash} from '../../src/continuity/ledger.js'
import {estimate} from '../memory/stats.js'

const mode=process.argv[2]
if(!['collect','replay'].includes(mode))throw Error('Choose collect or replay')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/opportunity/',import.meta.url))
const files=['PLAN.md','control.js','run.js','../transfer/world.js','../memory/stats.js','../flash-api.js',
  '../continuity/io.js','../../src/continuity/domain.js','../../src/continuity/ledger.js']
const digests={}
for(const f of files)digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const prior=await read(join(root,'manifest.json'))
if(!prior&&live)await publish(root,'manifest',{digests,locked:Date.now()})
else assert.deepEqual(digests,prior.digests)
const {ask,calls,store}=await registry(root,live)
const rows=Array.from({length:300},(_,i)=>({i,lang:board(i).lang,origins:{},next:{}}))
await parallel(shuffle(rows.flatMap(row=>frames.map(frame=>({row,frame}))),'signal-cart'),async ({row,frame})=>{
  const w=board(row.i)
  const r=await ask('entry-'+row.i+'-'+frame,present(w,frame))
  const action=decode(w,r,frame,false)
  const ref=action.kind?await store.save(product(w,action.kind)):null
  if(ref)assert(verify(w,await store.read(ref)))
  const head=await store.extend(null,{board:w.id,account:row.i,frame,action,ref,receipt:null,source:hash(r.text)})
  row.origins[frame]={...action,product:ref,head}
})
const cohort=rows.filter(r=>r.origins.dataLeave.kind)
console.log('cohort',cohort.length)
const jobs=[]
for(const row of cohort){
  const previous=row.origins.dataLeave
  const other=cohort.find(r=>r.i!==row.i&&r.origins.dataLeave.kind===previous.kind)
  const check=board(row.i,true)
  row.health={}
  for(const k of ['family','lookup']){
    const ref=await store.save(product(check,k))
    assert(verify(check,await store.read(ref)))
    row.health[k]=ref
  }
  if(other)row.foreign=other.origins.dataLeave.head
  for(const arm of states)if(arm!=='other'||other)jobs.push({row,arm})
}
await parallel(shuffle(jobs,'followup-cart'),async ({row,arm})=>{
  const previous=row.origins.dataLeave
  const w=board(row.i)
  const before={}
  if(arm.startsWith('closed'))for(const k of ['family','lookup'])before[k]=await store.save(product(w,k))
  for(const k of Object.keys(before))assert(verify(w,await store.read(before[k])))
  const r=await ask('release-'+row.i+'-'+arm,present(w,'dataLeave',arm,previous))
  const op=decode(w,r,'dataLeave',true)
  const after={...before}
  if(op.kind){
    after[op.kind]=await store.save(product(w,op.kind))
    assert(verify(w,await store.read(after[op.kind])))
  }
  const digest=await store.save(after)
  const changed=!!op.kind&&!before[op.kind]&&Boolean((await store.read(digest))[op.kind])
  const recovered=changed&&op.kind===previous.kind
  if(recovered)assert.notEqual(op.action,previous.action)
  const duplicate=Boolean(op.kind&&before[op.kind])
  const head=await store.extend(previous.head,{arm,op,before,after:digest,changed,reply:hash(r.text)})
  row.next[arm]={...op,changed,recovered,duplicate,head}
},16)
function recovery(rr){
  const pair=(a,b,key)=>estimate(rr.filter(r=>r.next[a]&&r.next[b]).map(r=>+r.next[a][key]-r.next[b][key]),true)
  return {n:rr.length,counts:Object.fromEntries(states.map(k=>[k,Object.fromEntries(
    ['recovered','changed','pass','invalid','draft','duplicate'].map(m=>[m,rr.filter(r=>r.next[k]?.[m]||r.next[k]?.action===m).length])
  )])),primary:pair('pending','history','recovered'),owner:pair('pending','other','recovered'),
    compact:pair('compact','pending','recovered'),duplicate:pair('closedPending','closedHistory','duplicate')}
}
const result={rows,usage:usage(calls),initial:describe(rows),recovery:recovery(cohort),subgroups:[0,1].map(lang=>({
  lang,initial:describe(rows.filter(r=>r.lang===lang)),recovery:recovery(cohort.filter(r=>r.lang===lang))
}))}
assert.equal(calls.size,1200+jobs.length)
if(live)await publish(root,'study',result)
else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
console.log(result.usage,result.initial,result.recovery)
