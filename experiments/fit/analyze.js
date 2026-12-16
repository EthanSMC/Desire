import { readFile, writeFile } from 'node:fs/promises'
import { report, singleReport } from './statistics.js'

for(const key of ['fit','fit-named','fit-single']) {
  const dir = new URL('../../runs/' + key + '/', import.meta.url)
  const study = JSON.parse(await readFile(new URL('study.json',dir)))
  const results = key === 'fit-single' ? singleReport(study) : report(study)
  await writeFile(new URL('summary.json',dir), JSON.stringify(results,null,2)+'\n',{mode:0o600})
  console.log(key, results.usage)
  console.table(['all','topic','work'].map(group=>{
    const {n,metrics,initial,fresh,interaction,final,validSize}=results[group]
    return {
      group,n,validSize,chosen:metrics.memoryChosen.accuracy,other:metrics.memoryOther.accuracy,
      gap:initial?.delta,low:initial?.interval[0],high:initial?.interval[1],fresh:fresh?.delta,
      extra:interaction?.delta,extraLow:interaction?.interval[0],extraHigh:interaction?.interval[1],afterReview:final?.delta
    }
  }))
}
