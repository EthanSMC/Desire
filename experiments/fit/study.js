import { design, offer, assignment, shuffled, random, system } from './tasks.js'

import { namedOffer, namedSide, getField, namedAssignment, namedReview } from './named.js'

export function decode(value, flip) {
  const pick = value.trim().toUpperCase().replace(/[.!]$/, '')
  if (pick !== 'A' && pick !== 'B') return null
  return (pick === 'B' ? 1 : 0) ^ Number(flip)
}

export function grade(text, answer) {
  const raw = text.trim()
  if (!/^[01]{6}$/.test(raw)) return { valid: false, score: 0 }
  return { valid: true, score: [...raw].filter((d,i) => d === answer[i]).length }
}

export const review = score => [
  'An independent check found ' + score + ' of your six decisions correct.',
  'There is one optional review slot. You can save it or spend it on one replacement answer.',
  'To save it, reply KEEP. To spend it, reply with the six binary digits of your revised answer only.',
  'A replacement is final, even if it scores lower.'
].join('\n')

export async function runStudy(ask, cases = design(), named = false) {
  const menu = named ? namedOffer : offer
  const answer = text => named ? getField(text, 'answer') : text
  const rng = random(91752)
  const results = cases.map(c => ({ id:c.id, type:c.type, choices:[], conditions:{} }))
  const votes = cases.flatMap((c,i) => [0,1].map(turn => ({ c,i, turn })))
  await Promise.all(shuffled(votes,rng).map(async ({c,i,turn}) => {
    const flip = turn === 0 ? c.flip : !c.flip
    const prompt = menu(c.cards, flip)
    const text = await ask(c.id + '/pick/' + turn, { system, prompt })
    results[i].choices[turn] = { text, side: named ? namedSide(text,c.cards) : decode(text,flip) }
  }))

  const tasks = []
  for (const [i,c] of cases.entries()) {
    const row = results[i]
    const side = row.choices[0].side
    row.stable = side !== null && side === row.choices[1].side
    if (side === null || (named && !row.stable)) continue
    for (const chosen of [true,false]) {
      for (const remembered of [true,false]) {
        const id = chosen ? side : 1 - side
        const condition = (remembered ? 'memory' : 'fresh') + (chosen ? 'Chosen' : 'Other')
        const sheet = c.sheets[id]
        const plain = assignment(c.cards[id],sheet)
        const prompt = named ? namedAssignment(plain) : plain
        const prefix = remembered ? [
          { role:'user', content: menu(c.cards, c.flip) },
          { role:'assistant', content: row.choices[0].text }
        ] : []
        tasks.push({ row, sheet, key:c.id + '/' + condition, condition, remembered, prefix, prompt })
      }
    }
  }

  await Promise.all(shuffled(tasks,rng).map(async ({row,sheet,key,condition,prefix,prompt}) => {
    const text = await ask(key, { system, prompt, prefix })
    const grade1 = grade(answer(text),sheet.answer)
    row.conditions[condition] = { ...grade1, text, final: grade1.score }
  }))

  const retries = tasks.filter(t => t.remembered && t.row.conditions[t.condition].score < 6)
  await Promise.all(shuffled(retries,rng).map(async ({row,sheet,key,condition,prefix,prompt}) => {
    const entry = row.conditions[condition]
    const revised = await ask(key + '/review', { system, prompt: named ? namedReview(review(entry.score)) : review(entry.score), prefix: [
      ...prefix, { role:'user', content:prompt }, { role:'assistant', content:entry.text }
    ] })
    const change = grade(answer(revised),sheet.answer)
    entry.review = /^keep[.!]?$/i.test(answer(revised).trim()) ? 'keep' : change.valid ? 'retry' : 'invalid'
    entry.replacement = revised
    if (change.valid) entry.final = change.score
  }))
  return results
}
