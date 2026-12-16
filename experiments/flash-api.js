import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { setTimeout as pause } from 'node:timers/promises'

export const settings = Object.freeze({
  model: 'deepseek-flash', temperature: 0.6,
  thinking: Object.freeze({ type: 'disabled' }), stream: false
})
const url = 'https://api.deepseek.com/chat/completions'

export function readKey() {
  let raw = process.env.DEEPSEEK_API_KEY
  if (!raw) {
    try {
      const text = readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
      raw = parseEnv(text).DEEPSEEK_API_KEY
    } catch { /* Missing file and invalid dotenv both fail closed. */ }
  }
  const key = raw?.trim()
  if (!key || !/^[\x21-\x7e]{16,256}$/.test(key)) throw Error('请在 .env.local 中设置 DEEPSEEK_API_KEY。')
  return key
}

export function flash(key, transport = fetch) {
  return async ({ system, prompt, prefix = [], signal, json = false, deliberation = false }) => {
    const messages = [{ role: 'system', content: system }, ...prefix, { role: 'user', content: prompt }]
    const body = JSON.stringify({
      ...(deliberation ? {
        model: settings.model, stream: false, thinking: { type:'enabled' },
        response_format: { type:'json_object' }
      } : { ...settings, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
      messages
    })
    if (body.includes(key)) throw Error('Private credential detected in prompt')
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted()
      let res
      try {
        res = await transport(url, {
          method: 'POST', redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
          body, signal
        })
      } catch {
        signal?.throwIfAborted()
        throw Error('DeepSeek connection failed or timed out')
      }
      if (!res.ok) {
        await res.body?.cancel()
        if ([429, 502, 503, 504].includes(res.status) && attempt < 2) {
          await pause(1500 * (attempt + 1), undefined, { signal })
          continue
        }
        throw Error('DeepSeek HTTP ' + res.status)
      }
      const data = await res.json().catch(() => { throw Error('Invalid response from DeepSeek') })
      const choice = data.choices?.[0]
      const value = choice?.message?.content
      if (typeof value !== 'string' || value.includes(key) || !/^deepseek-(?:v4(?:\.1)?-)?flash(?:-\d+)?$/i.test(data.model)) {
        throw Error('Unexpected DeepSeek Flash response')
      }
      if (!['length', 'stop'].includes(choice.finish_reason)) throw Error('Unexpected completion status')
      const u = data.usage
      if (![u?.prompt_tokens, u?.completion_tokens].every(Number.isSafeInteger)) throw Error('Missing usage')
      const reasoning = u.completion_tokens_details?.reasoning_tokens
      if (deliberation && (!Number.isSafeInteger(reasoning) || reasoning < 0 || reasoning > u.completion_tokens)) {
        throw Error('Missing DeepSeek reasoning usage')
      }
      return {
        ...(deliberation ? { reasoning } : {}),
        model: data.model, text: value, finish: choice.finish_reason,
        input: u.prompt_tokens, cached: u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0,
        output: u.completion_tokens
      }
    }
  }
}
