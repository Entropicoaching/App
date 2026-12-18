// Ordre 4416: én gældende kostplan pr. dag. Marc 18. dec.: kosten kom med retter, der ikke var handlet ind til.
// I prod havde atleter 2 til 3 godkendte planer for samme dag, fordi en ny sending af samme dage ikke arkiverede den gamle.
// Mod den live kostplan-pakke i PGlite med den syntetiske testatlet. Ingen nøgler, intet net, ingen atletnavne.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../e2e/pglite-postgrest.mjs'
import { FOODS } from '../../src/entropi2/kostplan/foedevarer/catalog.mjs'
import { createPlanAdapter } from '../../src/entropi2/kostplan/planAdapter.mjs'
import { plusDage, readClaudeWeek, sendClaudeWeek } from '../../src/entropi2/kostplan/coach/claudeWeekModel.mjs'
import { createApprovedShopping } from '../../src/entropi2/kostplan/atlet/approvedShoppingController.mjs'
import { readTodayPlan } from '../../src/entropi2/home/today/todayRead.mjs'
import { skrivForslag } from './skriv-forslag.mjs'

const MIGRATION = new URL('../../supabase/migrations/20261218213000_kost_en_godkendt_plan_pr_dag_4416.sql', import.meta.url)
const id = new Map(FOODS.map(food => [food.name, food.id]))
const meal = (name, items) => ({ name, portions: items.map(([vare, grams]) => ({ foodId: id.get(vare), grams })) })
// Uge A har blåbær til morgenmad, uge B (sendt bagefter til de samme dage) har æble i stedet. Ellers som send-uge.test.mjs.
const dag = frugt => [
  meal('Morgenmad', [['Havregryn', 90], ['Skyr naturel', 250], ['Banan', 120], [frugt, 100]]),
  meal('Frokost', [['Rugbrød', 150], ['Kyllingebryst', 125], ['Agurk', 100], ['Tomat', 100]]),
  meal('Mellemmåltid', [['Skyr naturel', 200], ['Mandler', 25], ['Æble', 150]]),
  meal('Aftensmad', [['Ris kogt', 400], ['Laks fersk', 175], ['Broccoli', 200], ['Olivenolie', 10]]),
  meal('Aftensnack', [['Hytteost', 150], ['Knækbrød', 40]]),
]
const kbh = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
const today = kbh.format(new Date())
const athlete = { id: ATHLETES.mine, kcal_target: 2800, protein_target: 180 }
const uge = (frugt, rationale) => ({ athleteId: ATHLETES.mine, goal: 'vedligehold', intensity: 0.5, rationale,
  basisAsOf: today, targets: { kcal: 2800, protein: 180, as_of: today },
  days: Array.from({ length: 7 }, (_, i) => ({ date: plusDage(today, i), meals: dag(frugt) })) })
const ugeA = uge('Blåbær', 'Syntetisk uge A med blåbær til morgenmad hver dag i ugen.')
const ugeB = uge('Æble', 'Syntetisk uge B med æble til morgenmad, sendt igen til samme dage.')
// Sådan så sendingen ud før 4416: ingen arkivering af ældre godkendte planer.
const udenArkivering = sql => sql.replace(/update public\.kostplan_v1_plans set status = 'arkiveret'[\s\S]*?;\n/, '')

async function scene() {
  const rehearsal = await createRehearsalDb()
  const server = await listenPgRest(rehearsal.rest, 0)
  const clientFor = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const atlet = clientFor(PEOPLE.athlete)
  const atletSer = date => createPlanAdapter({ enabled: true, client: atlet, athleteId: ATHLETES.mine, date }).loadActive({ freshAvailability: true })
  const godkendtePrDag = async () => (await rehearsal.db.query(`select valid_from::text d, count(*)::int n from public.kostplan_v1_plans
    where athlete_id = $1 and status = 'godkendt' group by 1 order by 1`, [ATHLETES.mine])).rows
  return { ...rehearsal, coach: clientFor(PEOPLE.coach), atlet, atletSer, godkendtePrDag,
    close: async () => { await server.close(); await rehearsal.db.close() } }
}
const morgenmad = plan => plan.meals.find(m => m.name === 'Morgenmad').foods.map(f => f.name)

