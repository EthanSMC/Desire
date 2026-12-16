// Compatibility layer for user-facing chains. The registered 07/08
// collectors still execute their original parser, unchanged.
import {hash} from '../continuity/ledger.js'
import {start} from './single.js'

const nonempty=v=>typeof v==='string'&&v.trim()?v.trim():null
export function noteOf(reply){
  if(reply?.finish!=='stop')return {field:null,text:null}
  let raw
  try{raw=JSON.parse(reply.text)}catch{return {field:null,text:null}}
  const fields=[['principle',raw?.principle],['notebook.principle',raw?.notebook?.principle],['notebook',raw?.notebook]]
    .map(([field,value])=>[field,nonempty(value)]).filter(([,v])=>v!==null)
  if(!fields.length)return {field:null,text:null}
  if(new Set(fields.map(([,v])=>v)).size>1)return {field:'conflict',text:null}
  return {field:fields[0][0],text:fields[0][1]}
}

export async function compatibleStart(store,i,reply){
  const root=await start(store,i,reply)
  if(!root.pick.kind)return root
  const note=noteOf(reply)
  if(root.pick.principle===note.text&&note.field!=='conflict')return root
  const previous=await store.read(root.head)
  if(previous.event.reply!==hash(reply.text))throw Error('Notebook source changed')
  const pick={...root.pick,principle:note.text}
  const head=await store.extend(root.head,{type:'notebook-read',i,source:previous.event.source,pick,
    field:note.field,draft:root.draft,reply:previous.event.reply})
  return {...root,head,pick,noteField:note.field}
}
