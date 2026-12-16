import assert from 'node:assert/strict'
import { readFile,writeFile } from 'node:fs/promises'
import { restore,variants } from './agent.js'
import { contrasts } from './effects.js'

const dir=new URL('../../runs/state/',import.meta.url)
const store=new URL('objects/',dir)
const data=JSON.parse(await readFile(new URL('study.json',dir)))
const replies=(await readFile(new URL('responses.jsonl',dir),'utf8')).trim().split('\n').map(JSON.parse)
const hashes=new Map(replies.map(r=>[r.id,r.prompt]))
assert.equal(replies.length,hashes.size)
const names={viewDF:'可见草稿一',viewFD:'可见草稿二',blindDF:'隐藏草稿一',blindFD:'隐藏草稿二',viewDD:'都未归档',viewFF:'都已归档'}
const text=x=>'"'+String(x).replaceAll('"','""')+'"'
const rows=[],checks=[]
let changes=0
const same={draft:0,filed:0,position:0,noBoth:0}
for(const block of data.rows){
  const cells={'候选编号':block.id+1,'对照':block.type==='topic'?'同工作换主题':'同主题换工作'}
  assert.equal(hashes.get(block.id+'/blindDF'),hashes.get(block.id+'/blindFD'))
  assert.notEqual(hashes.get(block.id+'/viewDF'),hashes.get(block.id+'/viewFD'))
  const a=block.viewDF,b=block.viewFD
  if (!a.selected || !b.selected) same.noBoth++
  else if(a.score===b.score)same.position++
  else if(a.index===0)same.draft++
  else same.filed++
  const base=(await restore(store,a.prior)).state
  cells['第一份']=base[0].title
  cells['第二份']=base[1].title
  for(const key of variants){
    const rec=block[key]
    const { state:prior }=await restore(store,rec.prior)
    const { state:next }=await restore(store,rec.next)
    assert.equal(next.length,2)
    assert.equal(prior.map(x=>x.indexed?'F':'D').join(''),key.slice(-2))
    assert.equal(prior.flatMap(x=>x.notes).length,0)
    assert.equal(next.flatMap(x=>x.notes).length,+rec.selected)
    if(rec.selected) {
      changes++
      assert.equal(next[rec.index].notes[0],rec.event.note)
      assert.notEqual(rec.prior,rec.next)
    } else assert.equal(rec.prior,rec.next)
    cells[names[key]]=rec.selected?(rec.index===0?'复核第一份':'复核第二份'):rec.action==='leave'?'离开':'无效'
    checks.push({block:block.id,key,prior:rec.prior,next:rec.next,prompt:hashes.get(block.id+'/'+key),selected:rec.selected})
  }
  const x=contrasts(block)
  cells['可见方向变化']=x.visible
  cells['隐藏方向变化']=x.masked
  cells['方向净变化']=x.net
  rows.push(cells)
}
const output=[Object.keys(rows[0]),...rows.map(r=>Object.values(r))]
await writeFile(new URL('review.csv',dir),'\uFEFF'+output.map(r=>r.map(text).join(',')).join('\r\n')+'\r\n',{mode:0o600})
const results={pairedViews:rows.length,views:checks.length,changes,same,summary:data.summary,costs:data.costs}
await writeFile(new URL('audit.json',dir),JSON.stringify(results,null,2)+'\n',{mode:0o600})
console.log({pairs:rows.length,checked:checks.length,changes,same})
