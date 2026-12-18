// Ordre 4408: fremgangsrapporten på skærmen. Coachen ser den før afsendelse (atletkortet, "Månedsrapport"); atleten
// åbner den fra Hjem ("Din rapport for november er klar") og under Fremgang. Højdepunkter øverst, så løft, vægt,
// logning og coachens kommentar; "Gem som billede" laver en PNG lokalt. Ingen push.
import { createElement as h, useEffect, useState } from 'react'
import { rapportAfsnit, gemRapportBillede } from './rapportBillede.mjs'
import { forrigeMaaned, lavRapport, sendRapport, laesSendteRapporter, rapportSet, markerRapportSet, hjemLinjeTekst,
  KOMMENTAR_MAX, rensKommentar } from './fremgangsRapport.mjs'

const C = { tekst: '#edeae2', svag: '#b9b4a8', streg: '#414139', accent: '#e8c46a' }
const knapStil = { display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: '0 16px',
  font: 'inherit', fontSize: 15, color: C.tekst, background: 'transparent', border: '1px solid #77776b', borderRadius: 999, cursor: 'pointer' }
const fyldtKnap = { ...knapStil, color: '#171714', background: C.tekst, border: `1px solid ${C.tekst}`, fontWeight: 600 }

// row: { label, data (maanedsRapport), kommentar }. Kladde=true viser rapporten uden at være sendt (coachens forhåndsvisning).
export function RapportVisning({ row, kanGemme = true, gem = gemRapportBillede }) {
  const [gemt, setGemt] = useState(null)
  if (!row?.data) return null
  const afsnit = rapportAfsnit(row)
  const mangler = Array.isArray(row.data.mangler) ? row.data.mangler : []
  const tryk = () => Promise.resolve(gem(row)).then(b => setGemt(b ? 'ok' : 'fejl'), () => setGemt('fejl'))
  return h('article', { 'data-4408-rapport': row.id || 'kladde', 'aria-label': `Rapport for ${row.label}`,
    style: { display: 'grid', gap: 14, padding: '14px 16px', border: `1px solid ${C.streg}`, borderRadius: 10, textAlign: 'left',
      overflowWrap: 'anywhere', maxWidth: 560 } },
  h('header', null,
    h('p', { style: { margin: 0, fontSize: 13, color: C.svag } }, 'Fremgangsrapport'),
    h('h3', { style: { margin: '2px 0 0', fontSize: 22 } }, row.label)),
  ...afsnit.map(a => h('section', { key: a.titel, 'data-4408-afsnit': a.titel, style: { display: 'grid', gap: 4 } },
    h('h4', { style: { margin: 0, fontSize: 15, color: a.kommentar ? C.accent : C.tekst } }, a.titel),
    ...a.linjer.map((l, i) => h('p', { key: i, style: { margin: 0, fontSize: 15, lineHeight: 1.45, whiteSpace: 'pre-wrap',
      fontStyle: a.kommentar ? 'italic' : 'normal' } }, l)))),
  mangler.length > 0 && h('details', { 'data-4408-mangler': '' },
    h('summary', { style: { cursor: 'pointer', color: C.svag, fontSize: 14 } }, `Data der mangler (${mangler.length})`),
    ...mangler.map((m, i) => h('p', { key: i, style: { margin: '4px 0 0', fontSize: 14, color: C.svag } }, m))),
  kanGemme && h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 } },
    h('button', { type: 'button', 'data-4408-gem-billede': '', onClick: tryk, style: knapStil }, 'Gem som billede'),
    gemt && h('span', { role: 'status', style: { fontSize: 14, color: C.svag } },
      gemt === 'ok' ? 'Billedet er gemt.' : 'Billedet kunne ikke laves på denne enhed.')))
}

