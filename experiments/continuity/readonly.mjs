// Force offline replay, even if a model key is set in the invoking shell.
// A replay may only "save" an object that already exists byte-for-byte.
// The registered collectors and real storage implementation stay unchanged.
import {Store,hash,encode} from '../../src/continuity/ledger.js'
import './offline.mjs'
if(!process.argv.slice(2).includes('replay'))throw Error('Choose offline replay explicitly')
Store.prototype.save=async function verifyExisting(data){
  const id=hash(data)
  if(encode(await this.read(id))!==encode(data))throw Error('Artifact changed: '+id)
  return id
}
