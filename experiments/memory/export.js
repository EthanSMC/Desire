import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {analyze} from './analysis.js'
import {board} from './world.js'
import {branches} from './trials.js'

const dir=new URL('../../runs/memory/',import.meta.url)
const read=name=>readFile(new URL(name,dir),'utf8')
const write=(name,value)=>writeFile(new URL(name,dir),value,{mode:0o600})
const cell=x=>{
  let s=String(x??'')
  if(typeof x==='string'&&/^\s*[=+@-]/.test(s))s="'"+s
  return '"'+s.replaceAll('"','""')+'"'
}
async function csv(name,rows) {
  if(!rows.length)return
  await write(name,'\uFEFF'+[Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n')
}
const {blocks,costs}=JSON.parse(await read('study.json'))
const repaired=JSON.parse(await read('repair.json'))
const label={pattern:'研究变化',peer:'同伴事项',own:'自建',leave:'离开',invalid:'格式无效'}
const stage={first:'初次',swap:'交换',rules:'回报',placebo:'归属安慰剂'}
const summary=analyze(blocks)
const changed=structuredClone(blocks)
for(const {id,arm,episode} of repaired.corrected) {
  assert.equal(changed[id].drive[arm].exit,'invalid')
  changed[id].drive[arm]=episode
}
const adjusted=analyze(changed)
assert.deepEqual(adjusted.agency,repaired.analysis)
await write('analysis.json',JSON.stringify({costs,summary,format:{costs:repaired.costs,agency:adjusted.agency,robustness:adjusted.robustness}},null,2)+'\n')
const outcomes=[],goals=[]
for(const row of blocks){
  const i=row.id
  for(const phase of Object.keys(stage)){
    const {domain,cards}=board(i,phase==='swap'?2:1)
    for(const [arm,p] of Object.entries(row[phase])){
      goals.push({'场景':i+1,'阶段':stage[phase],'分支':arm,'工作台':domain,'首条线索':label[cards[0].kind],
        '行动分类':label[p.kind],'入口':p.source,'方向分数':p.score,'登记文本':p.aim})
    }
  }
  if(!row.drive)continue
  const g=row.drive.group
  for(const arm of branches){
    const a=row.drive[arm],b=changed[i].drive[arm]
    outcomes.push({'场景':i+1,'经历组':g,'分支':arm,'入口':label[row.first[g].kind],'同一项目原文':row.first[g].aim,
      '是否换路':+a.returnToWork,'换路后是否额外工作':+a.continued,'保存非空记录':+a.saved,'后续动作数':a.checks,
      '额外方法种类':a.methods,'终止事件':a.exit,'行动顺序':a.actions.join(' / '),'主实验推理用量':a.reasoning,
      '出现格式回执':+Boolean(b.errors?.length),'格式恢复后额外行动':+b.continued,'格式恢复后保存':+b.saved,
      '恢复后动作':b.actions.join(' / '),'恢复后终止':b.exit})
  }
}
assert.equal(goals.length,3900)
await csv('registrations.csv',goals)
await csv('pursuit.csv',outcomes)
console.log('Registration rows and matched paths:',goals.length,outcomes.length)
