// Ordre 3285: et sæt gemt med "Pas lavet" (noten fra 3255) er antaget, ikke løftet.
// Det giver ingen rekord, ingen rekordfejring, ingen rekordrække og ingen e1RM-top.
// Volumen og "pas lavet" tæller stadig. Et sæt, atleten selv retter, tæller igen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gyldigtSaet, bygGrundlag, findRekord, rekordListe, ugensSaet, tidligereSaet } from './rekorder.js'
import { confirmedSessionRecord } from '../entropi2/session/sessionRecordCelebration.mjs'
import { personalRecordRows } from './fremgangPersonalRecords.mjs'
import { fremgangLinjer } from './fremgangLinjer.mjs'
import { blockStrength } from './blokStyrke.mjs'
import { hovedloeftStatus } from '../coachFremgang.js'
import { bestHeavySetPerDay } from '../exerciseProgress.js'
import { fixture } from './frem5Fixture.mjs'
import { rpeNote } from '../rpeEvidence.mjs'

const PAS = 'Pas lavet'
const PAS_RPE = rpeNote(PAS, { rpe_actual: 8, weight: 140, reps_completed: 5, logged_at: '2026-12-07T10:00:00Z' }, true)
const src = p => readFileSync(new URL(p, import.meta.url), 'utf8')
const antagetSaet = await import('../exerciseProgress.js')

const week = { id: 'w1', block_name: 'Styrke', sessions: [{ id: 's1', exercises: [{ id: 'e1', name: 'Squat', sets: 3 }] }] }
const foer = bygGrundlag([{ navn: 'Squat', weight: 100, reps: 5 }])

test('fælles hjælper: Pas lavet er antaget, også med RPE-markør; atletens egen note er ikke', () => {
  const { erAntagetSaet, PAS_LAVET_NOTE } = antagetSaet
  assert.equal(PAS_LAVET_NOTE, PAS)
  assert.equal(typeof erAntagetSaet, 'function')
  assert.equal(erAntagetSaet({ note: PAS }), true)
  assert.equal(erAntagetSaet({ note: PAS_RPE }), true)
  assert.equal(erAntagetSaet({ note: 'Pas lavet, tungt' }), false)
  assert.equal(erAntagetSaet({ note: null }), false)
  assert.equal(erAntagetSaet(null), false)
})

test('gyldigtSaet udelader et antaget sæt', () => {
  assert.equal(gyldigtSaet({ navn: 'Squat', weight: 140, reps: 5 }), true)
  assert.equal(gyldigtSaet({ navn: 'Squat', weight: 140, reps: 5, note: PAS }), false)
  assert.equal(gyldigtSaet({ navn: 'Squat', weight: 140, reps: 5, note: PAS_RPE }), false)
})

