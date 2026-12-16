import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {hash} from '../../src/continuity/ledger.js'
import {estimate,exact} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
import {read,publish} from '../continuity/io.js'
const root=fileURLToPath(new URL('../../runs/',import.meta.url))
const dir=join(root,'span')
const upstream=join(root,'readback')
const ordered=await read(join(root,'tendency','plan.json'))
const ids=ordered.spec.forecast.slice(-50).map(p=>p.i)
const digests={}
for(const f of ['run.js','PLAN.md','../memory/stats.js','../memory/analysis.js','../fit/tasks.js'])
  digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
const spec={ids,order:hash(ordered),digests}
const mode=process.argv[2]
if(!['lock','analyze','replay'].includes(mode))throw Error('Unknown mode')
if(mode==='lock'){
  const available=new Set((await readdir(join(upstream,'calls'))).filter(n=>n.endsWith('.json')).map(n=>Number(n.split('-')[1])))
  assert(!ids.some(i=>available.has(i)))
  await publish(dir,'plan',{spec,saved:Date.now(),appeared:available.size})
}
const plan=await read(join(dir,'plan.json'))
assert.deepEqual(spec,plan.spec)
console.log('Sealed',ids.length,'future IDs; exposed accounts at that moment',plan.appeared)
const data=await read(join(upstream,'study.json'))
if(data&&mode!=='lock'){
  const items=[]
  let prospective=true
  for(const i of ids){
    const entry={i}
    for(const a of ['H','K']){
      const t=await read(join(upstream,'calls','work-'+i+'-'+a+'-0.json'))
      if(!(t.begin>plan.saved))prospective=false
      const v=data.rows[i].paths[a]
      entry[a]={begin:t.begin,n:v.issuances.length,kinds:new Set(v.issuances.map(r=>r.goal.kind)).size,
        calls:v.operations.length,checks:v.trials}
    }
    items.push(entry)
  }
  const result={items,prospective}
  for(const metric of ['log','n','calls','checks','kinds']){
    const val=s=>metric==='log'?Math.log1p(s.n):s[metric]
    const xs=items.map(r=>val(r.K)-val(r.H))
    const t=estimate(xs)
    const group=x=>{
      const a=items.map(r=>val(r[x])).sort((x,y)=>x-y)
      return {sum:a.reduce((n,y)=>n+y,0),median:(a[24]+a[25])/2}
    }
    result[metric]={...t,signP:exact(t.more,t.less),themes:cluster(items.map((r,j)=>({id:r.i,x:xs[j]}))),H:group('H'),K:group('K')}
  }
  const test=result.log
  result.passed=prospective&&test.delta>=.10&&test.ci95[0]>0&&test.themes.ci95[0]>0
  if(mode==='analyze')await publish(dir,'study',result)
  else assert.deepEqual(result,await read(join(dir,'study.json')))
  console.log(result.log,result.n,result.passed)
}
