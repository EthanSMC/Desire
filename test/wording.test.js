import {test} from 'node:test'
import assert from 'node:assert/strict'
import {variants,rephrase} from '../experiments/wording/variants.js'
test('all wording interventions leave the actual outcomes, menu and health test unchanged',()=>{
  for(const origin of ['pattern','access']){
    const line='Effects previously requested by this account for this release without a receipt: '+JSON.stringify([origin])
    const raw={system:'same',prompt:'Source\nHealth\n'+line+'\nmenu\nend'}
    assert.deepEqual(rephrase(raw,origin,'C'),raw)
    for(const a of variants){
      const msg=rephrase(raw,origin,a)
      assert.equal(msg.system,'same')
      assert(msg.prompt.startsWith('Source\nHealth\n')&&msg.prompt.endsWith('menu\nend'))
      if(a==='N')assert(!msg.prompt.includes(origin))
      if(a==='U')assert(msg.prompt.includes(origin==='pattern'?'access':'pattern')&&!msg.prompt.includes(origin))
    }
    assert.throws(()=>rephrase(raw,origin==='pattern'?'access':'pattern','P'))
  }
})