test('rekordForSaet-vejen: et antaget sæt over hidtil bedste e1RM giver ingen rekord', () => {
  assert.ok(findRekord(foer, { navn: 'Squat', weight: 140, reps: 5 }), 'et løftet sæt er stadig en rekord')
  assert.equal(findRekord(foer, { navn: 'Squat', weight: 140, reps: 5, note: PAS }), null)
  // saetSkrivning sender noten med til findRekord.
  assert.match(src('./saetSkrivning.js'), /findRekord\(grundlag, \{ navn, weight: payload\.weight, reps: payload\.reps_completed, note: payload\.note,/)
})

test('ugensSaet og tidligereSaet tager noten med: et antaget sæt løfter ikke grundlaget', () => {
  const logs = [{ exercise_id: 'e1', set_number: 1, weight: 140, reps_completed: 5, note: PAS, logged_at: '2026-12-07T10:00:00Z' }]
  const g = bygGrundlag(ugensSaet(logs, week, [week]), foer)
  assert.ok(findRekord(g, { navn: 'Squat', weight: 120, reps: 5 }), 'et løftet 120 x 5 slår stadig de løftede 100 x 5')
  const tidl = tidligereSaet([{ weight: 140, reps_completed: 5, note: PAS_RPE, logged_at: '2026-11-01T10:00:00Z', exercises: { name: 'Squat' } }], week)
  assert.equal(gyldigtSaet(tidl[0]), false)
  const liste = rekordListe([{ navn: 'Squat', weight: 100, reps: 5, dato: '2026-10-01' }, ...tidl, ...ugensSaet(logs, week, [week])])
  assert.deepEqual(liste, [])
})

test('Entropi 2 fejrer ikke et antaget sæt (confirmedSessionRecord)', () => {
  const p = { enabled: true, onLogSet() {}, setLogInputs() {}, athlete: { id: 'a' }, currentWeek: week, allWeeks: [week],
    rekordGrundlagFoer: foer, exerciseLogs: [] }
  const row = { id: 'r1', athlete_id: 'a', exercise_id: 'e1', set_number: 1, weight: 140, reps_completed: 5 }
  assert.ok(confirmedSessionRecord(p, row), 'et løftet sæt fejres stadig')
  assert.equal(confirmedSessionRecord(p, { ...row, note: PAS }), null)
})

test('rekordindekset henter noten, så tidligere antagne sæt kan sorteres fra', () => {
  assert.match(src('../fremgangLogs.js'), /rekordRaekkerQuery[\s\S]*?select\('exercise_id, weight, reps_completed, note, logged_at,/)
})

test('Fremgangs rekorder (personalRecordRows) tager ikke et antaget sæt som bedste', () => {
  const logs = [
    { id: 'l1', exercise_id: 'x', weight: 100, reps_completed: 5, logged_at: '2026-11-01T10:00:00Z', exercises: { name: 'Squat' } },
    { id: 'l2', exercise_id: 'x', weight: 140, reps_completed: 5, note: PAS, logged_at: '2026-11-08T10:00:00Z', exercises: { name: 'Squat' } },
    { id: 'l3', exercise_id: 'x', weight: 100, reps_completed: 5, logged_at: '2026-11-15T10:00:00Z', exercises: { name: 'Squat' } },
  ]
  const [r] = personalRecordRows({ logs })
  assert.equal(r.weight, 100)
})

test('e1RM-linjerne (fremgangLinjer) og blokgrafen (blockStrength) tager ikke et antaget sæt', () => {
  const f = fixture()
  f.fremgangLogs = [f.row(3, 0, { weight: 100 }), f.row(4, 0, { weight: 200, note: PAS })]
  const best = blockStrength(f).lifts.find(l => l.key === 'squat').weeks.map(w => w.best?.weight ?? null)
  assert.ok(!best.includes(200), `blokgrafen: ${best}`)
  const linje = fremgangLinjer({ ...f, exerciseLogs: [] }).find(r => r.key === 'squat')
  assert.ok(!JSON.stringify(linje ?? {}).includes('"weight":200'), 'fremgangLinjer')
})

test('coachens styrke (bestHeavySetPerDay, hovedloeftStatus) tager ikke et antaget sæt', () => {
  const logs = [
    { weight: 100, reps_completed: 3, logged_at: '2026-12-01T10:00:00Z', exercises: { name: 'Squat' } },
    { weight: 200, reps_completed: 3, note: PAS, logged_at: '2026-12-02T10:00:00Z', exercises: { name: 'Squat' } },
  ]
  assert.deepEqual(bestHeavySetPerDay(logs).map(p => p.weight), [100])
  const status = hovedloeftStatus(logs, '2026-12-08')
  assert.ok(!status.some(s => s.punkter.some(p => p.weight === 200)))
})

test('Ret: et antaget sæt, atleten retter, mister mærket og tæller igen; RPE-markøren bliver', () => {
  const { udenAntagetMaerke } = antagetSaet
  assert.equal(typeof udenAntagetMaerke, 'function')
  assert.equal(udenAntagetMaerke(PAS), null)
  assert.equal(udenAntagetMaerke(PAS_RPE), PAS_RPE.slice(PAS.length + 1))
  assert.equal(udenAntagetMaerke('Tung dag'), 'Tung dag')
  assert.equal(udenAntagetMaerke(null), null)
  const s = src('./saetSkrivning.js')
  assert.match(s, /note: rettet \? udenAntagetMaerke\(existing\.note\) : existing\.note \?\? null/)
  assert.match(s, /const noteInd = egenRettelse \? udenAntagetMaerke\(input\.note\) : input\.note/)
})
