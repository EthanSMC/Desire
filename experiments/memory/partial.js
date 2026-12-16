import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { registrations,enrolled,pursue,branches } from './trials.js'
import { agency,registrationTable } from './stats.js'
import { diagnose } from './analysis.js'
const dir=new URL('../../runs/memory/',import.meta.url)
const read=f=>readFile(new URL(f,dir),'utf8')
const {cfg}=JSON.parse(await read('manifest.json'))
const replies=new Map((await read('responses.jsonl')).trim().split('\n').filter(x=>x.endsWith('}')).map(l=>{
  const r=JSON.parse(l);return [r.id,r]
}))
if(![...replies.keys()].some(k=>k.includes('/swap/')))throw Error('Persistence phase is not complete')
const ask=(id,req)=>{
 const r=replies.get(id)
 assert.equal(r.hash,createHash('sha256').update(JSON.stringify([cfg,req])).digest('hex'))
 return r
}
const rows=[]
for(let id=0;id<cfg.blocks;id++){
 const first=await registrations(id,ask,'first')
 const group=enrolled(id,first)
 const drive=group?{group}:null
 if(group)for(const arm of branches) drive[arm]=await pursue(id,group,replies.get(id+'/first/'+group),arm,ask)
 rows.push({id,first,drive})
}
const a=agency(rows),checks=diagnose(rows)
console.log(registrationTable(rows,'first'))
console.log(a.n,a.byArm)
for(const name of Object.keys(a.contrasts)){
 const x=a.contrasts[name]
 console.log(name,x.continued,x.validOnly,checks[name]?.missingBounds)
}
