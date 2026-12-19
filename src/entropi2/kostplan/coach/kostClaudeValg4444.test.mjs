// Ordre 4444: "Send uge" for ugen fra Claude skriver også 2 til 3 retter pr. måltid i kost_valg_v1_alternativer med
// coachens hjælper fra 4430. Ret 1 er Claudes måltid, uændret; de andre retter har kun varer fra ugens indkøb og aldrig
// atletens "vil ikke have". Uden tabellerne (prod i dag) sendes ugen præcis som før. PGlite med den live kostplan,
// appens PostgREST-kald og migrationerne 20261218220000_kost_valg_4423.sql og 20261219100000_kost_valg_laas_4424.sql.
// Kun syntetiske prøvebrugere og fødevarer fra kataloget.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lt } from '../lastTimeout.mjs'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../../e2e/pglite-postgrest.mjs'
import { skrivForslag } from '../../../../scripts/kostplan/skriv-forslag.mjs'
import { FOODS } from '../foedevarer/catalog.mjs'
import { plusDage, readClaudeWeek, sendClaudeWeek } from './claudeWeekModel.mjs'
import { claudeDagRaekker, ugensVarer } from './claudeValg4444.mjs'
import { laesNaesteUge, vaelgSkridt, valgRaekker, gemValg, medValg } from '../atlet/vaelgModel4424.mjs'

const fil = navn => readFileSync(new URL('../../../../supabase/migrations/' + navn, import.meta.url), 'utf8')
const id = new Map(FOODS.map(food => [food.name, food.id]))
const meal = (name, items) => ({ name, portions: items.map(([vare, grams]) => ({ foodId: id.get(vare), grams })) })
// Samme syntetiske dag som U10a-prøven (claudeWeek.sql.test.mjs): 2.816 kcal og 185 g protein mod 2.800 og 180.
const dag = () => [
  meal('Morgenmad', [['Havregryn', 90], ['Skyr naturel', 250], ['Banan', 120], ['Blåbær', 100]]),
  meal('Frokost', [['Rugbrød', 150], ['Kyllingebryst', 125], ['Agurk', 100], ['Tomat', 100]]),
  meal('Mellemmåltid', [['Skyr naturel', 200], ['Mandler', 25], ['Æble', 150]]),
  meal('Aftensmad', [['Ris kogt', 400], ['Laks fersk', 175], ['Broccoli', 200], ['Olivenolie', 10]]),
  meal('Aftensnack', [['Hytteost', 150], ['Knækbrød', 40]]),
]
const kbh = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
const today = kbh.format(new Date())
const athlete = { id: ATHLETES.mine, kcal_target: 2800, protein_target: 180 }
const ugeplan = () => ({ athleteId: ATHLETES.mine, goal: 'vedligehold', intensity: 0.5,
  rationale: 'Syntetisk testuge med fem måltider om dagen omkring træningen.',
  basisAsOf: today, targets: { kcal: 2800, protein: 180, as_of: today },
  days: Array.from({ length: 7 }, (_, i) => ({ date: plusDage(today, i), meals: dag() })) })
const ugensNavne = new Set(dag().flatMap(m => m.portions.map(p => FOODS.find(f => f.id === p.foodId).name)))

async function scene({ medTabel = true, vilIkke = [] } = {}) {
  const rehearsal = await createRehearsalDb()
  await rehearsal.db.exec((await skrivForslag(ugeplan())).sql)
  if (medTabel) {
    for (const m of ['20261218220000_kost_valg_4423.sql', '20261219100000_kost_valg_laas_4424.sql']) await rehearsal.db.exec(fil(m))
    for (const vare of vilIkke) await rehearsal.db.query(`insert into public.kost_oensker_v1(athlete_id, slags, varer) values ($1, 'vil_ikke', $2)`, [ATHLETES.mine, JSON.stringify([vare])])
  }
  const server = await listenPgRest(rehearsal.rest, 0)
  const clientFor = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const rows = async (sql, args = []) => (await rehearsal.db.query(sql, args)).rows
  return { ...rehearsal, rows, coach: clientFor(PEOPLE.coach), atlet: clientFor(PEOPLE.athlete),
    close: async () => { await server.close(); await rehearsal.db.close() } }
}

const varerI = m => m.portions.map(p => p.food.name)

