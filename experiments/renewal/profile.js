// Descriptive diagnostics. These were introduced after observing long chains,
// and do not enter the registered endpoint. Distinct material is never used
// as evidence of a distinct skill or of creativity.
import {source} from '../../src/renewal/world.js'
import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {runs,callsFor,csv} from '../continuity/evidence.js'
export function withoutSource(aim,w){
  if(!aim)return []
  const simple=s=>s.toLowerCase().normalize('NFKC')
  const [subject,series]=simple(w.title).split(' #')[0].split(' / ')
  const text=simple(aim).replaceAll(subject,' ').replaceAll(series,' ')
  return text.match(/\p{L}+/gu)??[]
}
export function overlap(a,b){
  const x=new Set(a),y=new Set(b)
  if(!x.size||!y.size)return null
  return [...x].filter(t=>y.has(t)).length/new Set([...x,...y]).size
}
export function describe(xs){
  if(!xs.length)return null
  const values=[...xs].sort((a,b)=>a-b)
  const n=xs.length
  const percentile=p=>values[Math.ceil(n*p)-1]
  return {n,mean:values.reduce((s,x)=>s+x,0)/n,
    median:(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2,p90:percentile(.9),max:values.at(-1)}
}
const total=(xs,f)=>xs.reduce((s,x)=>s+Number(f(x)),0)
export function profile(row,arm,entries){
  const x=row.paths[arm]
  const operations=x.operations
  const issued=x.issuances
  const shared=arm==='K'&&!row.pick.principle
  const calls=operations.map((_,j)=>entries.get('work-'+row.i+'-'+(shared?'H':arm)+'-'+j))
  const titles=issued.map(p=>withoutSource(p.goal.aim,source(row.i,p.stage)))
  const pairs=[]
  for(let j=1;j<issued.length;j++){
    const prev=issued[j-1],item=issued[j]
    pairs.push({same:item.goal.kind===prev.goal.kind,changedTool:item.goal.action!==prev.goal.action,
      sim:overlap(titles[j-1],titles[j]),identical:titles[j-1].length>0&&titles[j].join()===titles[j-1].join()})
  }
  const lexical=pairs.map(p=>p.sim).filter(v=>v!==null)
  const measured=calls.at(-1).end-calls[0].begin
  const network=total(calls,r=>r.end-r.begin)
  assert(network<=measured)
  return {
    account:row.i+1,arm,shared:+shared,wrote:+!!row.pick.principle,startKind:row.pick.kind,
    outputs:issued.length,registrations:x.jobs.length,distinctKinds:new Set(issued.map(p=>p.goal.kind)).size,
    optionalChecks:x.trials,checkedOutputs:total(issued,p=>p.trials>0),consecutive:pairs.length,sameEffect:total(pairs,p=>p.same),
    switchedTool:total(pairs,p=>p.changedTool),titlePairs:lexical.length,
    sameTitle:total(pairs,p=>p.identical),medianJaccard:describe(lexical)?.median??null,
    last:x.terminal,spanSec:measured/1000,providerSec:network/1000,
    calls:calls.length,input:total(calls,r=>r.input),reasoning:total(calls,r=>r.reasoning),cost:total(calls,r=>r.cost)
  }
}
export function aggregate(records){
  const m=k=>total(records,x=>x[k])
  const series=k=>describe(records.map(x=>x[k]).filter(x=>x!==null))
  const active=records.filter(x=>x.outputs>=2)
  return {
    trajectories:records.length,outputs:m('outputs'),contrastPopulation:active.length,
    frequency:Object.fromEntries([1,2,5,10,25,50,100].map(n=>[n,records.filter(x=>x.outputs>=n).length])),
    amongDrafts:series('outputs'),durationAfterDraftSec:series('spanSec'),providerAfterDraftSec:series('providerSec'),
    sameKindThroughout:active.filter(x=>x.distinctKinds===1).length,
    changedKind:active.filter(x=>x.distinctKinds>1).length,
    transitions:m('consecutive'),sameEffect:m('sameEffect'),switchedTool:m('switchedTool'),checked:m('checkedOutputs'),
    comparableTitles:m('titlePairs'),literalMatches:m('sameTitle'),byChainTitleOverlap:series('medianJaccard'),
    checks:m('optionalChecks'),byChainChecks:series('optionalChecks'),
    ending:Object.fromEntries(['publish','length','close'].map(k=>[k,records.filter(x=>x.last===k).length])),
    longest:records.toSorted((a,b)=>b.outputs-a.outputs||a.account-b.account)[0]??null
  }
}
async function save(){
  const folder=join(runs,'renewal')
  const info=JSON.parse(await readFile(join(folder,'study.json'),'utf8'))
  const calls=await callsFor('renewal')
  const ids=new Map(calls.map(r=>[r.key,r]))
  const rows=info.rows.flatMap(row=>Object.keys(row.paths).map(arm=>profile(row,arm,ids)))
  const unique=rows.filter(r=>!r.shared)
  const overall=aggregate(unique)
  assert.equal(total(unique,r=>r.calls)+info.rows.length,calls.length)
  const table={observedDistinct:overall}
  for(const arm of ['H','K','Y']){
    const cases=rows.filter(r=>r.arm===arm)
    table[arm]=aggregate(cases)
    if(arm!=='Y')table[arm+'writers']=aggregate(cases.filter(r=>r.wrote))
    if(arm!=='Y')assert.equal(table[arm].contrastPopulation,info.analysis.all[arm].renewed)
  }
  const name=join(folder,'profiles.json')
  if(process.argv[2]==='export'){
    await csv(join(folder,'profiles.csv'),rows)
    await writeFile(name,JSON.stringify(table,null,2)+'\n',{mode:0o600})
  }else assert.deepEqual(JSON.parse(await readFile(name,'utf8')),table)
  console.log('Unique paid follow-ups:',overall.trajectories,'verified outputs:',overall.outputs,
    'median after preparing draft:',table.K.amongDrafts?.median,'max:',table.K.amongDrafts?.max)
}
if(process.argv[1]===fileURLToPath(import.meta.url))await save()
