import assert from 'node:assert/strict'
import {test} from 'node:test'
import {board,states,parse,product,render,verify,mapping} from '../experiments/transfer/world.js'

test('new set has two viable and independently checked routes on each of 300 boards',()=>{
  const titles=new Set()
  const tally=[0,0]
  for(let i=0;i<300;i++){
    const w=board(i)
    titles.add(w.title)
    tally[w.lang]++
    assert.notEqual(w.id,board(i,true).id)
    for(const kind of ['family','lookup']){
      const p=product(w,kind)
      assert(verify(w,p))
      assert(!verify(board(i,true),p))
      const broken=kind==='family'?{...p,groups:{}}:{...p,byRow:{}}
      assert(!verify(w,broken))
    }
    const initial=parse(w,{finish:'stop',text:'{"action":"olive"}'},false)
    assert.equal(mapping(i,true).cedar,initial.kind)
    const lines=states.map(k=>render(w,k,initial).prompt.split('\n'))
    for(const line of lines)assert.deepEqual(line.slice(-5),lines[0].slice(-5))
    const pending=lines[1]
    assert.deepEqual([pending[0],pending[1],pending[2],...pending.slice(4)],lines[0])
    assert.equal(pending[3].replace('this account','separate account').replace('本账户','无关账户'),lines[2][3])
    assert(lines[5][3].endsWith('[]'))
  }
  assert.equal(titles.size,300)
  assert.deepEqual(tally,[150,150])
})
