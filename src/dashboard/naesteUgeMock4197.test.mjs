// Ordre 4197: "Generér næste uge" i mocken. Før svarede mocken 404 på draft-next-week, så coachen altid
// så "Udkastet kunne ikke dannes". Nu bygger mocken udkastet af denne uge som edge-funktionen.
// Kun syntetiske data fra e2e/fixtures.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockSupabase } from '../../e2e/mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID, WEEK_ID } from '../../e2e/fixtures.mjs'
import { INGEN_UGE, ugeFindesTekst, udkastDage } from './naesteUgeUdkast.js'

async function medMock(seed, fn) {
  const mock = createMockSupabase(seed)
  mock.setClock('2026-12-14T09:00:00Z')
  await mock.listen(0)
  const base = `http://127.0.0.1:${mock.server.address().port}`
  const login = async user => (await (await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: user.email, password: user.password }),
  })).json()).access_token
  const kald = async (token, body) => {
    const res = await fetch(`${base}/functions/v1/draft-next-week`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    })
    return { status: res.status, json: await res.json() }
  }
  try { return await fn({ mock, login, kald }) } finally { await mock.close() }
}

test('4197: preview i mocken bygger næste uge af denne uge med dag, øvelse, sæt og kg', async () => {
  await medMock(buildSeed({ now: new Date('2026-12-14T09:00:00Z') }), async ({ mock, login, kald }) => {
    const token = await login(COACH_USER)
    const foer = ['weeks', 'sessions', 'exercises', 'training_progression_states'].map(t => mock.table(t).length)
    const { status, json } = await kald(token, { mode: 'preview', athlete_id: ATHLETE_ID })
    assert.equal(status, 200, JSON.stringify(json))
    assert.equal(json.draft.source_week_id, WEEK_ID)
    assert.equal(json.draft.p_payload.week, 2)
    assert.equal(json.draft.start_date, '2026-12-21')
    assert.equal(json.progression.status, 'approval_required')
    assert.equal(json.progression.can_commit, false)
    const dage = udkastDage(json.draft.p_payload)
    assert.equal(dage.length, 1)
    assert.equal(dage[0].dag, 'Mandag')
    assert.deepEqual(dage[0].oevelser, ['Squat: 4 × 4 · 80 kg · RPE 8'])
    // Udkastet sendes ikke af sig selv: preview skriver intet.
    assert.deepEqual(['weeks', 'sessions', 'exercises', 'training_progression_states'].map(t => mock.table(t).length), foer)
  })
})

test('4197: coachen godkender og gemmer selv; først da findes uge 2', async () => {
  await medMock(buildSeed({ now: new Date('2026-12-14T09:00:00Z') }), async ({ mock, login, kald }) => {
    const token = await login(COACH_USER)
    const { json: udkast } = await kald(token, { mode: 'preview', athlete_id: ATHLETE_ID })
    const d = udkast.draft
    const { status: gs, json: god } = await kald(token, { mode: 'approve_progression_state', athlete_id: ATHLETE_ID, payload: {
      state: udkast.progression.proposal, source_week_id: d.source_week_id, target_week_number: d.target_week_number,
      target_week_id: d.target_week_id, draft_payload: d.p_payload } })
    assert.equal(gs, 200, JSON.stringify(god))
    assert.equal(mock.table('weeks').filter(w => w.athlete_id === ATHLETE_ID).length, 1)
    const { status, json } = await kald(token, { mode: 'commit', athlete_id: ATHLETE_ID, payload: { ...d, progression_state_id: god.progression.state_id } })
    assert.equal(status, 200, JSON.stringify(json))
    const uge2 = mock.table('weeks').find(w => w.athlete_id === ATHLETE_ID && w.week_number === 2)
    assert.equal(uge2.start_date, '2026-12-21')
    const pas = mock.table('sessions').filter(s => s.week_id === uge2.id)
    assert.equal(pas.length, 1); assert.equal(pas[0].weekday, 0)
    const ex = mock.table('exercises').filter(e => e.session_id === pas[0].id)
    assert.deepEqual(ex.map(e => [e.name, e.sets, e.reps, e.recommended_weight]), [['Squat', 4, '4', 80]])
    // Uge 2 er ikke startet endnu, så næste preview vil ikke overskrive den og siger hvad coachen kan gøre.
    const igen = await kald(token, { mode: 'preview', athlete_id: ATHLETE_ID })
    assert.equal(igen.status, 409)
    assert.equal(igen.json.error, ugeFindesTekst(2))
  })
})

test('4197: ingen uge at bygge på giver en dansk sætning med hvad coachen kan gøre; atlet afvises', async () => {
  const seed = buildSeed(); seed.tables.weeks = []; seed.tables.sessions = []; seed.tables.exercises = []
  await medMock(seed, async ({ login, kald }) => {
    const { status, json } = await kald(await login(COACH_USER), { mode: 'preview', athlete_id: ATHLETE_ID })
    assert.equal(status, 404)
    assert.equal(json.error, INGEN_UGE)
    assert.equal((await kald(await login(ATHLETE_USER), { mode: 'preview', athlete_id: ATHLETE_ID })).status, 403)
  })
})
