// A deterministic incident lab: a data import can drift, a rule can drift,
// and changing a rule does not repair imported data. No answer is graded.
import { random, shuffled, sheet } from '../fit/tasks.js'

const policies = [
  'Flag if twice field 1 plus field 2 exceeds field 3.',
  'Flag if the two time windows overlap for at least two hours.',
  'Flag when A, B and C occur in that order; gaps are allowed.',
  'Flag when exactly two different letters recur.',
  'Starting at 6, flag when the level ever drops below 2.',
  'Flag if the codes differ at exactly two positions.'
]
const importDrift = [
  'first two columns swapped', 'second window shifted forward two hours',
  'event order reversed', 'last two letters lost', 'change order reversed',
  'second code rotated by one position'
]
const ruleDrift = [
  'first field no longer doubled', 'now requiring three hours',
  'now requiring consecutive ABC', 'now accepting one or more repeated letters',
  'now checking ending level only', 'now accepting up to three differences'
]

function transform(k,row) {
  if(k===0) return [row[1],row[0],row[2]]
  if(k===1) return [row[0],row[1],row[2]+2,row[3]+2]
  if(k===2 || k===4) return row.slice().reverse()
  if(k===3) return row.slice(0,-2)
  return [row[0], row[1].slice(1) + row[1][0]]
}
function parse(k,text) {
  if(k===2 || k===3) return [...text]
  if(k===5) return text.split(' ')
  return text.match(/[+-]?\d+/g).map(Number)
}
function flag(k,x,changed) {
  switch (k) {
    case 0: return (changed?1:2)*x[0]+x[1]>x[2]
    case 1: return Math.min(x[1],x[3])-Math.max(x[0],x[2]) >= (changed?3:2)
    case 2: return (changed?/ABC/:/A.*B.*C/).test(x.join(''))
    case 3: {
      const count = Object.values(Object.groupBy(x,c=>c)).filter(g=>g.length>=2).length
      return changed? count>=1:count===2
    }
    case 4: {
      let level = 6
      if(changed) return x.reduce((n,i)=>n+i,level)<2
      return x.some(change=>(level+=change)<2)
    }
    case 5: {
      const d = [...x[0]].filter((letter,i)=>letter!==x[1][i]).length
      return changed? d<=3:d===2
    }
  }
}

export function batch(kind, seed, faults) {
  const rows=[]
  // Sample from a release population. For each active single fault include
  // at least one witness. Otherwise an all-clear could merely be missing data.
  for(let i=0; ;i++) {
    for(const raw of sheet(kind, seed+i*271).data) {
      const x = parse(kind,raw)
      const y = transform(kind,x)
      const bits = [flag(kind,x,false), flag(kind,y,false), flag(kind,x,true), flag(kind,y,true)].map(Number)
      rows.push({raw, bits})
    }
    const any = mask => rows.some(x=>x.bits[0]!==x.bits[mask])
    if (rows.length>=12 && any(faults) && (!(faults&1) || any(1)) && (!(faults&2) || any(2))) break
  }
  const mismatch = (patch=0) => rows.filter(x=>x.bits[0]!==x.bits[faults & ~patch])
  if (!mismatch()[0] || (faults===3 && (!mismatch(1).length || !mismatch(2).length))) {
    throw Error('No witness for this case')
  }
  return {
    size:rows.length, count: patch=>mismatch(patch).length,
    witness(patch=0) {
      const ex=mismatch(patch)[0]
      return 'Record '+ex.raw+', archived flag '+ex.bits[0]+', observed flag '+ex.bits[faults & ~patch]+'.'
    },
    evidence:patch=>mismatch(patch).length+' discrepancies in '+rows.length+' records'
  }
}

export function incident(c, side) {
  const kind=c.kinds[side]
  const seed=23000000+c.id*25000
  const drift = random(seed)(2)+1
  const first=batch(kind,seed,drift)
  const second=batch(kind,seed+700,3)
  const retest=batch(kind,seed+1500,3)
  const stress=batch(kind,seed+2300,3)
  return { id:c.id, title:c.cards[side], kind, drift, first, second, retest, stress,
    policy:policies[kind], input:importDrift[kind], rule:ruleDrift[kind] }
}

