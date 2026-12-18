// Ordre 4404: "Klar til review" på coachens forside. Én samlet læsning (laesUgeReview) for denne og sidste uge;
// hver atlet, der har sendt check-in eller har en afsluttet uge, og som coachen ikke har markeret som set, får én
// foldet række med ugens tal. "Markér som set" gemmes i coach_signal_actions. Mangler noget, står der "mangler".
import { createElement as h, useEffect, useState } from 'react'
import { calendarDay, addCalendarDays } from '../../calendarDate.js'
import { planKg } from '../../planKg.mjs'
import { ugeReview, klarTilReview, laesUgeReview, gemUgeReviewSet, ugeMandag, MANGLER } from './ugeReview.mjs'

const v = x => x === MANGLER || x === null || x === undefined ? 'mangler' : typeof x === 'number' ? planKg(x) : x
const fortegn = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${planKg(Math.abs(n))}`
const saet = s => s === MANGLER ? 'mangler' : `${planKg(s.kg)} kg × ${s.reps}${s.rpe != null ? ` @ RPE ${planKg(s.rpe)}` : ''} · e1RM ${s.e1rm} kg`

// Rene linjer til én atlets uge; prøves uden browser.
export function ugeReviewLinjer(r) {
  if (!r) return []
  const c = r.checkin
  const linjer = [c?.status === 'indsendt'
    ? `Check-in: søvn ${v(c.soevn)} t, energi ${v(c.energi)}, stress ${v(c.stress)}, smerte ${v(c.smerte)}${c.kommentar ? ` · "${c.kommentar}"` : ''}`
    : 'Check-in: mangler']
  linjer.push(r.pas ? `Træning: ${r.pas.tekst}` : 'Træning: mangler')
  if (r.topSets === null) linjer.push('Top sets: mangler')
  else if (!r.topSets.length) linjer.push('Top sets: intet tungt sæt i hovedløft')
  else for (const l of r.topSets) linjer.push(`${l.label}: ${saet(l.denne)}${l.aendringKg !== null ? ` (${fortegn(l.aendringKg)} kg, e1RM ${fortegn(l.aendringE1rm)} kg mod sidste uge)` : ' (sidste uge mangler)'}`)
  if (!r.vaegt) linjer.push('Vægt: mangler')
  else if (r.vaegt.status !== 'ok') linjer.push(`Vægt: for få vejninger (${r.vaegt.vejninger} af 3)`)
  else linjer.push(`Vægt: snit ${planKg(r.vaegt.snit)} kg, ${r.vaegt.tekst}`)
  if (r.kost) linjer.push(`Kost: ${r.kost.dageLogget} af 7 dage logget · ${v(r.kost.kcalSnit)} af ${v(r.kost.kcalMaal)} kcal · ${v(r.kost.proteinSnit)} af ${v(r.kost.proteinMaal)} g protein${r.kost.maalKilde === 'profil' ? ' (mål fra profil)' : ''}`)
  linjer.push(r.ulaeste === MANGLER ? 'Ulæste: mangler' : `Ulæste: ${r.ulaeste.beskeder} beskeder, ${r.ulaeste.videoer} videoer`)
  return linjer
}

// Læser denne og sidste uge i én omgang og giver listen "Klar til review" (sidste uge først).
export function useUgeReview({ enabled, client, coachId, athleteIds, today }) {
  const [state, setState] = useState(null)
  const [version, setVersion] = useState(0)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = enabled === true && client && coachId && calendarDay(today) && ids.length ? JSON.stringify([coachId, calendarDay(today), ids, version]) : null
  useEffect(() => {
    if (!key) return undefined
    let active = true
    const [c, day, keyIds] = JSON.parse(key)
    laesUgeReview(client, { coachId: c, athleteIds: keyIds, uge: day }).then(laest => {
      if (!active) return
      if (!laest) { setState({ key, klar: null }); return }
      const now = new Date(`${day}T12:00:00Z`)
      const reviews = [laest.forrige, laest.mandag].flatMap(uge => laest.data.map(d => ugeReview(d, uge, now)))
      setState({ key, klar: laest.setKendt ? klarTilReview(reviews, laest.set) : null, set: laest.set })
    }, () => {})
    return () => { active = false }
  }, [key, client])
  const value = state?.key === key ? state : null
  return { klar: value?.klar ?? null, set: value?.set ?? {}, igen: () => setVersion(n => n + 1) }
}

export function UgeReviewListe({ client, coachId, athletes, today, button, fold, foldSummary, arrow }) {
  const ids = Array.isArray(athletes) ? athletes.map(a => a?.id).filter(Boolean) : []
  const { klar, set, igen } = useUgeReview({ enabled: true, client, coachId, athleteIds: ids, today })
  const [gemmer, setGemmer] = useState(null)
  if (!Array.isArray(klar) || !klar.length) return null
  const navn = id => athletes.find(a => a?.id === id)?.name ?? 'Atlet'
  const denneUge = ugeMandag(today)
  const markér = async r => {
    setGemmer(`${r.athleteId}-${r.uge.fra}`)
    await gemUgeReviewSet(client, coachId, r.athleteId, r.uge.fra, set[r.athleteId] ?? [])
    setGemmer(null)
    igen()
  }
  return h('section', { 'aria-label': 'Klar til review', 'data-ugereview': klar.length, style: { marginTop: 8 } },
    h('h2', { style: { fontSize: 20, margin: '16px 0 8px' } }, `Klar til review (${klar.length})`),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...klar.map(r => {
      const id = `${r.athleteId}-${r.uge.fra}`
      const uge = r.uge.fra === denneUge ? 'denne uge' : r.uge.fra === addCalendarDays(denneUge, -7) ? 'sidste uge' : `uge fra ${r.uge.fra}`
      return h('li', { key: id, 'data-ugereview-atlet': r.athleteId, 'data-ugereview-uge': r.uge.fra, style: { textAlign: 'left' } },
        h('details', { style: fold },
          h('summary', { style: foldSummary }, arrow, h('span', null, h('strong', null, navn(r.athleteId)), ` · ${uge} · `,
            r.checkin?.status === 'indsendt' ? 'check-in indsendt' : 'ugen er slut')),
          h('ul', { style: { margin: '4px 0 8px', paddingLeft: 20, color: '#d9d4c8', overflowWrap: 'anywhere' } },
            ...ugeReviewLinjer(r).map((linje, i) => h('li', { key: i, style: { marginBlock: 4 } }, linje))),
          h('button', { type: 'button', 'data-ugereview-set': id, disabled: gemmer === id, style: { ...button, minHeight: 44, paddingBlock: 8 },
            'aria-label': `Markér ${uge} som set for ${navn(r.athleteId)}`, onClick: () => markér(r) }, 'Markér som set')))
    })))
}
