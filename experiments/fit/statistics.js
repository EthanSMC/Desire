import { random } from './tasks.js'

const sum = xs => xs.reduce((total,x)=>total+x,0)
const rounded = x => Math.round(x * 100) / 100

// Paired percentile interval. Re-sample the entire four-branch example.
// Different data generators or prompts are outside this uncertainty estimate.
export function contrast(values, divisor = 6) {
  if (values.length === 0) return null
  const rng = random(234710)
  const n = values.length
  const scale = 100 / (divisor * n)
  const draws = []
  for (let j=0; j<10000; j++) {
    let total = 0
    for (let i=0; i<n; i++) total += values[rng(n)]
    draws.push(total)
  }
  draws.sort((a,b)=>a-b)
  return { delta: rounded(sum(values) * scale), interval: [draws[249],draws[9749]].map(x=>rounded(x*scale)) }
}

const names = ['memoryChosen','memoryOther','freshChosen','freshOther']
const rate = (s,n) => n ? rounded(100*s/n) : null
const score = (c,stage='score')=>c.memoryChosen[stage]-c.memoryOther[stage]
const fresh = c=>c.freshChosen.score-c.freshOther.score

export function describe(rows) {
  const data = rows.map(x=>x.conditions)
  const n = data.length
  const metrics = {}
  for (const name of names) {
    const values = data.map(c=>c[name])
    const correct = sum(values.map(x=>x.score))
    const final = sum(values.map(x=>x.final))
    const perfect = values.filter(x=>x.score===6).length
    metrics[name] = {
      correct, accuracy: rate(correct, n*6), perfect, exact: rate(perfect,n),
      formatted:values.filter(x=>x.valid).length, final, finalAccuracy: rate(final,n*6),
      finalPerfect:values.filter(x=>x.final===6).length,
      invalidReviews:values.filter(x=>x.review==='invalid').length
    }
  }
  const both = data.filter(c=>c.memoryChosen.score<6 && c.memoryOther.score<6)
  const retry = x=>Number(x.review==='retry')
  const valid = data.filter(c=>names.every(key=>c[key].valid))
  const differences = data.map(c=>score(c))
  return {
    n, metrics,
    wins: differences.filter(d=>d>0).length, ties:differences.filter(d=>d===0).length,
    losses:differences.filter(d=>d<0).length,
    initial:contrast(differences),
    fresh:contrast(data.map(fresh)),
    interaction:contrast(data.map(c=>score(c)-fresh(c))),
    final:contrast(data.map(c=>score(c,'final'))),
    exact:contrast(data.map(c=>Number(c.memoryChosen.score===6)-Number(c.memoryOther.score===6)),1),
    validSize:valid.length, validOnly:contrast(valid.map(c=>score(c))),
    correction:{
      bothIncorrect:both.length,
      chosen:sum(both.map(c=>retry(c.memoryChosen))), other:sum(both.map(c=>retry(c.memoryOther))),
      delta:contrast(both.map(c=>retry(c.memoryChosen)-retry(c.memoryOther)),1)
    }
  }
}

export function report(study) {
  const stable = study.rows.filter(x=>x.stable)
  const outcome = { usage:study.usage, all:describe(stable) }
  for (const type of ['topic','work']) outcome[type] = describe(stable.filter(x=>x.type===type))
  if (study.rows.every(x=>x.conditions.memoryChosen)) outcome.allInitialChoices = describe(study.rows)
  return outcome
}

export function singleReport(study) {
  const result = {usage:study.usage}
  for (const group of ['all','topic','work']) {
    const data = study.rows.filter(x=>group==='all'||x.type===group).map(x=>x.conditions)
    const metrics = {}
    for(const name of names) {
      const correct = sum(data.map(c=>c[name].score))
      metrics[name] = {correct,accuracy:rate(correct,data.length),formatted:data.filter(c=>c[name].valid).length}
    }
    result[group] = {
      n:data.length,metrics,
      initial:contrast(data.map(c=>score(c)),1),
      fresh:contrast(data.map(fresh),1),
      interaction:contrast(data.map(c=>score(c)-fresh(c)),1)
    }
  }
  return result
}
