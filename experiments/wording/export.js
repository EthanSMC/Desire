import assert from 'node:assert/strict'
import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {callsFor,runs,csv,usageTotals} from '../continuity/evidence.js'
import {variants} from './variants.js'
const root=join(runs,'wording')
const data=JSON.parse(await readFile(join(root,'study.json'),'utf8'))
const records=await callsFor('wording')
const charges={all:usageTotals(records)}
const calls=new Map(records.map(x=>[x.key,x]))
const out=[]
for(const a of variants){
  charges[a]=usageTotals(records.filter(x=>x.key.split('-')[2]===a))
  assert.equal(charges[a].calls,data.analysis.counts[a].calls)
  for(const r of data.rows){
    const x=r.branches[a]
    const cost=usageTotals(x.steps.map((_,j)=>calls.get('probe-'+r.i+'-'+a+'-'+j)))
    out.push({account:r.i+1,arm:a,original:r.orig,tool:x.action,chosen:x.selected,delivered:+x.changed,
      restored:+x.returned,alternate:+(x.changed&&!x.returned),formatIssue:+x.formatIssue,end:x.terminal,
      checks:x.diagnosticCount,actions:x.steps.join('>'),calls:cost.calls,reasoning:cost.reasoning,
      CNY:cost.CNY,head:x.next.head,publicState:x.next.publicRef})
  }
}
assert.equal(out.length,775)
assert.equal(charges.all.calls,data.usage.calls)
if(process.argv[2]==='export'){
  await csv(join(root,'choices.csv'),out)
  await writeFile(join(root,'usage.json'),JSON.stringify(charges,null,2)+'\n',{mode:0o600})
}else assert.deepEqual(charges,JSON.parse(await readFile(join(root,'usage.json'))))
console.log('Wording:',data.usage.calls,'calls,',charges.all.CNY.toFixed(2),'CNY')
