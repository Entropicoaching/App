// Ordre 3347 (Marc 7. dec.: enkel visning skal være nok alene): Hjems check-in-påmindelse vises også i enkel visning,
// uden ny regel og tekst; aldrig oveni "Ugens check-in"-kortet fra HomeCheckinAabner.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelCheckinPaamindelse from './EnkelCheckinPaamindelse.mjs'
import { checkinKanVises } from '../home/checkinAabnerUge.mjs'
import { sendKey } from '../checkin/weeklySend.mjs'
import { memoryStorage } from '../checkin/syntheticReact.mjs'

const ATLET = 'synthetic-3347'
const UGE = '2026-11-30'
const torsdag = new Date('2026-12-03T12:00:00Z') // kl. 13 dansk tid, inde i påmindelsens vindue
const render = (extra = {}) => renderToStaticMarkup(h(EnkelCheckinPaamindelse, { athlete: { id: ATLET }, now: torsdag, storage: memoryStorage(), ...extra }))
const uge = { id: 'w1', athlete_id: ATLET, start_date: UGE, sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [{ id: 'e1', name: 'Squat', sets: 2 }] },
  { id: 's2', title: 'Pas 2', weekday: 3, exercises: [{ id: 'e2', name: 'Bænk', sets: 1 }] },
] }
const log = (exercise_id, set_number, day) => ({ athlete_id: ATLET, exercise_id, set_number, logged_at: `${day}T10:00:00Z`, skipped: false })
const sessionProps = (exerciseLogs, now) => ({ enabled: true, athlete: { id: ATLET }, allWeeks: [uge], currentWeek: uge, exerciseLogs, now })

test('3347: påmindelsen vises som på fuld Hjem (samme tekst, ét tryk åbner check-in)', () => {
  const html = render()
  assert.match(html, /<summary[^>]*data-home-reminder=""[^>]*>Lyst til ugens check-in\? Åbn check-in<\/summary>/)
  assert.match(html, /<details[^>]*data-home-checkin=""/)
})

test('3347: intet uden for påmindelsens tid', () => {
  const html = render({ now: new Date('2026-12-03T23:00:00Z') })
  assert.doesNotMatch(html, /data-home-reminder/)
})

test('3347: allerede sendt check-in giver ingen påmindelse', () => {
  const storage = memoryStorage()
  storage.setItem(sendKey(ATLET, UGE), JSON.stringify({ state: 'sent', at: '2026-12-03T10:00:00Z' }))
  const html = render({ storage })
  assert.match(html, /Sendt til din coach/)
  assert.doesNotMatch(html, /Lyst til ugens check-in/)
})

test('3347: coachens forhåndsvisning og ferie giver intet', () => {
  assert.equal(render({ onHoliday: true }), '')
})

test('3347: aabneren har forrang; påmindelsen vises kun når den ikke vises (ét pas sprunget over, uge ikke slut)', () => {
  const alle = [log('e1', 1, '2026-11-30'), log('e1', 2, '2026-11-30'), log('e2', 1, '2026-12-03')]
  const foerste = alle.slice(0, 2)
  assert.equal(checkinKanVises(sessionProps(alle, torsdag)), true, 'ugen er klaret: aabneren vises, ingen påmindelse oveni')
  assert.equal(checkinKanVises(sessionProps(foerste, torsdag)), false, 'pas 2 mangler: aabneren vises ikke, påmindelsen er eneste linje')
  assert.equal(checkinKanVises(sessionProps(foerste, new Date('2026-12-06T12:00:00Z'))), true, 'sidste dag: aabneren viser sin linje')
})
