// Ordre 2943: når coachen svarer med tale eller kort video på en coach_approved-video, deles den med atleten
// og vises i atletens samtale. Udeladt (invalid) deles aldrig, og kladde kun når atleten selv sendte videoen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { delVideoVedSvar, kanDeleVedSvar } from './videoTalesvar.mjs'
import { threadFor } from './entropi2/conversation/conversationModel.mjs'

const ATLET = 'atlet-2943'
const ANALYSE = 'analyse-2943'

// Lille hukommelses-supabase: update med eq/in, select og single som PostgREST (0 rækker giver fejl).
function lavSupabase(rows) {
  return {
    from(table) {
      assert.equal(table, 'video_analyses')
      let patch = null
      const filtre = []
      const q = {
        update(value) { patch = value; return q },
        eq(col, val) { filtre.push(row => row[col] === val); return q },
        in(col, vals) { filtre.push(row => vals.includes(row[col])); return q },
        select() { return q },
        async single() {
          const hits = rows.filter(row => filtre.every(f => f(row)))
          if (hits.length !== 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } }
          Object.assign(hits[0], patch)
          return { data: { ...hits[0] }, error: null }
        },
      }
      return q
    },
  }
}

const raekke = (status, extra = {}) => ({ id: ANALYSE, athlete_id: ATLET, source_mode: 'coach_upload', status,
  lift: 'deadlift', analyzed_at: '2026-11-21T10:00:00.000Z', athlete_feedback: null, ...extra })
const synlig = rows => threadFor(ATLET, [], rows).some(item => item.kind === 'video' && item.value.id === ANALYSE)

test('2943: coachsvar på coach_approved deler videoen, og atletens samtale viser den', async () => {
  const rows = [raekke('coach_approved')]
  assert.equal(synlig(rows), false, 'før svaret står den godkendte video ikke i samtalen')
  const feedback = { talesvar: { id: 'tale-1', duration_ms: 4000, focus: null, at: '2026-12-05T10:00:00.000Z' } }
  const delt = await delVideoVedSvar({ supabase: lavSupabase(rows), analysis: { ...rows[0] }, athleteId: ATLET, feedback })
  assert.equal(delt.status, 'shared')
  assert.deepEqual(rows[0].athlete_feedback, feedback)
  assert.equal(synlig(rows), true, 'efter svaret står videoen i atletens samtale')
})

test('2943: kort videosvar på en allerede delt video holder den delt', async () => {
  const rows = [raekke('shared', { athlete_feedback: { reply: [{ text: 'Godt sæt', evidence_refs: ['coach_review'] }] } })]
  const feedback = { ...rows[0].athlete_feedback, coachvideo: { id: 'cv-1', duration_ms: 9000, focus: null } }
  await delVideoVedSvar({ supabase: lavSupabase(rows), analysis: { ...rows[0] }, athleteId: ATLET, feedback })
  assert.equal(rows[0].status, 'shared')
  assert.equal(synlig(rows), true)
})

test('2943: atletens egen kladde deles ved svar, coachens egen kladde gør ikke', async () => {
  const egen = [raekke('draft', { source_mode: 'athlete_submission' })]
  await delVideoVedSvar({ supabase: lavSupabase(egen), analysis: { ...egen[0] }, athleteId: ATLET, feedback: {} })
  assert.equal(egen[0].status, 'shared')
  const coachens = [raekke('draft')]
  assert.equal(kanDeleVedSvar(coachens[0]), false)
  await assert.rejects(delVideoVedSvar({ supabase: lavSupabase(coachens), analysis: { ...coachens[0] }, athleteId: ATLET, feedback: {} }))
  assert.equal(coachens[0].status, 'draft')
  assert.equal(synlig(coachens), false)
})

test('2943: udeladt video deles aldrig, heller ikke når reviewet er forældet', async () => {
  const invalid = [raekke('invalid')]
  assert.equal(kanDeleVedSvar(invalid[0]), false)
  await assert.rejects(delVideoVedSvar({ supabase: lavSupabase(invalid), analysis: { ...invalid[0] }, athleteId: ATLET, feedback: {} }))
  assert.equal(invalid[0].status, 'invalid')
  // Coachen har reviewet åbent som coach_approved, men videoen er udeladt i en anden fane imens.
  const foraeldet = [raekke('invalid')]
  await assert.rejects(delVideoVedSvar({ supabase: lavSupabase(foraeldet), analysis: raekke('coach_approved'), athleteId: ATLET, feedback: {} }))
  assert.equal(foraeldet[0].status, 'invalid')
  assert.equal(synlig(foraeldet), false)
})

test('2943: en anden atlets video deles ikke', async () => {
  const rows = [raekke('coach_approved')]
  await assert.rejects(delVideoVedSvar({ supabase: lavSupabase(rows), analysis: { ...rows[0] }, athleteId: 'en-anden', feedback: {} }))
  assert.equal(rows[0].status, 'coach_approved')
})

test('2943: tale- og videosvar deler kun gennem den låste vej og tjekker før upload', () => {
  for (const fil of ['videoTalesvarOverlay.mjs', 'videoCoachvideoOverlay.mjs']) {
    const kilde = readFileSync(new URL(`./${fil}`, import.meta.url), 'utf8')
    assert.doesNotMatch(kilde, /from\('video_analyses'\)\.update/, `${fil} skriver ikke status uden lås`)
    assert.match(kilde, /delVideoVedSvar\(\{ supabase, analysis, athleteId, feedback \}\)/, fil)
    const tjek = kilde.indexOf('if (!kanDeleVedSvar(analysis))')
    assert.ok(tjek > 0 && tjek < kilde.indexOf('.upload(sti, blob'), `${fil} tjekker status før upload`)
  }
})
