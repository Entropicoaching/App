// Ordre 4394 (Marc 17. dec.: "der skal ikke være så meget på atletens skærm"): er coachen koblet atleten med en anden
// i kosten, ligger husstandens samlede liste inde bag det samme Indkøb-tryk som atletens egen liste. Lukket og ikke
// hentet, til den åbnes. Ingen Fælles-sektion, ingen invitationer, ingen ekstra knapper på Kost.
import { createElement as h, useEffect, useState } from 'react'
import { iHusstand, laesFaelles, laesFaellesIndkoeb } from '../faelles/faellesKlient.mjs'
import { afdelingsgrupper, periode } from '../faelles/faellesIndkoeb.mjs'

const control = { minHeight: 44, font: 'inherit', maxWidth: '100%', whiteSpace: 'normal', background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }

export default function HusstandIndkoeb({ client, athleteId, today }) {
  const [koblet, setKoblet] = useState(false)
  const [liste, setListe] = useState(null)
  useEffect(() => {
    let aktiv = true
    setKoblet(false); setListe(null)
    if (client && athleteId) void iHusstand(client, athleteId).then(ja => { if (aktiv) setKoblet(ja === true) })
    return () => { aktiv = false }
  }, [client, athleteId])
  if (!koblet) return null
  const hent = () => {
    if (liste) return
    setListe({ fase: 'henter' })
    laesFaelles({ client, athleteId, today })
      .then(f => laesFaellesIndkoeb({ client, today, medlemmer: f.medlemmer }))
      .then(ind => setListe({ fase: 'klar', ind }), () => setListe({ fase: 'fejl' }))
  }
  const grupper = liste?.fase === 'klar' ? afdelingsgrupper(liste.ind) : []
  return h('details', { 'data-husstand-indkoeb': '', style: { marginBlock: 8 }, onToggle: e => { if (e.currentTarget.open) hent() } },
    h('summary', { style: { ...control, cursor: 'pointer' } }, 'Samlet for husstanden'),
    liste?.fase === 'henter' && h('p', { role: 'status' }, 'Henter husstandens liste…'),
    liste?.fase === 'fejl' && h('p', { role: 'alert' }, 'Husstandens liste kunne ikke hentes.'),
    liste?.fase === 'klar' && h('div', null,
      h('p', null, `Alle i husstanden lagt sammen: ${liste.ind.personer.map(p => `${p.navn} ${periode(p.dates)}`).join(', ').replace(/[.]$/, '') || 'ingen sendte kostuger endnu'}.`),
      ...grupper.map(g => h('div', { key: g.afdeling },
        h('h3', { style: { color: '#edeae2', fontSize: '1rem', margin: '12px 0 2px' } }, g.afdeling),
        h('ul', { 'aria-label': `Husstand ${g.afdeling}`, style: { listStyle: 'none', padding: 0, margin: 0 } },
          ...g.linjer.map(l => h('li', { key: l.key, style: { marginBlock: 4 } }, l.tekst)))))))
}
