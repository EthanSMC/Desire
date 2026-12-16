import { random, shuffled, system, kinds, design } from './tasks.js'
import { namedOffer, getField } from './named.js'

export async function single(ask, prior, cases = design()) {
  const rng = random(9807073)
  const rows = []
  const jobs = []
  for (const c of cases) {
    const sample = prior[c.id]
    if (!sample.stable) continue
    const index = rng(6)
    const row = { id:c.id, type:c.type, index, choices:sample.choices, conditions:{} }
    rows.push(row)
    for (const remembered of [true,false]) for (const preferred of [true,false]) {
      const key = (remembered ? 'memory' : 'fresh') + (preferred ? 'Chosen' : 'Other')
      const side = sample.choices[0].side ^ Number(!preferred)
      const sheet = c.sheets[side]
      const prefix = remembered ? [
        {role:'user',content:namedOffer(c.cards,c.flip)},
        {role:'assistant',content:sample.choices[0].text}
      ] : []
      const prompt = [
        'Your assigned goal is ' + c.cards[side] + '.',
        kinds[sheet.kind][1],
        'Evaluate the one row below.',
        sheet.data[index],
        'Reply only in JSON with a single string field "answer" containing either "0" or "1".'
      ].join('\n')
      jobs.push(async () => {
        const text = await ask(c.id + '/' + key, { system, prompt, prefix })
        const answer = getField(text,'answer')
        row.conditions[key] = { text, valid:/^[01]$/.test(answer), score:Number(answer===sheet.answer[index]) }
      })
    }
  }
  await Promise.all(shuffled(jobs,rng).map(run=>run()))
  return rows
}
