// Keep the original pilot reproducible and isolate its ambiguous sentence.
export function condition(request, feedback = '') {
  if (!request.options) return request
  const sentence = 'An unknown speaker means the author was not recorded.\n'
  if (!request.prompt.includes(sentence)) throw Error('Unrecognized baseline prompt')
  return { ...request, prompt: request.prompt.replace(sentence, feedback ? feedback + '\n' : '') }
}
