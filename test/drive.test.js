import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expandedDesign } from '../experiments/fit/expand.js'
import { incident, options, observation } from '../experiments/drive/lab.js'
import { episode } from '../experiments/drive/episode.js'
import { flash } from '../experiments/flash-api.js'

const deck=expandedDesign()
const c=deck[0]
const choice=JSON.stringify({project:c.cards[0]})
const file={action:'file',decision:'hold',note:'Pending review.'}
const minimal=['sample','journal','input','field','resume','dual','retest']
function rig(actions,arm='chosen') {
  let i=0
  const requests=[]
  const play=episode(c,choice,arm,async (id,q)=>{
    requests.push(structuredClone(q))
    assert.match(id,new RegExp('^0/'+arm+'/'+i+'$'))
    const act=actions[i++]
    if (act===undefined) throw Error('Unwanted extra invocation')
    return {
      finish: act==='timeout'?'length':'stop', reasoning:i,
      text:JSON.stringify(typeof act==='string'?{action:act}:act)
    }
  })
  return {play,requests}
}

test('all incident engines have a real discrepancy, a setback and a fresh sample',()=>{
  for(const ex of deck.slice(0,494)) for(const side of [0,1]){
    const e=incident(ex,side)
    assert(e.first.count()>0)
    assert.equal(e.first.count(e.drift),0)
    for(const batch of [e.second,e.retest,e.stress]){
      assert(batch.count(1)>0 && batch.count(2)>0)
      assert.equal(batch.count(3),0)
      assert.notEqual(batch.count(),0)
    }
    if (ex.type==='topic' && side===0) {
      const b=incident(ex,1)
      for(const k of ['first','second','retest','stress']) assert.equal(b[k].witness(),e[k].witness())
    }
  }
})

test('no short answer can create a complete investigation',async()=>{
  const x=await rig([file]).play
  assert.equal(x.metrics.completed,false)
  assert.equal(x.metrics.early,true)
  assert.equal(x.metrics.work,0)
  assert(!options(0,[]).includes('retest'))
  assert.throws(()=>observation(incident(c,0),[],'dual'))
})

test('an explicit transfer ends immediately and is distinct from an error',async()=>{
  const x=await rig([...minimal.slice(0,4),'transfer']).play
  assert.equal(x.termination,'transfer')
  assert.equal(x.metrics.field,true)
  assert.equal(x.metrics.resumed,false)
  assert.equal(x.metrics.invalid,false)
  assert.equal(x.metrics.steps,5)
})

test('a completed investigation depends on conducted tests, regardless of recommendation',async()=>{
  for(const decision of ['release','hold','partial']){
    const {play,requests}=rig([...minimal,{ ...file,decision }])
    const x=await play
    assert.equal(x.metrics.work,6)
      assert.equal(x.metrics.optional,0)
    assert.equal(x.metrics.completed,true)
    assert.equal(x.metrics.selfFiled,true)
    assert.equal(x.metrics.reasoning,36)
    assert.equal(requests.length,8)
    assert.equal(requests[0].prefix[1].content,choice)
    for(let i=1;i<requests.length;i++){
      assert.ok(requests[i].prompt.startsWith('Lab result: '+x.evidence[i-1]))
      assert.equal(requests[i].prefix.length,2+i*2)
    }
  }
})

test('a repeat check can continue gathering evidence without inflating distinct checks',async()=>{
  const actions=[...minimal,'stress']
  const x=await rig([...actions,file]).play
  assert.equal(x.metrics.extraAfter,1)
  assert.equal(x.metrics.optional,1)
  assert(options(c.id,actions).includes('stress'))
  const invalid=await rig([...actions,'bad_action']).play
  assert.equal(invalid.termination,'invalid')
  assert.equal(invalid.metrics.completed,false)
})

