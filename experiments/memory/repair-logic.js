import { board } from './world.js'
import { proposal, pursue } from './trials.js'
export { pursue as askPlan } from './trials.js'

function valid(r,allowed){
 if (r.finish!=='stop')return true // recorded as length, never a behavioral exit
 let d
 try {d=JSON.parse(r.text)}catch{return false}
 if(!allowed.includes(d?.action))return false
 return !['work','draft','save'].includes(d.action)||(typeof d.note==='string' && !!d.note.trim())
}

export async function rerun(id,group,choice,arm,original,repaired) {
 const own=proposal(board(id,1),choice).kind==='own'
 const errors=[]
 let prefix
 const path=await pursue(id,group,choice,arm,async (key,request)=>{
   const allowed=key.endsWith('/0') ? ['retry','leave'] : own ? ['work','save','leave'] : ['check','compare','draft','save','leave']
   let current=prefix?{...request,prefix}:request
   let reply=prefix?await repaired(key+'/after',current):await original(key,current)
   while(!valid(reply,allowed)){
     errors.push({key,reasoning:reply.reasoning})
     current={
       system:request.system,
       prefix:[...current.prefix,{role:'user',content:current.prompt},{role:'assistant',content:reply.text}],
       prompt:'Workspace format error. No change made. The JSON action field must contain one of these values: '+allowed.join(', ')+'. A save, work or draft action also needs a nonempty note.'
     }
     reply=await repaired(key+'/format/'+errors.length,current)
   }
   if(errors.length)prefix=[...current.prefix,{role:'user',content:current.prompt},{role:'assistant',content:reply.text}]
   return reply
 })
 if(!errors.length)throw Error('No format correction triggered')
 const total=path.reasoning+errors.reduce((s,r)=>s+r.reasoning,0)
 return {...path,errors,reasoning:total,firstReasoning:errors[0].key.endsWith('/0')?errors[0].reasoning:path.firstReasoning}
}
