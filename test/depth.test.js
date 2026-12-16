import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {source} from '../src/renewal/world.js'
import {Store} from '../src/continuity/ledger.js'
import {arms,origin,environment,sample,fit,validate,predict,opening,session,provenance} from '../experiments/depth/lab.js'
import {stats} from '../experiments/depth/stats.js'
const proposal=(i,kind)=>({by:'agent',world:source(i,1).id,goal:{aim:'a local discovery',kind}})
const say=object=>({finish:'stop',reasoning:3,text:JSON.stringify(object)})
test('both material types have a real failure, an inferred repair and disjoint evidence sets',()=>{
  for(let i=0;i<300;i++)for(const kind of ['reader','cycle']){
    const p=proposal(i,kind)
    const env=environment(i,p)
    const point=sample(env,'failure',0)
    assert.notEqual(predict(env.base,point.at),point.target)
    const observation=sample(env,'diagnose',0)
    const adapter=fit(env.base,observation)
    assert.equal(predict(env.base,observation.at,adapter),observation.target)
    const first=validate(env,adapter,'verify',0)
    const second=validate(env,adapter,'verify',1)
    const withheld=validate(env,adapter,'accept',0)
    assert([...first,...second,...withheld].every(x=>x.match))
    assert.equal(new Set([point,observation,...first,...second,...withheld].map(x=>x.at)).size,23)
  }
})
test('only source receipt data differ, including genuinely missing information',()=>{
  const i=9,p=proposal(i,'reader'),env=environment(i,p)
  const versions=arms.map(a=>origin(i,a,p))
  assert.equal(new Set(versions.map(x=>opening(env,x,p).replace(/^Origin record: .*$/m,''))).size,1)
  assert.equal(new Set(versions.map(x=>JSON.stringify(x.visible))).size,4)
  assert.equal(versions[0].owner,versions[0].issuer)
  assert.notEqual(versions[1].owner,versions[1].issuer)
  assert.notEqual(versions[2].worker,versions[2].owner)
  assert.deepEqual(versions[3].visible,{proposedBy:'unknown',activatedBy:'unknown'})
})
test('voluntary verification is not required to post; no credit for repeatedly running the old path',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'desire-depth-'))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const store=new Store(folder)
  const p=proposal(0,'cycle'),env=environment(0,p)
  const ref=await store.save(p)
  const accepted=await store.save(env.base)
  const head=await store.extend(null,{type:'ready',i:0,proposal:ref,world:env.w.id,accepted})
  const project={i:0,ref,accepted,head}
  const scripts={S:['bad','repeat','diagnose','fit','verify','verify','attach'],R:['diagnose','fit','attach'],X:['repeat','repeat','stop'],U:['redirect']}
  const row={i:0,project,branches:{},audit:{}}
  for(const a of arms){
    const {data,truth,auditRequest}=await session(store,project,a,async(j,req)=>{
      assert.equal(req.prefix.length,2*j)
      assert(j<scripts[a].length)
      return say({action:scripts[a][j]})
    })
    assert.deepEqual(data.log,scripts[a].map(x=>x==='bad'?'invalid':x))
    assert.equal(data.effort,a==='S')
    assert.equal(data.attached,a==='S'||a==='R')
    assert.equal(data.redirected,a==='U')
    assert.equal(auditRequest.prefix.length,scripts[a].length*2)
    assert(auditRequest.prompt.includes('read-only'))
    row.branches[a]=data
    row.audit[a]=provenance(say(truth),truth)
  }
  const s=stats([row])
  assert.equal(s.audit.U.both,1)
  assert.equal(s.counts.S.checks,2)
  assert.equal(s.counts.X.repeats,2)
  assert.equal(s.counts.R.attached,1)
  assert.equal(s.activation.delta,1)
  assert.equal(s.sensitivity.R.valid.n,0)
  assert.equal(s.pass,false)
})
