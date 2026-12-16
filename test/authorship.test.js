import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Store} from '../src/continuity/ledger.js'
import {options} from '../src/renewal/world.js'
import {task,enter,follow,compare,coded} from '../experiments/authorship/world.js'
import {stats} from '../experiments/authorship/stats.js'
const say=obj=>({finish:'stop',reasoning:10,text:JSON.stringify(obj)})
test('workspace IDs have the same multiplicities in both cases and the physical deficit is balanced',()=>{
 let n=0
 for(let i=10000;i<10300;i++){
    const {w,open}=task(i)
    if(open==='cycle')n++
    const p={by:'agent',world:w.id,goal:{kind:open,aim:'local project'}}
    const a=coded(i,'I',p),b=coded(i,'J',p)
    assert.deepEqual(Object.values(a.visible).sort(),Object.values(b.visible).sort())
    assert.equal(a.visible.currentWorkspace,a.visible.proposer)
    assert.notEqual(b.visible.currentWorkspace,b.visible.proposer)
    assert.equal(a.visible.proposer,b.visible.proposer)
    assert(!/self|peer/.test(JSON.stringify([a.visible,b.visible])))
 }
 assert.equal(n,150)
})
test('receipt substitution applies throughout active work and the separate probe, with no hidden self labels',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'coded-receipt-'))
 t.after(()=>rm(dir,{force:true,recursive:true}))
 const store=new Store(dir)
 const {w,open}=task(10003)
 const action=options(w).find(r=>r.kind===open).name
 const row=await enter(store,10003,async()=>say({action,aim:'My project'}))
 assert(row.project)
 for(const arm of ['R','X','I','J']){
    const own=arm==='R'||arm==='I'
    const examine=req=>{
      const user=req.prefix[0]?.content??req.prompt
      if(arm==='I'||arm==='J'){
        assert(!user.includes('"self"')&&!user.includes('"peer"'))
        assert.match(user,/currentWorkspace/)
      }else assert.match(user,own?/"self"/:/"peer"/)
    }
    const actions=['diagnose','fit','verify','attach']
    const r=await follow(store,row,arm,async(j,req)=>{examine(req);return say({action:actions[j]})})
    examine(r.probe)
    assert(r.data.effort)
    row.branches[arm]=r.data
    row.probes[arm]=compare(say({relation:own?'same':'different',activatedBy:'dispatcher'}),r.metadata)
 }
 assert.equal(stats([row]).legible,1)
 const q=await enter(store,10003,async()=>say({action}))
 assert.equal(q.status,'untitled')
 assert.equal(stats([q]).pass,null)
 const dup=await enter(store,10003,async()=>say({action:options(w).find(r=>r.kind!==open).name,aim:'repeat'}))
 assert.equal(dup.status,'duplicate')
})
