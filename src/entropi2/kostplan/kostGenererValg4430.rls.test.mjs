// Ordre 4430: coachens afsendelse (planAdapter.activate) skriver retterne i kost_valg_v1_alternativer under RLS i PGlite
// (20261218220000_kost_valg_4423.sql og 20261219100000_kost_valg_laas_4424.sql). Atleten læser kun egne retter, coachen
// kun sine atleters; uden migrationen sendes dagen som i dag. Kun syntetiske prøvebrugere og fødevarer fra kataloget.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { createPlanAdapter } from './planAdapter.mjs'
import { openPortalPlan } from './coach/portalModel.mjs'
import { memoryStorage } from './coach/portal.fixture.mjs'
import { forslagSkabelon } from './coach/PortalPlan.mjs'
import { laesNaesteUge, vaelgSkridt, indkoebAfVaelg } from './atlet/vaelgModel4424.mjs'

const fil = navn => readFileSync(new URL('../../../supabase/' + navn, import.meta.url), 'utf8')
const id = n => `44300000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [coach, fremmedCoach, uA, uB, aA, aB] = Array.from({ length: 6 }, (_, i) => id(i + 1))
const date = '2026-12-28'
const tabeller = ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kost_valg_v1_alternativer', 'kost_valg_v1_valg']

function plan(athleteId) {
  const lager = memoryStorage()
  const c = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete: { id: 'synthetic-' + athleteId, age: 30, bodyweight: 80, goal: 'maintain' },
    date, storage: () => lager }).controller
  c.generate(forslagSkabelon([[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]], 4, true), { holdAntal: true })
  const s = c.snapshot()
  return { athleteId, date, goal: 'maintain', intensity: 10, meals: s.meals, alternativer: s.meals.map((meal, j) => [meal, ...s.valg[j]]) }
}

async function fixture(migrationer, run) {
  const db = new PGlite()
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
      grant usage on schema public,auth to authenticated,anon; grant execute on function auth.uid(), auth.jwt() to authenticated,anon;
      create table public.athletes(id uuid primary key,user_id uuid,coach_id uuid,name text not null);
      alter table public.athletes enable row level security; grant select on public.athletes to authenticated;
      create policy fixture_athlete on public.athletes for select to authenticated using(user_id=auth.uid() or coach_id=auth.uid());`)
    await db.query('insert into public.athletes values($1,$2,$3,$4),($5,$6,$3,$7)', [aA, uA, coach, 'Prøve A', aB, uB, 'Prøve B'])
    await db.exec(fil('sql/udkast/20261104211000_kostplan_v1_DRAFT.sql'))
    for (const m of migrationer) await db.exec(fil('migrations/' + m))
    const as = async who => {
      await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [who]); await db.exec('set role authenticated')
    }
    // Supabase-lignende klient over PGlite: select med filtre, insert med og uden select('*').
    const client = { from(table) {
      assert.ok(tabeller.includes(table), table)
      const args = [], filters = []
      let columns = '*', limit = 501, rows = null, returning = false
      const column = k => { assert.match(k, /^[a-z_]+$/); return k }
      const filter = (k, op, v) => { args.push(v); filters.push(`${column(k)}${op}$${args.length}`); return q }
      const q = {
        select(s) { if (rows) returning = true; else columns = s; return q },
        limit(n) { limit = n; return q }, order() { return q },
        eq: (k, v) => filter(k, '=', v), gt: (k, v) => filter(k, '>', v), lte: (k, v) => filter(k, '<=', v), gte: (k, v) => filter(k, '>=', v),
        in(k, values) { const slots = values.map(v => { args.push(v); return '$' + args.length }); filters.push(`${column(k)} in (${slots.join(',')})`); return q },
        insert(payload) { rows = Array.isArray(payload) ? payload : [payload]; return q },
        then(ok, bad) { return (async () => {
          try {
            if (rows) {
              const ud = []
              for (const row of rows) {
                const keys = Object.keys(row).map(column)
                const r = await db.query(`insert into public.${table}(${keys.join(',')}) select ${keys.join(',')} from jsonb_populate_record(null::public.${table}, $1) returning row_to_json(${table}) value`, [JSON.stringify(row)])
                ud.push(r.rows[0].value)
              }
              return { data: returning ? ud : null, error: null }
            }
            const where = filters.length ? ' where ' + filters.join(' and ') : ''
            const r = await db.query(`select row_to_json(selected) value from (select ${columns} from public.${table}${where} limit ${limit}) selected`, args)
            return { data: r.rows.map(x => x.value), error: null }
          } catch (e) { return { data: null, error: { code: e.code, message: e.message } } }
        })().then(ok, bad) },
      }
      return q
    } }
    await run({ db, as, client })
  } finally { await db.close() }
}

