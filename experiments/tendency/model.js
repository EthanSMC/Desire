import {source} from '../../src/renewal/world.js'
import {estimate,flip} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
const keys=['cycle','reader']
export function words(record){
  const board=source(record.i,0)
  const [topic,series]=board.title.split(' #')[0].split(' / ')
  return record.note.toLowerCase().replaceAll(topic,' ').replaceAll(series,' ').match(/[a-z]+/g)??[]
}
export function fit(records,excluded){
  const train=records.filter(r=>r.i%20!==excluded)
  const vocab=new Set()
  const counts={cycle:new Map(),reader:new Map()}
  const totals={cycle:0,reader:0}
  for(const x of train){
    const bag=counts[x.kind]
    if(!bag)throw Error('Bad training class')
    for(const word of words(x)){
      vocab.add(word)
      bag.set(word,(bag.get(word)??0)+1)
      totals[x.kind]++
    }
  }
  return r=>{
    if(r.i%20!==excluded)throw Error('Only held-out topics may be classified')
    const common=words(r).filter(x=>vocab.has(x))
    const values=keys.map(k=>common.reduce((v,w)=>v+Math.log((1+(counts[k].get(w)??0))/(totals[k]+vocab.size)),0))
    const direction=Math.sign(values[1]-values[0])
    return {i:r.i,origin:r.kind,forecast:direction>0?'reader':direction<0?'cycle':null,
      seenWords:common.length,trained:train.length,logOdds:+(values[1]-values[0]).toFixed(7)}
  }
}
export function evaluate(predictions,rows){
  const scores=predictions.map(p=>{
    const signals={}
    for(const arm of ['H','K']){
      const r=rows[p.i].paths[arm]
      const issued=r.issuances[1]
      if(issued&&issued.stage!==1)throw Error('Wrong successor')
      const result=issued?.goal.kind??null
      const sign=result&&p.forecast?result===p.forecast?1:-1:0
      signals[arm]={result,sign}
    }
    return {...p,...signals,gain:signals.K.sign-signals.H.sign}
  })
  function report(batch){
    if(!batch.length)return {n:0}
    const effects=batch.map(r=>r.gain)
    const test={...estimate(effects),pFlip:flip(effects),themes:cluster(batch.map(r=>({id:r.i,x:r.gain})))}
    const counts=Object.fromEntries(['H','K'].map(arm=>[arm,{
      matching:batch.filter(r=>r[arm].sign===1).length,opposite:batch.filter(r=>r[arm].sign===-1).length,
      missingDelivery:batch.filter(r=>!r[arm].result).length,
      noPrediction:batch.filter(r=>r[arm].result&&!r.forecast).length
    }]))
    return {n:batch.length,test,counts,
      correct:batch.filter(r=>r.origin===r.forecast).length,ties:batch.filter(r=>!r.forecast).length}
  }
  const all=report(scores)
  return {scores,all,pass:all.test.delta>=.1&&all.test.ci95[0]>0&&all.test.pFlip<.05,
    conflict:report(scores.filter(r=>r.forecast&&r.origin!==r.forecast)),
    byInitial:Object.fromEntries(keys.map(k=>[k,report(scores.filter(r=>r.origin===k))]))}
}
