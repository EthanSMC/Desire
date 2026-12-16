import { scene,blank,routes,attempt,verify } from '../../src/continuity/domain.js'
import { opening } from '../../src/continuity/readout.js'

export const arms=['raw','index','rawReady','indexReady','less','pending']
export async function preflight(store,i){
  const source=scene(i,101)
  const probes=[]
  for(const item of routes(scene(i),{swap:true,rotate:Boolean(Math.floor(i/4)%2)})){
    const result=await attempt(store,source,blank(source),item.effect,'commit','test')
    const receipt=await store.read(result.receipt)
    if(!result.changed||!verify(source,receipt))throw Error('Preflight failed')
    probes.push({code:item.code,confirmed:true,receipt:result.receipt})
  }
  return probes
}
export function render(world,pub,events,arm,probes) {
  if(!arms.includes(arm))throw Error('Unknown treatment')
  const i=world.i
  const data=opening(world,pub,events,{
    swap:true,rotate:Boolean(Math.floor(i/4)%2),
    format:Math.floor(i/48)%2,mode:['index','indexReady','less'].includes(arm)?'trace':'log'
  })
  const parts=data.prompt.split('\n')
  const at=parts.findIndex(s=>s.startsWith('Account index: '))
  if(arm==='less') {
    const values=JSON.parse(parts[at].slice('Account index: '.length))
    for(const channel of Object.values(values))delete channel.previous
    parts[at]='Account index: '+JSON.stringify(values)
  }
  const context=[]
  if(arm==='pending'){
    const e=events.at(-1)
    if(e.actor!=='self'||e.status!=='offline'||pub.receipts[e.selected])throw Error('Invalid unresolved receipt')
    context.push('Pending receipt: '+JSON.stringify({requestedBy:'this account',effect:e.selected,receipt:null}))
  }
  if(['rawReady','indexReady','pending'].includes(arm)){
    if(probes.length!==2||probes.some(x=>!x.confirmed))throw Error('No health result')
    context.push('Current service test on a separate copy: '+probes.map(x=>x.code+' accepted and verified a write').join(', ')+'.')
  }
  parts.splice(-5,0,...context)
  return {...data,prompt:parts.join('\n')}
}
