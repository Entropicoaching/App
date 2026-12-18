// Ordre 4408: linjen på Hjem ("Din rapport for november er klar"), kun når coachen har sendt en rapport, som atleten
// ikke har åbnet på denne enhed. Let modul i atletens start: selve rapporten (RapportVisning) hentes først ved tryk.
import { createElement as h, useEffect, useState } from 'react'
import { laesSendteRapporter, rapportSet, markerRapportSet, hjemLinjeTekst } from './rapportLaes.mjs'

const knapStil = { display: 'flex', alignItems: 'center', minHeight: 44, padding: '0 16px', font: 'inherit', fontSize: 15,
  color: '#edeae2', background: 'transparent', border: '1px solid #77776b', borderRadius: 999, cursor: 'pointer' }

export function AtletRapportLinje({ client, athleteId, laes = laesSendteRapporter, storage }) {
  const [rows, setRows] = useState(null)
  const [aaben, setAaben] = useState(false)
  const [skjult, setSkjult] = useState(false)
  // Visningen hentes først ved tryk (egen indlæser; prøveharnesserne stubber 'react' uden lazy og Suspense).
  const [Visning, setVisning] = useState(null)
  useEffect(() => {
    let aktiv = true
    if (aaben && !Visning) import('./RapportVisning.mjs').then(m => { if (aktiv) setVisning(() => m.RapportVisning) }, () => {})
    return () => { aktiv = false }
  }, [aaben, Visning])
  useEffect(() => {
    let aktiv = true
    if (!athleteId) { setRows(null); return undefined }
    Promise.resolve(laes({ client, athleteId })).then(r => { if (aktiv) setRows(r) }, () => { if (aktiv) setRows(null) })
    return () => { aktiv = false }
  }, [client, athleteId, laes])
  const seneste = rows?.[0]
  if (!seneste || skjult || (!aaben && rapportSet(seneste.id, storage))) return null
  const aabn = () => { setAaben(true); markerRapportSet(seneste.id, storage) }
  return h('section', { 'data-4408-hjem-rapport': seneste.id, style: { display: 'grid', gap: 10, margin: '0 0 12px' } },
    !aaben ? h('button', { type: 'button', 'data-4408-hjem-linje': '', onClick: aabn,
      style: { ...knapStil, width: '100%', borderRadius: 10, borderColor: '#e8c46a', textAlign: 'left' } }, hjemLinjeTekst(seneste))
      : [Visning ? h(Visning, { key: 'v', row: seneste })
        : h('p', { key: 'v', role: 'status', style: { margin: 0, color: '#b9b4a8' } }, 'Henter rapporten.'),
      h('button', { key: 'l', type: 'button', onClick: () => setSkjult(true), style: { ...knapStil, width: 'fit-content' } }, 'Luk rapporten')])
}
