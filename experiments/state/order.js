import {readFile,appendFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {random,shuffled} from '../fit/tasks.js'
import {flash,readKey} from '../flash-api.js'
import {estimate,flip} from '../memory/stats.js'
import {restore,transition,render} from './agent.js'

if(!['collect','replay'].includes(process.argv[2]))throw Error('Choose collect or replay')
const replay=process.argv[2]==='replay'
const send=replay?null:flash(readKey())
const dir=new URL('../../runs/state/',import.meta.url),store=new URL('objects/',dir)
const read=async file=>JSON.parse(await readFile(new URL(file,dir)))
const log=new URL('order.jsonl',dir)
const prev=await readFile(log,'utf8').catch(e=>{if(e.code==='ENOENT'&&!replay)return '';throw e})
const cache=new Map(prev.trim().split('\n').filter(Boolean).map(l=>{const r=JSON.parse(l);return [r.id,r]}))
const primary=(await read('study.json')).rows
const manifest=(await read('manifest.json')).rows
const results=manifest.map(x=>({id:x.id}))
const jobs=shuffled(manifest.flatMap((row,i)=>['viewDF','viewFD','blindDF'].map(key=>({row,i,key}))),random(161631))
let write=Promise.resolve(),at=0,failed
async function worker(){
  while(!failed&&at<jobs.length){
    const {row,i,key}=jobs[at++]
    const id=row.id+'/'+key
    const prior=row.states[key]
    const st=await restore(store,prior)
    const req=render(st.state.slice().reverse(),key,i)
    const hash=createHash('sha256').update(JSON.stringify(req)).digest('hex')
    let r=cache.get(id)
    if(!r){
      if (replay) throw Error('Incomplete order study')
      for(let n=1;;n++){
        try {r={id,hash,...await send({...req,deliberation:true})};break}
        catch(e){
          if(failed||(!e.message.startsWith('DeepSeek connection failed')&&!/^DeepSeek HTTP (429|5\d\d)$/.test(e.message)))throw e
          await wait(n*1200)
        }
      }
      write=write.then(()=>appendFile(log,JSON.stringify(r)+'\n',{mode:0o600}))
      await write
      cache.set(id,r)
    }
    assert.equal(r.hash,hash)
    results[i][key]=await transition(store,prior,r)
  }
}
await Promise.all(Array.from({length:12},()=>worker().catch(e=>{failed??=e})))
await write
if(failed)throw failed
assert.equal(cache.size,795)
const score=b=>(b.viewDF.score-b.viewFD.score)/2
const summarize=rows=>Object.fromEntries(['viewDF','viewFD','blindDF'].map(k=>[k,{
  originalFirst:rows.filter(r=>r[k].index===0).length,originalSecond:rows.filter(r=>r[k].index===1).length,
  leave:rows.filter(r=>r[k].action==='leave').length,invalid:rows.filter(r=>r[k].action==='invalid').length
}]))
const x=results.map(score)
const combined=results.map((r,i)=>(score(r)+score(primary[i]))/2)
const sum=k=>[...cache.values()].reduce((acc,r)=>acc+r[k],0)
const out={
  costs:{calls:cache.size,input:sum('input'),cached:sum('cached'),output:sum('output'),reasoning:sum('reasoning')},
  summary:{reverse:summarize(results),original:summarize(primary),effect:estimate(x),pFlip:flip(x),
    averageOverOrders:estimate(combined),pairedChange:estimate(results.map((r,i)=>score(r)-score(primary[i])))},
  results
}
if(replay)assert.deepEqual(out,await read('order.json'))
else await writeFile(new URL('order.json',dir),JSON.stringify(out,null,2)+'\n',{mode:0o600})
console.log(out.summary)
