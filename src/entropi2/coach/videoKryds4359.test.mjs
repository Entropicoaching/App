// Ordre 4359 (Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"): coachens × på en video gemmes i
// video_analyses.coach_dismissed_at. En anden enhed (tom localStorage) henter køen uden videoen, og tallet er 0.
// Uden kolonnen hentes køen som før (localStorage er reserven). Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { fortrydDb } from './fortrydFjern4104.mjs'

const modul = () => import('./videoKryds4359.mjs').catch(() => null)
const video = (id, extra = {}) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: `${day}T08:00:00Z`, ...extra })
const FELTER = 'id,athlete_id,status,source_mode,created_at'

test('enhed B: en video, coachen har fjernet på enhed A, er væk fra køen, indbakken og tallet', async () => {
  const m = await modul()
  assert.ok(m?.hentVideoKoe, 'før: × gemmes kun i localStorage, og køen kender ikke coach_dismissed_at')
  m.nulstilKrydsFelt()
  const valgt = []
  const svar = await m.hentVideoKoe(async felter => { valgt.push(felter); return { data: [video('v1', { coach_dismissed_at: `${day}T09:00:00Z` }), video('v2')], error: null } }, FELTER)
  assert.deepEqual(valgt, [`${FELTER},coach_dismissed_at`])
  assert.deepEqual(svar.data.map(v => v.id), ['v2'])
  const p = productionFixture()
  p.coachMorningData.videos.rows = svar.data
  const inbox = coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox
  assert.deepEqual(inbox.filter(r => r.item?.kind === 'video').map(r => r.key), ['video-v2'])
  const alle = await m.hentVideoKoe(async () => ({ data: [video('v1', { coach_dismissed_at: `${day}T09:00:00Z` })], error: null }), FELTER)
  p.coachMorningData.videos.rows = alle.data
  assert.equal(coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox.filter(r => r.item?.kind === 'video').length, 0, 'tallet er 0')
})

test('uden kolonnen (migrationen venter) hentes køen som før', async () => {
  const m = await modul()
  assert.ok(m?.hentVideoKoe)
  m.nulstilKrydsFelt()
  const valgt = []
  const svar = await m.hentVideoKoe(async felter => {
    valgt.push(felter)
    return felter.includes('coach_dismissed_at')
      ? { data: null, error: { code: '42703', message: 'column video_analyses.coach_dismissed_at does not exist' } }
      : { data: [video('v1')], error: null }
  }, FELTER)
  assert.deepEqual(valgt, [`${FELTER},coach_dismissed_at`, FELTER])
  assert.deepEqual(svar.data.map(v => v.id), ['v1'])
  assert.equal(m.krydsFeltMangler(), true)
  const igen = []
  await m.hentVideoKoe(async felter => { igen.push(felter); return { data: [], error: null } }, FELTER)
  assert.deepEqual(igen, [FELTER], 'næste hentning spørger ikke efter feltet igen')
  assert.equal(await m.gemVideoKryds({ from: () => { throw new Error('må ikke skrive') } }, [{ id: 'v1', athlete_id: athleteId }]), false)
  m.nulstilKrydsFelt()
  const fejl = await m.hentVideoKoe(async () => ({ data: null, error: { code: '500', message: 'nede' } }), FELTER)
  assert.equal(fejl.error.code, '500', 'andre fejl går videre som før')
})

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
  assert.match(laes, /\.is\('coach_dismissed_at', null\)/, 'de fjernede tages fra før limit\(50\)')
  const skaerm = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')
  assert.match(skaerm, /gemVideoKryds\(props\.notesClient, videoer\)/)
})
