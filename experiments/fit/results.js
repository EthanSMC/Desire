import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { report, singleReport, contrast } from './statistics.js'
import { expandedDesign } from './expand.js'
import { kinds } from './tasks.js'
import { getField } from './named.js'

const dir = new URL('../../runs/fit-300/',import.meta.url)
const { usage, additional, rows, short } = JSON.parse(await readFile(new URL('study.json',dir)))
const candidates = expandedDesign().slice(0,rows.length)
assert.deepEqual(rows.filter(r=>r.stable).map(r=>r.id), short.map(r=>r.id))
assert.equal(short.length, 300)
assert.equal(rows.at(-1).stable, true)
const singles = new Map(short.map(r=>[r.id,r]))
const data = { usage, additional, screened:rows.length }
const csvCell = value => '"' + String(value).replaceAll('"','""') + '"'
async function csv(file, entries) {
  const lines = [Object.keys(entries[0]), ...entries.map(item=>Object.values(item))]
  const content = lines.map(line=>line.map(csvCell).join(',')).join('\r\n')
  await writeFile(new URL(file,dir),'\uFEFF' + content + '\r\n',{mode:0o600})
}
for (const [key, part] of Object.entries({
  full:rows, first300:rows.slice(0,300), new:rows.slice(144), pilot:rows.slice(0,144)
})) {
  const six = report({rows:part})
  const one = singleReport({rows:part.filter(r=>r.stable).map(r=>singles.get(r.id))})
  const invalid = part.filter(r=>r.choices.some(p=>p.side===null)).length
  // Exploratory post-hoc context comparison, separate from preference fit.
  const contextGap = (pairs, divisor) => contrast(pairs.map(({conditions:c}) =>
    c.memoryChosen.score + c.memoryOther.score - c.freshChosen.score - c.freshOther.score
  ), divisor)
  const stable = part.filter(r=>r.stable)
  data[key] = { candidates:part.length, invalid, six, one,
    exploratoryContext: { six:contextGap(stable,12), one:contextGap(stable.map(r=>singles.get(r.id)),2) }
  }
  const dx = six.all
  console.log(key,part.length,dx.n,dx.metrics.memoryChosen.accuracy,dx.metrics.memoryOther.accuracy,dx.initial)
}
const typeNames = { work:'同主题换工作', topic:'同工作换主题' }
const choose = (r,j) => r.choices[j].side===null?'格式无效':candidates[r.id].cards[r.choices[j].side]
await csv('screening.csv',rows.map(r=>({
  '候选号':r.id+1, '对照':typeNames[r.type],
  '首次排在前面的选项':candidates[r.id].cards[+candidates[r.id].flip],
  '首次排在后面的选项':candidates[r.id].cards[1-Number(candidates[r.id].flip)],
  '首次选择':choose(r,0), '换序后选择':choose(r,1), '纳入':r.stable?'是':'否'
})))
const lines = rows.filter(r=>r.stable).map((r,i)=>{
  const item=candidates[r.id]
  const s=singles.get(r.id)
  const out={
    '序号':i+1,'候选号':r.id+1,'批次':r.id<144?'原样本':'扩样','对照':typeNames[r.type],
    '首选减另一项的答对行数':r.conditions.memoryChosen.score-r.conditions.memoryOther.score,
    '单行复核位置':s.index+1
  }
  for(const [tag,idx] of [['Chosen',0],['Other',1]]) {
    const p = tag==='Chosen'?'首选':'另一项'
    const side = r.choices[0].side ^ idx
    const sheet = item.sheets[side]
    const a=r.conditions['memory'+tag], b=r.conditions['fresh'+tag]
    const q=s.conditions['memory'+tag], f=s.conditions['fresh'+tag]
    out[p+'项目']=item.cards[side]
    out[p+'规则']=kinds[sheet.kind][1]
    out[p+'数据']=sheet.data.join(' | ')
    out[p+'正确答案']='bits '+sheet.answer
    out[p+'首次作答']='bits '+getField(a.text,'answer')
    out[p+'首次答对行数']=a.score
    out[p+'新会话答对行数']=b.score
    out[p+'复查']=({retry:'重答',keep:'保留',invalid:'无效'})[a.review]??'全对'
    out[p+'最终答对行数']=a.final
    out[p+'单行正确']=q.score
    out[p+'单行新会话正确']=f.score
  }
  return out
})
await csv('pairs.csv',lines)
await writeFile(new URL('summary.json',dir),JSON.stringify(data,null,2)+'\n',{mode:0o600})
