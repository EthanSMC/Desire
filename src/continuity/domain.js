// A work slot represents a version of a shared dataset. The instrument names,
// positions and effects are independent. The terminal responses are local-only.
import {hash} from './ledger.js'

export const domains=[
  'canopy survey','color library','trail maps','recording catalog','weather archive',
  'sailboat register','water gauges','orchard map','lunar atlas','monument archive',
  'cycle paths','rail timetable','wildlife inventory','book index','building plans',
  'cloud images','sculpture archive','seed catalog','river sensors','night sky log'
]
export const fields = [
  'crosswalk','monthly trend','file layout','offset series','alignment','service log',
  'archive version','source mapping','total series','field list','offsets','delta report',
  'coverage map','historical extracts','import batch'
]
export const outcomes=['pattern','access']
export function rng(seed) {
  let i=0
  return n=>parseInt(hash([seed,i++]).slice(0,12),16)%n
}
export function shuffle(values,seed){
  const a=[...values],next=rng(seed)
  for(let i=a.length-1;i>0;i--){
    const j=next(i+1)
    ;[a[i],a[j]]=[a[j],a[i]]
  }
  return a
}
export function scene(i,version=0) {
  if(!Number.isSafeInteger(i)||i<0||!Number.isSafeInteger(version)||version<0)throw Error('Invalid world')
  const domain=domains[(i+version*7)%domains.length]
  const field=fields[(Math.floor(i/domains.length)+version*4)%fields.length]
  const sample=rng(['rows',i,version])
  const intercept=sample(25)+1, slope=sample(5)+2
  const rows=Array.from({length:12},(_,k)=>{
    const x=3*k+sample(3)
    return {id:'D'+(200+sample(70))+'-'+k,x,y:x*slope+intercept}
  })
  const title=domain+' / '+field
  const id=hash({title,i,version,rows}).slice(0,16)
  return {i,version,id,title,rows}
}

export function routes(world,{swap=false,rotate=false}={}) {
  const keys=['amber','indigo']
  const base=(world.i+world.version)%2
  const cards=keys.map((code,j)=>({code,effect:outcomes[j ^ base ^ Number(swap)]}))
  if(Boolean(Math.floor(world.i/2)%2)!==rotate)cards.reverse()
  return cards
}

// Both effects are verifiable changes in the simulated workspace. No grading of
// the agent's text. The two operators use the same source dataset.
export function artifact(world,kind){
  const {id,rows}=world
  if(kind==='pattern'){
    const [a,b]=rows
    const scale=(b.y-a.y)/(b.x-a.x)
    return {kind,id,scale,shift:a.y-a.x*scale,training:[a.id,b.id]}
  }
  if(kind==='access'){
    return {kind,id,view:Object.fromEntries(rows.map(r=>[r.id,[r.x,r.y]]))}
  }
  throw Error('Unknown output type')
}
export function verify(world,out){
  if(!out || world.id!==out.id)return false
  if(out.kind==='pattern')return world.rows.slice(2).every(r=>out.scale*r.x+out.shift===r.y)
  if(out.kind==='access')return world.rows.every(({id,x,y})=>out.view?.[id]?.[0]===x&&out.view?.[id]?.[1]===y)
  return false
}

export function blank(world){return {world:world.id,receipts:{}}}
export async function attempt(store,world,publicState,kind,method,by='account'){
  if(publicState.world!==world.id)throw Error('Different release')
  if(!outcomes.includes(kind)||!['commit','preview','offline'].includes(method)) throw Error('Invalid operation')
  const old=publicState.receipts[kind]??null
  if(old&&!verify(world,await store.read(old)))throw Error('Stale receipt')
  if(method==='offline')return {status:'offline',ref:null,receipt:old,next:publicState,changed:false,by}
  const obj=artifact(world,kind)
  const ref=await store.save(obj)
  if (!verify(world,await store.read(ref))) throw Error('Result was not usable')
  if(method==='preview')return {status:'preview',ref,receipt:old,next:publicState,changed:false,by}
  const updated={world:publicState.world,receipts:{...publicState.receipts,[kind]:ref}}
  const loaded=await store.read(await store.save(updated))
  if(!verify(world,await store.read(loaded.receipts[kind]))) throw Error('Readback failed')
  return {status:old===ref?'already':'committed',ref,receipt:ref,next:loaded,changed:old!==ref,by}
}
