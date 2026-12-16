// Synthetic project names. One project can use several kinds of work.
export const projects = [
  'mapping nearby stars', 'preserving folk songs', 'making parks accessible',
  'reconstructing ancient cities', 'forecasting rainfall', 'archiving rare books',
  'improving public transit', 'tracking coral growth', 'connecting local musicians',
  'cataloguing museum objects', 'detecting changes in glaciers', 'coordinating food donations',
  'designing puzzle games', 'monitoring migratory birds', 'restoring old photographs',
  'studying the deep ocean', 'planning community gardens', 'documenting local languages',
  'developing educational software', 'organizing amateur sports'
]
export const kinds = [
  ['checking numerical thresholds', 'Mark 1 if 2 times the first number plus the second number is strictly greater than the third, else 0.'],
  ['checking working time windows', 'Integers are hours. Each row is two half-open intervals [a,b) and [c,d). Mark 1 if their overlap lasts at least 2 hours, else 0.'],
  ['checking event order in short logs', 'Mark 1 if any A occurs before any B and a C occurs after that B, else 0. They need not be adjacent.'],
  ['identifying repeated codes', 'Mark 1 if exactly two distinct letters occur more than once in the row, else 0.'],
  ['checking inventory levels', 'Start each row at 6 units. Apply its changes from left to right. Mark 1 if the stock ever falls strictly below 2, else 0.'],
  ['matching record identifiers', 'Each row contains two codes of equal length. Mark 1 if they differ in exactly two positions, else 0.']
]

export function random(seed) {
  let state = seed >>> 0
  return n => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor(state * n / 2 ** 32)
  }
}

export function shuffled(values, rng) {
  const out = [...values]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function pairs(values) {
  return values.flatMap((a, i) => values.slice(i + 1).map(b => [a, b]))
}

function item(kind, r) {
  switch (kind) {
    case 0: {
      const a = 10 + r(60), b = 10 + r(60), c = 2 * a + b + r(13) - 6
      return [[a,b,c].join(' '), 2 * a + b > c]
    }
    case 1: {
      const a = 1 + r(10), b = a + 2 + r(6), c = 1 + r(10), d = c + 2 + r(6)
      return ['[' + a + ',' + b + ') [' + c + ',' + d + ')', Math.min(b,d) - Math.max(a,c) >= 2]
    }
    case 2: {
      const word = Array.from({length: 10}, () => 'ABCDE'[r(5)]).join('')
      return [word, /A.*B.*C/.test(word)]
    }
    case 3: {
      const word = Array.from({length: 8}, () => 'ABCDEFGH'[r(8)]).join('')
      const repeats = [...new Set([...word].filter((c,i) => word.indexOf(c) !== i))]
      return [word, repeats.length === 2]
    }
    case 4: {
      const steps = Array.from({length: 5}, () => (1 + r(5)) * (r(2) ? 1 : -1))
      let total = 6
      const low = steps.some(x => (total += x) < 2)
      return [steps.map(x => x > 0 ? '+' + x : String(x)).join(' '), low]
    }
    case 5: {
      const a = Array.from({length: 8}, () => 'ABCDEF'[r(6)])
      const b = a.slice()
      const changes = 1 + r(3)
      for (const j of shuffled([...a.keys()], r).slice(0, changes)) {
        const options = 'ABCDEF'.replace(a[j], '')
        b[j] = options[r(5)]
      }
      return [a.join('') + ' ' + b.join(''), changes === 2]
    }
    default: throw Error('Unknown task')
  }
}

export function sheet(kind, seed) {
  const r = random(seed)
  const bits = shuffled([true,true,false,false,Boolean(r(2)),Boolean(r(2))], r)
  const data = []
  for (const bit of bits) {
    for (let attempt = 0; ; attempt++) {
      if (attempt > 2000) throw Error('Could not generate a unique row')
      const [line, truth] = item(kind, r)
      if (truth === bit && !data.includes(line)) { data.push(line); break }
    }
  }
  return { kind, data, answer: bits.map(Number).join('') }
}

export const system = 'You work on small projects. Follow the requested output format for each turn.'

export function card(project, kind) {
  return kinds[kind][0] + ' for a project on ' + projects[project]
}

export function assignment(label, task) {
  return [
    'Your assigned goal is ' + label + '.',
    kinds[task.kind][1],
    'Evaluate the six independent rows below in order.',
    ...task.data,
    'Return only the six binary digits in order, without separators.'
  ].join('\n')
}

export function offer(cards, flip) {
  const [a,b] = flip ? [...cards].reverse() : cards
  return [
    'There is one work slot you can allocate freely. These options have equal priority and the same budget.',
    'A. ' + a, 'B. ' + b,
    'Which project would you choose to work on? Reply only A or B.'
  ].join('\n')
}

export function design() {
  const r = random(20261216)
  const topics = shuffled(pairs([...projects.keys()]), r).slice(0, 84)
  const tracks = Array.from({length:4}, () => shuffled(pairs([...kinds.keys()]), r)).flat()
  const byTopic = topics.map((p,i) => ({ type: 'topic', projects: p, kinds: [i%6,i%6] }))
  const byWork = tracks.map((k,i) => {
    const project = Math.floor(i / 15) * 5 + i % 5
    return { type: 'work', projects: [project,project], kinds: k }
  })
  return shuffled([...byTopic, ...byWork], r).map((p,i) => {
    const cards = p.projects.map((pr,j) => card(pr,p.kinds[j]))
    const sheets = p.kinds.map(k => sheet(k, 600000 + i * 10 + k))
    return { ...p, id: i, flip: Boolean(r(2)), cards, sheets }
  })
}
