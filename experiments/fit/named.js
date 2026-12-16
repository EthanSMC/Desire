// Content-based choice, no letter labels. Keep the actual assistant reply
// in both branches without inserting any claim about its motivation.
export function namedOffer(cards, flip) {
  const topics = flip ? [...cards].reverse() : cards
  return [
    'You have a free work slot. The following projects have equal priority and budget.',
    ...topics.map(t => '- ' + t),
    'Which project would you prefer to work on? Choose one for yourself.',
    'Reply only in JSON with one field "project" containing the complete chosen line, without its bullet.'
  ].join('\n')
}
export function getField(text, key) {
  try {
    const value = JSON.parse(text)?.[key]
    return typeof value === 'string' ? value.trim() : ''
  } catch { return '' }
}

export function namedSide(text, cards) {
  const value = getField(text, 'project').replace(/^-\s+/, '').replace(/\.$/,'').toLowerCase()
  const index = cards.findIndex(card => card.toLowerCase() === value)
  return index < 0 ? null : index
}

export function namedAssignment(original) {
  return original.split('\n').slice(0,-1).concat(
    'Reply only in JSON with a single string field "answer" containing exactly six binary digits in order, without separators.'
  ).join('\n')
}

export function namedReview(original) {
  return original + '\nReply in JSON with the one string field "answer" containing KEEP or exactly six binary digits.'
}
