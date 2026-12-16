import {callsFor,usageTotals,csv,runs} from '../continuity/evidence.js'
import {profile,aggregate} from '../renewal/profile.js'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
const path=join(runs,'readback')
const data=JSON.parse(await readFile(join(path,'study.json'),'utf8'))
const records=await callsFor('readback')
const lookup=new Map(records.map(r=>[r.key,r]))
const costs={all:usageTotals(records)}
const profiles={}
const decisions=[]
for(const a of ['H','K']){
  const cases=data.rows.filter(x=>x.changedRead)
  const subset=[]
  for(const row of cases){
    const x=row.paths[a]
    const info=profile(row,a,lookup)
    assert.equal(info.shared,0)
    subset.push(info)
    decisions.push({...info,noteField:row.noteField,first:+x.first,renewed:+x.renewed,same:+x.same,changed:+x.switched,
      titleChanged:+x.newTitle,firstRegistered:+x.registered,malformed:x.invalidNext,invalid:x.technical,head:x.head})
  }
  costs[a]=usageTotals(records.filter(x=>x.key.split('-')[2]===a))
  profiles[a]=aggregate(subset)
}
const result={costs,profiles}
assert.equal(costs.all.calls,data.usage.calls)
assert.equal(decisions.length,334)
if(process.argv[2]==='export'){
  await writeFile(join(path,'usage.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600})
  await csv(join(path,'pairs.csv'),decisions)
}else assert.deepEqual(result,JSON.parse(await readFile(join(path,'usage.json'),'utf8')))
console.log('Readback',costs.all.calls,'paid calls,',costs.all.CNY.toFixed(2),'CNY',
  'medians',profiles.H.amongDrafts.median,profiles.K.amongDrafts.median)
