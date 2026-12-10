// Ordre 3842 (3450 del 2): appens egne læse- og gemmefunktioner mod generalprøvens prod-kopi, før og efter
// 3450-migrationen. Kaldene går gennem postgrest-js og generalprøvens PostgREST over PGlite; rpc/<funktion>
// køres her med samme rolle og claims. Kun syntetiske brugere og tekster, ingen net.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { createRehearsalDb, read, PEOPLE, ATHLETES } from '../../../scripts/generalproeve/proeveDb.mjs'
import { ATHLETE_COLUMNS, medNoterFra } from '../../atletKolonner.mjs'
import { createCoachNoteSaver } from '../../dashboard/coachNotes.mjs'
import { saveCoachChoices, withCoachNotes as medCoachNoter } from '../../athlete/coachMobility.mjs'
import { tidligeKaldForRolle } from '../../tidligStart.js'

const UP = 'supabase/sql/udkast/20261208120000_athletes_notes_coach_only_3450_DRAFT.sql'
const { coach, athlete, otherCoach } = PEOPLE
const { mine, other, unclaimed } = ATHLETES
const NOTE = 'Syntetisk coachnote 3842'
const LIB = { Squat: [{ options: [{ id: 'syn-squat-1', name: 'Syntetisk squatøvelse' }] }] }
const CHOICES = { Squat: { need: 'Mere dybde', ids: ['syn-squat-1'] } }

// Uge 50-pakken (06, kørt i prod 8. dec.) gav athletes.enkel_visning; prod-kopien fra 8. nov. har den ikke.
const ENKEL_VISNING_SQL = 'alter table public.athletes add column if not exists enkel_visning boolean;'

