// Read-only accounting until 'export' is requested. Excludes older studies
// and never charges reused histories or shared no-note trajectories twice.
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {callsFor,runs,usageTotals,csv} from './evidence.js'
export const names=['continuity','availability','transfer','opportunity','longitudinal','compact-clock','receipts','wording','renewal','readback','coverage','depth','authorship','wake']
export async function meter(){
  const records=[],groups=[]
  for(const name of names){
    let calls
    try{calls=await callsFor(name)}catch(e){if(e.code==='ENOENT')continue;throw e}
    if(!calls.length)continue
    const u=usageTotals(calls)
    groups.push({name,...u})
    for(const x of calls)records.push(x)
  }
  const all=usageTotals(records)
  const unique=new Set(groups.map(r=>r.name))
  assert.equal(unique.size,groups.length)
  return {groups,all}
}
async function main(){
  const data=await meter()
  const path=join(runs,'continuity','costs.json')
  if(process.argv[2]==='export'){
    assert.equal(names.length,data.groups.length)
    await writeFile(path,JSON.stringify(data,null,2)+'\n',{mode:0o600})
    await csv(join(runs,'continuity','costs.csv'),[...data.groups,{name:'total',...data.all}])
  }
  if(process.argv[2]==='replay')assert.deepEqual(data,JSON.parse(await readFile(path,'utf8')))
  console.table([...data.groups,{name:'total',...data.all}].map(({name,calls,output,reasoning,retry,length,CNY})=>
    ({name,calls,output,reasoning,retry,length,CNY:CNY.toFixed(2)})))
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main()
