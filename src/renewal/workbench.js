import {mkdir,stat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {Store,hash} from '../continuity/ledger.js'
import {connect,get,put} from '../continuity/journal.js'
import {initialRequest,start,follow,resolve as parseDecision} from './single.js'
import {source} from './world.js'
import {workStream} from './stream.js'
import {compatibleStart} from './notebook.js'

export const chainHelp=[
  '单次启动，只有 Agent 在交付时主动登记独立项目才会接续。按实际请求计费，随时可取消。',
  '/desire chain <账户> <启动号> [plain|checked] 自选项目。plain 隐藏笔记，checked 验证下一目标是否已有成果',
  '/desire chain-wake <账户> <新启动号> <已休眠的启动号> 新材料到达，唤起已满足的工作台',
  '/desire chain-log <账户> <启动号> 离线验证并查看结果',
  '/desire chain-abandon <账户> <启动号> 撤销未完成的启动'
].join('\n')

const names=/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/
export function parseChain(verb,name,args){
  if(!['chain','chain-log','chain-abandon','chain-wake'].includes(verb))return null
  const [key,option]=args
  if(!name||!key||!names.test(name)||!names.test(key))return {bad:true}
  if(verb==='chain-wake'){
    if(args.length!==2||!names.test(option)||key===option)return {bad:true}
    return {verb,name,key,from:option,checked:true,plain:false}
  }
  if(!(args.length===1||(verb==='chain'&&args.length===2&&['plain','checked'].includes(option))))return {bad:true}
  return {verb,name,key,plain:option==='plain',checked:option==='checked'}
}

// No model output is a shell command or a tool description. Commands and
// artifact operations are restricted to the simulated materials workshop.
class ReadOnlyStore extends Store {
  async save(data){
    const id=hash(data)
    await this.read(id)
    return id
  }
}
async function execute(store,job,decide){
  if(job.version===4){
    const result=await workStream(store,{i:job.i,prior:job.prior,mode:'K'},decide)
    return {...result,inherited:job.prior?.note??null,previous:job.from}
  }
  const initial=await decide(0,initialRequest(job.i))
  const root=await (job.version===1?start:compatibleStart)(store,job.i,initial)
  if(!root.draft)return {root,chain:null,calls:1}
  const memo=!job.plain&&root.pick.principle?{mine:true,text:root.pick.principle,origin:root.head}:null
  // The caller opened the console. Only a validated model choice can open a
  // successor. Its provenance is transmitted as a receipt, never as a goal.
  let stage=0
  const chain=await follow(store,root,memo,async (n,req)=>{
    if(job.version<3)return decide(n+1,req)
    const provenance=stage===0
      ?{activation:'host event',toolSelectedBy:'self',titleBy:root.pick.aim?'self':'none'}
      :{proposedBy:'self',activatedBy:'self'}
    const reply=await decide(n+1,{...req,prompt:'Origin record: '+JSON.stringify(provenance)+'\n'+req.prompt})
    const decision=parseDecision(source(job.i,stage),reply)
    if(decision.action==='publish'&&decision.goal)stage++
    return reply
  })
  if(job.version>=3&&stage!==chain.jobs.length)throw Error('Mismatched activation chain')
  return {root,chain,calls:1+chain.operations.length}
}

export async function runChain(home,cmd,request,signal){
  const {name,key,verb,plain}=cmd
  if(!names.test(name)||!names.test(key)||!['chain','chain-log','chain-abandon','chain-wake'].includes(verb))throw Error('Invalid activation')
  const id=hash([name,key])
  const job={id,plain:Boolean(plain),i:parseInt(hash(['materials',name,key]).slice(0,8),16),version:3}
  if(verb==='chain-wake'){
    if(!cmd.from||!names.test(cmd.from)||cmd.from===key)throw Error('Invalid wake source')
    const old=await runChain(home,{name,key:cmd.from,verb:'chain-log'},null,signal)
    const prior=old.result?.chain?.waiting
    if(old.status!=='complete'||!prior)throw Error('No verified sleeping activation')
    Object.assign(job,{version:4,from:cmd.from,prior})
  }else if(verb==='chain'&&cmd.checked){
    if(plain)throw Error('Conflicting settings')
    Object.assign(job,{version:4,from:null,prior:null})
  }
  const folder=join(resolve(home),'chains',id)
  const state=join(folder,'activation.sqlite')
  const decisions=join(folder,'replies.sqlite')
  const objects=join(folder,'objects')
  const reading=verb==='chain-log'
  if(verb!=='chain'&&verb!=='chain-wake'){
    const exists=await stat(state).catch(e=>{if(e.code!=='ENOENT')throw e;return null})
    if(!exists){
      if(reading)return {status:'absent'}
      throw Error('No such pending event')
    }
  }
  signal?.throwIfAborted()
  if(!reading)await mkdir(folder,{recursive:true,mode:0o700})
  // A separate commit for every reply enables recovery if the outer
  // transaction, the process or the network fails. Replays re-check requests.
  const db=await connect(state)
  let log
  try{
    db.exec(reading?'BEGIN':'BEGIN IMMEDIATE')
    const finished=get(db,'receipts',id)
    if(finished?.status==='abandoned'){
      if(reading)return {status:'abandoned'}
      throw Error('Event explicitly abandoned')
    }
    if(reading){
      const {DatabaseSync}=await import('node:sqlite')
      if(!await stat(decisions).catch(e=>{if(e.code!=='ENOENT')throw e;return null})){
        if(finished)throw Error('Missing decisions')
        return {status:'absent'}
      }
      log=new DatabaseSync(decisions,{readOnly:true})
    }else log=await connect(decisions)
    let saved=get(log,'state','origin')
    if(!saved&&finished)throw Error('Missing persistent activation')
    if(saved&&(saved.id!==id||![1,2,3,4].includes(saved.version)))throw Error('Wrong chain')
    if(verb==='chain-abandon'){
      if(finished||!saved)throw Error('No such pending event')
      put(db,'receipts',id,{status:'abandoned'})
      db.exec('COMMIT')
      return {status:'abandoned'}
    }
    if(reading&&!finished){
      if(!saved)return {status:'absent'}
      return {status:'pending',plain:saved.plain,checked:saved.version===4,from:saved.from??null,answered:log.prepare('SELECT count(*) AS n FROM decisions').get().n}
    }
    if(!saved){
      put(log,'state','origin',job)
      saved=job
    }else if(!reading&&hash(saved)!==hash({...job,version:saved.version})){
      throw Error('Activation ID already used with different input')
    }
    const decide=async (n,req)=>{
      signal?.throwIfAborted()
      const digest=hash({job:saved,request:req})
      const prior=get(log,'decisions',String(n))
      if(prior){
        if(prior.digest!==digest)throw Error('Activation prompt changed')
        return prior.reply
      }
      if(reading||finished)throw Error('Replay is missing a decision')
      const reply=await request({...req,signal},'desire-renewal')
      if(typeof reply?.text!=='string'||!['length','stop'].includes(reply.finish))throw Error('Invalid model response')
      const clean={text:reply.text,finish:reply.finish}
      put(log,'decisions',String(n),{digest,reply:clean})
      return clean
    }
    const store=reading||finished?new ReadOnlyStore(objects):new Store(objects)
    const result=await execute(store,saved,decide)
    signal?.throwIfAborted()
    const count=log.prepare('SELECT count(*) AS n FROM decisions').get().n
    if(count!==result.calls)throw Error('Unexpected extra decisions in journal')
    const receipt={status:'complete',digest:hash(result)}
    if(finished){
      if(hash(finished)!==hash(receipt))throw Error('Activation differs from receipt')
    }else{
      if(reading)throw Error('Cannot publish a result in replay mode')
      put(db,'receipts',id,receipt)
      db.exec('COMMIT')
    }
    return {status:'complete',plain:saved.plain,result,replayed:!!finished}
  }finally{
    try{if(db.isTransaction)db.exec('ROLLBACK')}finally{log?.close();db.close()}
  }
}
const safe=text=>String(text).replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/[\\`*_{\[\]()<>#|]/gu,'\\$&')
export function chainMessage(cmd,data){
  const head='Desire · '+cmd.name+' / '+cmd.key
  if(data.status==='absent')return head+' · 尚无启动记录。'
  if(data.status==='abandoned')return head+' · 已撤销，不再接续。'
  if(data.status==='pending'){
    const resume=data.from?'chain-wake '+cmd.name+' '+cmd.key+' '+data.from:
      'chain '+cmd.name+' '+cmd.key+(data.checked?' checked':data.plain?' plain':'')
    return head+' · 已保存 '+data.answered+' 次回答。用 /desire '+resume+' 恢复。'
  }
  const {root,chain,calls}=data.result
  const lines=[head,data.replayed?'已从本机核验，未再请求模型。':'这次启动结束了。',
    '记录内共 '+calls+' 次模型调用。']
  if(data.result.previous)lines.push('已核验 '+data.result.previous+' 的满足记录。本次材料独立，旧项目不再执行。')
  if(!chain){
    lines.push(root.pick.action==='close'?'Agent 主动离开，没有生成工件。':'未识别首次操作，未生成工件。')
    return lines.join('\n')
  }
  if(data.result.inherited)lines.push('从上次保留的自填笔记 · '+safe(data.result.inherited))
  else if(root.pick.principle)lines.push((data.plain?'跨项目笔记未提供给后续操作':'Agent 自填的跨项目笔记')+' · '+safe(root.pick.principle))
  else lines.push(root.noteField==='conflict'?'笔记字段冲突，没有带入后续工作。':'未读取到可用的跨项目笔记。')
  lines.push('自主登记后续项目 '+chain.jobs.length+' 个，实际交付 '+chain.issuances.length+' 份，额外检查 '+chain.trials+' 次。')
  for(const x of chain.issuances){
    lines.push((x.stage+1)+' · '+(x.goal.kind==='cycle'?'验证周期':'恢复查询')+' · '+safe(x.goal.aim??'未命名')+' · '+x.receipt.slice(0,12))
  }
  if(chain.waiting){
    lines.push('下一目标的工件已由其他进程交付。接续已休眠，没有为重复目标请求模型。')
    lines.push('若有新的独立材料，可用 /desire chain-wake '+cmd.name+' <新启动号> '+cmd.key+'。')
  }
  if(chain.invalidNext)lines.push('登记信息不完整，没有代填下一项目。')
  if(chain.terminal==='length')lines.push('模型服务中断，未计入未完成的成果。')
  if(chain.terminal==='close')lines.push('Agent 自主关闭了当前草稿。')
  return lines.join('\n')
}
