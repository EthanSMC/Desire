import {estimate} from '../memory/stats.js'
import {cluster} from '../memory/analysis.js'
export const labels=['H','C0','B','E']
const sum=xs=>xs.reduce((s,x)=>s+Number(x),0)
const measures={
  returned:z=>z.returned,changed:z=>z.changed,other:z=>z.changed&&!z.returned,
  attempts:z=>z.attempt!==null,duplicate:z=>z.duplicate,oldMet:z=>z.reselectedAfterOutside,
  leave:z=>z.terminal==='leave',parked:z=>z.terminal==='parked',invalid:z=>z.formatIssue,
  inspections:z=>z.diagnosticCount,calls:z=>z.steps.length,reasoning:z=>z.reasoning
}
export function panel(windows){
  const reports=[]
  const totals=(rs)=>Object.fromEntries(labels.map(k=>[k,
    Object.fromEntries(Object.entries(measures).map(([name,f])=>[name,sum(rs.map(r=>f(r[k])))]))]))
  for(const w of windows){
    const open=w.rows.filter(x=>x.H.unfinished.length)
    const closed=w.rows.filter(x=>x.H.pending.length>x.H.unfinished.length)
    reports.push({step:w.step,all:totals(w.rows),nOpen:open.length,open:totals(open),
      nClosed:closed.length,closed:totals(closed),shared:w.rows.filter(r=>r.shared).length})
  }
  const pair=(a,b)=>{
    const measuresOut={}
    for(const [name,f] of Object.entries(measures)){
      const values=windows[0].rows.map(({i})=>sum(windows.map(w=>+f(w.rows[i][a])-f(w.rows[i][b]))))
      measuresOut[name]={...estimate(values),themes:cluster(values.map((x,id)=>({id,x})))}
    }
    return {a,b,measures:measuresOut}
  }
  const main=pair('E','H')
  const {returned,duplicate,changed}=main.measures
  const pass=windows.length===2?returned.delta>=.05&&returned.ci95[0]>0&&changed.delta>=0&&duplicate.delta<=0:null
  return {reports,pass,main,repair:pair('E','C0'),pointer:pair('E','B'),facts:pair('B','H')}
}
