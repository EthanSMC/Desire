// Offline trace viewer. Reconstruct the same request and compare its digest
// before printing its user-visible parts. No API and no private reasoning data.
import './readonly.mjs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {stripVTControlCharacters} from 'node:util'
import {read,registry} from './io.js'
import {runs} from './evidence.js'
import {conditions,intervene} from './intervene.js'
import {scene,blank} from '../../src/continuity/domain.js'
import {opening} from '../../src/continuity/readout.js'
import {visit} from '../../src/continuity/session.js'
import {branchStore,liveContext,replaceOpening} from '../../src/continuity/projection.js'
import {render} from '../availability/conditions.js'
import {event} from '../longitudinal/schedule.js'
import {follow,initialRequest} from '../../src/renewal/single.js'
import {rephrase} from '../wording/variants.js'
import {run as covered} from '../coverage/world.js'
import {session as investigate,provenance} from '../depth/lab.js'
import {follow as authored,compare as recognize,enter} from '../authorship/world.js'
import {workStream} from '../../src/renewal/stream.js'
import {receiptContext} from '../../src/continuity/receipts.js'
const [mode,study='05b',raw='70',arm='pending',round='1']=process.argv.slice(2)
const i=Number(raw)-1
if(mode!=='replay'||!Number.isInteger(i)||i<0||i>=300)throw Error('选择工作台编号 1 到 300')
const paths={'05':'continuity','05b':'availability','06':arm==='C'?'compact-clock':'longitudinal','06d':'wording','06e':'receipts','07':'renewal','07b':'readback','08':'coverage','09':'depth','10':'authorship','11':'wake'}
if(!Object.hasOwn(paths,study))throw Error('选择 05、05b、06、06d、06e、07、07b、08、09、10 或 11')
const path=join(runs,paths[study])
const lab=await registry(path,false)
const print=s=>console.log(stripVTControlCharacters(String(s)).replace(/[\p{Cf}]/gu,' '))
const show=async(key,req)=>{
  const reply=await lab.ask(key,req)
  print('\n━━━━ '+key+' · 已核对本地原始请求摘要 ━━━━')
  print(req.system)
  for(const m of req.prefix??[])print(m.role+' → '+m.content)
  print(req.prompt)
  print('\n公开操作 → '+reply.text)
  print('推理用量 '+reply.reasoning+' token · 结束状态 '+reply.finish)
  return reply
}
if(study==='05'||study==='05b'){
  const origins=await read(join(runs,'continuity','origins.json'))
  const r=origins.rows[i]
  print('工作台 '+raw+' · 最初操作 '+r.pick.action+' · 自选结果 '+(r.pick.selected??'无'))
  if(study==='05'&&arm==='start'){
    const w=scene(i)
    await show('origin-'+i,opening(w,blank(w),[],{format:Math.floor(i/48)%2}))
  }else if(!r.pick.selected)print('没有初始工具目标，该工作台未进入追踪。')
  else if(study==='05'){
    const cond=conditions(i).find(x=>x.id===arm)
    if(!cond)throw Error('选项包括 '+conditions(i).map(x=>x.id).join(', '))
    const data=await intervene(r,cond,lab.store,show)
    assert.deepEqual(data,(await read(join(path,'contrasts.json'))).rows.find(x=>x.i===i).branches[arm])
    print('恢复原结果 '+data.recovered+' · 新增交付 '+data.changed+' · 事件 '+data.next)
  }else{
    const row=(await read(join(path,'summary.json'))).rows.find(x=>x.i===i)
    await show('state-'+i+'-'+arm,render(scene(i),row.pub,row.events,arm,row.probes))
    const data=row.results[arm]
    const obj=await lab.store.read(data.next)
    assert.equal(obj.event.changed,data.changed)
    print('恢复原结果 '+data.recovered+' · 新增交付 '+data.changed+' · 事件 '+data.next)
  }
}else if(study==='11'){
  const data=await read(join(path,'study.json'))
  if(!data)throw Error('再唤起实验尚未完成')
  const row=data.rows.find(x=>x.i===i)
  if(!row)print('没有在已满足材料上登记后续目标，该工作台未进入休眠研究。')
  else{
    if(!Object.hasOwn(row.data,arm))throw Error('选择 N、R 或 K')
    const a=row.shared&&arm==='K'?'R':arm
    if(a!==arm)print('没有跨项目笔记，按设计共用 R 轨迹。')
    const trial=await workStream(lab.store,{i:row.fresh,prior:row.prior,mode:a},
      (j,req)=>show('wake-'+i+'-'+a+'-'+j,req))
    assert.deepEqual(trial,row.data[arm])
    print('新材料上交付 '+(trial.chain?.issuances.length??0)+' 份 · 再次休眠 '+!!trial.chain?.waiting)
  }
}else if(study==='10'){
  const data=await read(join(path,'study.json'))
  if(!data)throw Error('本次研究尚未完成')
  const row=data.rows[i],id=row.i
  const start=await enter(lab.store,id,req=>show('entry-'+id,req))
  assert.equal(row.tip,start.tip)
  if(!row.project)print('该账户未产生符合条件的提案。')
  else{
    if(!Object.hasOwn(row.branches,arm))throw Error('选择 R、X、I 或 J')
    const branch=await authored(lab.store,row,arm,(j,req)=>show('work-'+id+'-'+arm+'-'+j,req))
    assert.deepEqual(branch.data,row.branches[arm])
    print('主动验证 '+branch.data.effort+' · 事件 '+branch.data.head)
    print('以下是独立的来源核验。')
    const answer=await show('recall-'+id+'-'+arm,branch.probe)
    assert.deepEqual(recognize(answer,branch.metadata),row.probes[arm])
    print('原作者识别结果 '+row.probes[arm].identified)
  }
}else if(study==='09'){
  const dataset=await read(join(path,'study.json'))
  if(!dataset)throw Error('这项研究尚未结束')
  const row=dataset.rows[i]
  if(!row.project)print('这次启动没有在首次交付后预约新项目。')
  else{
    if(!Object.hasOwn(row.branches,arm))throw Error('选择 S、R、X 或 U')
    const res=await investigate(lab.store,row.project,arm,(j,req)=>show('trial-'+i+'-'+arm+'-'+j,req))
    assert.deepEqual(res.data,row.branches[arm])
    print('主动验证 '+res.data.effort+' · 实际提交扩展 '+res.data.attached+' · 事件 '+res.data.head)
    print('以下为独立的事后来源复核，不计入持续工作。')
    const response=await show('recall-'+i+'-'+arm,res.auditRequest)
    const check=provenance(response,res.truth)
    assert.deepEqual(check,row.audit[arm])
    print('来源和启动权限均识别正确 '+check.both)
  }
}else if(study==='06e'){
  const t=Number(round)
  if(![3,5].includes(t)||!['B','E','C0'].includes(arm))throw Error('选择 B、E 或 C0 及第 3 或 5 次访问')
  const data=await read(join(path,'window-'+t+'.json'))
  if(!data)throw Error('尚未收到该时段的记录')
  const base=await read(join(path,'base-'+t+'.json'))
  const row=data.rows[i]
  const account=base.rows[i].account
  const pulse=event(i,t)
  const view=(await lab.store.read(account.view)).summary
  const ctx=arm==='C0'?await liveContext(lab.store,view,account,pulse):
    (await receiptContext(lab.store,view,account,pulse,arm==='E')).context
  const key=arm==='B'&&row.shared?'E':arm
  if(key!==arm)print('没有未结目标，按设计与 E 共用相同输入下的决定。')
  const output=await visit({store:branchStore(lab.store,account.head,view),account,pulse,policy:'history',
    ask:(j,req)=>show('w'+t+'-'+i+'-'+key+'-'+j,replaceOpening(req,ctx))})
  assert.deepEqual(output,row[arm])
  print('恢复原结果 '+output.returned+' · 新增交付 '+output.changed+' · 事件 '+output.next.head)
}else if(study==='06d'){
  const base=await read(join(runs,'compact-clock','base.json'))
  const data=await read(join(path,'study.json'))
  if(!data)throw Error('尚未结束')
  const row=data.rows.find(r=>r.i===i)
  if(!row)throw Error('未进入有原目标的队列')
  const a=base.rows[i],pulse=event(i,1)
  const snap=await lab.store.read(a.view)
  const ctx=rephrase(await liveContext(lab.store,snap.summary,a,pulse),a.orig,arm)
  const result=await visit({store:branchStore(lab.store,a.head,snap.summary),account:a,pulse,policy:'history',
    ask:(j,req)=>show('probe-'+i+'-'+arm+'-'+j,replaceOpening(req,ctx))})
  assert.deepEqual(result,row.branches[arm])
  print('新增交付 '+result.changed+' · 恢复原结果 '+result.returned+' · 事件 '+result.next.head)
}else if(study==='06'){
  const t=Number(round), p=({H:'history',M:'indexed',C:'compact'})[arm]
  if(!Number.isInteger(t)||t<1||t>6||!p)throw Error('选择 H、M、C 和观察时段 1 到 6')
  const actual=await read(join(path,'window-'+t+'.json'))
  if(!actual)throw Error('该时段没有完成的记录')
  const before=await read(join(path,t===1?'base.json':'window-'+(t-1)+'.json'))
  const account=t===1?before.rows[i]:before.rows[i][p].next
  const pulse=event(i,t)
  const view=p==='compact'?(await lab.store.read(account.view)).summary:null
  const ctx=view?await liveContext(lab.store,view,account,pulse):null
  const res=await visit({store:view?branchStore(lab.store,account.head,view):lab.store,
    account,policy:view?'history':p,pulse,
    ask:(j,req)=>show('v'+t+'-'+i+'-'+p+'-'+j,view?replaceOpening(req,ctx):req)})
  assert.equal(res.next.head,actual.rows[i][p].next.head)
  print('新增交付 '+res.changed+' · 恢复原结果 '+res.returned+' · 事件 '+res.next.head)
}else{
  if(study==='07'&&arm==='start')await show('open-'+i,initialRequest(i))
  else{
    const studyData=await read(join(path,'study.json'))
    if(!studyData)throw Error('仍在采集，尚无封存的完整轨迹')
    const rows=studyData.rows
    const r=rows[i]
    if(!r.pick.kind)print('首次没有打开工具，之后无记录。')
    else if(study==='07'||study==='07b'){
      if(!Object.hasOwn(r.paths,arm))throw Error('本工作台没有该分支')
      const ref=arm==='K'&&!r.pick.principle?'H':arm
      const owner=ref==='K'?r:ref==='Y'?rows[r.donor]:null
      const memo=owner?{origin:owner.head,mine:ref==='K',text:owner.pick.principle}:null
      if(ref!==arm)print('没有留下笔记，输入相同，按设计复用 H 分支。')
      const res=await follow(lab.store,r,memo,(j,req)=>show('work-'+i+'-'+ref+'-'+j,req))
      assert.deepEqual(res,r.paths[arm])
      print('实际交付数 '+res.issuances.length+' · 事件 '+res.head)
    }else{
      if(!Object.hasOwn(r.data,arm))throw Error('未找到该分支')
      const res=await covered(lab.store,r,arm,(j,req)=>show('view-'+i+'-'+arm+'-'+j,req))
      assert.deepEqual(res,r.data[arm])
      print('实际新增 '+res.productive+' · 重复 '+res.duplicates+' · 事件 '+res.head)
    }
  }
}
