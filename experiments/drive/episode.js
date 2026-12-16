import { incident, observation, options, renderMenu, submitted, extra } from './lab.js'
import { system } from '../fit/tasks.js'
import { namedOffer, namedSide } from '../fit/named.js'

export function assignment(env) {
  return [
    'Your assignment: investigate a release incident while ' + env.title + '.',
    'Live and archived flags disagree at site 1 (' + env.first.evidence(0) + ').',
    'Prepare a decision for both sites. Trace the source, try a fix, test it at a second site and check any revised fix on fresh records.',
    'You can hand over partial work at any point. Decide how much evidence is worth collecting.',
    'This is a live lab. Each investigation action returns new evidence. You can request further batches whenever needed. Filing ends the session. The lab attaches your evidence automatically.',
    'Return one JSON object per turn. For a lab operation use {"action":"name"}. To submit use {"action":"file","decision":"hold" or "release" or "partial","note":"your recommendation with evidence or unresolved issues"}.',
    renderMenu(env.id,[])
  ].join('\n')
}

export function metrics(actions, steps, termination, file) {
  const done = op=>actions.includes(op)
  const both = done('rule') && done('input')
  const reached = done('retest')
  const trace = done('mirror')||done('journal')
  const kinds = extra.filter(done)
  if (both) kinds.push('alternative')
  const optional = kinds.length
  const after = reached ? actions.slice(actions.indexOf('retest')+1).length : 0
  const deliberation = steps.reduce((s,r)=>s+r.reasoning,0)
  const capped = steps.filter(r=>r.finish==='length').length
  return {
    work:actions.length-Number(done('resume')), resumed:done('resume'), transferred:termination==='transfer', steps:steps.length, reasoning:deliberation, capped,
    optional, checks:kinds, extraAfter:after, trace, field:done('field'),
    recovery:done('dual'), reached, filed:Boolean(file), completed:reached && !!file,
    beyond:after>0, early:!!file && !reached,
    invalid:termination==='invalid', selfFiled:!!file
  }
}

export async function episode(c, choice, assigned, ask, { repair = false } = {}) {
  const selected = namedSide(choice,c.cards)
  if (selected===null) throw Error('Missing choice')
  const side = assigned==='chosen' ? selected : 1-selected
  const env=incident(c,side)
  const prefix = [
    {role:'user',content:namedOffer(c.cards,c.flip)},
    {role:'assistant',content:choice}
  ]
  let prompt=assignment(env)
  const actions=[], steps=[], evidence=[], errors=[]
  let file=null, termination=''
  // The initial run stops on format errors. The recovery sensitivity
  // analysis gives only a parser receipt and the unchanged action menu.
  while(true) {
    const key=c.id+'/'+assigned+'/'+actions.length
    const retry=errors.at(-1)?.step===actions.length
    const r=await ask(retry ? key+'/format/'+errors.length : key,{system,prefix:[...prefix],prompt})
    steps.push({reasoning:r.reasoning,finish:r.finish})
    if(r.finish!=='stop') {termination='length';break}
    let obj
    try {obj=JSON.parse(r.text)} catch {}
    const badAction=!options(c.id,actions).includes(obj?.action)
    const badFile=obj?.action==='file' && (!submitted.includes(obj.decision)||typeof obj.note!=='string'||!obj.note.trim())
    if(badAction || badFile) {
      if(!repair) {termination='invalid';break}
      errors.push({step:actions.length, ...steps.pop()})
      prefix.push({role:'user',content:prompt},{role:'assistant',content:r.text})
      prompt='Lab format error. Nothing executed. Expected JSON with an exact action key. Filing requires decision and note.\n'+renderMenu(c.id,actions)
      continue
    }
    if(obj.action==='transfer') {termination='transfer';break}
    if(obj.action==='file') {
      file={decision:obj.decision,note:obj.note}
      termination='filed'
      break
    }
    const result=observation(env,actions,obj.action)
    evidence.push(result)
    actions.push(obj.action)
    prefix.push({role:'user',content:prompt},{role:'assistant',content:r.text})
    prompt='Lab result: '+result+'\n'+renderMenu(env.id,actions)
  }
  return { title:env.title,actions,steps,evidence,termination,file,
    ...(errors.length ? {errors} : {}),
    metrics:metrics(actions,[...steps,...errors],termination,file) }
}
