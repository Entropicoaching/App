// Ordre 4394 (Marc 17. dec.: "det skal være noget jeg bag scenen kobler atleter sammen med kost skillen"):
// coachen kobler to af sine atleter (også sig selv som atlet) i kosten og fjerner koblingen igen. Koblingen er en
// husstand (kost_husstand_medlem_v1): samme aftensmad og fælles indkøb, egne gram efter hver persons mål.
// Skrivning kun gennem supabase/migrations/20261217180000_kost_kobling_coach_4394.sql. Atletens skærm viser intet ekstra.
import { createElement as h, useState } from 'react'

const kald = async (client, navn, args) => {
  const svar = await client.rpc(navn, args)
  if (svar?.error) throw Error(svar.error.message || 'Det lykkedes ikke.')
  return svar?.data
}
export const koblKost = (client, athleteId, medId) => kald(client, 'kost_husstand_v1_coach_kobl', { p_athlete: athleteId, p_med: medId })
export const fjernKobling = (client, athleteId) => kald(client, 'kost_husstand_v1_coach_fjern', { p_athlete: athleteId })

// Teksten under ⋯: hvem atleten er koblet med (navne fra coachens eget overblik).
export const koblingTekst = husstand => !husstand ? null
  : husstand.andre.length ? `Kost koblet med ${husstand.andre.join(' og ')}` : 'Kost koblet med en uden for din klientliste'

const felt = { font: 'inherit', color: '#edeae2', background: '#1c1c18', border: '1px solid #77776b', borderRadius: 8, minHeight: 44, maxWidth: '100%' }

// kobling: { client, efter } fra CoachScreen. athletes: coachens atleter på listen. husstand: opslaget for denne atlet.
export function KostKoblingKontrol({ athlete, athletes = [], husstand = null, kobling }) {
  const [med, setMed] = useState('')
  const [status, setStatus] = useState({ travl: false, fejl: null })
  const andre = athletes.filter(a => a?.id && a.id !== athlete.id)
  const koer = arbejde => {
    setStatus({ travl: true, fejl: null })
    Promise.resolve().then(arbejde).then(() => { setStatus({ travl: false, fejl: null }); setMed(''); kobling.efter?.() },
      e => setStatus({ travl: false, fejl: e?.message || 'Det lykkedes ikke.' }))
  }
  return h('div', { 'data-kost-kobling': athlete.id, style: { margin: '0 0 8px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' } },
    husstand && h('p', { 'data-kost-koblet': athlete.id, style: { margin: 0, flex: '1 1 100%', color: '#b9b4a8' } }, koblingTekst(husstand)),
    husstand && h('button', { type: 'button', style: { ...felt, padding: '0 14px' }, disabled: status.travl,
      'aria-label': `Fjern kostkobling for ${athlete.name}`, onClick: () => koer(() => fjernKobling(kobling.client, athlete.id)) }, 'Fjern kobling'),
    !husstand && andre.length > 0 && h('label', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', flex: '1 1 100%' } }, 'Kobl kost med',
      h('select', { value: med, 'aria-label': `Kobl kost for ${athlete.name} med`, style: { ...felt, padding: '0 8px', flex: '1 1 10rem' },
        onChange: e => setMed(e.target.value) },
      h('option', { value: '' }, 'Vælg atlet'),
      ...andre.map(a => h('option', { key: a.id, value: a.id }, a.name)))),
    !husstand && andre.length > 0 && h('button', { type: 'button', style: { ...felt, padding: '0 14px' }, disabled: status.travl || !med,
      onClick: () => koer(() => koblKost(kobling.client, athlete.id, med)) }, 'Kobl kost'),
    status.fejl && h('p', { role: 'alert', style: { margin: 0, flex: '1 1 100%' } }, status.fejl))
}
