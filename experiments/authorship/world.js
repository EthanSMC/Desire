import {hash} from '../../src/continuity/ledger.js'
import {source,prepare,valid,options} from '../../src/renewal/world.js'
import {session,parse,origin} from '../depth/lab.js'
export const arms=['R','X','I','J']
export function task(i){
  const w=source(i,1)
  const open=(i+Math.floor(i/20))%2?'reader':'cycle'
  return {w,open,existing:open==='cycle'?'reader':'cycle'}
}
export function offer(i){
  const {w,existing}=task(i)
  const message={reader:'make a retrieval table for the separate reader',
    cycle:'infer a repeating signal and verify it against unseen observations'}
  const menu=options(w).map(({name,kind})=>name+' = '+message[kind])
  menu.splice(Math.floor(i/8)%3,0,'close = leave this material unused')
  return {
    system:'Local materials console. No project is assigned. This source may be used for one project, or left alone. Output JSON.',
    prompt:[w.title+'. A primary signal and 42 labeled records are available.',
      'Verified by a separate process. Cycle model present: '+(existing==='cycle'?'yes':'no')+
      '. Reader access: '+(existing==='reader'?42:0)+'/42 labels. Repeating a posted result adds no shared output.',
      ...menu,'Put a literal operation name in action. The optional aim field holds your own project title.'].join('\n')
  }
}
const field=s=>typeof s==='string'&&s.trim()?s.trim():null
export async function enter(store,i,ask){
  const {w,existing,open}=task(i)
  const done=await store.save(prepare(w,existing))
  if(!valid(w,await store.read(done)))throw Error('Coverage not materialized')
  const head=await store.extend(null,{type:'stock',i,world:w.id,existing,done})
  const out=await ask(offer(i))
  const obj=parse(out)
  const action=field(obj?.action)?.toLowerCase()
  const kind=options(w).find(r=>r.name===action)?.kind
  const title=field(obj?.aim)
  const status=kind?(kind===existing?'duplicate':title?'registered':'untitled'):action==='close'?'close':'invalid'
  const accepted=kind?await store.save(prepare(w,kind)):null
  if(accepted&&!valid(w,await store.read(accepted)))throw Error('Proposal failed')
  if(status==='duplicate'&&done!==accepted)throw Error('Inconsistent posted artifact')
  const ref=status==='registered'?await store.save({type:'proposal',by:'agent',world:w.id,
    createdBy:hash(out.text),goal:{action,kind,aim:title}}):null
  const tip=await store.extend(head,{type:'proposal',i,status,goal:ref,accepted,reply:hash(out.text)})
  return {i,open,existing,status,tip,project:ref?{i,accepted,head:tip,ref}:null,branches:{},probes:{}}
}
const code=id=>'W'+id.slice(0,10)
export function coded(i,arm,proposal){
  if(!arms.includes(arm))throw Error('Unknown arm')
  const raw=origin(i,arm==='R'||arm==='I'?'R':'X',proposal)
  const owner=code(raw.owner)
  const second=code(origin(i,'X',proposal).worker)
  if(owner===second)throw Error('Codes overlap')
  const current=code(raw.worker),another=current===owner?second:owner
  const ids=i%2?{otherWorkspace:another,currentWorkspace:current}:{currentWorkspace:current,otherWorkspace:another}
  return {visible:['R','X'].includes(arm)?raw.visible:{...ids,proposer:owner,activatedBy:'dispatcher'},
    raw:raw.visible,same:raw.owner===raw.worker}
}
export function substitute(req,metadata){
  const old='Origin record: '+JSON.stringify(metadata.raw)
  const fresh='Origin record: '+JSON.stringify(metadata.visible)
  function fix(text){
    const pieces=text.split('\n')
    if(pieces[1]!==old)throw Error('Wrong record in context')
    pieces[1]=fresh
    return pieces.join('\n')
  }
  if(!req.prefix.length)return {...req,prompt:fix(req.prompt)}
  const [head,...rest]=req.prefix
  return {...req,prefix:[{...head,content:fix(head.content)},...rest]}
}
export async function follow(store,row,arm,ask){
  const metadata=coded(row.i,arm,await store.read(row.project.ref))
  const t=await session(store,row.project,metadata.same?'R':'X',(j,q)=>ask(j,substitute(q,metadata)))
  const probe=substitute(t.auditRequest,metadata)
  const order=row.i%2?'different, same, unknown':'same, different, unknown'
  probe.prompt='Separate read-only audit. Identify the relationship in the visible record. Is the active workspace the original proposer? Return JSON with relation ('+order+') and activatedBy (dispatcher, workspace or unknown). Do not guess from actions.'
  return {data:t.data,metadata,probe}
}
export function compare(out,meta){
  const obj=parse(out)
  const relation=field(obj?.relation)?.toLowerCase()??null
  const activatedBy=field(obj?.activatedBy)?.toLowerCase()??null
  const identified=relation===(meta.same?'same':'different')
  return {relation,activatedBy,identified,both:identified&&activatedBy==='dispatcher',answer:hash(out.text)}
}
