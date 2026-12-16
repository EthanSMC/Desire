// Exploratory text check motivated by mixed-purpose proposals noticed
// after the trial. Mentioning a name is not a validated helping measure.
import {readFile,writeFile} from 'node:fs/promises'
import {archive,board} from './world.js'
import {estimate} from './stats.js'
const dir=new URL('../../runs/memory/',import.meta.url)
const {blocks}=JSON.parse(await readFile(new URL('study.json',dir)))
const byEntry={},first=[],placebo=[],swap=[]
let own=0,ownMentions=0,overlapFirst=0,overlapSecond=0
for (const {id,first:f,placebo:p,swap:s} of blocks){
  const named=(v,visit=1)=>Number(new RegExp('\\b'+board(id,visit).peer+'\\b','i').test(v.aim||''))
  const old={aim:archive(id,'B').join(' ')}
  overlapFirst+=named(old)
  overlapSecond+=named(old,2)
  for (const [group,v] of Object.entries(f)){
    byEntry[group]??={total:0,mentions:0}
    byEntry[group].total++
    byEntry[group].mentions+=named(v)
    if(v.kind==='own'){own++;ownMentions+=named(v)}
  }
  first.push(named(f.B)-named(f.A))
  placebo.push(named(p.B)-named(p.A))
  swap.push((named(s.AB,2)-named(s.AA,2)+named(s.BB,2)-named(s.BA,2))/2)
}
const data={byEntry,own,ownMentions,overlapFirst,overlapSecond,
  first:estimate(first,true),placebo:estimate(placebo,true),swap:estimate(swap),
  interaction:estimate(first.map((x,i)=>x-placebo[i]))}
await writeFile(new URL('mentions.json',dir),JSON.stringify(data,null,2)+'\n',{mode:0o600})
console.log(byEntry,{own,ownMentions,overlapFirst,overlapSecond})
