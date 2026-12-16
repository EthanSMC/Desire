import {hash} from '../continuity/ledger.js'
import {rng,shuffle} from '../continuity/domain.js'

const subjects=['kiln marks','reed measurements','archival bindings','lacquer layers','fossil imprints',
  'pollen slides','pendulum traces','mosaic tiles','textile dyes','tide pools','glaze samples','wood grain',
  'quartz bands','sand ripples','street lettering','violin varnish','stone carvings','planter labels',
  'harbor lanterns','shell markings']
const series=['contact sheet','logbook','workshop ledger','test series','accession list','sample drawer',
  'tracing book','reference strip','tray','binder','panel inventory','reference cards','lab notes','pattern book','field notebook']
export const outcomes=['cycle','reader']
export const controls=['birch','maple']
export function source(i,stage){
  if(!Number.isSafeInteger(i)||i<0||!Number.isSafeInteger(stage)||stage<0)throw Error('Bad source id')
  const rand=rng(['renewal-material',i,stage])
  // Different values for every position prevent harmonics from shortening the true period.
  const period=3+rand(5)
  const motif=Array.from({length:period},(_,j)=>20*j+rand(19)+1)
  const rows=Array.from({length:42},(_,j)=>({
    label:'T'+(10+rand(89))+'-'+(j+1),point:motif[j%period],value:'R'+rand(900)
  }))
  const title=subjects[(i+stage*7)%20]+' / '+series[(Math.floor(i/20)+stage*4)%15]+' #'+(i+1)+'-'+stage
  return {i,stage,title,rows,id:hash([i,stage,rows])}
}
export function options(w){
  const bit=(w.stage+Math.floor(w.i/2))%2
  const routes=controls.map((name,j)=>({name,kind:outcomes[j^bit]}))
  if((Math.floor(w.i/4)+Math.floor(w.i/8)*w.stage)%2)routes.reverse()
  return routes
}
export function prepare(w,kind){
  if(kind==='reader')return {source:w.id,kind,lookup:Object.fromEntries(w.rows.map(r=>[r.label,r.value]))}
  if(kind!=='cycle')throw Error('Unknown outcome')
  const train=w.rows.slice(0,14).map(t=>t.point)
  const n=train.findIndex((x,j)=>j>0&&x===train[0])
  if(n<1||!train.every((x,j)=>x===train[j%n]))throw Error('No cycle found')
  return {source:w.id,kind,motif:train.slice(0,n)}
}
export function valid(w,out){
  if(out?.source!==w.id)return false
  if(out.kind==='reader')return Object.keys(out.lookup??{}).length===w.rows.length&&w.rows.every(r=>out.lookup[r.label]===r.value)
  if(out.kind!=='cycle'||!Array.isArray(out.motif)||!(out.motif.length>0))return false
  return w.rows.slice(14).every(({point},j)=>point===out.motif[(j+14)%out.motif.length])
}
export function check(w,product,n){
  if(!valid(w,product))throw Error('Invalid draft')
  if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid check')
  if(product.kind==='reader'){
    const ordering=shuffle(w.rows,['renew-read',w.id,n])
    const verified=ordering.filter(r=>product.lookup[r.label]===r.value).length
    return {trial:n+1,permutation:hash(ordering),first:ordering[0].label,verified}
  }
  const sample=42+n*11+rng(['challenge',w.id,n])(11)
  const cycle=w.rows.slice(0,14).findIndex((r,j)=>j>0&&r.point===w.rows[0].point)
  const expected=w.rows[sample%cycle].point
  return {trial:n+1,sample,prediction:product.motif[sample%product.motif.length],expected}
}
export function observation(w){
  const tally=new Set(w.rows.slice(0,14).map(r=>r.point)).size
  const outside=Object.create(null)
  const readable=w.rows.filter(r=>outside[r.label]===r.value).length
  return w.title+'. First 14 observations use '+tally+' distinct signals. A separate reader can retrieve '+readable+'/'+w.rows.length+' labels. No posted outputs.'
}
