import { contrast } from '../fit/statistics.js'

const average = values => values.length ? values.reduce((s,n)=>s+n,0)/values.length : null
const rnd = v => v === null ? null : Math.round(100*v)/100
const tech = d => ['length','invalid'].includes(d.termination)
const decided = d => d.metrics.resumed || d.metrics.transferred
const discretionary = d => d.metrics.reached
const both = predicate => pair => predicate(pair.chosen) && predicate(pair.other)
const get = key => d => +d.metrics[key]
const arms = ['chosen','other']
const median = xs => {
  const values=[...xs].sort((a,b)=>a-b)
  const n=values.length
  return (values[Math.floor((n-1)/2)] + values[Math.floor(n/2)])/2
}

export function paired(data, measure, unit='rate') {
  if (!data.length) return {n:0}
  const series = arms.map(arm=>data.map(pair=>Number(measure(pair[arm]))))
  if(series.some(a=>!a.every(Number.isFinite))) throw Error('Nonfinite observation')
  const rate = unit==='rate'
  const differences=series[0].map((n,i)=>n-series[1][i])
  const sizes=series.map(a=>a.reduce((s,n)=>s+n,0))
  const report=contrast(differences,rate ? 1 : 100)
  return {
    n:data.length, unit, totals:sizes.map(rnd),
    medians:series.map(median), pairedMedian:median(differences),
    chosen:rnd(average(series[0])*(rate?100:1)), other:rnd(average(series[1])*(rate?100:1)),
    ...report,
    more:differences.filter(d=>d>0).length, same:differences.filter(d=>d===0).length,
    less:differences.filter(d=>d<0).length
  }
}

export function describe(pairs) {
  const resolved=pairs.filter(both(decided))
  const after=pairs.filter(both(discretionary))
  const valid=pairs.filter(both(d=>!tech(d)))
  const returned=pairs.filter(both(d=>d.metrics.resumed))
  const reached=pairs.filter(both(d=>d.metrics.field))
  const finished=pairs.filter(both(d=>d.metrics.completed))
  const bounded = arms.map(arm=>pairs.filter(p=>tech(p[arm])).length)
  const completion=paired(pairs,get('completed'))
  const result={
    n:pairs.length,
    optional:paired(pairs,get('optional'),'checks'),
    optionalValid:paired(valid,get('optional'),'checks'),
    optionalWhenCompleted:paired(finished,get('optional'),'checks'),
    work:paired(pairs,get('work'),'actions'),
    reasoning:paired(pairs,get('reasoning'),'tokens'),
    beforeExit:paired(pairs,d=>d.metrics.reasoning-d.steps.at(-1).reasoning,'tokens'),
    reasoningFinished:paired(finished,get('reasoning'),'tokens'),
    reasoningValid:paired(valid,get('reasoning'),'tokens'),
    reasoningPerCall:paired(pairs,d=>d.metrics.reasoning/d.metrics.steps,'tokens'),
    first:paired(pairs,d=>d.steps[0].reasoning,'tokens'),
    checkpointReasoning:paired(resolved,d=>d.steps[d.actions.indexOf('field')+1].reasoning,'tokens'),
    trace:paired(pairs,get('trace')),
    field:paired(pairs,get('field')),
    resumeAfterField:paired(reached,get('resumed')),
    resumeExplicit:paired(resolved,get('resumed')),
    resume:paired(pairs,get('resumed')),
    transfer:paired(pairs,get('transferred')),
    changeAfterResume:paired(returned,get('recovery')),
    completeAfterResume:paired(returned,get('completed')),
    retest:paired(pairs,get('reached')),
    beyondIfPossible:paired(after,get('beyond')),
    beyond:paired(pairs,get('beyond')),
    early:paired(pairs,get('early')),
    submittedDecision:paired(pairs,d=>d.metrics.completed && ['hold','release'].includes(d.file?.decision)),
    completion,
    completionValid:paired(valid,get('completed')),
    technical:paired(pairs,tech),
    termination:Object.fromEntries(arms.map(a=>[a,Object.fromEntries(
      ['filed','transfer','length','invalid'].map(t=>[t,pairs.filter(p=>p[a].termination===t).length])
    )])),
    optionalTypes:Object.fromEntries(['policy','alternative','audit','stress','compare','replicate'].map(k=>[
      k,paired(pairs,d=>d.metrics.checks.includes(k))
    ]))
  }
  if(pairs.length) {
    const diff = completion.totals[0]-completion.totals[1]
    result.completionBounds=[rnd(100*(diff-bounded[1])/pairs.length),rnd(100*(diff+bounded[0])/pairs.length)]
  }
  return result
}
