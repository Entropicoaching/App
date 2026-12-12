// Ordre 3923: beskeder og teknik i én tråd pr. atlet. Rækkerne gemmes uændret; sporet er kun et mærke.
export const trackOf = m => (m?.category || 'besked') === 'teknik' ? 'teknik' : 'besked'

export function threadOf(messages) {
  return (messages || [])
    .map((msg, i) => ({ msg, i, track: trackOf(msg) }))
    .sort((x, y) => String(x.msg.created_at || '').localeCompare(String(y.msg.created_at || '')) || x.i - y.i)
    .map(({ msg, track }) => ({ id: msg.id, msg, track }))
}

// Enter laver ny linje; kun Ctrl/Cmd+Enter sender (Send-knappen er den almindelige vej).
export function sendKeyAction(e) {
  if (e.key !== 'Enter' || e.isComposing) return 'ingen'
  return e.ctrlKey || e.metaKey ? 'send' : 'ny-linje'
}
