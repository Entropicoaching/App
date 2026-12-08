// 3442: "Ret denne dag" aktiverer en ny dagsplan. Sender coachen bagefter ugen fra Claude, må den
// gamle dag ikke godkendes oven i rettelsen (seneste godkendelse vinder hos atleten). PGlite, syntetisk.
import test from 'node:test'
import { lt } from '../lastTimeout.mjs'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../../e2e/pglite-postgrest.mjs'
import { skrivForslag } from '../../../../scripts/kostplan/skriv-forslag.mjs'
import { FOODS } from '../foedevarer/catalog.mjs'
import { createPlanAdapter } from '../planAdapter.mjs'
import { catalogFoods } from './model.mjs'
import { plusDage, readClaudeWeek, sendClaudeWeek, setClaudeWeekFri } from './claudeWeekModel.mjs'
import { claudeWeekView } from './ClaudeWeek.mjs'

const id = new Map(FOODS.map(food => [food.name, food.id]))
const meal = (name, items) => ({ name, portions: items.map(([vare, grams]) => ({ foodId: id.get(vare), grams })) })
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
const rettetDag = plusDage(today, 2)
const katalog = new Map(catalogFoods(FOODS).map(food => [food.id, food]))
// Coachens rettede dag: ét måltid, bevidst langt fra målet, så den ikke ligner Claudes dag.
const rettelse = { athleteId: ATHLETES.mine, date: rettetDag, goal: 'maintain', intensity: 10,
  meals: [{ id: 'rettet', name: 'Rettet måltid', items: [{ grams: 300, food: katalog.get(id.get('Havregryn')) }] }] }

async function scene() {
  const rehearsal = await createRehearsalDb()
  await rehearsal.db.exec((await skrivForslag({ athleteId: ATHLETES.mine, goal: 'vedligehold', intensity: 0.5,
    rationale: 'Syntetisk testuge (3442).', basisAsOf: today, targets: { kcal: 2800, protein: 180, as_of: today },
    days: Array.from({ length: 7 }, (_, i) => ({ date: plusDage(today, i), meals: dag() })) })).sql)
  const server = await listenPgRest(rehearsal.rest, 0)
  const clientFor = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const atletSer = date => createPlanAdapter({ enabled: true, client: clientFor(PEOPLE.athlete),
    athleteId: ATHLETES.mine, date }).loadActive({ freshAvailability: true })
  const coach = clientFor(PEOPLE.coach)
  const aktiver = plan => createPlanAdapter({ enabled: true, client: coach, athleteId: ATHLETES.mine, date: plan.date }).activate(plan)
  return { ...rehearsal, coach, atletSer, aktiver, close: async () => { await server.close(); await rehearsal.db.close() } }
}

test('3442: Send uge efter "Ret denne dag" bevarer coachens rettelse hos atleten', { timeout: lt(90000) }, async () => {
  const s = await scene()
  try {
    const foer = await readClaudeWeek({ client: s.coach, athlete, today })
    assert.equal(foer.status, 'udkast')
    await s.aktiver(rettelse)
    assert.equal((await s.atletSer(rettetDag)).meals[0].name, 'Rettet måltid')
    // Den gamle visning må ikke sende: ugen er ændret.
    await assert.rejects(sendClaudeWeek({ client: s.coach, athlete, today, shown: foer }), /ændret/)
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    const dagen = shown.days.find(d => d.date === rettetDag)
    assert.equal(dagen.state, 'sendt')
    assert.equal(dagen.manual, true)
    assert.equal(dagen.meals[0].name, 'Rettet måltid')
    assert.equal(shown.lock, null)
    assert.match(renderToStaticMarkup(claudeWeekView(shown)), /1 af 7 dage er allerede hos atleten/)
    const { sent } = await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    assert.equal(sent.status, 'sendt')
    assert.equal(await s.count('kostplan_v1_approvals'), 7)
    assert.equal((await s.atletSer(rettetDag)).meals[0].name, 'Rettet måltid')
    assert.equal((await s.atletSer(plusDage(today, 3))).meals[0].name, 'Morgenmad')
  } finally { await s.close() }
})

test('3442: fri pulje springer den rettede dag over og skriver ingen version på den', { timeout: lt(90000) }, async () => {
  const s = await scene()
  try {
    await s.aktiver(rettelse)
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    const { week } = await setClaudeWeekFri({ client: s.coach, athlete, today, shown, pct: 20 })
    assert.equal(week.friPct, 20)
    const manuel = week.days.find(d => d.date === rettetDag)
    assert.equal(manuel.manual, true)
    const { rows } = await s.db.query(`select count(*)::int n from public.kostplan_v1_versions where plan_id = $1`, [manuel.planId])
    assert.equal(rows[0].n, 1)
    assert.equal((await s.atletSer(rettetDag)).meals[0].name, 'Rettet måltid')
  } finally { await s.close() }
})
