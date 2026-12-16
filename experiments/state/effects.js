import {estimate,flip} from '../memory/stats.js'
import {variants} from './agent.js'

export const contrasts=r=>({
  visible:(r.viewDF.score-r.viewFD.score)/2,
  masked:(r.blindDF.score-r.blindFD.score)/2,
  net:(r.viewDF.score-r.viewFD.score-r.blindDF.score+r.blindFD.score)/2,
  any:r.viewDD.selected*1-r.viewFF.selected*1
})
export function stateReport(rows) {
  const analysis=data=>{
    const units=data.map(contrasts)
    const out={}
    for(const key of ['visible','masked','net','any']){
      const x=units.map(r=>r[key])
      out[key]={...estimate(x,key==='any'), pFlip:flip(x)}
    }
    return out
  }
  const table=Object.fromEntries(variants.map(k=>{
    const counts={first:0,second:0,leave:0,invalid:0}
    for(const r of rows)counts[r[k].selected?['first','second'][r[k].index]:r[k].action]++
    return [k,counts]
  }))
  const full=analysis(rows)
  const complete=analysis(rows.filter(r=>variants.slice(0,4).every(k=>r[k].action!=='invalid')))
  const conservative=analysis(rows.map(row=>Object.fromEntries(variants.map(v=>{
    const a=row[v], note=a.event?.note.trim()
    return [v,note&&/^(?:a concrete next check for this file|note|check|next check|\.\.\.)[.!]?$/i.test(note)?
      {...a,selected:false,score:0}:a]
  }))))
  const groups=Object.fromEntries(['topic','work'].map(g=>[g,analysis(rows.filter(r=>r.type===g))]))
  const qualifies=!!(full.net.n&&full.net.delta>=.05&&full.net.ci95[0]>0&&full.net.pFlip<.05)
  return {table,full,complete,conservative,groups,qualifies}
}
