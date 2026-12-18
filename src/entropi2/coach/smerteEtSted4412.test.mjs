// Ordre 4412 (Marc 18. dec.: "Ugentlig review ét sted"): en smertemelding står ét sted på coachens forside. Står ugens
// check-in i "Kræver dig i dag", har ugereviewet kun henvisningen; kvitteres den der, er den væk i reviewet også.
// Opdigtede atleter med syntetiske id'er og tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ugeReview } from './ugeReview.mjs'
import { vigtigsteTegn, skaermSektioner, smerteHenvisning, checkinOvenforFor, UgeReviewEnAtlet, SEKTION_LINJER } from './UgeReviewSkaerm4405.mjs'

const A = 'a4412000-0000-4000-8000-000000000001', B = 'a4412000-0000-4000-8000-000000000002'
const NU = new Date('2026-12-21T09:00:00Z') // mandag efter ugen 14.-20. dec.
const log = (id, day, session) => ({ athlete_id: id, exercise_id: 'e-squat', set_number: 1, weight: 140, reps_completed: 3,
  rpe_actual: 8, skipped: false, note: null, logged_at: `${day}T10:00:00Z`, exercises: { name: 'Squat', sessions: { id: session } } })
function atlet(id, pain) {
  return {
    athleteId: id,
    checkins: [{ athlete_id: id, week_start: '2026-12-14', sleep_hours: 7, energy: 3, stress: 3, pain, comment: 'Knæet gør ondt', sent_at: '2026-12-20T18:00:00Z' }],
    weeks: [{ id: 'w-' + id, athlete_id: id, start_date: '2026-12-14', sessions: [{ id: 's1' }, { id: 's2' }] }],
    logs: [log(id, '2026-12-15', 's1'), log(id, '2026-12-17', 's2')],
    weights: [], meals: [], targets: null, planDays: [], messages: [], videos: [],
  }
}
const ondt = () => ugeReview(atlet(B, 6), '2026-12-16', NU)
const roligt = () => ugeReview(atlet(A, 1), '2026-12-16', NU)
// Kræver dig i dag viser B's check-in for ugen 14. dec.
const OVENFOR = { [B]: { uge: '2026-12-14' } }
const alt = r => skaermSektioner(r, null, OVENFOR).flatMap(s => [...s.linjer, ...s.detaljer]).join('\n')

test('smerteEtSted4412: står smerten i Kræver dig i dag, viser reviewet kun henvisningen og intet smertetegn', () => {
  assert.ok(checkinOvenforFor(ondt(), OVENFOR))
  const tegn = vigtigsteTegn(ondt(), null, OVENFOR)
  assert.notEqual(tegn.art, 'smerte')
  assert.ok(!/6\/10/.test(tegn.tekst), tegn.tekst)
  assert.equal(smerteHenvisning([ondt(), roligt()], OVENFOR), '1 smertemelding, se Kræver dig i dag')
  // Skærmen gentager ikke tallet; atletens egne ord står stadig.
  assert.ok(!/6\/10/.test(alt(ondt())), alt(ondt()))
  assert.match(alt(ondt()), /smerte, se Kræver dig i dag/)
  assert.match(alt(ondt()), /"Knæet gør ondt"/)
  for (const s of skaermSektioner(ondt(), null, OVENFOR)) assert.ok(s.linjer.length <= SEKTION_LINJER)
  const html = renderToStaticMarkup(h(UgeReviewEnAtlet, { r: ondt(), navn: 'Atlet B', ugeTekst: 'sidste uge', nr: 1, ialt: 2, button: {},
    checkinOvenfor: OVENFOR, onSet() {}, onNaeste() {}, onTilbage() {} }))
  assert.ok(!html.includes('6/10'), 'skærmen viser ikke smerten to gange')
})

test('smerteEtSted4412: kvitteret eller fjernet i Kræver dig i dag er smerten væk i reviewet også', () => {
  const kvitteret = {} // B's check-in er ikke længere i Kræver dig i dag
  assert.notEqual(vigtigsteTegn(ondt(), null, kvitteret).art, 'smerte')
  assert.equal(smerteHenvisning([ondt()], kvitteret), null)
  const tekst = skaermSektioner(ondt(), null, kvitteret).flatMap(s => s.linjer).join('\n')
  assert.ok(!/6\/10/.test(tekst) && /smerte kvitteret/.test(tekst), tekst)
})

test('smerteEtSted4412: et check-in for en anden uge i Kræver dig i dag tager ikke reviewets smerte', () => {
  const nyUge = { [B]: { uge: '2026-12-21' } }
  assert.equal(checkinOvenforFor(ondt(), nyUge), false)
  assert.deepEqual(vigtigsteTegn(ondt(), null, nyUge), { art: 'smerte', tekst: 'smerte 6/10' })
  assert.equal(smerteHenvisning([ondt()], nyUge), null)
})

test('smerteEtSted4412: uden checkinOvenfor og under grænsen er alt som før', () => {
  assert.deepEqual(vigtigsteTegn(ondt()), { art: 'smerte', tekst: 'smerte 6/10' })
  assert.match(skaermSektioner(ondt()).flatMap(s => s.linjer).join('\n'), /smerte 6\/10/)
  assert.match(skaermSektioner(roligt(), null, { [A]: { uge: '2026-12-14' } })[0].linjer.join('\n'), /smerte 1\/10/)
  assert.equal(smerteHenvisning([roligt()], { [A]: { uge: '2026-12-14' } }), null)
})
