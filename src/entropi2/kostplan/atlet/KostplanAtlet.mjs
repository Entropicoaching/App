import * as React from 'react'

const { createElement: h } = React

// The app's global headings are dark; this view sits on the dark athlete page.
const heading = { color: '#edeae2' }

// 4238: den gamle dagsliste Dagens kostplan (KostplanAtletView) er kodet væk; Spist, Ret gram og kontrol af
// blokerede måltider bor i Ugens måltid (MaaltidHandling.mjs). Planens råd bruges stadig af UpcomingPlan og coachen.
// React renders coach text literally, including angle brackets and line breaks.
// 2461: uden råd i planversionen vises afsnittet slet ikke.
export function PlanAdvice({ text }) {
  if (typeof text !== 'string' || !text.trim()) return null
  return h('section', { 'aria-label': 'Planens råd', style: { marginTop: 24 } },
    h('h2', { style: heading }, 'Planens råd'),
    h('p', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, text))
}
