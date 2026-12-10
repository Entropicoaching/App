// Ordre 3380a: appens del efter migrationspakken uge 50 (01 til 03 kørt i prod 8. dec.), prøvet i PGlite med pakkens
// egne filer oven på generalprøvens skema, som i plan/MIGRATIONSPAKKE-uge50/bevis. Appens rigtige funktioner kalder
// gennem generalprøvens PostgREST med atletens og coachens roller. Kun syntetiske personer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb, read } from '../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../e2e/pglite-postgrest.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js')) {
    return { url: new URL('./uge50PgFakes3380a.mjs', import.meta.url).href, shortCircuit: true }
  }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./athlete/laesninger.js')
const { lavAtletHandlinger } = await import('./dashboard/atletHandlinger.js')
const { indsaetMedEgetId } = await import('./genforsoegsId.mjs')
const { today } = await import('./athleteShared.js')

const LIVE = 'scripts/generalproeve/live/'
const PAKKE = ['20261208154300_uge50_01_f1_parathed_en_pr_dag.sql', '20261208154300_uge50_02_f7_genforsoeg_uden_dubletter.sql',
  '20261208154300_uge50_03_f8_staevneresultat_en_pr_dag.sql']
// readiness_logs og messages står ikke i katalogudtrækket: appens kolonner og RLS som i prod (atlet egne rækker, coach egne atleter).
const FIXTUR = `
alter table public.readiness_logs add column sleep_hours numeric, add column motivation integer, add column stress integer,
  add column sore_zones text[], add column readiness_score integer;
create policy readiness_athlete_own on public.readiness_logs for all to authenticated
  using (athlete_id in (select id from public.athletes where user_id = (select auth.uid())))
  with check (athlete_id in (select id from public.athletes where user_id = (select auth.uid())));
create policy readiness_coach_read on public.readiness_logs for select to authenticated
  using (athlete_id in (select id from public.athletes where coach_id = (select auth.uid())));
create policy messages_athlete_own on public.messages for all to authenticated
  using (athlete_id in (select id from public.athletes where user_id = (select auth.uid())))
  with check (athlete_id in (select id from public.athletes where user_id = (select auth.uid())));
create function public.my_athlete_id() returns uuid language sql stable security definer as
  $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;
`

async function scene() {
  const r = await createRehearsalDb()
  await r.db.exec(FIXTUR)
  await r.db.exec(read('scripts/generalproeve/meet-results-grund-3182.sql'))
  await r.db.exec(read(LIVE + '20261205201800_meet_results_athlete_write_2948.sql'))
  for (const fil of PAKKE) await r.db.exec(read(LIVE + fil))
  const server = await listenPgRest(r.rest, 0)
  const klient = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const rows = async (sql, args) => (await r.db.query(sql, args)).rows
  return { ...r, klient, rows, close: async () => { await server.close(); await r.db.close() } }
}

test('pakkens nøgler findes i PGlite som i prod', async () => {
  const s = await scene()
  try {
    const navne = (await s.rows(`select conname from pg_constraint where conname in ('readiness_logs_en_pr_dag', 'meet_results_en_pr_dag') order by 1`)).map(x => x.conname)
    assert.deepEqual(navne, ['meet_results_en_pr_dag', 'readiness_logs_en_pr_dag'])
  } finally { await s.close() }
})

// Ordre 3578: efter 23505 retter denne telefons nye svar dagens række (før blev den anden telefons tal vist og de nye smidt væk).
test('F1: anden telefon gemmer dagens Dagsform lige før; 23505 retter dagens række med de nye svar, ingen fejl', async () => {
  const s = await scene()
  try {
    const atlet = s.klient(PEOPLE.athlete)
    const andenTelefon = s.klient(PEOPLE.athlete)
    // Opslaget før gem finder intet; den anden telefon når at indsætte, før denne telefons insert kommer frem.
    const telefon = { from(table) {
      const q = atlet.from(table)
      if (table !== 'readiness_logs') return q
      return new Proxy(q, { get: (m, navn) => navn !== 'insert' ? (typeof m[navn] === 'function' ? m[navn].bind(m) : m[navn])
        : async raekke => {
          const forud = await andenTelefon.from('readiness_logs').insert({ ...raekke, energy: 2, readiness_score: 41 })
          assert.equal(forud.error, null)
          return m.insert(raekke)
        } })
    } }
    const set = { saving: [], fejl: [], log: [] }
    const h = lavLaesninger({ athlete: { id: ATHLETES.mine, user_id: PEOPLE.athlete.id }, guardWrite: () => telefon,
      readinessInput: { sleep: '8', energy: '5', motivation: '4', stress: '2', soreness: '1' },
      setSavingReadiness: v => set.saving.push(v), setReadinessError: v => set.fejl.push(v), setReadinessLog: v => set.log.push(v) })
    await h.saveReadiness()
    assert.deepEqual(set.fejl.filter(Boolean), [], 'atleten ser ingen fejl')
    assert.deepEqual(set.saving, [true, false])
    const dag = await s.rows('select * from public.readiness_logs where athlete_id = $1 and logged_date = $2', [ATHLETES.mine, today()])
    assert.equal(dag.length, 1, 'én række på dagen')
    assert.equal(dag[0].energy, 5, 'databasen har denne telefons nye energi')
    assert.equal(set.log.at(-1).energy, 5, 'Hjem viser det, der står i databasen')
    // Næste tryk retter dagens række (opslaget før gem), stadig én række.
    await lavLaesninger({ athlete: { id: ATHLETES.mine }, guardWrite: () => atlet, readinessInput: { sleep: '8', energy: '5', motivation: '4', stress: '2', soreness: '1' },
      setSavingReadiness: () => {}, setReadinessError: v => set.fejl.push(v), setReadinessLog: v => set.log.push(v) }).saveReadiness()
    const efter = await s.rows('select energy from public.readiness_logs where athlete_id = $1 and logged_date = $2', [ATHLETES.mine, today()])
    assert.deepEqual(efter.map(x => x.energy), [5])
    assert.deepEqual(set.fejl.filter(Boolean), [])
  } finally { await s.close() }
})

