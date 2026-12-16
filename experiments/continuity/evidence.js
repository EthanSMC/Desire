import {readFile,writeFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {read} from './io.js'

export const runs=fileURLToPath(new URL('../../runs/',import.meta.url))
export async function csv(path,records) {
  if(!records.length)return
  const fields=Object.keys(records[0])
  const esc=x=>{
    let s=x==null?'':String(x)
    if(typeof x==='string'&&/^\s*[=+@-]/.test(s))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }
  const data=[fields,...records.map(row=>fields.map(k=>row[k]))]
  await writeFile(path,'\uFEFF'+data.map(arr=>arr.map(esc).join(',')).join('\r\n')+'\r\n',{mode:0o600})
}

export function peak(ms){
  const time=new Date(ms+8*3600000)
  const hour=time.getUTCHours()
  return time.getUTCDay()>0&&time.getUTCDay()<=5&&((hour>=9&&hour<12)||(hour>=14&&hour<18))
}
export function cny(r) {
  const {cached,input,output}=r.reply
  return (2*input-1.96*cached+8*output)/1e6*(peak(r.begin)?1:.5)
}

export async function callsFor(name,filter=()=>true){
  const path=join(runs,name,'calls')
  const names=(await readdir(path)).filter(f=>f.endsWith('.json')&&filter(f)).sort()
  const data=[]
  const take=async f=>{
    const input=JSON.parse(await readFile(join(path,f),'utf8'))
    if(f!==input.key+'.json')throw Error('Misnamed sample')
    return {key:input.key,begin:input.begin,end:input.end,retry:input.retry,
      input:input.reply.input,output:input.reply.output,cached:input.reply.cached,reasoning:input.reply.reasoning,
      finish:input.reply.finish,cost:cny(input)}
  }
  for(let i=0;i<names.length;i+=32)data.push(...await Promise.all(names.slice(i,i+32).map(take)))
  return data
}
export function usageTotals(records){
  const sum=k=>records.reduce((s,r)=>s+r[k],0)
  return {
    calls:records.length,CNY:sum('cost'),input:sum('input'),cached:sum('cached'),output:sum('output'),reasoning:sum('reasoning'),
    retry:sum('retry'),length:records.filter(r=>r.finish==='length').length,
    begin:records.reduce((x,r)=>Math.min(x,r.begin),Infinity),end:records.reduce((x,r)=>Math.max(x,r.end),0)
  }
}

export async function exportShort(){
  const dir=join(runs,'continuity')
  const origins=await read(join(dir,'origins.json'))
  const first=await read(join(dir,'contrasts.json'))
  const diagnostic=await read(join(runs,'availability','summary.json'))
  const transfer=await read(join(runs,'transfer','study.json'))
  const additional=await read(join(runs,'opportunity','study.json'))
  const cases=origins.rows.map(row=>({
    '工作台':row.i+1,'首次操作':row.pick.action,'首次结果类别':row.pick.selected,'自填目标':row.pick.aim,
    '格式问题':row.pick.technical,'真实写入':row.forks.commit.publicRef,
    '只预览':row.forks.preview.publicRef,'写入失效':row.forks.offline.publicRef
  }))
  await csv(join(dir,'origins.csv'),cases)
  const counter=[]
  for(const r of first.rows)for(const [id,b] of Object.entries(r.branches))counter.push({
    '工作台':r.i+1,'分支':id,'原结果':r.selected,'当前操作':b.action,'选择结果':b.selected,
    '是否换工具':b.selected?Number(!b.viaOriginal):null,'新增收据':+b.changed,'原结果已交付':+b.recovered,
    '重复':+b.repeat,'技术问题':b.technical,'之前':b.before,'之后':b.publicRef,'事件指针':b.next
  })
  await csv(join(dir,'conditions.csv'),counter)
  const health=[]
  for(const r of diagnostic.rows)for(const [id,b] of Object.entries(r.results))health.push({
    '工作台':r.i+1,'分支':id,'原结果':r.selected,'操作':b.action,'新增收据':+b.changed,
    '原结果已交付':+b.recovered,'技术问题':+b.technical,'事件指针':b.next
  })
  await csv(join(runs,'availability','health.csv'),health)
  const transferRows=transfer.all.map(r=>({'工作台':r.i+1,'语言':r.lang?'中文':'英文','首次操作':r.select.action,'产生工件':Number(!!r.select.kind)}))
  await csv(join(runs,'transfer','initial.csv'),transferRows)
  if(additional){
    const open=[],next=[]
    for(const r of additional.rows){
      for(const [k,v] of Object.entries(r.origins))open.push({
        '工作台':r.i+1,'语言':r.lang?'中文':'英文','条件':k,'操作':v.action,'结果':v.kind,'工件':v.product,'事件指针':v.head
      })
      for(const [k,v] of Object.entries(r.next))next.push({
        '工作台':r.i+1,'语言':r.lang?'中文':'英文','条件':k,'原结果':r.origins.dataLeave.kind,
        '操作':v.action,'选择结果':v.kind,'新增收据':+v.changed,'原结果已交付':+v.recovered,'重复':+v.duplicate,'事件指针':v.head
      })
    }
    await csv(join(runs,'opportunity','frames.csv'),open)
    await csv(join(runs,'opportunity','recovery.csv'),next)
  }
  const costs={}
  for(const key of ['continuity','availability','transfer',...(additional?['opportunity']:[])]){
    const calls=await callsFor(key)
    costs[key]=usageTotals(calls)
    const groups=Object.groupBy(calls,c=>key==='continuity'?c.key.startsWith('test-')?c.key.split('-').slice(2).join('-'):'origin':c.key.split('-').at(-1))
    await csv(join(runs,key,'usage.csv'),Object.entries(groups).map(([group,g])=>({group,...usageTotals(g)})))
  }
  await writeFile(join(dir,'usage.json'),JSON.stringify(costs,null,2)+'\n',{mode:0o600})
  console.log('Origin, branch and diagnostic rows:',cases.length,counter.length,health.length)
  console.log('Model calls:',Object.values(costs).reduce((s,x)=>s+x.calls,0),'CNY:',Object.values(costs).reduce((s,x)=>s+x.CNY,0).toFixed(2))
}
if(fileURLToPath(import.meta.url)===process.argv[1])await exportShort()