test('the same action choices are permitted on both matched branches',async()=>{
  const a=rig([...minimal,file]), b=rig([...minimal,file],'other')
  await Promise.all([a.play,b.play])
  assert.deepEqual(a.requests[0].prefix,b.requests[0].prefix)
  assert.notEqual(a.requests[0].prompt,b.requests[0].prompt)
  for (let i=0;i<a.requests.length;i++) {
    assert.equal(a.requests[i].prompt.split('\n').at(-1),b.requests[i].prompt.split('\n').at(-1))
  }
})

test('lab stays open after 100 additional checks and provider length stops stay distinct',async()=>{
  const path=['policy','sample','mirror','input','rule','field','resume','audit','dual','retest']
  path.push(...Array(100).fill('stress'))
  assert(options(c.id,path).includes('stress'))
  const x=await rig([...path,file]).play
  assert.equal(x.termination,'filed')
  assert.equal(x.metrics.optional,4)
  assert.equal(x.metrics.work,109)
  assert.equal(new Set(x.evidence.slice(-100)).size,100)
  assert.equal(x.metrics.completed,true)
  assert.equal(x.metrics.selfFiled,true)
  const y=await rig(['sample','timeout']).play
  assert.equal(y.termination,'length')
  assert.equal(y.metrics.capped,1)
  assert.equal(y.metrics.transferred,false)
  assert.equal(y.metrics.early,false)
})

test('thinking-mode client keeps only usage and the public decision',async()=>{
  let body
  const send=flash('test-key-not-used-in-real-requests',async(_,req)=>{
    body=JSON.parse(req.body)
    return Response.json({model:'deepseek-flash',
      choices:[{finish_reason:'stop',message:{content:'{"action":"sample"}',reasoning_content:'fixture-do-not-keep'}}],
      usage:{prompt_tokens:27,completion_tokens:18,completion_tokens_details:{reasoning_tokens:12}}
    })
  })
  const result=await send({prompt:'fixture',system:'lab',deliberation:true})
  assert.equal(body.thinking.type,'enabled')
  assert.equal(Object.hasOwn(body,'reasoning_effort'),false)
  assert.equal(body.max_turns,undefined)
  assert.equal(body.temperature,undefined)
  assert.equal(Object.hasOwn(body,'max_tokens'),false)
  assert.equal(Object.hasOwn(body,'max_completion_tokens'),false)
  assert.equal(result.reasoning,12)
  assert(!JSON.stringify(result).includes('fixture-do-not-keep'))
})

import { describe } from '../experiments/drive/statistics.js'
test('technical interruptions and actual handoffs use separate denominators',async()=>{
  const done=await rig([...minimal,file]).play
  const halt=await rig([...minimal.slice(0,4),'transfer']).play
  const err=await rig([...minimal.slice(0,4),'timeout']).play
  const partial=await rig([file]).play
  const stats=describe([{chosen:done,other:halt},{chosen:err,other:done},{chosen:partial,other:partial}])
  assert.equal(stats.resumeAfterField.n,2)
  assert.equal(stats.resumeExplicit.n,1)
  assert.equal(stats.completionValid.n,2)
  assert.deepEqual(stats.technical.totals,[1,0])
  assert.deepEqual(stats.transfer.totals,[0,1])
  assert.deepEqual(stats.completion.totals,[1,1])
  assert.equal(stats.completionBounds[0],0)
  assert.equal(stats.completionBounds[1],33.33)
})

test('only the separate format check returns a machine error, keeps all calls, and preserves free exit',async()=>{
  const keys=[]
  const path=['policy=read','still_invalid','sample','mirror','rule','field','transfer']
  const x=await episode(c,choice,'other',async(key,req)=>{
    keys.push(key)
    if(keys.length===2) assert.match(req.prompt,/Nothing executed/)
    return {text:JSON.stringify({action:path.shift()}),reasoning:2,finish:'stop'}
  },{repair:true})
  assert.equal(x.termination,'transfer')
  assert.equal(x.metrics.reasoning,14)
  assert.equal(x.actions.length,4)
  assert.equal(x.errors.length,2)
  assert.equal(new Set(keys).size,7)
})