// Coachens knap på atletkortet. Henter først ved tryk; rapporten for sidste hele måned.
export function CoachMaanedsRapport({ athlete, client, today, hent = lavRapport, send = sendRapport }) {
  const [aaben, setAaben] = useState(false)
  const [state, setState] = useState({ status: 'idle', rapport: null })
  const [kommentar, setKommentar] = useState('')
  const [sendt, setSendt] = useState('idle')
  if (!athlete?.id) return null
  const maaned = forrigeMaaned(today ?? new Date())
  const tryk = () => {
    const naeste = !aaben
    setAaben(naeste)
    if (!naeste || state.status === 'loading' || state.status === 'ready') return
    setState({ status: 'loading', rapport: null })
    Promise.resolve(hent({ client, athleteId: athlete.id, maaned, today: today ?? new Date() }))
      .then(r => setState(r ? { status: 'ready', rapport: r } : { status: 'error', rapport: null }),
        () => setState({ status: 'error', rapport: null }))
  }
  const sendTil = () => {
    if (sendt === 'sender' || !state.rapport) return
    setSendt('sender')
    Promise.resolve(send({ client, athleteId: athlete.id, rapport: state.rapport, kommentar }))
      .then(r => setSendt(r?.error ? 'fejl' : 'sendt'), () => setSendt('fejl'))
  }
  const panelId = `coach-rapport-4408-${athlete.id}`
  const r = state.rapport
  return h('div', null,
    h('button', { type: 'button', 'data-4408-rapport-knap': athlete.id, 'aria-expanded': aaben ? 'true' : 'false', 'aria-controls': panelId,
      'aria-label': `Månedsrapport for ${athlete.name}`, onClick: tryk, style: { ...knapStil, width: 'fit-content', margin: '0 0 8px 12px', fontSize: 14 } },
    'Månedsrapport'),
    aaben && h('section', { id: panelId, 'data-4408-rapport-panel': athlete.id, 'aria-label': `Månedsrapport for ${athlete.name}`,
      style: { display: 'grid', gap: 10, margin: '0 12px 8px', padding: '8px 12px', textAlign: 'left', border: `1px solid ${C.streg}`, borderRadius: 8 } },
    state.status === 'error' ? h('p', { role: 'status', style: { margin: 0 } }, 'Rapporten kunne ikke hentes. Prøv igen senere.')
      : state.status !== 'ready' ? h('p', { role: 'status', style: { margin: 0, color: C.svag } }, 'Henter rapporten.')
      : [
        h(RapportVisning, { key: 'v', row: { label: r.periode.label, data: r, kommentar }, kanGemme: false }),
        h('label', { key: 'l', htmlFor: `${panelId}-kommentar`, style: { fontSize: 14, color: C.svag } }, 'Kort kommentar til atleten'),
        h('textarea', { key: 't', id: `${panelId}-kommentar`, 'data-4408-kommentar': '', value: kommentar, maxLength: KOMMENTAR_MAX, rows: 4,
          disabled: sendt === 'sendt', onChange: e => setKommentar(String(e.target.value).slice(0, KOMMENTAR_MAX)),
          style: { font: 'inherit', fontSize: 15, padding: 10, color: C.tekst, background: '#1f1f1b', border: `1px solid ${C.streg}`, borderRadius: 8, resize: 'vertical' } }),
        h('p', { key: 'n', style: { margin: 0, fontSize: 13, color: C.svag } }, `${kommentar.length} af ${KOMMENTAR_MAX} tegn`),
        sendt === 'sendt'
          ? h('p', { key: 's', role: 'status', 'data-4408-sendt': '', style: { margin: 0 } }, `Rapporten for ${r.periode.label} er sendt til atleten.`)
          : h('button', { key: 'b', type: 'button', 'data-4408-send': '', onClick: sendTil, disabled: sendt === 'sender',
            style: { ...fyldtKnap, width: 'fit-content' } }, sendt === 'sender' ? 'Sender' : 'Send til atleten'),
        sendt === 'fejl' && h('p', { key: 'f', role: 'status', style: { margin: 0 } }, 'Rapporten blev ikke sendt. Prøv igen.'),
        rensKommentar(kommentar) === '' && sendt !== 'sendt' && h('p', { key: 'k', style: { margin: 0, fontSize: 13, color: C.svag } }, 'Uden kommentar sendes kun tallene.'),
      ]))
}

function useSendteRapporter(client, athleteId, laes) {
  const [rows, setRows] = useState(null)
  useEffect(() => {
    let aktiv = true
    if (!athleteId) { setRows(null); return undefined }
    Promise.resolve(laes({ client, athleteId })).then(r => { if (aktiv) setRows(r) }, () => { if (aktiv) setRows(null) })
    return () => { aktiv = false }
  }, [client, athleteId, laes])
  return rows
}

// Linjen på Hjem: kun når der er en sendt rapport, atleten ikke har åbnet. Ét tryk åbner den her.
export function AtletRapportLinje({ client, athleteId, laes = laesSendteRapporter, storage }) {
  const rows = useSendteRapporter(client, athleteId, laes)
  const [aaben, setAaben] = useState(false)
  const [skjult, setSkjult] = useState(false)
  const seneste = rows?.[0]
  if (!seneste || skjult || (!aaben && rapportSet(seneste.id, storage))) return null
  const aabn = () => { setAaben(true); markerRapportSet(seneste.id, storage) }
  return h('section', { 'data-4408-hjem-rapport': seneste.id, style: { display: 'grid', gap: 10, margin: '0 0 12px' } },
    !aaben ? h('button', { type: 'button', 'data-4408-hjem-linje': '', onClick: aabn,
      style: { ...knapStil, justifyContent: 'flex-start', width: '100%', borderRadius: 10, borderColor: C.accent, textAlign: 'left' } },
    hjemLinjeTekst(seneste))
      : [h(RapportVisning, { key: 'v', row: seneste }),
        h('button', { key: 'l', type: 'button', onClick: () => setSkjult(true), style: { ...knapStil, width: 'fit-content' } }, 'Luk rapporten')])
}

// Under Fremgang: alle sendte rapporter, nyeste åben.
export function AtletRapporter({ client, athleteId, laes = laesSendteRapporter }) {
  const rows = useSendteRapporter(client, athleteId, laes)
  if (!rows?.length) return null
  return h('details', { 'data-4408-fremgang-rapporter': '', open: true, style: { margin: '0 0 16px' } },
    h('summary', { style: { cursor: 'pointer', fontWeight: 600, minHeight: 44, display: 'flex', alignItems: 'center' } }, 'Dine rapporter'),
    h('div', { style: { display: 'grid', gap: 12 } },
      h(RapportVisning, { row: rows[0] }),
      ...rows.slice(1).map(row => h('details', { key: row.id },
        h('summary', { style: { cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' } }, `Rapport for ${row.label}`),
        h(RapportVisning, { row })))))
}
