// Deterministic I/O stress fixture. Its choices are authored by test code.
// It is never pooled with model behavior. No remote transport.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {openAccount} from '../../src/continuity/runtime.js'
import {Store,hash} from '../../src/continuity/ledger.js'
import {scene} from '../../src/continuity/domain.js'
import {show} from '../../src/continuity/session.js'

const name='synthetic-soak', seed=21
const spec=n=>({i:seed,arrival:'entry-'+n,release:Math.floor(n/4),policy:'compact',
  service:n%4===0?'offline':'commit',swap:n%4===1,receipt:null,rotate:n%3===0})
const answer=action=>({text:JSON.stringify({action}),finish:'stop',reasoning:0})
const commands=n=>[
  ['amber','commit','park'],
  ['indigo','inspect','commit'],
  ['amber','commit'],
  ['leave']
][n%4]

async function batch(home,start,end){
  const clock=performance.now()
  const initial=await openAccount(home,name,seed)
  const seen=await initial.status()
  assert.equal(seen.visited,start)
  let asks=0,duplicate=0,recovery=0,writes=0,idle=0,noops=0
  const compactSizes=[],timings=[]
  for(let n=start;n<end;n++){
    const runtime=await openAccount(home,name,seed)
    const t=performance.now()
    let cursor=0
    const result=await runtime.dispatch(spec(n),async q=>{
      if(!cursor)compactSizes.push(Buffer.byteLength(q.system+q.prompt))
      const a=commands(n)[cursor++]
      assert(a)
      asks++
      return answer(a)
    })
    assert(!result.duplicate)
    const a=result.transition
    assert.equal(a.terminal,['parked','committed','already','leave'][n%4])
    assert.equal(a.returned,n%4===1)
    duplicate+=Number(a.duplicate)
    recovery+=Number(a.returned)
    writes+=Number(a.changed)
    idle+=Number(a.status==='leave')
    assert.equal(result.summary.visited,n+1)
    assert.equal(result.summary.verified,Math.floor((n+3)/4))
    timings.push(performance.now()-t)
    if(n%5===0){
      const no=await runtime.dispatch(spec(n),async()=>{throw Error('Unexpected call on duplicate')})
      assert(no.duplicate)
      noops++
    }
  }
  const status=await initial.status()
  const store=new Store(join(home,hash(name),'objects'))
  const history=await store.entries(status.state.head)
  const state=await store.read(status.state.publicRef)
  const w=scene(seed,status.state.release)
  const raw=show(w,state,history,'history',spec(end-1))
  timings.sort((a,b)=>a-b)
  return {start,end,pid:process.pid,elapsedMs:Math.round(performance.now()-clock),asks,duplicate,recovery,writes,idle,noops,
    compactBytes:[Math.min(...compactSizes),Math.max(...compactSizes)],rawBytes:Buffer.byteLength(raw.system+raw.prompt),
    events:history.length,verified:status.verified,
    msMedian:+timings[Math.floor(timings.length/2)].toFixed(1),ms95:+timings[Math.floor(.95*timings.length)].toFixed(1)}
}
const entry=fileURLToPath(import.meta.url)
if(process.argv[2]==='worker'){
  const [, , ,home,start,end]=process.argv
  console.log(JSON.stringify(await batch(home,Number(start),Number(end))))
}else{
  const home=await mkdtemp(join(tmpdir(),'desire-soak-'))
  try{
    const batches=[],start=Date.now()
    for(let n=0;n<1000;n+=100){
      const worker=spawnSync(process.execPath,[entry,'worker',home,String(n),String(n+100)],{encoding:'utf8'})
      if(worker.status!==0)throw Error(worker.stderr||'Worker interrupted')
      const result=JSON.parse(worker.stdout)
      batches.push(result)
      console.log('Reopened and verified',result.end,result.verified,'writes')
    }
    const a=await openAccount(home,name,seed)
    const audit=await a.audit()
    assert.equal(audit.visited,1000)
    assert.equal(audit.verified,250)
    const replay=await a.dispatch(spec(0),async()=>{throw Error('Old request reissued')})
    assert.equal(replay.duplicate,true)
    assert.equal(replay.summary.visited,1000)
    assert.equal(new Set(batches.map(x=>x.pid)).size,batches.length)
    const result={type:'offline-scripted',start,end:Date.now(),batches,audit,oldestReplayed:true}
    const dir=new URL('../../runs/durability/',import.meta.url)
    await mkdir(dir,{recursive:true,mode:0o700})
    await writeFile(new URL('soak.json',dir),JSON.stringify(result,null,2)+'\n',{mode:0o600})
    console.log(audit)
  }finally{await rm(home,{recursive:true,force:true})}
}
