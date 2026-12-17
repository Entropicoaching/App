// Ordre 4359 (Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"): coachens × på en video gemmes i
// video_analyses.coach_dismissed_at, og Fortryd rydder det. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { fortrydDb } from './fortrydFjern4104.mjs'

const modul = () => import('./videoKryds4359.mjs').catch(() => null)
const video = (id, extra = {}) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: `${day}T08:00:00Z`, ...extra })

// Køens læsning (enhed B henter uden de fjernede, og uden kolonnen som før) prøves i src/dashboard/videoKoeKryds4359.test.mjs.
test('× skriver coach_dismissed_at for videoerne i rækken, Fortryd rydder det', async () => {
  const m = await modul()
  assert.ok(m?.gemVideoKryds)
  m.nulstilKrydsFelt()
  const p = productionFixture()
  p.coachMorningData.videos.rows = [video('v1'), video('v2')]
  const rows = coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox.filter(r => r.item?.kind === 'video')
  const videoer = m.videoerI(rows)
  assert.deepEqual(videoer, [{ id: 'v1', athlete_id: athleteId }, { id: 'v2', athlete_id: athleteId }])
  const kald = []
  const client = { from: t => ({ update: v => { const k = { t, v, eq: [] }; kald.push(k); const kaede = { eq: (a, b) => { k.eq.push([a, b]); return kaede }, then: r => r({ error: null }) }; return kaede } }) }
  assert.equal(await m.gemVideoKryds(client, videoer, '2026-12-17T10:00:00.000Z'), true)
  assert.deepEqual(kald.map(k => [k.t, k.v.coach_dismissed_at, k.eq]), [
    ['video_analyses', '2026-12-17T10:00:00.000Z', [['id', 'v1'], ['athlete_id', athleteId]]],
    ['video_analyses', '2026-12-17T10:00:00.000Z', [['id', 'v2'], ['athlete_id', athleteId]]]])
  kald.length = 0
  await fortrydDb({ batch: { beskeder: [], checkins: {}, videoer }, coachId: 'c', client })
  assert.deepEqual(kald.map(k => k.v), [{ coach_dismissed_at: null }, { coach_dismissed_at: null }])
})

test('koblingen: køen i laesninger.js og × i CoachScreen bruger databasefeltet', () => {
  const laes = readFileSync(new URL('../../dashboard/laesninger.js', import.meta.url), 'utf8')
  assert.match(laes, /hentVideoKoe\(felter =>/)
  assert.doesNotMatch(laes, /videoKryds4359/, 'laesninger.js importerer intet nyt')
  assert.match(laes, /\.is\('coach_dismissed_at', null\)/, 'de fjernede tages fra før limit\(50\)')
  const skaerm = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')
  assert.match(skaerm, /gemVideoKryds\(props\.notesClient, videoer\)/)
})
