// Ordre 3245: i enkel visning står "Ugen er klaret. Gå til check-in" på Program, når ugens sidste pas er lavet og check-in ikke er sendt.
import test from 'node:test'
import assert from 'node:assert/strict'

const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { markerEnkelHjem, kanGaaTilHjem, gaaTilHjem } = await import('../../enkelVisning.js')
const { checkinLinjeVises } = await import('./ProgramEnkel.mjs')
const { default: EnkelUge } = await import('./EnkelUge.mjs')

const ATLET = 'synthetic-3245'
const uge = { id: 'w1', athlete_id: ATLET, start_date: '2026-11-30', sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [{ id: 'e1', name: 'Squat', sets: 2 }] },
  { id: 's2', title: 'Pas 2', weekday: 3, exercises: [{ id: 'e2', name: 'Bænk', sets: 1 }] },
] }
const log = (exercise_id, set_number, day) => ({ athlete_id: ATLET, exercise_id, set_number, logged_at: `${day}T10:00:00Z`, skipped: false })
const foerste = [log('e1', 1, '2026-11-30'), log('e1', 2, '2026-11-30')]
const alle = [...foerste, log('e2', 1, '2026-12-03')]
const props = exerciseLogs => ({ athlete: { id: ATLET }, allWeeks: [uge], currentWeek: uge, exerciseLogs, now: new Date('2026-12-03T15:00:00Z') })
const lager = (sendt = false) => ({ getItem: k => sendt && k.includes('send') ? JSON.stringify({ state: 'sent', at: '2026-12-03T15:00:00Z' }) : null, setItem() {}, removeItem() {} })

test('3245: linjen vises kun når ugens sidste pas er lavet og Hjem kan nås', () => {
  markerEnkelHjem(undefined)
  assert.equal(checkinLinjeVises(props(alle), lager()), false, 'uden Hjems faneskifter vises intet')
  let gik = 0
  markerEnkelHjem(() => { gik += 1 })
  assert.equal(kanGaaTilHjem(), true)
  assert.equal(checkinLinjeVises(props(alle), lager()), true)
  assert.equal(checkinLinjeVises(props(foerste), lager()), false, 'pas 2 mangler')
  assert.equal(gaaTilHjem(), true)
  assert.equal(gik, 1)
  markerEnkelHjem(undefined)
})

test('3245: sendt check-in giver ingen linje', () => {
  markerEnkelHjem(() => {})
  assert.equal(checkinLinjeVises(props(alle), lager(true)), false)
  markerEnkelHjem(undefined)
})

test('3245: listen viser linjen med ét tryk, og uden den er listen som før', () => {
  const med = renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: alle, checkinLinje: () => {} }))
  assert.match(med, /data-enkel-checkin-linje[^>]*>Ugen er klaret\. Gå til check-in</)
  assert.doesNotMatch(renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: alle })), /data-enkel-checkin-linje/)
})
