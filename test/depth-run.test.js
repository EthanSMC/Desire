import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdir,copyFile,mkdtemp,rm,readFile,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
const stub=resolve('test/fixtures/depth-mock.cjs.txt')
test('whole offline synthetic pipeline: real successor ledger to depth test to independent attribution audit',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'simulated-depth-fixture-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  for(const folder of ['src/continuity','src/renewal','experiments','experiments/depth','experiments/continuity','experiments/renewal','experiments/fit','experiments/memory']){
    await mkdir(join(dir,folder),{recursive:true})
    for(const f of await readdir(folder,{withFileTypes:true}))if(f.isFile()&&/\.(m?js|py|md)$/.test(f.name))
      await copyFile(join(folder,f.name),join(dir,folder,f.name))
  }
  await copyFile('package.json',join(dir,'package.json'))
  const fixture=join(dir,'fixture.cjs')
  await copyFile(stub,fixture)
  const run=(binary,...args)=>execFileSync(binary,args,{cwd:dir,env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1'},encoding:'utf8'})
  const mock=(...args)=>run(process.execPath,'--import',fixture,...args)
  for(const sub of ['renewal','depth']){
    for(const step of ['prepare','collect'])mock('experiments/'+sub+'/run.js',step)
    run(process.execPath,'--import','./experiments/continuity/readonly.mjs','experiments/'+sub+'/run.js','replay')
    assert.match(run('python3','-B','experiments/'+sub+'/verify.py'),/Verified/)
    mock('experiments/'+sub+'/export.js','export')
  }
  const study=JSON.parse(await readFile(join(dir,'runs/depth/study.json'),'utf8'))
  assert.equal(study.analysis.n,6)
  assert.equal(study.analysis.counts.S.effort,6)
  assert.equal(study.analysis.counts.R.effort,0)
  assert.equal(study.analysis.counts.R.attached,6)
  assert.equal(study.analysis.audit.U.both,6)
  assert.equal(study.auditUsage.calls,24)
  assert.equal(study.decisions.calls,54)
})
