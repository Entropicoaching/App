// Ordre 3483: atletens stævneafsendelse (sendMeetResults) mod meet_results_en_pr_dag fra migrationspakken uge 50,
// prøvet i PGlite med pakkens egne filer oven på generalprøvens skema som i 3380a. To af atletens telefoner sender
// samme stævnedag: opslaget finder intet, den anden telefon når at indsætte først, og denne telefons insert giver 23505.
// Kun syntetiske personer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb, read } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../../e2e/pglite-postgrest.mjs'
import { plansFromMeetPlan, sendMeetResults } from './athleteMeetSend.mjs'

const LIVE = 'scripts/generalproeve/live/'
const DAG = '2026-12-12'
const plans = plansFromMeetPlan({ squat1: 140, squat2: 150, squat3: 157.5, bench1: 85, bench2: 90, bench3: 95, dead1: 170, dead2: 180, dead3: 190 })
const results = { squat: ['good', 'good', 'miss'], bench: ['good', 'miss', 'good'], deadlift: ['good', 'good', 'good'] }

async function scene() {
  const r = await createRehearsalDb()
  // Som i 3380a: my_athlete_id står ikke i katalogudtrækket.
  await r.db.exec(`create function public.my_athlete_id() returns uuid language sql stable security definer as
    $$ select id from public.athletes where user_id = auth.uid() limit 1 $$;`)
  await r.db.exec(read('scripts/generalproeve/meet-results-grund-3182.sql'))
  await r.db.exec(read(LIVE + '20261205201800_meet_results_athlete_write_2948.sql'))
  await r.db.exec(read(LIVE + '20261208154300_uge50_03_f8_staevneresultat_en_pr_dag.sql'))
  const server = await listenPgRest(r.rest, 0)
  const klient = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const rows = async (sql, args) => (await r.db.query(sql, args)).rows
  return { klient, rows, close: async () => { await server.close(); await r.db.close() } }
}

// Telefonen, hvis insert kommer frem efter, at en anden skriver har indsat sin række samme dag.
function telefonMedForspring(egen, forspring) {
  return { from(table) {
    const q = egen.from(table)
    if (table !== 'meet_results') return q
    return new Proxy(q, { get: (m, navn) => navn !== 'insert' ? (typeof m[navn] === 'function' ? m[navn].bind(m) : m[navn])
      : raekke => ({ select: async kolonner => {
        await forspring(raekke)
        return m.insert(raekke).select(kolonner)
      } }) })
  } }
}

test('3483: anden telefon sender samme stævnedag lige før; 23505 retter atletens egen række, én række, status sent', async () => {
  const s = await scene()
  try {
    const andenTelefon = s.klient(PEOPLE.athlete)
    const client = telefonMedForspring(s.klient(PEOPLE.athlete), async raekke => {
      const forud = await andenTelefon.from('meet_results').insert({ ...raekke, squat: 140, total: 140 })
      assert.equal(forud.error, null)
    })
    const svar = await sendMeetResults({ client, athleteId: ATHLETES.mine, meetDate: DAG, plans, results })
    assert.deepEqual(svar, { status: 'sent' }, 'atleten ser ikke "Kunne ikke sende"')
    const raekker = await s.rows('select entered_by, squat::float as squat, total::float as total from public.meet_results where athlete_id = $1 and meet_date = $2', [ATHLETES.mine, DAG])
    assert.deepEqual(raekker, [{ entered_by: 'athlete', squat: 150, total: 435 }], 'én række med det seneste afsendte')
  } finally { await s.close() }
})

test('3483: coachen registrerer dagen lige før atletens insert; atleten får coach, coachens række er urørt', async () => {
  const s = await scene()
  try {
    const coach = s.klient(PEOPLE.coach)
    // Coachens række har entered_by coach og rammer ikke atletens nøgle; atletens insert lander, men
    // næste afsendelse ser coachens række. Prøven sikrer, at 23505-grenen ikke ændrer coachens række.
    const client = telefonMedForspring(s.klient(PEOPLE.athlete), async raekke => {
      const atletForud = await s.klient(PEOPLE.athlete).from('meet_results').insert({ ...raekke, squat: 140, total: 140 })
      assert.equal(atletForud.error, null)
      const coachForud = await coach.from('meet_results').insert({ athlete_id: ATHLETES.mine, meet_date: DAG, squat: 155, meet_type: 'squat', entered_by: 'coach' })
      assert.equal(coachForud.error, null)
    })
    const svar = await sendMeetResults({ client, athleteId: ATHLETES.mine, meetDate: DAG, plans, results })
    assert.deepEqual(svar, { status: 'coach' })
    const raekker = await s.rows('select entered_by, squat::float as squat from public.meet_results where athlete_id = $1 and meet_date = $2 order by entered_by', [ATHLETES.mine, DAG])
    assert.deepEqual(raekker, [{ entered_by: 'athlete', squat: 140 }, { entered_by: 'coach', squat: 155 }])
  } finally { await s.close() }
})
