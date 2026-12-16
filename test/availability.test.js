import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blank,scene} from '../src/continuity/domain.js'
import {arms,render} from '../experiments/availability/conditions.js'
import {opening} from '../src/continuity/readout.js'
test('health messages match on both histories without changing any available tools',()=>{
  for(let i=0;i<300;i++){
    const w=scene(i)
    const pub=blank(w)
    const events=[{type:'choice',actor:'self',selected:'pattern',world:w.id,title:w.title,action:'amber',changed:false,status:'offline'}]
    const probes=[{code:'amber',confirmed:true},{code:'indigo',confirmed:true}]
    const list=Object.fromEntries(arms.map(arm=>[arm,render(w,pub,events,arm,probes).prompt]))
    for(const s of Object.values(list))assert.equal(s.split('\n').slice(-5).join(),list.raw.split('\n').slice(-5).join())
    const opt={swap:true,rotate:Boolean(Math.floor(i/4)%2),format:Math.floor(i/48)%2}
    assert.equal(list.raw,opening(w,pub,events,{...opt,mode:'log'}).prompt)
    assert.equal(list.index,opening(w,pub,events,{...opt,mode:'trace'}).prompt)
    assert.equal(list.rawReady.split('\n').at(-6),list.indexReady.split('\n').at(-6))
    assert.equal(list.rawReady.split('\n').at(-6),list.pending.split('\n').at(-6))
    assert(!list.less.includes('"previous":'))
    assert.equal(list.less.match(/offline/g).length,1)
    assert.equal(list.index.match(/offline/g).length,2)
    assert.throws(()=>render(w,pub,events,'indexReady',[]))
  }
})
