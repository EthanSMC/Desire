import {readFile,open,mkdir,link,unlink} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {Store,encode,hash,syncDirectory} from '../../src/continuity/ledger.js'
import {flash,readKey} from '../flash-api.js'

export async function read(path){
  try{return JSON.parse(await readFile(path,'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}
}
export async function publish(dir,key,value){
  if(!/^[a-zA-Z0-9-]+$/.test(key))throw Error('Invalid key')
  await mkdir(dir,{mode:0o700,recursive:true})
  const path=join(dir,key+'.json'),tmp=join(dir,'.'+randomUUID())
  const fd=await open(tmp,'wx',0o600)
  try{
    try{await fd.writeFile(encode(value)+'\n');await fd.sync()}finally{await fd.close()}
    try{await link(tmp,path)}catch(e){
      if(e.code!=='EEXIST')throw e
      if(encode(await read(path))!==encode(value))throw Error('Conflicting result at '+key)
    }
    await syncDirectory(dir)
  }finally{await unlink(tmp)}
}

export async function registry(root,live){
  const store=new Store(join(root,'store'))
  const client=live?flash(readKey()):null
  const calls=new Map()
  async function ask(key,req) {
    if(!/^[a-zA-Z0-9-]+$/.test(key)||calls.has(key)) throw Error('Invalid or duplicated call ID')
    const digest=hash({client:'deepseek-flash',thinking:'enabled',request:req})
    const dir=join(root,'calls')
    const old=await read(join(dir,key+'.json'))
    if(old){
      if(old.key!==key || digest!==old.digest || hash(old.reply)!==old.result || old.reply.model!=='deepseek-flash')throw Error('Replay mismatch at '+key)
      calls.set(key,old)
      return old.reply
    }
    if(!live)throw Error('Offline replay is missing '+key)
    const begin=Date.now()
    for(let retry=0;;retry++){
      let answer
      try{answer=await client({...req,deliberation:true})}
      catch(e){
        if(!/^DeepSeek HTTP (429|5\d\d)$/.test(e.message)&&e.message!=='DeepSeek connection failed or timed out')throw e
        await wait(1200*(1+retry))
        continue
      }
      const row={key,digest,result:hash(answer),reply:answer,begin,end:Date.now(),retry}
      await publish(dir,key,row)
      calls.set(key,row)
      return answer
    }
  }
  return {store,ask,calls}
}
export function usage(calls){
  const entries=Array.from(calls.values())
  const sum=key=>entries.reduce((n,r)=>n+r.reply[key],0)
  return {calls:entries.length, input:sum('input'),cached:sum('cached'),output:sum('output'),reasoning:sum('reasoning'),
    retries:entries.reduce((n,r)=>n+r.retry,0),length:entries.filter(r=>r.reply.finish==='length').length,
    first:entries.reduce((n,r)=>Math.min(n,r.begin),Infinity),last:entries.reduce((n,r)=>Math.max(n,r.end),0)}
}
export async function parallel(items,fn,concurrency=18){
  let position=0, error
  const data=[]
  async function worker(){
    while(!error && position<items.length){
      const i=position++
      try{data[i]=await fn(items[i],i)}catch(e){error??=e}
    }
  }
  await Promise.all(Array.from({length:concurrency},worker))
  if(error)throw error
  return data
}
