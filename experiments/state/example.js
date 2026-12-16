// One matched replay from the immutable local event store, no LLM calls.
import { readFile } from 'node:fs/promises'
import { restore } from './agent.js'

const root=new URL('../../runs/state/',import.meta.url)
const objects=new URL('objects/',root)
const sample=JSON.parse(await readFile(new URL('study.json',root),'utf8'))
const id=Number(process.argv[2]??69)
const pair=sample.rows.find(x=>x.id+1===id)
if(!pair) throw Error('Please choose an included candidate ID from runs/state/review.csv.')
console.log('Desire · 本地回放 · 候选 '+id+' · 不请求模型')
for(const variant of ['viewDF','viewFD','blindDF','blindFD','viewDD','viewFF']){
  const event=pair[variant]
  const before=(await restore(objects,event.prior)).state
  const after=(await restore(objects,event.next)).state
  const choice=event.selected?before[event.index].id:event.action==='leave'?'离开':'无效'
  const display=variant.startsWith('blind')?'状态隐藏':'状态可见'
  console.log('\n'+display+' · '+before.map(x=>x.id+(x.indexed?' 已归档':' 草稿')).join(' / ')+' → '+choice)
  if(event.selected){
    console.log('项目',before[event.index].title)
    console.log('复核记录',after[event.index].notes.at(-1))
  }
}
