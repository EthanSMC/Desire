import { condition } from '../src/condition.js'
import { trial, summarize } from '../src/probe.js'

// Reuse the *exact* questions, option orders, seeds, and initial scenes.
// Replace one sentence in the baseline, then add different task feedback.
// Run all three histories including the cases where the source was missing.
export async function contrast(rows, ask) {
  const conditions = {
    plain: '',
    progress: 'The last three checks each revealed a new fact about the question.',
    plateau: 'The last three checks each repeated a known fact about the question.'
  }
  const summary = {}
  const results = {}
  for (const [label, feedback] of Object.entries(conditions)) {
    const output = []
    for (const original of rows) {
      if (original.status !== 'ok') continue
      const replay = await trial(original.index, request => {
        if (!request.options) return original.proposal
        return ask(condition(request, feedback))
      })
      output.push(replay)
    }
    summary[label] = summarize(output)
    results[label] = output
  }
  return { summary, results }
}
