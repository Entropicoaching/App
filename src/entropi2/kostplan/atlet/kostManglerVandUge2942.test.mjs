import test from 'node:test'
import assert from 'node:assert/strict'
import { manglerLinje } from './kostIDagModel.mjs'
import { vandmaalTekst } from './WaterGoal.mjs'
import { dinUgeLinjer } from '../../nutrition/view.mjs'

// 2942 (Marc 4. dec.): fund 1 "hvad der mangler", fund 2 b vandmålet er atletens eget, fund 3 Din uge højere op.
const dag = (kcal, protein, targets = { kcal: 1425, protein: 95 }) => ({ loaded: true, totals: { kcal, protein }, targets })

test('2942 fund 1: Kost i dag siger, hvad der mangler mod dagens mål', () => {
  assert.equal(manglerLinje(dag(1350, 90)), '75 kcal og 5 g protein mangler.')
  assert.equal(manglerLinje(dag(1500, 90)), '5 g protein mangler.')
  assert.equal(manglerLinje(dag(0, 0)), '1.425 kcal og 95 g protein mangler.')
  assert.equal(manglerLinje(dag(1425, 95)), 'Dagens kcal og protein er nået.')
  assert.equal(manglerLinje(dag(100, 0, { kcal: null, protein: 95 })), '95 g protein mangler.')
  assert.equal(manglerLinje(dag(100, 100, { kcal: null, protein: 95 })), 'Dagens protein er nået.')
  assert.equal(manglerLinje(dag(100, 10, {})), null)
  assert.equal(manglerLinje({ loaded: false }), null)
  // Ventende måltider tælles med som i statuslinjen; planmåltider, der kun tæller som gemte, gør ikke.
  assert.equal(manglerLinje(dag(1000, 60), [{ values: { kcal: 300, protein: 30 } }]), '125 kcal og 5 g protein mangler.')
  assert.equal(manglerLinje(dag(1000, 60), [{ kunGemte: true, values: { kcal: 300, protein: 30 } }]), '425 kcal og 35 g protein mangler.')
})

test('2942 fund 2: vandmålet er dit eget, og teksten siger hvor det gemmes', () => {
  assert.equal(vandmaalTekst(false), 'Det er dit eget mål. Det gemmes kun på denne telefon.')
  assert.equal(vandmaalTekst(true), 'Det er dit eget mål. Det gemmes på denne telefon og i din profil.')
  assert.doesNotMatch(vandmaalTekst(false) + vandmaalTekst(true), /coach/)
})

test('2942 fund 3: Din uge som linjer, samme tekst som kostloggen', () => {
  assert.equal(dinUgeLinjer({ historyRows: [], date: '2026-12-04' }), null)
  assert.equal(dinUgeLinjer(null), null)
  const uge = dinUgeLinjer({ date: '2026-12-04', targets: { kcal: 1425, protein: 95 },
    historyRows: [{ date: '2026-12-04', meal: 'Frokost', kcal: 1350, protein: 90, carb: 100, fat: 40 }] })
  assert.ok(uge.tekst.length > 0)
  assert.equal(uge.trend, null, 'én uge med log: ingen trendlinje (3194)')
  assert.ok(uge.uger.some(linje => /^Uge 49: 1 dag logget · 1\.350 kcal · 90 g protein/.test(linje)), uge.uger.join(' | '))
})
