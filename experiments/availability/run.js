import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {hash,encode,Store} from '../../src/continuity/ledger.js'
import {scene,attempt,shuffle} from '../../src/continuity/domain.js'
import {decision,choiceEvent} from '../../src/continuity/readout.js'
import {estimate,flip} from '../memory/stats.js'
import {read,publish,registry,parallel,usage} from '../continuity/io.js'
import {arms,preflight,render} from './conditions.js'

const live=process.argv[2]==='collect'
if(!live&&process.argv[2]!=='replay')throw Error('Choose collect or replay')
const root=fileURLToPath(new URL('../../runs/availability/',import.meta.url))
const source=join(root,'../continuity')
const origins=await read(join(source,'origins.json'))
const oldStore=new Store(join(source,'store'))
const cases=origins.rows.filter(x=>x.pick.selected)
const digests={}
for(const f of ['PLAN.md','run.js','conditions.js','../flash-api.js','../continuity/io.js','../memory/stats.js','../../src/continuity/ledger.js','../../src/continuity/domain.js','../../src/continuity/readout.js']) {
  digests[f]=hash(await readFile(new URL(f,import.meta.url),'utf8'))
}
const plan={digest:digests,origin:hash(origins),n:cases.length}
const existing=await read(join(root,'design.json'))
if(!existing&&live)await publish(root,'design',{plan,created:Date.now()})
else assert.deepEqual(existing.plan,plan)
const {store,calls,ask}=await registry(root,live)
const rows=await parallel(cases,async c=>{
  const events=await oldStore.entries(c.forks.offline.head)
  const pub=await oldStore.read(c.forks.offline.publicRef)
  let head=null
  for(const e of events)head=await store.extend(head,e)
  assert.equal(head,c.forks.offline.head)
  return {i:c.i,selected:c.pick.selected,events,pub,head,probes:await preflight(store,c.i),results:{}}
})
await parallel(shuffle(rows.flatMap(row=>arms.map(arm=>({arm,row}))), 'diagnostic-05b'),async ({row,arm})=>{
  const w=scene(row.i)
  const req=render(w,row.pub,row.events,arm,row.probes)
  const r=await ask('state-'+row.i+'-'+arm,req)
  const pick=decision(w,r,{swap:true,rotate:Boolean(Math.floor(row.i/4)%2)})
  const output=pick.selected?await attempt(store,w,row.pub,pick.selected,'commit'):null
  const event=choiceEvent(w,r,pick,output)
  const state=await store.save(output?.next??row.pub)
  const next=await store.extend(row.head,event)
  row.results[arm]={action:pick.action,effect:pick.selected,recovered:event.changed&&pick.selected===row.selected,
    technical:!!pick.technical,changed:event.changed,next,state,reasoning:r.reasoning}
},16)
const counts=Object.fromEntries(arms.map(k=>[k,Object.fromEntries(
 ['recovered','changed','leave','sketch','technical'].map(metric=>[metric,rows.filter(r=>r.results[k][metric]||r.results[k].action===metric).length]))]))
function contrasts(data){
  const difference=(x,y)=>data.map(r=>Number(r.results[x].recovered)-Number(r.results[y].recovered))
  const no=difference('index','raw'),yes=difference('indexReady','rawReady')
  const interaction=yes.map((v,i)=>v-no[i])
  return {n:data.length,no:estimate(no,true),yes:estimate(yes,true),
    net:{...estimate(interaction),pFlip:flip(interaction)},
    rawReady:estimate(difference('rawReady','raw'),true),
    indexReady:estimate(difference('indexReady','index'),true),
    pending:estimate(difference('pending','rawReady'),true),
    less:estimate(difference('less','index'),true)}
}
const result={rows,counts,summary:contrasts(rows),valid:contrasts(rows.filter(r=>arms.slice(0,4).every(a=>!r.results[a].technical))),usage:usage(calls)}
if(live)await publish(root,'summary',result)
else assert.equal(encode(result),encode(await read(join(root,'summary.json'))))
console.log(counts,result.summary.net,result.usage)