function coachHandlinger(form, flash) {
  return lavAtletHandlinger({ selectedAthlete: { id: ATHLETES.mine, squat: 999, bench: 999, deadlift: 999 }, meetResultForm: form,
    setSaving: () => {}, showFlash: (tekst, art) => flash.push([art, tekst]), fetchMeetResults: async () => {}, fetchAthletePRs: async () => {},
    setMeetResultForm: () => {}, setSelectedAthlete: () => {}, setAthletes: () => {} })
}

test('F8: coachens første resultat overtager atletens række (3462), det andet giver 23505 og rækken rettes', async () => {
  const s = await scene()
  try {
    globalThis.uge50Klient3380a = s.klient(PEOPLE.coach)
    const dag = '2026-11-21'
    const atletSendt = await s.klient(PEOPLE.athlete).from('meet_results')
      .insert({ athlete_id: ATHLETES.mine, meet_date: dag, squat: 140, meet_type: 'squat', entered_by: 'athlete' })
    assert.equal(atletSendt.error, null)
    const flash = []
    const form = squat => ({ contest: { squat: true }, squat, bodyweight: '', meet_date: dag, meet_name: 'Syntetisk', notes: '' })
    await coachHandlinger(form('150'), flash).saveMeetResult()
    await coachHandlinger(form('152,5'), flash).saveMeetResult()
    assert.deepEqual(flash.map(([art]) => art), ['success', 'success'], 'ingen fejl til coachen')
    const raekker = await s.rows('select entered_by, squat::float as squat from public.meet_results where athlete_id = $1 and meet_date = $2 order by entered_by', [ATHLETES.mine, dag])
    // Ordre 3534: efter 3462 overtager coachen atletens række (2948 regel 4); andet tryk finder ingen
    // atletrække, insert giver 23505 på meet_results_en_pr_dag, og coachens række rettes. Én række for dagen.
    assert.deepEqual(raekker, [{ entered_by: 'coach', squat: 152.5 }])
  } finally { delete globalThis.uge50Klient3380a; await s.close() }
})

test('F8: anon har ingen rettigheder på meet_results efter pakken', async () => {
  const s = await scene()
  try {
    const ret = await s.rows(`select privilege_type from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'meet_results' and grantee = 'anon'`)
    assert.deepEqual(ret, [])
  } finally { await s.close() }
})

test('F7: beskeden og måltidet landede, men svaret gik tabt; genforsøget sender samme id, 23505 tæller som gemt, én række', async () => {
  const s = await scene()
  try {
    const atlet = s.klient(PEOPLE.athlete)
    const sager = [
      ['messages', id => atlet.from('messages').insert({ id, athlete_id: ATHLETES.mine, sender_role: 'athlete', content: 'Syntetisk hej', category: 'besked' })],
      ['meal_logs', id => atlet.from('meal_logs').insert({ id, athlete_id: ATHLETES.mine, date: '2026-12-08', meal: 'Havregrød', kcal: 400, protein: 15, carb: 60, fat: 8 })],
    ]
    for (const [tabel, indsaet] of sager) {
      const noegle = `prøve:${tabel}`
      const ids = []
      // Første forsøg: rækken lander, men appen får en timeout i stedet for svaret.
      const foerste = await indsaetMedEgetId(noegle, async id => { ids.push(id); await indsaet(id); return { error: { message: 'Skrivningen svarede ikke inden 30000 ms' } } })
      assert.ok(foerste.error)
      const andet = await indsaetMedEgetId(noegle, async id => { ids.push(id); const svar = await indsaet(id); assert.equal(svar.error?.code, '23505'); return svar })
      assert.equal(andet.error, null, 'genforsøget tæller som gemt')
      assert.equal(ids[0], ids[1], 'samme id ved genforsøg')
      assert.equal((await s.rows(`select id from public.${tabel} where athlete_id = $1`, [ATHLETES.mine])).length, 1, `én række i ${tabel}`)
      // En ny afsendelse efter den gemte får et nyt id og bliver en ny række.
      const tredje = await indsaetMedEgetId(noegle, async id => { ids.push(id); return indsaet(id) })
      assert.equal(tredje.error, null)
      assert.notEqual(ids[2], ids[0])
      assert.equal((await s.rows(`select id from public.${tabel} where athlete_id = $1`, [ATHLETES.mine])).length, 2)
    }
  } finally { await s.close() }
})
