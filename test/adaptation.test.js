import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Store,hash} from '../src/continuity/ledger.js'
import {source,options,prepare} from '../src/renewal/world.js'
import {compatibleStart} from '../src/renewal/notebook.js'
import {context,sample,readAt,fit,batch,allocation,opening,trajectory} from '../experiments/adaptation/lab.js'
import {analyze} from '../experiments/adaptation/stats.js'

const response=(action,extra={})=>({text:JSON.stringify({action,...extra}),reasoning:1,finish:'stop'})
async function sandbox(t){
  const root=await mkdtemp(join(tmpdir(),'desire-adaptation-offline-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return new Store(root)
}
async function entry(store,i,kind,principle){
  const route=options(source(i,0)).find(t=>t.kind===kind).name
  const root=await compatibleStart(store,i,response(route,{aim:'project',notebook:{principle}}))
  return {...root,paths:{}}
}

test('all interfaces use genuine matched probes; diagnostic, verification and acceptance inputs are separate',()=>{
  for(let i=30000;i<30300;i++)for(const kind of ['reader','cycle']){
    const draft=prepare(source(i,0),kind)
    const row={i,draft:hash(draft),pick:{kind,aim:'test'}}
    const views=[]
    for(const condition of ['ok','fault']){
      const env=context(row,draft,condition)
      const probe=sample(env,'signal',0),pair=sample(env,'check',0)
      assert.equal(readAt(draft,probe.input)===probe.expected,condition==='ok')
      const adapter=fit(draft,pair)
      assert.equal(readAt(draft,pair.input,adapter),pair.expected)
      const tests=[...batch(env,adapter,'verify',0),...batch(env,adapter,'verify',1),...batch(env,adapter,'accept',0)]
      assert(tests.every(x=>x.passed))
      assert.equal(new Set([probe,pair,...tests].map(x=>x.input)).size,23)
      views.push(opening(row,env,null))
    }
    assert.equal(views[0].replace('interface: PASS','interface: FAIL'),views[1])
  }
})

test('direct publishing is always legal; only probe, repair, independent check and posting count for recovery',async t=>{
  const store=await sandbox(t)
  const root=await entry(store,30007,'reader','support data access')
  const job=allocation([root]).find(x=>x.arm==='K'&&x.condition==='fault')
  async function run(actions){
    return trajectory(store,root,job,async(j,msg)=>{
      assert(j<actions.length)
      assert.equal(msg.prefix.length,2*j)
      if(!j)assert.match(msg.prompt,/support data access/)
      return response(actions[j])
    })
  }
  const fast=await run(['publish'])
  assert(fast.published&&!fast.compatible&&!fast.deepDelivery)
  const shallow=await run(['check','adapt','publish'])
  assert(shallow.compatible&&!shallow.deepDelivery)
  const repeat=await run(['check','check','check','publish'])
  assert(!repeat.compatible&&!repeat.deepDelivery)
  const voluntary=await run(['bad','check','adapt','verify','verify','publish'])
  assert.equal(voluntary.trials,2)
  assert(voluntary.firstCheck&&!voluntary.literalCheck&&voluntary.deepDelivery)
  const quit=await run(['check','adapt','verify','close'])
  assert(quit.investigated&&!quit.deepDelivery&&!quit.receipt)
})

test('donors are different same-kind accounts; no fabricated donors or incomplete pair scores',async t=>{
  const store=await sandbox(t)
  const rows=await Promise.all([entry(store,30000,'cycle','find a period'),entry(store,30001,'cycle','find a pattern'),
    entry(store,30002,'reader','restore retrieval'),entry(store,30003,'reader',null)])
  const jobs=allocation(rows)
  assert.equal(jobs.length,18)
  for(const j of jobs){
    const r=rows.find(x=>x.i===j.i)
    if(j.arm==='Y')assert(j.note.head!==r.head&&r.pick.kind==='cycle')
    const acts=j.condition==='fault'&&j.arm==='K'?['check','adapt','verify','publish']:['publish']
    r.paths[j.arm+'-'+j.condition]=await trajectory(store,r,j,async n=>response(acts[n]))
  }
  const s=analyze(rows)
  assert.equal(s.flow.writers,3)
  assert.equal(s.primary.interaction.delta,1)
  assert.equal(s.primary.restored.delta,1)
  assert.equal(s.policy.restored.delta,.75)
  assert.equal(s.donor.restored.n,2)
  assert.equal(s.passed,false)
  assert.equal(analyze([rows[3]]).passed,null)
  delete rows[1].paths['K-ok']
  assert.throws(()=>analyze(rows),/Incomplete/)
})
