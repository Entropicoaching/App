// Ordre 4374 (Marc 12. dec.: coach- og feedbacksiden udvikles): coachen ser atletens "Fremgang" (4366) på atletkortet
// uden at åbne atletens visning. Én knap under rækken "Åbn programmet"; ét tryk viser pr. hovedløft seneste top set
// og e1RM og ændringen mod ugen før. Samme opslag (readHovedloeftFremgang) og samme beregning (hovedloeftUger) som 4366;
// hentes først ved tryk. Kun data, coachen allerede læser i atletens Fremgang-fane. Uden data intet tal.
import { createElement as h, useState } from 'react'
import { planKg } from '../../planKg.mjs'
import { hovedloeftUger, ugeLinje, ugeTekst } from '../session/fremgang/topSetFremgang.mjs'
import { readHovedloeftFremgang } from '../session/fremgang/fremgangRead.mjs'

const fortegn = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${planKg(Math.abs(n))}`

// lift: ét løft fra hovedloeftUger (nyeste uge først). Seneste uge og ændringen mod ugen før med data.
export function coachFremgangLinjer(lift) {
  const [nu, foer] = lift?.uger ?? []
  if (!nu) return null
  const seneste = `${ugeTekst(nu.uge)}: ${ugeLinje(nu)}`
  if (!foer) return { seneste, aendring: 'Ingen uge før med tunge sæt.' }
  const kg = Math.round((nu.weight - foer.weight) * 10) / 10
  return { seneste, aendring: `Mod ${ugeTekst(foer.uge).toLowerCase()}: ${fortegn(kg)} kg, e1RM ${fortegn(nu.e1rm - foer.e1rm)} kg` }
}

const knapStil = { display: 'flex', alignItems: 'center', width: 'fit-content', minHeight: 44, margin: '0 0 8px 12px', padding: '0 14px',
  font: 'inherit', fontSize: 14, color: '#edeae2', background: 'transparent', border: '1px solid #77776b', borderRadius: 999, cursor: 'pointer' }

export function CoachFremgangKnap({ athlete, hent = readHovedloeftFremgang, now }) {
  const [aaben, setAaben] = useState(false)
  const [state, setState] = useState({ status: 'idle', lifts: [] })
  if (!athlete?.id) return null
  const tryk = () => {
    const naeste = !aaben
    setAaben(naeste)
    if (!naeste || state.status === 'loading' || state.status === 'ready') return
    setState({ status: 'loading', lifts: [] })
    Promise.resolve(hent({ athleteId: athlete.id })).then(rows => setState(rows == null ? { status: 'error', lifts: [] }
      : { status: 'ready', lifts: hovedloeftUger(rows, { now: Number.isFinite(now) ? now : Date.now(), uger: 2 }) }),
    () => setState({ status: 'error', lifts: [] }))
  }
  const panelId = `coach-fremgang-${athlete.id}`
  const indhold = state.status === 'error' ? [h('p', { key: 'f', role: 'status', style: { margin: 0 } }, 'Fremgangen kunne ikke hentes. Prøv igen senere.')]
    : state.status !== 'ready' ? [h('p', { key: 'h', role: 'status', style: { margin: 0, color: '#b9b4a8' } }, 'Henter top set.')]
    : !state.lifts.length ? [h('p', { key: 'i', style: { margin: 0, color: '#b9b4a8' } }, 'Ingen tunge sæt i squat, bænkpres eller dødløft endnu.')]
    : state.lifts.map(lift => {
      const linjer = coachFremgangLinjer(lift)
      return linjer && h('div', { key: lift.key, 'data-coach-fremgang-loeft': lift.key, style: { margin: '0 0 8px' } },
        h('strong', { style: { display: 'block' } }, lift.label),
        h('span', { style: { display: 'block' } }, linjer.seneste),
        h('span', { style: { display: 'block', color: '#b9b4a8', fontSize: 14 } }, linjer.aendring))
    })
  return h('div', null,
    h('button', { type: 'button', 'data-coach-fremgang-knap': athlete.id, 'aria-expanded': aaben ? 'true' : 'false', 'aria-controls': panelId,
      'aria-label': `Fremgang for ${athlete.name}`, onClick: tryk, style: knapStil }, 'Fremgang'),
    aaben && h('section', { id: panelId, 'data-coach-fremgang-panel': athlete.id, 'aria-label': `Fremgang for ${athlete.name}`,
      style: { margin: '0 12px 8px', padding: '8px 12px', textAlign: 'left', border: '1px solid #414139', borderRadius: 8, overflowWrap: 'anywhere' } },
    h('p', { style: { margin: '0 0 6px', color: '#b9b4a8', fontSize: 14 } }, 'Seneste top set og e1RM pr. hovedløft'),
    ...indhold))
}
