// Exercise the installed command and model services in an isolated in-memory
// session. Only the model transport can read the credential.
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmAdapter } from '@deepseek-ai/dsh-llm'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { createScope } from '@deepseek-ai/dsh-scope'
import * as desire from '../src/index.js'
import { flash, readKey, settings } from './flash-api.js'

const args = process.argv.slice(2).join(' ')
const long = /^(?:investigate [1-9]\d*|(?:event|status|audit|resume|abandon|chain|chain-log|chain-abandon|chain-wake) .+)$/.test(args)
if (args && !long && !/^([1-9]|1[0-2])( blank)?$/.test(args)) throw Error('npm run flash -- investigate 1')
const ctx = new Context()
const receipts = []
let submit
class FlashAdapter extends LlmAdapter {
  async *stream(request) {
    const purpose=request.purpose
    if (!request.messages.length || request.tools?.length ||
        !['desire-probe','desire-choice','desire-investigation','desire-continuity','desire-renewal'].includes(purpose) ||
        request.messages.some(m => m.role==='user' ? m.source.kind!==purpose : m.role!=='assistant')) {
      throw Error('Unexpected request')
    }
    const transcript=request.messages.map(m=>({role:m.role,content:m.content[0].text}))
    submit ??= flash(readKey())
    const r = await submit({
      system:request.system,prompt:transcript.pop().content,prefix:transcript,signal:request.signal,
      json:purpose==='desire-choice',deliberation:['desire-investigation','desire-continuity','desire-renewal'].includes(purpose)
    })
    receipts.push({model:r.model, input:r.input,cached:r.cached,output:r.output})
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: r.text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: r.text } }
    yield { type:'usage',usage:{inputTokens:r.input-r.cached,cacheReadTokens:r.cached,outputTokens:r.output,
      ...(r.reasoning===undefined?{}:{reasoningTokens:r.reasoning})} }
    yield { type: 'finish', reason: { kind: r.finish === 'stop' ? 'stop' : 'max-tokens' } }
  }
}
try {
  await ctx.plugin(CommandRuntime)
  await ctx.plugin(LlmRuntime)
  ctx.llm.registerAdapter(['deepseek'], new FlashAdapter())
  const session = { id: 'desire-local', append(type) {
    if (type !== 'command/run' && type !== 'command/done') throw Error('Unexpected event')
  } }
  const agent = { id: session.id, session, model: { current: () => ({ provider: 'deepseek', model: settings.model }) } }
  await ctx.plugin(Object.assign(inner => { createScope(inner, agent) }, { inject: ['commands'] }))
  await ctx.plugin(desire)
  const input = long ? '/desire ' + args : args ? '/desire probe ' + args : '/desire'
  const { result } = await ctx.commands.execute(agent, input, [], new AbortController().signal)
  console.log(result.text)
  if (result.kind === 'error') process.exitCode = 1
  if (receipts.length) console.log({
    model: receipts[0].model, calls: receipts.length,
    input: receipts.reduce((n, r) => n + r.input, 0),
    cached: receipts.reduce((n, r) => n + r.cached, 0),
    output: receipts.reduce((n, r) => n + r.output, 0)
  })
} finally {
  await ctx.fiber.dispose()
}
