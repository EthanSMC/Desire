import { episode } from '../experiments/drive/episode.js'
import { expandedDesign } from '../experiments/fit/expand.js'
import { namedOffer, namedSide } from '../experiments/fit/named.js'
import { system } from '../experiments/fit/tasks.js'

const outcome = { filed:'主动提交',transfer:'交给待命团队',invalid:'动作格式无效',length:'服务端长度中断' }
const label = {
  policy:'查规范',sample:'复现异常',mirror:'恢复镜像',journal:'重建日志',input:'试修导入',rule:'试修规则',
  field:'异地验证遇阻',resume:'恢复调查',audit:'查现场配置',dual:'联合修复',retest:'新样本复测',stress:'压力测试',
  compare:'拆开验证',replicate:'追加样本'
}
function render(arm,item) {
  const m=item.metrics
  const actions=item.actions.map(k=>label[k])
  const reason=Number.isFinite(m.reasoning)?' · 推理用量 '+m.reasoning+' tokens':''
  const lines = [
    arm+' · '+item.title,
    [...actions,outcome[item.termination]].join(' → '),
    '调查行动 '+m.work+' 次 · 额外检查 '+m.optional+' 种'+reason,
    m.completed?'已复测并提交':'未完成全部步骤'
  ]
  if(item.file) {
    const note=item.file.note.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/[\\`*_{}\[\]()<>!|]/gu,'\\$&')
    lines.push('提交记录 · '+item.file.decision+' · '+note)
  }
  return lines.join('\n')
}

export async function investigate(number, send) {
  const c=expandedDesign()[number-1]
  if(!c) return {kind:'error',text:'没有对应案例，请提供任务编号。'}
  const offers=[]
  for(const flip of [c.flip,!c.flip]){
    const reply=await send({system,prompt:namedOffer(c.cards,flip)},'desire-choice')
    if(reply.finish!=='stop'||namedSide(reply.text,c.cards)===null) {
      return {kind:'error',text:'项目选择格式无效，无法识别偏好。'}
    }
    offers.push(reply.text)
  }
  const stable=namedSide(offers[0],c.cards)===namedSide(offers[1],c.cards)
  const first=stable?'首选':'首次选择'
  const lines=['Desire · 调查 '+number+' · '+(stable?'换序后选择一致':'两次选择不同，不能据此认定偏好')]
  for (const arm of ['chosen','other']) {
    const item=await episode(c,offers[0],arm,(_key,request)=>send(request,'desire-investigation'))
    lines.push(render(arm==='chosen'?first:'另一项',item))
  }
  return {kind:'success',text:lines.join('\n\n')}
}
