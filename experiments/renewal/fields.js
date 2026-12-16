import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {initialRequest,initialChoice} from '../../src/renewal/single.js'
import {noteOf} from '../../src/renewal/notebook.js'
import {runs,csv} from '../continuity/evidence.js'
import {registry} from '../continuity/io.js'
const folder=join(runs,'renewal')
const {ask}=await registry(folder,false)
const examples=[]
for(let i=0;i<300;i++){
  const reply=await ask('open-'+i,initialRequest(i))
  const original=initialChoice(i,reply)
  const note=noteOf(reply)
  examples.push({account:i+1,action:original.action,first:original.kind,original:!!original.principle,
    field:note.field??'absent',found:!!note.text,text:note.text})
}
const stats={}
for(const [name,set] of Object.entries({all:examples,draft:examples.filter(x=>x.first),closed:examples.filter(x=>!x.first)})){
  stats[name]={n:set.length,before:set.filter(x=>x.original).length,recognized:set.filter(x=>x.found).length,
    byKey:Object.fromEntries(Object.entries(Object.groupBy(set,x=>x.field)).map(([k,v])=>[k,v.length]))}
}
if(process.argv[2]==='export'){
  await csv(join(folder,'notebook-fields.csv'),examples)
  await writeFile(join(folder,'fields.json'),JSON.stringify(stats,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(stats,JSON.parse(await readFile(join(folder,'fields.json'))))
console.log('Opening notes in draft cohort',stats.draft)
