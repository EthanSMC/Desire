import {rng,shuffle} from '../../src/continuity/domain.js'

// Each ID retains its topic (mod 20) and series (floor(i/20) mod 15).
export function initialIds(){
  return Array.from({length:300},(_,j)=>{
    let i=60000+j
    while(rng(['stream-open',i,1])(4)!==3)i+=300
    return i
  })
}
export function followups(records){
  return shuffle(records.filter(x=>x.chain?.waiting),'11R-dormant').map((row,n)=>{
    const i=row.root.i, prior=row.chain.waiting
    const fresh=i+(n%2===0?5000000:6000002)
    return {i,head:row.chain.head,fresh,prior,shared:!prior.note}
  })
}
