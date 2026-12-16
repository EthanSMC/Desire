import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {runs,csv,callsFor,usageTotals} from '../continuity/evidence.js'
import {arms} from './world.js'
const path=join(runs,'coverage')
const data=JSON.parse(await readFile(join(path,'study.json')))
const records=await callsFor('coverage')
const lookup=new Map(records.map(x=>[x.key,x]))
const info={all:usageTotals(records)}
const decisions=[],products=[]
for(const arm of arms){
  const rows=records.filter(x=>x.key.split('-')[2]===arm)
  info[arm]=usageTotals(rows)
  assert.equal(info[arm].calls,data.analysis.counts[arm].calls)
  for(const r of data.rows){
    if(!r.pick.kind)continue
    const x=r.data[arm],cost=usageTotals(x.actions.map((_,i)=>lookup.get('view-'+r.i+'-'+arm+'-'+i)))
    const project=x.reservations[0]?.goal
    decisions.push({account:r.i+1,arm,prior:r.pick.kind,note:+!!r.pick.principle,postedFirst:+x.first,register:+x.reserved,
      reservedKind:project?.kind,goal:project?.aim,priorFulfilled:+x.already,secondIncrement:+x.second,secondRepeat:+x.repeat,
      increments:x.productive,repeats:x.duplicates,tests:x.tests,malformed:x.malformed,invalid:x.invalid,
      terminal:x.terminal,calls:cost.calls,reasoning:cost.reasoning,CNY:cost.CNY,entry:x.entry,head:x.head})
    for(const p of x.publications)products.push({account:r.i+1,arm,stage:p.t,kind:p.kind,source:p.world,
      changed:+!p.duplicate,before:p.before,after:p.after,artifact:p.draft})
  }
}
assert.equal(info.all.calls,data.usage.calls)
assert.equal(decisions.length,248*4)
if(process.argv[2]==='export'){
  await csv(join(path,'decisions.csv'),decisions)
  await csv(join(path,'products.csv'),products)
  await writeFile(join(path,'usage.json'),JSON.stringify(info,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(info,JSON.parse(await readFile(join(path,'usage.json'))))
console.log('Incremental cost:',info.all.calls,'calls,',info.all.CNY.toFixed(2),'CNY')
