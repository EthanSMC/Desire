// Content-addressed agent state. No clock values in the logical hash.
// Immutable objects are published only after the writer fsyncs a private file.
import {createHash, randomUUID} from 'node:crypto'
import {mkdir,open,link,readFile,unlink} from 'node:fs/promises'
import {join,resolve} from 'node:path'

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value==='object') return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]))
  if (typeof value==='number' && !Number.isFinite(value)) throw Error('Nonfinite value')
  if (value===undefined || typeof value==='bigint' || typeof value==='function') throw Error('Non-JSON value')
  return value
}
export const encode=value=>JSON.stringify(canonical(value))
export const hash=value=>createHash('sha256').update(encode(value)).digest('hex')
export const validRef=id=>typeof id==='string' && /^[a-f0-9]{64}$/.test(id)
export class Store {
  constructor(root) {this.root=resolve(root)}
  path(id){
    if(!validRef(id)) throw Error('Invalid object id')
    return join(this.root,id.slice(0,2),id+'.json')
  }
  async save(data){
    const text=encode(data)
    const id=hash(data), path=this.path(id)
    const folder=join(this.root,id.slice(0,2))
    await mkdir(folder,{recursive:true,mode:0o700})
    const temp=join(folder,'.'+randomUUID())
    const fd=await open(temp,'wx',0o600)
    try {
      try {await fd.writeFile(text+'\n');await fd.sync()}
      finally {await fd.close()}
      try {await link(temp,path)}
      catch(error) {
        if(error.code!=='EEXIST') throw error
        if(await readFile(path,'utf8')!==text+'\n') throw Error('Existing object damaged')
      }
      await syncDirectory(folder)
    } finally {await unlink(temp)}
    return id
  }
  async read(id){
    const text=await readFile(this.path(id),'utf8')
    const item=JSON.parse(text)
    if(hash(item)!==id || encode(item)+'\n'!==text) throw Error('Object digest mismatch')
    return item
  }
  async extend(parent,event){
    if(parent!==null && !validRef(parent)) throw Error('Invalid prior id')
    const prev=parent===null ? null : await this.read(parent)
    if(prev && prev.type!=='event') throw Error('Expected prior event')
    return this.save({type:'event',parent,seq:(prev?.seq??0)+1,event})
  }
  async entries(head){
    const rows=[], seen=new Set()
    let next=head, expected=null
    while(next!==null) {
      if(seen.has(next)) throw Error('Cyclic history')
      seen.add(next)
      const item=await this.read(next)
      if(item.type!=='event' || !Number.isSafeInteger(item.seq) || item.seq<1 ||
        (expected!==null && item.seq!==expected)) throw Error('Broken event history')
      rows.push(item.event)
      expected=item.seq-1
      next=item.parent
    }
    if(expected!==null&&expected!==0) throw Error('Missing history')
    return rows.reverse()
  }
}

export async function syncDirectory(path){
  const dir=await open(path,'r')
  try{await dir.sync()}finally{await dir.close()}
}
