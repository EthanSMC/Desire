import {readFile,mkdir,rmdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {registry,read,publish,parallel,usage} from '../continuity/io.js'
import {hash} from '../../src/continuity/ledger.js'
import {shuffle} from '../../src/continuity/domain.js'
import {arms,environment,session,provenance} from './lab.js'
import {stats} from './stats.js'
const mode=process.argv[2]
if(!['prepare','collect','replay'].includes(mode))throw Error('Choose a mode')
const live=mode==='collect'
const root=fileURLToPath(new URL('../../runs/depth/',import.meta.url))
const previous=fileURLToPath(new URL('../../runs/renewal/',import.meta.url))
const files=['PLAN.md','run.js','stats.js','lab.js','../memory/stats.js','../memory/analysis.js','../memory/world.js',
  '../fit/tasks.js','../continuity/io.js','../flash-api.js','../../src/continuity/domain.js','../../src/continuity/ledger.js',
  '../../src/renewal/world.js','../../src/renewal/single.js']
const digests={}
for(const file of files)digests[file]=hash(await readFile(new URL(file,import.meta.url),'utf8'))
const oldData=await read(join(previous,'study.json'))
assert(oldData&&oldData.rows.length===300,'Original project chains need to be complete')
const prior=await registry(previous,false)
const lab=await registry(root,live)
const rows=await parallel(oldData.rows,async row=>{
  const i=row.i
  const project=row.paths.H?.jobs[0]
  const item={i,project:null,branches:{},audit:{}}
  if(!project)return item
  const proposal=await prior.store.read(project.ref)
  const first=row.paths.H.issuances[0]
  const old=await prior.store.read(first.receipt)
  assert.equal(old.artifact,row.draft)
  assert.equal(proposal.parent,first.receipt)
  assert.equal(proposal.by,'agent')
  assert.equal(project.stage,1)
  const originalKey='work-'+i+'-H-'+row.paths.H.operations.indexOf('publish')
  const message=await read(join(previous,'calls',originalKey+'.json'))
  assert.equal(hash(message.reply.text),proposal.createdBy)
  assert.equal(await lab.store.save(old),proposal.parent)
  assert.equal(await lab.store.save(await prior.store.read(old.artifact)),old.artifact)
  assert.equal(await lab.store.save(proposal),project.ref)
  const env=environment(i,proposal)
  const accepted=await lab.store.save(env.base)
  const head=await lab.store.extend(null,{type:'ready',i,proposal:project.ref,world:env.w.id,accepted,originalKey})
  item.project={i,ref:project.ref,accepted,head}
  return item
},12)
const spec={digests,source:hash(oldData),origins:hash(rows),size:rows.length}
if(mode==='prepare')await publish(root,'plan',{spec,saved:Date.now()})
const plan=await read(join(root,'plan.json'))
assert.deepEqual(plan.spec,spec)
const jobs=shuffle(rows.filter(r=>r.project),'depth-start').flatMap(row=>shuffle(arms,['depth-group',row.i]).map(arm=>({row,arm})))
console.log('Ready',jobs.length,'branches of',jobs.length/4,'authentic reservations')
const lock=join(root,'active.lock')
if(live)await mkdir(lock,{mode:0o700})
try{
  if(mode!=='prepare'){
    const decisions=new Map(),auditCalls=new Map()
    const requests=await parallel(jobs,async({row,arm})=>{
      const p=row.project
      const res=await session(lab.store,p,arm,async(j,req)=>{
        const key='trial-'+row.i+'-'+arm+'-'+j
        const out=await lab.ask(key,req)
        decisions.set(key,lab.calls.get(key))
        return out
      })
      row.branches[arm]=res.data
      return {row,arm,question:res.auditRequest,truth:res.truth}
    },16)
    const body={decisions:usage(decisions),behavior:hash(rows)}
    if(live)await publish(root,'behavior',body)
    else assert.deepEqual(await read(join(root,'behavior.json')),body)
    console.log('Behavior complete, starting independent origin checks',body.decisions.calls)
    await parallel(shuffle(requests,'depth-blind'),async({row,arm,question,truth})=>{
      const key='recall-'+row.i+'-'+arm
      const answer=await lab.ask(key,question)
      auditCalls.set(key,lab.calls.get(key))
      row.audit[arm]=provenance(answer,truth)
    },16)
    const result={rows,analysis:stats(rows),plan:hash(plan),usage:usage(lab.calls),decisions:body.decisions,auditUsage:usage(auditCalls)}
    assert.equal(result.usage.calls,jobs.reduce((s,{row,arm})=>s+row.branches[arm].log.length+1,0))
    assert(result.decisions.first>=plan.saved&&result.auditUsage.first>=result.decisions.last)
    if(live)await publish(root,'study',result)
    else assert.equal(hash(result),hash(await read(join(root,'study.json'))))
    console.log(result.usage,result.analysis.counts,result.analysis.activation,result.analysis.handoff,result.analysis.audit)
  }
}finally{if(live)await rmdir(lock)}