async function withDb(run) {
  const { db, rest } = await createRehearsalDb({ withExtra: false })
  try {
    await db.exec(ENKEL_VISNING_SQL)
    await db.query('update public.athletes set notes = $1 where id in ($2, $3)', [NOTE, mine, other])
    // rpc/<navn> som PostgREST: én transaktion med rollen fra tokenet; ukendt funktion giver 404 PGRST202.
    const rpc = (name, body, claims) => rest.serial(async () => {
      const exists = (await db.query(`select count(*)::int n from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [name])).rows[0].n
      if (!/^[a-z_0-9]+$/.test(name) || !exists) return { status: 404, body: { code: 'PGRST202', message: `Could not find the function public.${name} in the schema cache` } }
      const keys = Object.keys(body ?? {})
      const args = keys.map(k => body[k])
      const call = `public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`
      await db.exec('begin')
      try {
        await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [JSON.stringify(claims), claims.sub ?? ''])
        await db.exec(`set local role ${claims.role === 'authenticated' ? 'authenticated' : 'anon'}`)
        const scalar = (await db.query(`select p.proretset from pg_proc p where p.proname = $1 and p.pronamespace = 'public'::regnamespace`, [name])).rows[0].proretset === false
        const result = scalar
          ? (await db.query(`select to_json(${call}) r`, args)).rows[0].r
          : (await db.query(`select coalesce(json_agg(t), '[]') r from ${call} t`, args)).rows[0].r
        await db.exec('commit')
        return { status: 200, body: result }
      } catch (error) {
        await db.exec('rollback').catch(() => {})
        return { status: error.code === '42501' ? 403 : 400, body: { code: error.code, message: error.message, details: null, hint: null } }
      }
    })
    const clientFor = person => {
      const claims = { sub: person.id, email: person.email, role: 'authenticated', aud: 'authenticated' }
      const fetch = async (input, init = {}) => {
        const url = new URL(String(input))
        const headers = Object.fromEntries(new Headers(init.headers).entries())
        const body = init.body ? JSON.parse(init.body) : undefined
        const path = decodeURIComponent(url.pathname.replace(/^\/rest\/v1\//, ''))
        const answer = path.startsWith('rpc/')
          ? await rpc(path.slice(4), body, claims)
          : await rest.handle({ method: init.method || 'GET', table: path, params: url.searchParams, body, headers: { ...headers, authorization: `Bearer tok-${person.id}` } })
        // PATCH/POST med Accept: vnd.pgrst.object svarer PostgREST med ét objekt.
        let out = answer.body
        if (Array.isArray(out) && /vnd\.pgrst\.object/.test(String(headers.accept ?? '')) && (init.method || 'GET') !== 'GET') {
          if (out.length !== 1) return new Response(JSON.stringify({ code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }), { status: 406 })
          out = out[0]
        }
        return new Response(out === undefined ? null : JSON.stringify(out), { status: answer.status, headers: { 'Content-Type': 'application/json', ...(answer.headers ?? {}) } })
      }
      return new PostgrestClient('http://pglite/rest/v1', { fetch })
    }
    await run({ db, clientFor, up: () => rest.exec(read(UP)) })
  } finally { await db.close() }
}

const notesFor = async (db, id) => (await db.query('select notes from public.athletes where id = $1', [id])).rows[0].notes

test('3842 foer migrationen: kolonnelisten, coachens noter og gem virker ad den gamle vej', { timeout: 180000 }, () => withDb(async ({ db, clientFor }) => {
  const c = clientFor(coach)
  const { data, error } = await c.from('athletes').select(ATHLETE_COLUMNS).order('id')
  assert.equal(error, null)
  assert.equal(data.length, 3)
  assert.ok(data.every(row => !('notes' in row)), 'listen har ingen notes')
  assert.ok(data.every(row => 'enkel_visning' in row), 'hele listen')
  const merged = await medCoachNoter(c, data)
  assert.equal(merged.find(r => r.id === mine).notes, NOTE, 'gammel vej: notes læses direkte')

  let saved
  const save = createCoachNoteSaver({ enabled: true, athlete: merged.find(r => r.id === mine), coachId: coach.id, client: c, onSaved: row => { saved = row }, now: () => new Date('2026-12-10T10:00:00.000Z') })
  assert.equal(await save('Ny syntetisk note'), true)
  assert.match(await notesFor(db, mine), /Ny syntetisk note/)
  assert.equal(saved.notes, await notesFor(db, mine))

  // Atleten læser stadig sin egen række med listen (og har før migrationen selv adgang til notes; det er hullet).
  const a = clientFor(athlete)
  const own = await a.from('athletes').select(ATHLETE_COLUMNS).eq('user_id', athlete.id).maybeSingle()
  assert.equal(own.error, null)
  assert.equal(own.data.id, mine)
  assert.equal('notes' in own.data, false)
}))

test('3842 efter migrationen: coachen læser og gemmer noter, atleten får ingen, resten virker', { timeout: 180000 }, () => withDb(async ({ db, clientFor, up }) => {
  await up()
  const c = clientFor(coach)
  const a = clientFor(athlete)

  // Den gamle læsning fejler nu; derfor kolonnelisten.
  assert.equal((await c.from('athletes').select('*').order('id')).error?.code, '42501')

  // Atleten: egen række med alle felter undtagen notes, også via claim-vejens filtre.
  const own = await a.from('athletes').select(ATHLETE_COLUMNS).eq('user_id', athlete.id).eq('id', mine).maybeSingle()
  assert.equal(own.error, null)
  assert.equal(own.data.kcal_target, 2800)
  assert.equal('notes' in own.data, false)
  assert.equal((await a.from('athletes').select('notes').eq('id', mine)).error?.code, '42501')
  const atletNoter = await medCoachNoter(a, own.data)
  assert.equal(atletNoter.notes, undefined, 'atleten får ingen noter, heller ikke via funktionen')
  assert.equal((await a.from('athletes').select(ATHLETE_COLUMNS).eq('id', other)).data.length, 0, 'ikke en andens række')

  // Coachen: listen og noterne via coach_athlete_notes_v1.
  const list = await c.from('athletes').select(ATHLETE_COLUMNS).order('id')
  assert.equal(list.error, null)
  assert.equal(list.data.length, 3)
  assert.ok(list.data.every(row => 'enkel_visning' in row && !('notes' in row)), 'hele listen, når kolonnen findes')
  const merged = await medCoachNoter(c, list.data)
  assert.equal(merged.find(r => r.id === mine).notes, NOTE)
  assert.equal(merged.find(r => r.id === unclaimed).notes, null)

  // Coachens note gemmes via set_athlete_notes_v1; en forældet tekst afvises.
  let saved
  const athleteRow = merged.find(r => r.id === mine)
  const save = createCoachNoteSaver({ enabled: true, athlete: athleteRow, coachId: coach.id, client: c, onSaved: row => { saved = row }, now: () => new Date('2026-12-10T10:00:00.000Z') })
  assert.equal(await save('Efter migrationen'), true)
  assert.match(await notesFor(db, mine), /Efter migrationen/)
  assert.equal(saved.notes, await notesFor(db, mine))
  assert.equal(saved.kcal_target, 2800, 'resten af rækken bevares')
  const stale = createCoachNoteSaver({ enabled: true, athlete: athleteRow, coachId: coach.id, client: c, onSaved: () => {} })
  await assert.rejects(stale('Forældet'), /ikke gemt/)

  // Mobilitetens reservemarkør i notes gemmes via funktionen (public-coachMobility.mjs er en byte-kopi, se PUBLIC-CONTRACTS.json).
  for (const choices of [CHOICES, {}]) {
    const current = await medCoachNoter(c, (await c.from('athletes').select(ATHLETE_COLUMNS).eq('id', unclaimed).maybeSingle()).data)
    const result = await saveCoachChoices({ enabled: true, client: c, coachId: coach.id, athlete: current, choices, library: LIB })
    assert.equal(result.error, null)
    assert.equal(result.athlete.notes, await notesFor(db, unclaimed))
  }
  assert.doesNotMatch(String(await notesFor(db, unclaimed)), /HARA-MOBILITY-V1/)

  // Opdatering med .select(kolonneliste) virker; noterne beholdes fra den viste række.
  const upd = await c.from('athletes').update({ kcal_target: 2900 }).eq('id', mine).select(ATHLETE_COLUMNS).single()
  assert.equal(upd.error, null)
  assert.equal(upd.data.kcal_target, 2900)
  assert.equal(medNoterFra(upd.data, saved).notes, saved.notes)
  assert.equal((await c.from('athletes').update({ kcal_target: 2901 }).eq('id', mine).select().single()).error?.code, '42501', 'den gamle .select() fejler')
  assert.equal((await c.from('athletes').update({ enkel_visning: true }).eq('id', mine).select('id, enkel_visning').maybeSingle()).data.enkel_visning, true)

  // En anden coach ser kun sin egen atlets noter og kan ikke gemme på min.
  const o = clientFor(otherCoach)
  const fremmed = await medCoachNoter(o, (await o.from('athletes').select(ATHLETE_COLUMNS).order('id')).data)
  assert.deepEqual(fremmed.map(r => r.id), [other])
  assert.equal(fremmed[0].notes, NOTE)
  const ondt = createCoachNoteSaver({ enabled: true, athlete: { id: mine, notes: await notesFor(db, mine) }, coachId: otherCoach.id, client: o, onSaved: () => {} })
  await assert.rejects(ondt('fremmed'), /ikke gemt/)
}))

test('3842: de tidlige kald bruger kolonnelisten og virker efter migrationen', { timeout: 180000 }, () => withDb(async ({ clientFor, up }) => {
  await up()
  for (const [rolle, person] of [['coach', coach], ['athlete', athlete]]) {
    const [adresse] = tidligeKaldForRolle(rolle, person.id).filter(url => url.startsWith('/rest/v1/athletes'))
    assert.ok(adresse && !adresse.includes('select=*'))
    let svar
    const fetch = clientFor(person)
    // Samme adresse som skærmen; svaret skal være 200 uden notes.
    svar = await fetch.fetch('http://pglite' + adresse)
    assert.equal(svar.status, 200)
    const rows = await svar.json()
    assert.ok(rows.length >= 1 && rows.every(row => !('notes' in row)))
  }
}))
