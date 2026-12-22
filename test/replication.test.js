import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {cp,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises'
import {spawnSync} from 'node:child_process'

test('isolated preparation seals both calendars, never copies the old key fallback, and detects drift',async t=>{
  const root=await mkdtemp(join(tmpdir(),'desire-batch-offline-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  for(const folder of ['src','experiments'])await cp(folder,join(root,folder),{recursive:true})
  const run=(...args)=>spawnSync('python3',['-B','experiments/replication/batch.py',...args],{
    cwd:root,encoding:'utf8',env:{PATH:process.env.PATH,PYTHONIOENCODING:'utf-8'}
  })
  const t0='2099-12-31T21:30:00Z'
  for(const kind of ['06R','11R','12']){
    const tag='sandbox-'+kind
    const d=join(root,'runs','replication',tag)
    const r=run('prepare',tag,kind,t0)
    assert.equal(r.status,0,r.stderr)
    const s=run('status',tag)
    assert.equal(s.status,0,s.stderr)
    const info=JSON.parse(s.stdout)
    assert.equal(info.T0,t0)
    const client=await readFile(join(d,'experiments/flash-api.js'),'utf8')
    assert(client.includes('DESIRE_LAPTOP_API_KEY')&&!client.includes('.env.local')&&!client.includes('DEEPSEEK_API_KEY'))
    if(kind==='06R'){
      assert.equal(info.windows.length,6)
      assert.equal(info.windows[5],'2100-01-01T19:30:00Z')
      const js=await readFile(join(d,'experiments/longitudinal/schedule.js'),'utf8')
      const py=await readFile(join(d,'experiments/longitudinal/verify.py'),'utf8')
      for(const at of info.windows){
        assert(js.includes(at))
        assert(py.includes(at.slice(0,16)))
      }
      assert.notEqual(run('visit',tag,'1','--authorized-laptop').status,0)
    }else if(kind==='11R'){
      const seal=JSON.parse(await readFile(join(d,'runs/restart/plan.json'),'utf8'))
      assert.equal(new Set(seal.spec.ids).size,300)
      assert.equal(seal.spec.delayMs,7200000)
      assert.notEqual(run('wake',tag,'--authorized-laptop').status,0)
    }else{
      const seal=JSON.parse(await readFile(join(d,'runs/adaptation/plan.json'),'utf8'))
      assert.equal(seal.spec.sampleSize,300)
      assert.notEqual(run('sample',tag,'--authorized-laptop').status,0)
    }
    assert.notEqual(run('prepare',tag,kind,t0).status,0)
    await writeFile(join(d,'src/continuity/ledger.js'),'changed')
    assert.notEqual(run('status',tag).status,0)
  }
  assert.notEqual(run('prepare','../escape','06R',t0).status,0)
  assert.notEqual(run('prepare','old','06R','2001-01-01T00:00:00Z').status,0)
})

test('11R material selection uses only inventory; dormant evidence is not invented',async()=>{
  const {initialIds,followups}=await import('../experiments/replication/cohort.js')
  const {rng}=await import('../src/continuity/domain.js')
  const ids=initialIds()
  assert.equal(ids.length,300)
  assert.equal(new Set(ids.map(i=>i%300)).size,300)
  assert(ids.every(i=>rng(['stream-open',i,1])(4)===3))
  const candidates=followups([{root:{i:ids[0]},chain:null},
    {root:{i:ids[1]},chain:{waiting:{note:'retain relevance'},head:'fixture'}}])
  assert.equal(candidates.length,1)
  assert.equal(candidates[0].i,ids[1])
  assert(!candidates[0].shared)
})
