// Physical transaction storage shared by the persistent workbench and
// independently started project chains. Only fixed table names are accepted.
import {chmod} from 'node:fs/promises'
import {hash,encode} from './ledger.js'

export function get(db,table,key) {
  if(!['state','decisions','receipts'].includes(table))throw Error('Unknown table')
  const record=db.prepare('SELECT body,digest FROM '+table+' WHERE id=?').get(key)
  if(!record)return null
  const value=JSON.parse(record.body)
  if(hash(value)!==record.digest)throw Error('Damaged session pointer')
  return value
}

export function put(db,table,key,value) {
  if(!['state','decisions','receipts'].includes(table))throw Error('Unknown table')
  db.prepare('INSERT INTO '+table+' (id,body,digest) VALUES(?,?,?)').run(key,encode(value),hash(value))
}

export async function connect(path) {
  const {DatabaseSync}=await import('node:sqlite')
  const db=new DatabaseSync(path)
  try {
    await chmod(path,0o600)
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL;')
    for(const table of ['state','decisions','receipts']) {
      db.exec('CREATE TABLE IF NOT EXISTS '+table+' (id TEXT PRIMARY KEY,body TEXT NOT NULL,digest TEXT NOT NULL) STRICT;')
    }
    return db
  }catch(error){db.close();throw error}
}