test('4444: Send uge skriver 2 til 3 retter pr. måltid; ret 1 er Claudes måltid, de andre kun fra ugens indkøb', { timeout: lt(240000) }, async () => {
  const s = await scene()
  try {
    const foer = await s.rows('select id, meals from public.kostplan_v1_versions order by id')
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    const { sent } = await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    assert.equal(sent.status, 'sendt')
    assert.equal(await s.count('kostplan_v1_approvals'), 7)
    // Ugen selv er uændret: samme versioner og samme måltider.
    assert.deepEqual(await s.rows('select id, meals from public.kostplan_v1_versions order by id'), foer)
    const alt = await s.rows('select version_id, dagtype, maaltid_nr, alternativ_nr, meal from public.kost_valg_v1_alternativer order by version_id, maaltid_nr, alternativ_nr')
    const versioner = new Set(alt.map(a => a.version_id))
    assert.equal(versioner.size, 7, 'alle 7 dage har retter')
    for (const v of versioner) {
      const egen = foer.find(x => x.id === v)
      const maaltider = [...new Set(alt.filter(a => a.version_id === v).map(a => a.maaltid_nr))]
      assert.ok(maaltider.length >= 3, `mindst 3 måltider med valg (${maaltider.length})`)
      for (const j of maaltider) {
        const retter = alt.filter(a => a.version_id === v && a.maaltid_nr === j)
        assert.ok(retter.length >= 2 && retter.length <= 3, `${retter.length} retter`)
        assert.deepEqual(retter.map(r => r.alternativ_nr), retter.map((_, k) => k))
        assert.deepEqual(retter[0].meal, egen.meals[j], 'ret 1 er Claudes måltid, som det står')
        for (const r of retter.slice(1)) {
          assert.equal(r.meal.name, egen.meals[j].name)
          for (const vare of varerI(r.meal)) assert.ok(ugensNavne.has(vare), `${vare} er ikke i ugens indkøb`)
          assert.notDeepEqual(varerI(r.meal).sort(), varerI(egen.meals[j]).sort())
        }
      }
    }
    // Atleten ser retterne og vælger én; dagen bliver den valgte ret.
    const uge = await laesNaesteUge({ client: s.atlet, athleteIds: [ATHLETES.mine], today })
    const skridt = vaelgSkridt(uge.dage, uge.alternativer, uge.valg)
    assert.ok(skridt.length >= 3)
    assert.ok(skridt.every(x => x.alts.length >= 2 && x.alts.length <= 3))
    // 4424: valget låses, når dagen starter, så atleten vælger på en dag efter i dag.
    const x = skridt.find(x => x.dage.every(d => d > today))
    // Fund i 4444: gemValg bruger upsert, og PostgREST sætter alle kolonner ved konflikt, men atleten må kun opdatere
    // alternativ_nr og valgt_at (grant i 20261218220000_kost_valg_4423.sql), så upsert giver 42501 under de rigtige
    // rettigheder. Her gemmes atletens første valg med insert, som rettighederne tillader; gemValg rettes i egen ordre.
    assert.equal((await s.atlet.from('kost_valg_v1_valg').insert(valgRaekker(x, 1, ATHLETES.mine))).error, null)
    await assert.rejects(gemValg(s.atlet, valgRaekker(x, 2, ATHLETES.mine)), /gem/)
    const version = (await s.rows('select id, meals from public.kostplan_v1_versions where id = $1', [x.versionIds[0]]))[0]
    const valgt = await medValg(s.atlet, version)
    assert.deepEqual(valgt.meals[x.maaltidNr], alt.find(a => a.version_id === version.id && a.maaltid_nr === x.maaltidNr && a.alternativ_nr === 1).meal)
  } finally { await s.close() }
})

test('4444: atletens "vil ikke have" står aldrig i retterne, kun i Claudes egen ret', { timeout: lt(240000) }, async () => {
  const s = await scene({ vilIkke: ['Hytteost', 'Kyllingebryst'] })
  try {
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    const alt = await s.rows('select alternativ_nr, meal from public.kost_valg_v1_alternativer')
    assert.ok(alt.filter(a => a.alternativ_nr > 0).length >= 7)
    for (const a of alt.filter(a => a.alternativ_nr > 0)) {
      assert.ok(!varerI(a.meal).includes('Hytteost') && !varerI(a.meal).includes('Kyllingebryst'), varerI(a.meal).join(', '))
    }
  } finally { await s.close() }
})

test('4444: uden tabellerne (prod i dag) sendes ugen præcis som før og uden fejl', { timeout: lt(120000) }, async () => {
  const s = await scene({ medTabel: false })
  try {
    assert.equal((await s.tables()).includes('kost_valg_v1_alternativer'), false)
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    const { sent } = await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    assert.equal(sent.status, 'sendt')
    assert.equal(await s.count('kostplan_v1_approvals'), 7)
    assert.deepEqual(await s.rows('select status, count(*)::int n from public.kostplan_v1_plans group by status'), [{ status: 'godkendt', n: 7 }])
  } finally { await s.close() }
})

test('4444: en dag med en vare uden næring giver ingen retter, og ugens varer tages fra versionerne', () => {
  const food = FOODS.find(f => f.name === 'Skyr naturel')
  const version = { goal: 'vedligehold', intensity: 0.5, meals: [{ name: 'Morgenmad', portions: [{ food: { ...food, name: 'Ukendt vare' }, grams: 200 }] }] }
  assert.deepEqual(claudeDagRaekker({ version, date: '2026-12-21', varer: ugensVarer([version]), targets: { kcal: 2800, protein: 180 } }), [])
  assert.deepEqual(claudeDagRaekker({ version: { meals: [] }, date: '2026-12-21', varer: new Map(), targets: { kcal: 2800, protein: 180 } }), [])
  assert.deepEqual([...ugensVarer([version]).keys()], ['Ukendt vare'])
})
