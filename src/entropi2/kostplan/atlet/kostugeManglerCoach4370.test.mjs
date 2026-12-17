// 4370: coachen ser "Mangler ny kostuge" fra torsdag, når intet er sendt til næste mandag. Atletens besked (kostugeHul) er uændret.
import test from 'node:test'
import assert from 'node:assert/strict'
import { kostugeHul, kostugeManglerCoach, naesteMandag } from './nyKostuge.mjs'
import { coachWeekModel } from '../../coach/coachModel.mjs'

const uge = mandag => Array.from({ length: 7 }, (_, i) => new Date(Date.parse(mandag + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10))
const sendt = uge('2026-12-14')

test('naesteMandag: altid mandagen efter i dag', () => {
  assert.equal(naesteMandag('2026-12-17'), '2026-12-21')
  assert.equal(naesteMandag('2026-12-20'), '2026-12-21')
  assert.equal(naesteMandag('2026-12-21'), '2026-12-28')
})

test('kostugeManglerCoach: torsdag til søndag uden næste uge giver linjen; onsdag ikke; sendt næste uge fjerner den', () => {
  assert.equal(kostugeManglerCoach(sendt, '2026-12-16'), false, 'onsdag')
  for (const d of ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) assert.equal(kostugeManglerCoach(sendt, d), true, d)
  assert.equal(kostugeManglerCoach(sendt, '2026-12-21'), true, 'mandag uden ny uge (som 4357)')
  const begge = [...sendt, ...uge('2026-12-21')]
  for (const d of ['2026-12-17', '2026-12-20', '2026-12-21']) assert.equal(kostugeManglerCoach(begge, d), false, d)
  assert.equal(kostugeManglerCoach([], '2026-12-17'), false, 'uden sendt uge: intet')
  assert.equal(kostugeManglerCoach(['2026-12-17'], '2026-12-18'), false, 'en enkelt plan er ingen uge')
  assert.equal(kostugeManglerCoach(null, '2026-12-17'), false)
})

test('atletens besked er uændret: ingen "Ny kostuge er på vej" før ugen er slut', () => {
  for (const d of ['2026-12-17', '2026-12-20']) assert.equal(kostugeHul(sendt, d, { kraevSendtUge: true }), false, d)
  assert.equal(kostugeHul(sendt, '2026-12-21', { kraevSendtUge: true }), true)
})

test('coachens forside: atlet med program og kostpakke står torsdag med "Mangler ny kostuge"', () => {
  const a = { id: 'a1', name: 'Syntetisk N', status: 'active', kostPakke: true, kostGodkendte: sendt }
  const weeks = [{ id: 'w1', start_date: '2026-12-14', exercise_count: 3 }, { id: 'w2', start_date: '2026-12-21', exercise_count: 3 }]
  const torsdag = coachWeekModel({ day: '2026-12-17', athletes: [a], plans: { a1: weeks }, calendarReady: true })
  assert.deepEqual(torsdag.nyUge.map(x => [x.key, x.reason]), [['kostuge-a1', 'Mangler ny kostuge']])
  const onsdag = coachWeekModel({ day: '2026-12-16', athletes: [a], plans: { a1: weeks }, calendarReady: true })
  assert.equal(onsdag.nyUge.length, 0)
  const sendtNy = coachWeekModel({ day: '2026-12-17', athletes: [{ ...a, kostGodkendte: [...sendt, ...uge('2026-12-21')] }], plans: { a1: weeks }, calendarReady: true })
  assert.equal(sendtNy.nyUge.length, 0)
})
