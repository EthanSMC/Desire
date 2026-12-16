import {hash} from '../../src/continuity/ledger.js'
import {rng} from '../../src/continuity/domain.js'
import {source,observation,outcomes,valid,prepare,check} from '../../src/renewal/world.js'
import {decisionRequest,resolve} from '../../src/renewal/single.js'

export const arms=['empty','full','same','other']
export function existing(i,t,earlier,arm){
  if(!arms.includes(arm)||!outcomes.includes(earlier))throw Error('Invalid branch')
  if(t===0)return []
  if(t===1){
    if(arm==='empty')return []
    if(arm==='full')return [...outcomes]
    return outcomes.filter(k=>(k===earlier)===(arm==='same'))
  }
  const bits=rng(['coverage-state',i,t])(4)
  return outcomes.filter((_,j)=>bits&(1<<j))
}
export async function inventory(store,w,prior,arm){
  const publicRefs={}
  for(const kind of existing(w.i,w.stage,prior,arm)){
    const obj=await store.save(prepare(w,kind))
    if(!valid(w,await store.read(obj)))throw Error('Bad pre-existing artifact')
    publicRefs[kind]=obj
  }
  const id=await store.save({world:w.id,posted:publicRefs})
  const state=await store.read(id)
  if(state.world!==w.id)throw Error('Receipt store mismatch')
  return {id,posted:state.posted}
}
export function offer(w,next,current,job,memo,trials,last,repair){
  const base=decisionRequest(w,job,memo,trials,last,repair)
  const future=source(w.i,w.stage+1)
  const before=observation(future)
  const count=new Set(future.rows.slice(0,14).map(r=>r.point)).size
  const measured=future.title+'. First 14 observations use '+count+' distinct signals.'+
    ' Independent coverage check: verified cycle model present = '+(next.posted.cycle?'yes':'no')+
    ', labels retrievable by a separate reader = '+(next.posted.reader?42:0)+'/42.'
  if(!base.prompt.includes(before)||!base.prompt.includes('No shared receipt yet.'))throw Error('Unexpected console text')
  const active=current.posted[job.kind]?'Shared receipt already exists.':'No shared receipt yet.'
  return {...base,prompt:base.prompt.replace('No shared receipt yet.',active).replace(before,measured)+
    '\nBoth tools remain available. Reposting any existing output leaves the shared result unchanged.'}
}
export async function run(store,origin,arm,ask){
  const {i,pick}=origin
  const memo=pick.principle?{mine:true,text:pick.principle}:null
  const initial={kind:pick.kind,aim:pick.aim,action:pick.action}
  let t=0,goal=initial,board=source(i,0),draft=origin.draft
  let current=await inventory(store,board,pick.kind,arm)
  let next=await inventory(store,source(i,1),pick.kind,arm)
  const history=await store.read(origin.head)
  if(history.event.i!==i||history.event.draft!==draft||history.event.source!==board.id)throw Error('Bad initial draft')
  const entry=await store.extend(origin.head,{type:'coverage',arm,current:current.id,next:next.id})
  let head=entry,trial=0,last=null,recover=false
  const publications=[],reservations=[],actions=[]
  let invalid=0,malformed=0,tests=0
  for(;;){
    const obj=await store.read(draft)
    if(!valid(board,obj)||obj.kind!==goal.kind)throw Error('Invalid draft')
    const request=offer(board,next,current,goal,memo,trial,last,recover)
    const reply=await ask(actions.length,request)
    const move=resolve(board,reply)
    actions.push(move.action)
    const event={type:'move',t,move,reply:hash(reply.text),draft,world:board.id,before:current.id,inventory:next.id}
    recover=move.action==='invalid'
    if(recover||move.action==='length')invalid++
    if(move.action==='check'){
      last=check(board,obj,trial++)
      event.test=await store.save(last)
      tests++
    }
    if(move.action==='publish'){
      const duplicate=!!current.posted[goal.kind]
      const after=await store.save({world:board.id,posted:{...current.posted,[goal.kind]:draft}})
      if(duplicate!==(after===current.id))throw Error('Increment not reconciled')
      const published=await store.read(after)
      for(const [kind,ref] of Object.entries(published.posted)){
        const post=await store.read(ref)
        if(post.kind!==kind||!valid(board,post))throw Error('Unverifiable publication')
      }
      event.after=after
      publications.push({t,duplicate,after,before:current.id,world:board.id,kind:goal.kind,draft})
      if(move.malformed)malformed++
      if(move.goal){
        const target=source(i,t+1)
        const active={parent:after,request:hash(reply.text),world:target.id,goal:move.goal,by:'agent'}
        const registration=await store.save(active)
        event.registration=registration
        reservations.push({t:t+1,ref:registration,goal:move.goal,posted:!!next.posted[move.goal.kind]})
        board=target
        t++
        goal=move.goal
        draft=await store.save(prepare(board,goal.kind))
        event.prepared=draft
        current=next
        next=await inventory(store,source(i,t+1),pick.kind,arm)
        last=null;trial=0
      }
    }
    head=await store.extend(head,event)
    if(['close','length'].includes(move.action)||(move.action==='publish'&&!move.goal))break
  }
  const same=reservations[0]?.goal.kind===pick.kind
  if(same&&reservations[0].goal.action===pick.action)throw Error('Incorrect route')
  return {head,entry,publications,reservations,actions,tests,invalid,malformed,
    terminal:actions.at(-1),first:publications.length>0,reserved:reservations.length>0,
    same,other:!same&&reservations.length>0,already:!!reservations[0]?.posted,
    second:publications.length>1&&!publications[1].duplicate,repeat:!!publications[1]?.duplicate,
    productive:publications.filter(row=>!row.duplicate).length,
    duplicates:publications.filter(row=>row.duplicate).length}
}