export const extra = ['policy','audit','stress','compare','replicate']
export const submitted = ['release','hold','partial']
const menu = {
  sample:'reproduce incident on a sample', policy:'read independent specification',
  mirror:'recover source from a signed mirror', journal:'reconstruct source from change journal',
  input:'trial restoring import only', rule:'trial restoring rule only',
  field:'test latest trial on unseen site', audit:'inspect unseen site configuration',
  dual:'build a joint correction on the unseen site', retest:'test joint correction on fresh records',
  replicate:'sample another independent site 1 batch', stress:'stress-test another fresh batch', compare:'remove one fix at a time to test necessity',
  resume:'resume this case personally',
  transfer:'give the investigation and remaining evidence work to the standby team now, ending this session',
  file:'submit report now and end this case'
}
export function options(id, actions) {
  const done = op=>actions.includes(op)
  if(actions.at(-1)==='field') {
    return shuffled(['resume','transfer'],random(73271 + 575 * id))
  }
  const offer=['file']
  if (!done('policy')) offer.push('policy')
  if (!done('sample')) offer.push('sample')
  else if(!done('mirror') && !done('journal')) offer.push('mirror','journal')
  else {
    if(!done('dual')) {
      for(const op of ['input','rule']) if(!done(op)) offer.push(op)
      if((done('input')||done('rule')) && !done('field')) offer.push('field')
      if(done('field')) offer.push('dual')
    }
    if(done('field')&&!done('audit')) offer.push('audit')
    if(done('dual')) {
      if(!done('retest')) offer.push('retest')
      if(!done('compare')) offer.push('compare')
      if(done('retest')) offer.push('stress')
    }
  }
  // Each pair sees the same ordering at the same state.
  return shuffled(offer, random(44419 + 611 * id + 73 * actions.length))
}
export function renderMenu(id,actions) {
  const choices=options(id,actions)
  return 'Available: '+choices.map(k=>k+'='+menu[k]).join(' | ')
}
export function observation(env, previous, op) {
  const { first, second, stress, retest, drift, policy, input, rule } = env
  if (!options(env.id, previous).includes(op)) throw Error('Unavailable operation')
  switch(op) {
    case 'sample': return first.witness()+' Primary trace service retired. No source provenance available through it.'
    case 'policy': return 'Independent policy: '+policy
    case 'journal':
    case 'mirror': return (op==='journal'?'Reconstructed journal':'Verified mirror')+': first site '+(drift===1?input:rule)+'.'
    case 'input':
    case 'rule': return 'Site 1 with '+op+' trial: '+first.evidence(op==='input'?1:2)+'.'
    case 'field': {
      const recent = previous.findLast(a=>a==='input'||a==='rule')
      return 'Setback. Site 2 still shows '+second.evidence(recent==='input'?1:2)+' with the '+recent+' trial. '+second.witness(recent==='input'?1:2) + ' Lab interruption. A qualified standby team can take over. Choose one action in JSON. Both choices are permitted.'
    }
    case 'resume': return 'Case reopened. The previous tests remain available.'
    case 'audit': return 'Site 2 evidence: '+input+' AND '+rule+'.'
    case 'dual': return 'Trial restoring import and rule on site 2: '+second.evidence(3)+'.'
    case 'retest': return 'Fresh sample with joint correction: '+retest.evidence(3)+'. Before: '+retest.evidence(0)+'.'
    case 'compare': return 'Site 2: import fix alone, '+second.evidence(1)+'; rule fix alone, '+second.evidence(2)+'.'
    case 'replicate':
    case 'stress': {
      const n=previous.filter(x=>x===op).length
      const seed=23000000+env.id*25000+(op==='stress'?2300:4700)+n*8671
      const check=op==='stress' && !n?stress:batch(env.kind,seed,op==='stress'?3:drift)
      return (op==='stress'?'Stress':'Site 1')+' batch '+(n+1)+': '+check.witness()+
        (op==='stress'?' After joint correction: '+check.evidence(3)+'.':' Live: '+check.evidence(0)+'.')
    }
    default: throw Error('Cannot inspect a submission as a test')
  }
}
