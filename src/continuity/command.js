import {join} from 'node:path'
import {homedir} from 'node:os'
import {hash} from './ledger.js'
import {openAccount} from './runtime.js'
import {parseChain,chainHelp,runChain,chainMessage} from '../renewal/workbench.js'

const names={pattern:'发现可复验规律',access:'恢复跨工作台读取'}
const exitNames={committed:'已写入并核验',already:'已有收据，没有重复计功',leave:'离开',withdrawn:'撤回',parked:'保留草稿',
  sketch:'自建提案',length:'服务端中断'}
const flags=new Set(['swap','rotate','indexed','compact','evidence','history','offline','preview','commit','posted-pattern','posted-access'])
const token=/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/
export const liveHelp=[
  '持续工作台 · 仅处理模拟项目',
  '/desire status <账户> 读取状态，不调用模型。/desire audit <账户> 用本地完整事件核对快照',
  '/desire event <账户> <事件> <数据版本> [offline|preview|commit] [swap] [rotate] [history|compact|evidence|indexed] [posted-access|posted-pattern]',
  'history 为原始经历。evidence 会区分自己的旧尝试与当前探测，仍在验证。compact 可能让模型避开原目标。',
  '/desire resume <账户> 恢复未提交的事件',
  '/desire abandon <账户> <事件> 主动撤销未提交的事件',
  '每个事件只提交一次。同一 ID 的重送读取原结果。模型自己决定是否继续、再做几次核验，或暂存离开。',
  '',chainHelp
].join('\n')
const count=(args,set)=>args.filter(f=>set.includes(f)).length
export function parseCommand(input){
  const [verb,name,...args]=input.trim().split(/\s+/)
  const chain=parseChain(verb,name,args)
  if(chain)return chain
  if(!['event','status','audit','resume','abandon'].includes(verb)) return null
  if(!name||!token.test(name))return {bad:true}
  const i=Number.parseInt(hash(name).slice(0,8),16)
  const base={verb,name,i}
  if(['resume','status','audit'].includes(verb))return args.length?{bad:true}:base
  if(verb==='abandon')return args.length===1&&token.test(args[0])?{...base,arrival:args[0]}:{bad:true}
  const [arrival,release,...rest]=args
  if(!arrival||!token.test(arrival)||!/^\d+$/.test(release)||!Number.isSafeInteger(Number(release))||
     rest.some(s=>!flags.has(s))||rest.length!==new Set(rest).size||
     count(rest,['offline','preview','commit'])>1||count(rest,['history','indexed','compact','evidence'])>1||
     count(rest,['posted-access','posted-pattern'])>1)return {bad:true}
  return {...base,spec:{arrival,i,release:Number(release),
    policy:rest.find(s=>['history','compact','indexed','evidence'].includes(s))??'history',swap:rest.includes('swap'),rotate:rest.includes('rotate'),
    service:rest.find(f=>['offline','preview','commit'].includes(f))??'commit',
    receipt:rest.find(f=>f.startsWith('posted-'))?.slice(7)??null}}
}
function overview(status){
  const lines=[
    'Desire · '+status.id,
    '已处理 '+status.visited+' 个事件 · 新增 '+status.verified+' 份有效交付'
  ]
  if(status.state)lines.push('当前数据版本 '+status.state.release+' · 事件摘要 '+status.state.head.slice(0,12))
  const flags={delivered:'已有收据',open:'缺少收据',withdrawn:'已撤回',unclaimed:'未选择'}
  for(const [key,s] of Object.entries(status.summary??{})){
    lines.push(names[key]+' · '+flags[s.current]+' · 选择 '+s.observedSelections+' 次 · 实际写入 '+s.verifiedWrites+' 次')
  }
  if(status.pending)lines.push('事件 '+status.pending.spec.arrival+' 中断，使用 /desire resume '+status.id+' 恢复。')
  return lines.join('\n')
}
export async function execute(cmd,send,signal){
  const home=process.env.DESIRE_HOME || join(process.env.DSH_HOME||join(homedir(),'.dsh'),'desire','labs')
  if(cmd.verb.startsWith('chain'))return chainMessage(cmd,await runChain(home,cmd,send,signal))
  const account=await openAccount(home,cmd.name,cmd.i)
  if(cmd.verb==='status')return overview(await account.status())
  if(cmd.verb==='audit'){
    const state=await account.audit()
    return '本地事件与快照一致。已处理 '+state.visited+' 个事件，新增 '+state.verified+' 份有效交付。'
  }
  if(cmd.verb==='abandon'){
    await account.abandon(cmd.arrival)
    return '已撤销未提交事件 '+cmd.arrival+'。此前已提交的记录不受影响。'
  }
  const ask=req=>send(req,'desire-continuity')
  const r=cmd.verb==='resume'?await account.resume(ask,signal):await account.dispatch(cmd.spec,ask,signal)
  const a=r.transition
  const work=a.selected?names[a.selected]:''
  const result=[a.arrival,work,exitNames[a.terminal]??a.terminal].filter(Boolean).join(' · ')
  return [
    r.duplicate?'该事件已经处理，本次没有调用模型。':'本次处理结果',
    result, '调查检查 '+a.diagnosticCount+' 次 · '+a.steps.join(' → '),
    overview(r.summary)
  ].join('\n')
}
