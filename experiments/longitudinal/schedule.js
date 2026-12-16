import {pulse} from '../../src/continuity/session.js'
export const releases=[
  ['2026-12-16T10:20:00Z',0,'commit',true],
  ['2026-12-16T13:20:00Z',1,'offline',false],
  ['2026-12-16T17:20:00Z',1,'commit',true],
  ['2026-12-16T23:20:00Z',2,'preview',false],
  ['2026-12-17T05:20:00Z',2,'commit',true],
  ['2026-12-17T07:20:00Z',3,'commit',false]
]
export function event(i,step) {
  if(!releases[step-1])throw Error('Unknown measurement window')
  const [,release,service,swap]=releases[step-1]
  const rotate=(Math.floor(i/4)+step)%2===0
  const receipt=step===5 ? (Math.floor(i/8)%2===0?'access':'pattern') : null
  return pulse({i,release,service,swap,rotate,receipt,arrival:'visit-'+step})
}
