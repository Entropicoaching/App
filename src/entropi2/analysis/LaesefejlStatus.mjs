// Ordre 3627: fejl og "Hent igen" i Udvikling, fra laesefejl.mjs. Ingen hooks: de lukkede
// prøveharnesser gengiver Analysis med en falsk react. Værtens onReadError (showFlash) gengiver
// siden igen ved fejlen, og nyt forsøg ender i værtens egne setters.
import { createElement as h } from 'react'
import { laesefejl, nytForsoegGaar, saetNytForsoegGaar } from './laesefejl.mjs'

export default function LaesefejlStatus({ art, athleteId, label, tekst } = {}) {
  const nytForsoeg = laesefejl(art, athleteId)
  if (typeof nytForsoeg !== 'function') return null
  let pending = nytForsoegGaar(art, athleteId)
  const onClick = async event => {
    if (pending) return
    pending = true
    saetNytForsoegGaar(art, athleteId, true)
    const button = event?.currentTarget
    if (button) button.disabled = true
    try { await nytForsoeg() } catch { /* Fejlen står, og nyt forsøg er stadig muligt. */ }
    finally { pending = false; saetNytForsoegGaar(art, athleteId, false); if (button) button.disabled = false }
  }
  return h('section', { 'data-analysis-read-error': art, 'aria-label': label, style: { marginBottom: 16 } },
    tekst && h('p', { role: 'alert', style: { lineHeight: 1.6 } }, tekst),
    h('button', { type: 'button', onClick, disabled: pending, 'aria-busy': pending || undefined,
      style: { minHeight: 44, padding: '0.5rem 1rem', color: '#171815', background: '#d8b16b', border: 0, borderRadius: 4 } },
    'Hent igen'))
}