const MIGRATIONER = ['20261218220000_kost_valg_4423.sql', '20261219100000_kost_valg_laas_4424.sql']

test('4430 RLS: coachens afsendelse gemmer retterne; atleten læser kun egne, coachen kun sine atleters', { timeout: 120000 }, async () => fixture(MIGRATIONER, async ({ db, as, client }) => {
  await as(coach)
  const kA = await createPlanAdapter({ enabled: true, client, athleteId: aA, date }).activate(plan(aA))
  const kB = await createPlanAdapter({ enabled: true, client, athleteId: aB, date }).activate(plan(aB))
  assert.equal(kA.valg, 'gemt'); assert.equal(kB.valg, 'gemt')
  const rows = async () => (await db.query('select version_id, maaltid_nr, alternativ_nr from public.kost_valg_v1_alternativer')).rows
  const alle = await rows()
  const egne = vid => alle.filter(a => a.version_id === vid).length
  assert.ok(egne(kA.versionId) >= 8, `A har ${egne(kA.versionId)} retter`); assert.ok(egne(kB.versionId) >= 8)
  // Efter afsendelsen er planen godkendt, og coachen kan ikke skrive flere retter.
  await assert.rejects(db.query("insert into public.kost_valg_v1_alternativer(version_id,dagtype,maaltid_nr,alternativ_nr,meal) select version_id,dagtype,7,0,meal from public.kost_valg_v1_alternativer where version_id=$1 limit 1", [kA.versionId]), e => e.code === '42501')
  await as(uA)
  const a = await rows()
  assert.equal(a.length, egne(kA.versionId)); assert.ok(a.every(r => r.version_id === kA.versionId))
  await as(uB)
  assert.ok((await rows()).every(r => r.version_id === kB.versionId))
  await as(fremmedCoach)
  assert.deepEqual(await rows(), [])
  await as(coach)
  assert.equal((await rows()).length, alle.length)

  // Atleten A ser valget i Kost (4424's læsning) og kan vælge; indkøbet følger valget, ellers første ret.
  await as(uA)
  const uge = await laesNaesteUge({ client, athleteIds: [aA], today: '2026-12-21' })
  assert.equal(uge.dage.length, 1); assert.equal(uge.dage[0].versionId, kA.versionId)
  const skridt = vaelgSkridt(uge.dage, uge.alternativer, uge.valg)
  assert.ok(skridt.length >= 3, `${skridt.length} skridt`)
  assert.ok(skridt.every(s => s.alts.length >= 2 && s.alts.length <= 3))
  const foerste = indkoebAfVaelg(uge.dage, uge.alternativer, []).map(v => v.name).sort()
  const s = skridt.find(x => x.alts.length >= 2)
  await db.query('insert into public.kost_valg_v1_valg(version_id,maaltid_nr,alternativ_nr,athlete_id) values ($1,$2,1,$3)', [kA.versionId, s.maaltidNr, aA])
  const uge2 = await laesNaesteUge({ client, athleteIds: [aA], today: '2026-12-21' })
  assert.equal(uge2.valg.length, 1)
  assert.notDeepEqual(indkoebAfVaelg(uge2.dage, uge2.alternativer, uge2.valg).map(v => v.name).sort(), foerste)
}))

test('4430 RLS: uden migrationen (prod i dag) sendes dagen som i dag med første ret', { timeout: 120000 }, async () => fixture([], async ({ db, as, client }) => {
  await as(coach)
  const p = plan(aA)
  const k = await createPlanAdapter({ enabled: true, client, athleteId: aA, date }).activate(p)
  assert.equal(k.ok, true); assert.equal(k.valg, 'uden-tabel')
  const v = (await db.query('select v.meals, p.status from public.kostplan_v1_versions v join public.kostplan_v1_plans p on p.id = v.plan_id')).rows
  assert.equal(v.length, 1); assert.equal(v[0].status, 'godkendt')
  assert.deepEqual(v[0].meals.map(m => m.portions.map(x => x.food.name)), p.meals.map(m => m.items.map(i => i.food.name)))
}))
