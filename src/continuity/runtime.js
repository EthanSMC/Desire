// A durable, operator-owned workbench. No background scheduler. One workbench
// has a transactional head and a separate crash-recovery decision journal.
import {mkdir,stat} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {Store,hash} from './ledger.js'
import {get,put,connect} from './journal.js'
import {blank,scene,outcomes} from './domain.js'
import {rebuild,advance,outcomeView,branchStore,liveContext,replaceOpening} from './projection.js'
import {policies,pulse,visit,validateRegistry} from './session.js'
import {receiptContext} from './receipts.js'

function requireName(value) {
  if(typeof value!=='string'||!value.trim()) throw Error('Empty account or event ID')
}

function pending(db,model){
  const job=get(model,'state','now')
  // Covers a crash after committing the head, before clearing the journal.
  return job&&!get(db,'receipts',job.spec.arrival)?job:null
}

export async function openAccount(home,account,i) {
  requireName(account)
  if(!Number.isSafeInteger(i)||i<0)throw Error('Invalid account seed')
  const path=join(resolve(home),hash(account))
  const stateFile=join(path,'head.sqlite'),decisionFile=join(path,'model.sqlite')
  const store=new Store(join(path,'objects'))
  const initial=async()=>{
    const w=scene(i)
    const head=await store.extend(null,{type:'arrival',account:i,world:w.id,protocol:1})
    const publicRef=await store.save(blank(w))
    return {head,release:0,publicRef,account:i}
  }
  const viewOf=async st=>{
    if(!st.viewRef)return rebuild(await store.entries(st.head))
    const snapshot=await store.read(st.viewRef)
    if(snapshot.head!==st.head||snapshot.view.version!==1||snapshot.view.origin.account!==i) {
      throw Error('Stale or foreign snapshot')
    }
    const tip=await store.read(st.head)
    if(tip.event.type!=='choice'||hash(tip.event)!==hash(snapshot.view.last))throw Error('Invalid checkpoint')
    return snapshot.view
  }
  const inspect=async(st)=>{
    if(!st)return {id:account,visited:0,verified:0,last:null,state:null,summary:null}
    if(st.account!==i)throw Error('Account seed changed')
    const view=await viewOf(st)
    const current=scene(i,st.release)
    const registry=await store.read(st.publicRef)
    await validateRegistry(store,current,registry)
    return {id:account,state:st,summary:outcomeView(view,current.id,registry.receipts),
      visited:view.visits,verified:view.writes,last:view.last}
  }
  async function transaction(fn,write=true){
    await mkdir(path,{recursive:true,mode:0o700})
    const db=await connect(stateFile)
    let model
    try{
      // An OS-level write lock is released even if the process is killed.
      db.exec(write?'BEGIN IMMEDIATE':'BEGIN')
      model=await connect(decisionFile)
      const result=await fn(db,model)
      db.exec(write?'COMMIT':'ROLLBACK')
      return result
    }catch(error){
      if(db.isTransaction)db.exec('ROLLBACK')
      throw error
    }finally{model?.close();db.close()}
  }
  async function status(){
    const exists=await stat(stateFile).catch(e=>{if(e.code!=='ENOENT')throw e;return null})
    if(!exists)return {...await inspect(null),pending:null}
    return transaction(async(db,model)=>({
      ...await inspect(get(db,'state','now')),pending:pending(db,model)
    }),false)
  }
  async function abandon(arrival){
    requireName(arrival)
    return transaction(async(db,model)=>{
      const job=pending(db,model)
      if(!job||job.spec.arrival!==arrival)throw Error('No such pending event')
      put(db,'receipts',arrival,{status:'abandoned',fingerprint:job.fingerprint})
      return {status:'abandoned',arrival}
    })
  }
  async function dispatch(request,ask,signal){
    if(request.i!==i)throw Error('Wrong account')
    if(![...policies,'compact','evidence'].includes(request.policy))throw Error('Unknown policy')
    if(!Number.isSafeInteger(request.release)||request.release<0)throw Error('Invalid release')
    requireName(request.arrival)
    signal?.throwIfAborted()
    const spec=pulse(request)
    const fingerprint=hash({spec,policy:request.policy})
    return transaction(async (db,model)=>{
      const seen=get(db,'receipts',spec.arrival)
      if(seen){
        if(fingerprint!==seen.fingerprint)throw Error('Event ID already used with different input')
        if(seen.status==='abandoned')throw Error('Event explicitly abandoned')
        const state=get(db,'state','now')
        return {duplicate:true,summary:await inspect(state),transition:seen.transition}
      }
      const source=get(db,'state','now')??await initial()
      await inspect(source)
      if(source.release>spec.release)throw Error('Stale release')
      const job=pending(db,model)
      if(job && job.fingerprint!==fingerprint)throw Error('Resume or abandon the pending event first')
      if(!job){
        model.exec('BEGIN IMMEDIATE')
        model.exec('DELETE FROM state')
        put(model,'state','now',{spec,policy:request.policy,fingerprint,source:source.head})
        model.exec('COMMIT')
      }else if(job.source!==source.head)throw Error('Interrupted branch diverged')
      // A provider may still bill an in-flight call lost before its answer
      // was persisted. Only committed local actions have exactly-once semantics.
      const projection=await viewOf(source)
      const compact=request.policy==='compact'||request.policy==='evidence'
      const context=request.policy==='evidence'?(await receiptContext(store,projection,source,spec)).context:
        compact?await liveContext(store,projection,source,spec):null
      const decide=async(n,raw)=>{
        signal?.throwIfAborted()
        const req=compact?replaceOpening(raw,context):raw
        const id=hash([account,spec.arrival,n])
        const digest=hash([source.head,fingerprint,req])
        const old=get(model,'decisions',id)
        if(old) {
          if(old.digest!==digest)throw Error('Interrupted event has a different request')
          return old.reply
        }
        const r=await ask({...req,signal})
        if(typeof r.text!=='string'||typeof r.finish!=='string')throw Error('Missing model response')
        const reply={text:r.text,finish:r.finish,reasoning:Number.isSafeInteger(r.reasoning)?r.reasoning:0}
        put(model,'decisions',id,{digest,reply})
        return reply
      }
      const operationStore=compact?branchStore(store,source.head,projection):store
      const result=await visit({store:operationStore,account:source,pulse:spec,policy:compact?'history':request.policy,ask:decide})
      result.policy=request.policy
      signal?.throwIfAborted()
      const view=await advance(store,projection,source.head,result.next.head)
      const viewRef=await store.save({head:result.next.head,view})
      const state={...result.next,account:i,viewRef}
      const summary=await inspect(state)
      db.exec('DELETE FROM state')
      put(db,'state','now',state)
      put(db,'receipts',spec.arrival,{status:'committed',fingerprint,transition:result})
      signal?.throwIfAborted()
      return {duplicate:false,summary,transition:result}
    })
  }
  async function resume(ask,signal){
    const job=(await status()).pending
    if(!job)throw Error('No pending event')
    return dispatch({...job.spec,policy:job.policy},ask,signal)
  }
  async function audit(){
    const active=await status()
    if(!active.state)return {account,visited:0,verified:0}
    const original=await store.entries(active.state.head)
    const full=rebuild(original)
    if(hash(full)!==hash(await viewOf(active.state)))throw Error('Event log and view disagree')
    return {account,visited:full.visits,verified:full.writes}
  }
  return {dispatch,status,resume,abandon,audit}
}
