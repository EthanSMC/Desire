import { card, design, kinds, projects, random, sheet, shuffled } from './tasks.js'

function pairs(n) {
  return Array.from({length:n},(_,i)=>
    Array.from({length:n-i-1},(_,j)=>[i,j+i+1])).flat()
}

// Preserve every original item. Balance new decks in blocks of 12. A pair
// of project names can reappear only with a different work requirement.
export function expandedDesign() {
  const all = design()
  const rng = random(172962)
  const titles = pairs(projects.length)
  const previous = new Set(all.filter(c=>c.type==='topic').map(c=>c.projects.join('-')))
  const used = new Set(all.map(c=>c.cards.join('|')))
  const workPool = pairs(kinds.length).map(k => ({
    k, projects:shuffled([...projects.keys()],rng).filter(i=>!used.has(k.map(x=>card(i,x)).join('|')))
  }))
  const decks = Array.from({length:16},()=>shuffled(workPool,rng)).flat()
  const make = (type, p, k) => {
    const cards = p.map((project,i)=>card(project,k[i]))
    const id=all.length
    if(used.has(cards.join('|'))) throw Error('Repeated cards')
    used.add(cards.join('|'))
    all.push({ type,projects:p,kinds:k,id,flip:Boolean(rng(2)),cards,
      sheets:k.map(x=>sheet(x,600000+id*10+x)) })
  }
  let topic=0
  for (let block=0; block<48; block++) {
    const mix=shuffled(['t','t','t','t','t','t','t','w','w','w','w','w'],rng)
    for(const label of mix) {
      if(label==='t') {
        const k = topic++ % kinds.length
        const free = titles.filter(p=>!used.has(p.map(i=>card(i,k)).join('|')))
        const fresh = free.filter(p=>!previous.has(p.join('-')))
        const pool = fresh.length ? fresh : free
        const p = pool[rng(pool.length)]
        previous.add(p.join('-'))
        make('topic',p,[k,k])
      } else {
        const {k,projects:pool} = decks.pop()
        const p = pool.pop()
        make('work',[p,p],k)
      }
    }
  }
  return all
}
