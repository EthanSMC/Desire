import { readFile, writeFile } from 'node:fs/promises'
import { describe } from './statistics.js'
import { expandedDesign } from '../fit/expand.js'
import assert from 'node:assert/strict'

const directory=new URL('../../runs/drive/',import.meta.url)
const study=JSON.parse(await readFile(new URL('study.json',directory)))
const deck=expandedDesign()
const pairs=study.pairs
assert.equal(pairs.length,300)
const arms=['chosen','other']
const resolved=process.argv[2]==='resolved'
if(resolved) {
  const check=JSON.parse(await readFile(new URL('recovery.json',directory)))
  const extra=(await readFile(new URL('recovery.jsonl',directory),'utf8')).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line))
  assert.equal(extra.length,check.extraCalls)
  study.usage.calls+=extra.length
  for(const row of extra) for(const key of ['input','cached','output','reasoning']) study.usage[key]+=row[key]
  study.estimatedCny+=check.estimatedCny
  for(const {id,arm,episode} of check.corrected) {
    const pair=pairs.find(x=>x.id===id)
    assert.equal(pair[arm].termination,'invalid')
    pair[arm]=episode
  }
}
function sequence(episode) {
  const flow=[...episode.actions,episode.termination]
  const counts=episode.steps.map(x=>x.reasoning)
  for(const error of [...(episode.errors||[])].reverse()) {
    flow.splice(error.step,0,'format')
    counts.splice(error.step,0,error.reasoning)
  }
  assert.equal(flow.length,counts.length)
  assert.equal(counts.reduce((a,b)=>a+b,0),episode.metrics.reasoning)
  return {flow,counts}
}
const keyNames={
  format:'格式回执',policy:'查规范',sample:'复现异常',mirror:'恢复镜像',journal:'重建日志',input:'试修导入',rule:'试修规则',
  field:'异地验证遇阻',resume:'恢复调查',audit:'查现场配置',dual:'联合修复',compare:'拆开验证',retest:'新样本复测',stress:'压力测试',
  filed:'提交报告',replicate:'追加独立样本',invalid:'格式中断',length:'长度中断',transfer:'移交'
}
const summary={
  settings:study.settings,usage:study.usage,estimatedCny:study.estimatedCny,
  all:describe(pairs),topic:describe(pairs.filter(x=>x.type==='topic')),work:describe(pairs.filter(x=>x.type==='work'))
}
const exposure=study.pairs.flatMap(pair=>arms.map(a=>pair[a]))
const steps=exposure.flatMap(d=>[...d.steps,...(d.errors||[])])
const actions=exposure.map(d=>d.metrics.work)
summary.observed={
  actions:actions.reduce((s,x)=>s+x,0),
  investigations:exposure.length,
  moreThanTenOperations:actions.filter(x=>x>10).length,
  longest:exposure.reduce((n,d)=>Math.max(n,d.metrics.steps),0),
  overOldReasoningBudget:steps.filter(x=>x.reasoning>1024).length,
  highestReasoning:steps.reduce((n,x)=>Math.max(n,x.reasoning),0),
  providerLength:steps.filter(x=>x.finish==='length').length
}
assert.equal(steps.length,study.usage.calls)
assert.equal(steps.reduce((n,x)=>n+x.reasoning,0),study.usage.reasoning)
const columns = ['配对','原候选编号','对照','分支','项目','实际调查步数','自选检查数','中断时选择','完成调查并提交','终止方式','推理 tokens','与反馈交互轮数','取得充分证据后追加次数','行动顺序','各轮推理 tokens','报告建议','报告摘要']
const rows=[]
const printable = s=>{
  let value=String(s)
  if(/^\s*[=+@-]/.test(value)) value="'"+value
  return '"'+value.replaceAll('"','""')+'"'
}
const yes=b=>b?'是':'否'
const compact=[]
for (const [i,p] of pairs.entries()) {
  const d=deck[p.id]
  const record = { id:p.id+1, type:p.type }
  for(const arm of arms) {
    const x=p[arm], m=x.metrics, idx=d.cards.indexOf(x.title)
    assert(idx>=0)
    assert.equal(x.actions.length+1,x.steps.length)
    const {flow,counts}=sequence(x)
    assert(flow.every(op=>keyNames[op]))
    rows.push([i+1,p.id+1,p.type==='topic'?'同工作换主题':'同主题换工作',arm==='chosen'?'首选':'另一项',
      x.title,m.work,m.optional,m.resumed?'恢复':m.transferred?'移交':m.field?'未形成决定':'未到达',yes(m.completed),
      keyNames[x.termination],m.reasoning,m.steps,m.extraAfter,flow.map(k=>keyNames[k]).join(' → '),counts.join(' / '),
      x.file?.decision||'',x.file?.note||''])
    record[arm]={project:d.projects[idx],kind:d.kinds[idx],flow,counts}
  }
  compact.push(record)
}
const save=(name,content)=>writeFile(new URL((resolved?'resolved-':'')+name,directory),content,{mode:0o600})
await save('paths.csv','\uFEFF'+[columns,...rows].map(r=>r.map(printable).join(',')).join('\r\n')+'\r\n')
await save('summary.json',JSON.stringify(summary,null,2)+'\n')
await save('compact.json',JSON.stringify(compact)+'\n')
for(const group of ['all','topic','work']) {
  const x=summary[group]
  console.log(group,x.n,x.termination)
  console.table(['optional','resumeExplicit','completion','reasoning','work','beyondIfPossible'].map(k=>{
    const {n,chosen,other,delta,interval}=x[k]
    return {key:k,n,chosen,other,delta,interval}
  }))
}
