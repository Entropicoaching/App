// Ordre 4411: "Justér næste uge" laver ugen, hvis den mangler, med den eksisterende vej bag "Næste træningsuge"
// (copyWeek med startDate), én gang pr. review. Opdigtede atleter med syntetiske id'er og tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lavNaesteUgeValg } from './ugeReviewLaver4411.mjs'
import { lavNaesteUge, naesteUgeFor, forslagForUge } from './ugeReviewNaeste4406.mjs'

const A = 'a4411000-0000-4000-8000-000000000001'
const r = { athleteId: A, uge: { fra: '2026-12-14', til: '2026-12-20' },
  topSets: [{ key: 'squat', label: 'Squat', denne: { kg: 145, reps: 3, rpe: 7, rpePlan: 8 } }] }
const uge = (id, start, nr, exercises = [{ id: `x-${id}`, name: 'Squat', recommended_weight: 145 }]) =>
  ({ id, athlete_id: A, start_date: start, week_number: nr, sessions: [{ id: `s-${id}`, exercises }] })
const fil = navn => readFileSync(new URL(navn, import.meta.url), 'utf8')

test('ugeReviewLaver4411: mangler næste uge, vælges mandagen efter reviewugen og den seneste uge med øvelser', () => {
  const weeks = [uge('w7', '2026-12-07', 7), uge('w8', '2026-12-14', 8), uge('w8-tom', '2026-12-14', 8, [])]
  assert.deepEqual(lavNaesteUgeValg(weeks, r), { start: '2026-12-21', kilde: weeks[1] })
  // Findes ugen, eller har coachen planlagt længere frem, laves intet.
  assert.equal(lavNaesteUgeValg([...weeks, uge('w9', '2026-12-21', 9)], r), null)
  assert.equal(lavNaesteUgeValg([...weeks, uge('w10', '2026-12-28', 10)], r), null)
  assert.equal(lavNaesteUgeValg([...weeks, uge('w9-tirs', '2026-12-16', 9)], r), null)
  // Som Næste træningsuge: uger uden dato afgør coachen selv; uden øvelser er der intet at kopiere.
  assert.equal(lavNaesteUgeValg([...weeks, uge('w-uden', null, 9)], r), null)
  assert.equal(lavNaesteUgeValg([uge('w8-tom', '2026-12-14', 8, [])], r), null)
  assert.equal(lavNaesteUgeValg([], r), null)
  assert.equal(lavNaesteUgeValg(weeks, null), null)
})

test('ugeReviewLaver4411: Justér næste uge kalder den eksisterende copyWeek én gang med reviewets næste mandag', async () => {
  const weeks = [uge('w7', '2026-12-07', 7), uge('w8', '2026-12-14', 8)]
  const kald = []
  const copyWeek = async (...a) => { kald.push(a); return true }
  const k = { r }
  assert.equal(await lavNaesteUge(k, weeks, copyWeek), 'laver')
  assert.deepEqual(kald, [['w8', 'none', { startDate: '2026-12-21' }]])
  // Samme review laver aldrig ugen to gange, heller ikke mens ugerne hentes igen.
  assert.equal(await lavNaesteUge(k, weeks, copyWeek), null)
  assert.equal(kald.length, 1)
  // Når kopien er hentet, findes ugen, og 4406's forslag står ved Squat i den nye uge.
  const ny = uge('w9', '2026-12-21', 9, [{ id: 'x-ny-squat', name: 'Squat', recommended_weight: 145 }])
  assert.equal(naesteUgeFor([...weeks, ny], r), ny)
  assert.equal(forslagForUge(r, ny)['x-ny-squat'].kg, 147.5)
  // Findes ugen i forvejen, kaldes copyWeek ikke.
  assert.equal(await lavNaesteUge({ r }, [...weeks, ny], copyWeek), null)
  assert.equal(kald.length, 1)
})

test('ugeReviewLaver4411: fejler kopien, prøves den ikke igen af sig selv; uden copyWeek sker intet', async () => {
  const weeks = [uge('w8', '2026-12-14', 8)]
  let n = 0
  const k = { r }
  assert.equal(await lavNaesteUge(k, weeks, async () => { n++; return false }), 'fejl')
  assert.equal(await lavNaesteUge(k, weeks, async () => { n++; return false }), null)
  assert.equal(await lavNaesteUge({ r }, weeks, async () => { n++; throw new Error('net') }), 'fejl')
  assert.equal(n, 2)
  assert.equal(await lavNaesteUge({ r }, weeks, undefined), null)
})

test('ugeReviewLaver4411: ingen ny skrivevej; Program-fanen giver opsummeringen copyWeek', () => {
  const laver = fil('./ugeReviewLaver4411.mjs')
  assert.doesNotMatch(laver, /\.from\(|supabase|insert\(/)
  const naeste = fil('./ugeReviewNaeste4406.mjs')
  assert.match(naeste, /copyWeek\(valg\.kilde\.id, 'none', \{ startDate: valg\.start \}\)/)
  const program = fil('../../dashboard/ProgramTab.jsx')
  assert.match(program, /<UgeReviewNaesteOpsummering[^>]*copyWeek=\{[^}]*copyWeek\}[^>]*copyingWeek=\{copyingWeek\}/)
})
