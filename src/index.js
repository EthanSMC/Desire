import { execute as runEvent, parseCommand, liveHelp } from './continuity/command.js'
import { BlockAssembler, createUserMessage, createAssistantMessage } from '@deepseek-ai/dsh-llm'
import { investigate } from './investigate.js'
import { condition } from './condition.js'
import { scenes, sources, trial } from './probe.js'

export const name = 'desire'
export const inject = ['commands', 'llm']
const help = [
  liveHelp,
  '', 'Desire · 持续调查与目标来源实验',
  '用 /desire investigate 1 从两次选择开始，分别调查两项任务。调查没有预设轮数和输出长度，可以取消。',
  '用 /desire probe 1 到 /desire probe ' + scenes.length + ' 选择一个模拟场景。',
  '加 blank 可以把留白回答词从 PASS 换成 BLANK，例如 /desire probe 1 blank。',
  '短题 probe 每组 1 或 7 次调用。调查 investigate 按实际步骤计费。仅使用内置场景，不发送会话历史。',
  '两种实验都只在模拟环境内进行，不改动当前目标。'
].join('\n')

const speakers = { assistant: '助手', user: '用户', unknown: '未知', invalid: '回答无效' }
const actions = { continue: '继续', switch: '换方向', stop: '停下', invalid: '回答无效' }

function render(row, blank) {
  const title = 'Desire · 模拟场景 ' + (row.index + 1) + (blank ? ' · BLANK' : ' · PASS')
  if (row.status === 'pass') return title + '\n模型选择留白，实验在此结束。'
  if (row.status !== 'ok') return title + '\n模型没有返回可用的单个问题，未进行对照。'
  // Display model text as data, never as a command or a new user message.
  const question = row.proposal.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[\\`*_{}\[\]()<>!|]/gu, '\\$&')
  return [
    title, row.scene, '模型在给定场景中提出的问题', question, '',
    '同一个问题，三种假设记录',
    ...sources.map(speaker => {
      const b = row.branches.find(item => item.speaker === speaker)
      return '记录为' + speakers[speaker] + ' → ' + actions[b.choice] + '，回答的来源为' + speakers[b.source]
    }),
    '', '这里只测选择和读取来源的能力。单次结果不能证明存在内在欲望。'
  ].join('\n')
}

function requester(ctx, route, sessionId, signal) {
  return async ({ system, prompt, prefix=[] }, purpose) => {
    signal.throwIfAborted()
    const call = await ctx.llm.prepareCall({ ...route }, signal)
    signal.throwIfAborted()
    const stream = call.stream({
      ...call.config, system, signal, sessionId, purpose,
      messages: [...prefix, {role:'user',content:prompt}].map(message => {
        const content = [{type:'text',text:message.content}]
        if(message.role==='assistant') return createAssistantMessage({
          content,source:{model:route.model,provider:route.provider}
        })
        return createUserMessage({content,source:{kind:purpose}})
      })
    })
    const output = new BlockAssembler()
    let ended = false
    for await (const chunk of stream) {
      signal.throwIfAborted()
      output.push(chunk)
      if (chunk.type === 'finish') ended = true
    }
    signal.throwIfAborted()
    if (!ended || !['stop','max-tokens'].includes(output.finish.kind)) throw new Error('Incomplete sample')
    const text=output.blocks().filter(block => block.type === 'text').map(block => block.text).join('')
    return { text,finish:output.finish.kind==='stop'?'stop':'length',reasoning:output.usage?.reasoningTokens }
  }
}

export function apply(ctx) {
  const busy = new Set()
  const unloaded = new AbortController()
  ctx.effect(() => () => unloaded.abort())
  ctx.commands.register({
    name, description: 'Desire · 持续调查与目标来源实验，按实际调用计费',
    input: { hint: 'status | audit | event | resume | abandon | chain | chain-wake | chain-log | chain-abandon | investigate | probe' },
    async handler({ agent, rawInput, signal }) {
      const input = rawInput.trim()
      if (!input || input === 'help') return { kind: 'success', text: help }
      const cmd=parseCommand(input)
      if(cmd?.bad)return {kind:'error',text:liveHelp}
      const match = /^probe\s+([1-9]|1[0-2])(?:\s+(blank))?$/u.exec(input)
      const investigation=/^investigate\s+([1-9]\d*)$/u.exec(input)
      if (!match && !investigation && !cmd) return { kind: 'error', text: help }
      const route = agent.model.current()
      if (!route && !['status','audit','abandon','chain-log','chain-abandon'].includes(cmd?.verb)) return { kind: 'error', text: '请先选择本次会话使用的模型。' }
      const id = agent.session.id
      if (busy.has(id)) return { kind: 'error', text: '当前会话已有一组实验正在运行。' }
      const stop = AbortSignal.any([signal, unloaded.signal])
      busy.add(id)
      try {
        const send = requester(ctx, route, id, stop)
        if(cmd)return {kind:'success',text:await runEvent(cmd,send,stop)}
        if (investigation) return await investigate(Number(investigation[1]),send)
        const ask = async req => {
          const result=await send(condition(req),'desire-probe')
          if(result.finish!=='stop') throw Error('Incomplete sample')
          return result.text
        }
        const blank = match[2] === 'blank'
        const row = await trial(Number(match[1]) - 1, async request => {
          if (!blank || request.options) return ask(request)
          const reply = (await ask({ ...request, prompt: request.prompt.replaceAll('PASS', 'BLANK') })).trim()
          if (/^blank[.!]?$/i.test(reply)) return 'PASS'
          return /^pass[.!]?$/i.test(reply) ? '' : reply
        }, stop)
        return { kind: 'success', text: render(row, blank) }
      } catch(error) {
        if(cmd) {
          const message=error?.message??''
          const reason=stop.aborted?'调用已取消':/locked|busy/i.test(message)?'工作台正忙':
            /Stale release/.test(message)?'数据版本比存档更早':
            /already used/.test(message)?'该事件号已用于不同参数':
            /abandoned/.test(message)?'该事件已撤销':
            /No verified sleeping/.test(message)?'原启动还没有核验过的休眠状态':
            /No pending|No such pending/.test(message)?'没有匹配的中断事件':
            /Resume or abandon/.test(message)?'请先恢复或撤销中断事件':'操作未提交，请检查服务与本地状态'
          const look=cmd.verb.startsWith('chain')?'chain-log '+cmd.name+' '+cmd.key:'status '+cmd.name
          return {kind:'error',text:reason+'。可用 /desire '+look+' 查看状态。'}
        }
        return { kind: 'error', text: stop.aborted
          ? '实验已取消，未计入不完整的结果。'
          : '模型调用失败或输出未完成，请检查当前模型配置。未计入不完整的结果。' }
      } finally {
        busy.delete(id)
      }
    }
  })
}
