// Ordre 3380a: hjælperen til klientens eget id, mockens nøgler fra migrationspakken uge 50, og at besked og hurtigt
// måltid faktisk sender id'et. Kun syntetiske id'er.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { erDublet, indsaetMedEgetId } from './genforsoegsId.mjs'
import { createMockSupabase } from '../e2e/mock-supabase.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

test('erDublet kender 23505 og Postgres-teksten, intet andet', () => {
  assert.equal(erDublet({ code: '23505' }), true)
  assert.equal(erDublet({ message: 'duplicate key value violates unique constraint "messages_pkey"' }), true)
  assert.equal(erDublet({ code: '42501' }), false)
  assert.equal(erDublet(null), false)
})

test('samme id ved genforsøg efter fejl; 23505 tæller som gemt; nyt id efter en gemt afsendelse', async () => {
  const ids = []
  const fejl = await indsaetMedEgetId('k1', async id => { ids.push(id); return { error: { message: 'net nede' } } })
  assert.equal(fejl.error.message, 'net nede')
  const dublet = await indsaetMedEgetId('k1', async id => { ids.push(id); return { data: null, error: { code: '23505' } } })
  assert.equal(dublet.error, null)
  const ny = await indsaetMedEgetId('k1', async id => { ids.push(id); return { error: null } })
  assert.equal(ny.error, null)
  assert.match(ids[0], UUID)
  assert.equal(ids[1], ids[0])
  assert.notEqual(ids[2], ids[0])
  // En anden afsendelse (anden nøgle) får sit eget id, også mens den første venter.
  await indsaetMedEgetId('k2', async id => { ids.push(id); return { error: { code: '57014' } } })
  await indsaetMedEgetId('k3', async id => { ids.push(id); return { error: null } })
  assert.notEqual(ids[3], ids[4])
})

test('et svar uden { error }-form sendes uændret videre, så skrivevagten stadig kalder det en fejl', async () => {
  assert.equal(await indsaetMedEgetId('k4', async () => undefined), undefined)
})

test('besked (indsaetBesked) og hurtigt måltid (indsaetMedEgetId) sender eget id', () => {
  const besked = readFileSync(new URL('./athlete/beskederOgVaegt.jsx', import.meta.url), 'utf8')
  // Ordre 3649: beskeden bruger 3560's indsaetBesked (eget id, 23505 på id'et tæller som sendt) i stedet for indsaetMedEgetId.
  assert.match(besked, /indsaetBesked\(supabase, noegle, \{ athlete_id: athlete\.id, sender_role: 'athlete', content, category: msgTrack \}\)/)
  assert.match(besked, /client\.from\('messages'\)\.insert\(\{ id: ventende\.id, \.\.\.row \}\)/)
  const kost = readFileSync(new URL('./athlete/kostHandlinger.js', import.meta.url), 'utf8')
  assert.match(kost, /indsaetMedEgetId\([^,]+, id => supabase\.from\('meal_logs'\)\.insert\(\{\s*id, /)
})

test('mocken kender pakkens nøgler: readiness_logs og meet_results giver 23505, nutrition_targets_v1 springer ens mål over', async () => {
  const mock = createMockSupabase({ users: [], tables: {} })
  await mock.listen(0)
  const url = `http://127.0.0.1:${mock.server.address().port}/rest/v1/`
  const post = (tabel, body) => fetch(url + tabel, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const A = '33333333-3333-4333-8333-333333333333'
    assert.equal((await post('readiness_logs', { athlete_id: A, logged_date: '2026-12-08', energy: 3 })).status, 201)
    const igen = await post('readiness_logs', { athlete_id: A, logged_date: '2026-12-08', energy: 4 })
    assert.equal(igen.status, 409)
    assert.equal((await igen.json()).code, '23505')
    assert.equal((await post('readiness_logs', { athlete_id: A, logged_date: '2026-12-09', energy: 4 })).status, 201)

    assert.equal((await post('meet_results', { athlete_id: A, meet_date: '2026-11-21', squat: 150 })).status, 201)
    assert.equal(mock.table('meet_results')[0].entered_by, 'coach', 'databasens standard')
    assert.equal((await post('meet_results', { athlete_id: A, meet_date: '2026-11-21', squat: 140, entered_by: 'athlete' })).status, 201)
    assert.equal((await post('meet_results', { athlete_id: A, meet_date: '2026-11-21', squat: 155, entered_by: 'coach' })).status, 409)
    assert.equal(mock.table('meet_results').length, 2)

    const maal = { athlete_id: A, effective_from: '2026-12-08', set_by: A, water_ml: 2000 }
    assert.equal((await post('nutrition_targets_v1', maal)).status, 201)
    assert.equal((await post('nutrition_targets_v1', maal)).status, 201)
    assert.equal(mock.table('nutrition_targets_v1').length, 1, 'ens gentagelse gemmes ikke')
    assert.equal((await post('nutrition_targets_v1', { ...maal, water_ml: 2500 })).status, 201)
    assert.equal(mock.table('nutrition_targets_v1').length, 2)
  } finally { await mock.close() }
})
