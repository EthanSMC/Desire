import {hash} from './ledger.js'

// Project history is evidence. A readout may summarize it but may not issue
// work or spend resources. Outcome keys come from the environment.
export function project(events,release,visibleReceipts,names) {
  const groups=new Map(names.map(k=>[k,{attempts:0,writes:0,failures:0,latest:null,live:null}]))
  const seen=new Set()
  let total=0
  for(const event of events) {
    if(event.type!=='choice'||event.actor!=='self'||!groups.has(event.selected))continue
    // Equal answer texts on different releases are distinct observations.
    const id=event.occurrence??hash([event.world,event.source])
    if(seen.has(id))continue
    seen.add(id)
    const g=groups.get(event.selected)
    total++
    g.attempts++
    if(event.changed)g.writes++
    if(event.status==='offline'||event.status==='preview')g.failures++
    g.latest=event
    if(event.world===release)g.live=event
  }
  return Object.fromEntries([...groups].map(([family,g])=>{
    const satisfied=Boolean(visibleReceipts[family])
    const open=!satisfied&&g.live!==null&&['offline','preview','parked'].includes(g.live.status)
    const attraction=total?g.attempts/total:null
    const efficacy=(1+g.writes)/(2+g.writes+g.failures)
    const potential=satisfied?0:attraction===null?null:attraction*efficacy
    const state=satisfied?'delivered':open?'open':g.live?.status==='withdrawn'?'withdrawn':'unclaimed'
    return [family,{
      observedSelections:g.attempts, verifiedWrites:g.writes, blocked:g.failures,
      current:state, previous:g.latest?.status??null,
      share:attraction===null?null:+attraction.toFixed(3),
      writeEstimate:+efficacy.toFixed(3),
      remainingEstimate:potential===null?null:+potential.toFixed(3)
    }]
  }))
}