test('4416: to sendinger af samme dage efterlader én godkendt plan pr. dag, og den nyeste ses overalt', { timeout: 90000 }, async () => {
  const s = await scene()
  try {
    await s.db.exec((await skrivForslag(ugeA, { send: true })).sql)
    await s.db.exec((await skrivForslag(ugeB, { send: true })).sql)
    // Skrivning: den gamle uge er arkiveret i samme transaktion som den nye sending.
    assert.deepEqual((await s.godkendtePrDag()).map(r => r.n), Array(7).fill(1))
    // Atletens Kost: nyeste uge.
    const iDag = await s.atletSer(today)
    assert.ok(morgenmad(iDag).includes('Æble'))
    // Hjem (4395) bruger samme vælger.
    const hjem = await readTodayPlan({ athleteId: ATHLETES.mine, today, client: s.atlet })
    assert.equal(hjem?.kcal, Math.round(iDag.targets.kcal))
    assert.deepEqual(hjem.names, iDag.meals.map(m => m.name))
    // Coachens kostuge viser den version, atleten ser.
    const week = await readClaudeWeek({ client: s.coach, athlete, today })
    assert.equal(week.status, 'sendt')
    for (let i = 0; i < 7; i++) assert.equal(week.days[i].versionId, (await s.atletSer(plusDage(today, i))).revision, `coach dag ${i + 1}`)
  } finally { await s.close() }
})

test('4416: indkøbslisten matcher dagens retter, også når den gamle uge ikke blev arkiveret (prod i dag)', { timeout: 90000 }, async () => {
  const s = await scene()
  try {
    await s.db.exec(udenArkivering((await skrivForslag(ugeA, { send: true })).sql))
    await s.db.exec(udenArkivering((await skrivForslag(ugeB, { send: true })).sql))
    assert.deepEqual((await s.godkendtePrDag()).map(r => r.n), Array(7).fill(2))
    const shopping = createApprovedShopping({ enabled: true, client: s.atlet, athleteId: ATHLETES.mine, today })
    await shopping.load()
    const liste = JSON.stringify(shopping.snapshot().result)
    assert.match(liste, /Æble/)
    assert.doesNotMatch(liste, /Blåbær/)
    for (let i = 0; i < 7; i++) assert.ok(morgenmad(await s.atletSer(plusDage(today, i))).includes('Æble'), `atlet dag ${i + 1}`)
    // Coachens kostuge må ikke vise den gamle uge, når atleten ser den nye.
    const week = await readClaudeWeek({ client: s.coach, athlete, today })
    for (let i = 0; i < 7; i++) assert.equal(week.days[i].versionId, (await s.atletSer(plusDage(today, i))).revision, `coach dag ${i + 1}`)
    assert.ok(week.days.every(d => d.meals.find(m => m.name === 'Morgenmad').portions.some(p => p.name === 'Æble')))
  } finally { await s.close() }
})

test('4416: appens Send uge arkiverer den gamle godkendte uge for de samme dage', { timeout: 90000 }, async () => {
  const s = await scene()
  try {
    await s.db.exec((await skrivForslag(ugeA, { send: true })).sql)
    await s.db.exec((await skrivForslag(ugeB)).sql)
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    assert.equal(shown.status, 'udkast')
    await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    assert.deepEqual((await s.godkendtePrDag()).map(r => r.n), Array(7).fill(1))
    assert.ok(morgenmad(await s.atletSer(today)).includes('Æble'))
  } finally { await s.close() }
})

test('4416: migrationen rydder op til den nyeste godkendte plan pr. dag og spærrer for flere', { timeout: 90000 }, async () => {
  const s = await scene()
  try {
    await s.db.exec(udenArkivering((await skrivForslag(ugeA, { send: true })).sql))
    await s.db.exec(udenArkivering((await skrivForslag(ugeB, { send: true })).sql))
    const foer = await s.atletSer(today)
    await s.db.exec(readFileSync(MIGRATION, 'utf8'))
    assert.deepEqual((await s.godkendtePrDag()).map(r => r.n), Array(7).fill(1))
    // Den tilbageværende er den senest godkendte (uge B), og atleten ser det samme som før oprydningen.
    assert.equal((await s.atletSer(today)).revision, foer.revision)
    assert.equal((await s.db.query(`select count(*)::int n from public.kostplan_v1_plans where athlete_id = $1 and status = 'arkiveret'`,
      [ATHLETES.mine])).rows[0].n, 7)
    // Spærre: en arkiveret plan kan ikke blive godkendt ved siden af den gældende.
    await assert.rejects(() => s.db.query(`update public.kostplan_v1_plans set status = 'godkendt'
      where athlete_id = $1 and status = 'arkiveret' and valid_from = $2::date`, [ATHLETES.mine, today]), e => e.code === '23505')
    // En ny sending via godkendelsestriggeren alene (uden scriptets egen arkivering) erstatter den gældende.
    await s.db.exec(udenArkivering((await skrivForslag(ugeA, { send: true })).sql))
    assert.deepEqual((await s.godkendtePrDag()).map(r => r.n), Array(7).fill(1))
    assert.ok(morgenmad(await s.atletSer(today)).includes('Blåbær'))
  } finally { await s.close() }
})
