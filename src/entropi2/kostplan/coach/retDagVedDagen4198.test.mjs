// 4198: "Ret denne dag" åbner en editor lige under dagen med kun dagens måltider, Gem og Fortryd.
// Gem aktiverer den rettede dag; ugen læses igen og viser de nye tal, også når ugen allerede er sendt. PGlite, syntetisk.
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
import { plusDage, readClaudeWeek, sendClaudeWeek } from './claudeWeekModel.mjs'
import { claudeWeekView, retDagHer, retDagView } from './ClaudeWeek.mjs'
import { gemRetDag, retDagPlan, retDagRaekker, retDagTotal } from './retDag.mjs'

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

async function scene() {
  const rehearsal = await createRehearsalDb()
  await rehearsal.db.exec((await skrivForslag({ athleteId: ATHLETES.mine, goal: 'vedligehold', intensity: 0.5,
    rationale: 'Syntetisk testuge (4198).', basisAsOf: today, targets: { kcal: 2800, protein: 180, as_of: today },
    days: Array.from({ length: 7 }, (_, i) => ({ date: plusDage(today, i), meals: dag() })) })).sql)
  const server = await listenPgRest(rehearsal.rest, 0)
  const clientFor = person => {
    const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
      headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${person.id}` } })
    return { from: table => rest.from(table) }
  }
  const atletSer = date => createPlanAdapter({ enabled: true, client: clientFor(PEOPLE.athlete),
    athleteId: ATHLETES.mine, date }).loadActive({ freshAvailability: true })
  return { ...rehearsal, coach: clientFor(PEOPLE.coach), atletSer, close: async () => { await server.close(); await rehearsal.db.close() } }
}

const ugeMedDag = () => ({ state: 'ready', status: 'udkast', start: today, end: plusDage(today, 6), targets: { kcal: 2800, protein: 180 },
  friPct: 0, lock: null, days: Array.from({ length: 7 }, (_, i) => ({ date: plusDage(today, i), label: `dag ${i}`, state: 'udkast',
    meals: dag().map(m => ({ ...m, portions: m.portions.map(p => ({ ...p, name: FOODS.find(f => f.id === p.foodId).name })) })),
    mealCount: 5, kcal: 2500, protein: 170, ok: true, intensity: 0.5, goal: 'vedligehold' })) })

test('4198: editoren står under den dag, der blev trykket på, med kun dagens måltider og Gem/Fortryd', () => {
  const week = ugeMedDag()
  const d = week.days[2]
  const html = renderToStaticMarkup(claudeWeekView(week, { today, onRetDag: () => {}, ret: { date: d.date, raekker: retDagRaekker(d), saving: false, error: '' } }))
  // Panelet ligger inde i dagens egen række, og kun én gang på siden.
  const li = html.slice(html.indexOf(`data-day="${d.date}"`), html.indexOf(`data-day="${week.days[3].date}"`))
  assert.match(li, /data-ret-panel/)
  assert.equal(html.split('data-ret-panel').length, 2)
  assert.match(li, /<details open=""/)
  assert.equal((li.match(/<input /g) ?? []).length, 17)
  assert.match(li, />Gem<\/button>/)
  assert.match(li, />Fortryd<\/button>/)
  assert.match(li, /position:sticky/)
  // Dagens egen liste og "Ret denne dag" er skiftet ud med editoren; de andre dage har stadig knappen.
  assert.doesNotMatch(li, /Ret denne dag/)
  assert.equal(html.split('>Ret denne dag<').length, 7)
  assert.doesNotMatch(html, /Plandato|Brug måltider og generér dagsplan/)
})

test('4198: dage, der er forbi, og fødevarer uden tal går til den udfyldte editor som før', () => {
  const week = ugeMedDag()
  const html = renderToStaticMarkup(claudeWeekView(week, { onRetDag: () => {} }))
  assert.equal(html.split('>Ret denne dag<').length, 8)
  assert.equal(retDagHer(week.days[2], plusDage(today, 3)), false)
  assert.equal(retDagHer(week.days[3], plusDage(today, 3)), true)
  const ukendt = { ...week.days[4], meals: [{ name: 'x', portions: [{ foodId: 'syn:ukendt', name: 'x', grams: 1 }] }] }
  assert.equal(retDagHer(ukendt, today), false)
})

test('4198: panelet har "Flere rettelser i kostplan-editoren", som åbner den udfyldte editor for dagen', () => {
  const week = ugeMedDag()
  const d = week.days[1]
  const ret = { date: d.date, raekker: retDagRaekker(d), saving: false, error: '' }
  const html = renderToStaticMarkup(claudeWeekView(week, { onRetDag: () => {}, onRetMere: () => {}, ret }))
  assert.match(html, new RegExp(`data-ret-mere="${d.date}"[^>]*>Flere rettelser i kostplan-editoren<`))
  let aabnet = null
  const knap = retDagView(d, ret, { onRetMere: dag => { aabnet = dag.date } }).props.children.at(-1)
  knap.props.onClick()
  assert.equal(aabnet, d.date)
  // Uden vært (ingen editor) vises knappen ikke.
  assert.doesNotMatch(renderToStaticMarkup(claudeWeekView(week, { onRetDag: () => {}, ret })), /Flere rettelser/)
})

test('4198: gram rettes, 0 g fjerner en fødevare, ugyldige gram kan ikke gemmes', () => {
  const d = ugeMedDag().days[0]
  const raekker = retDagRaekker(d)
  const foer = retDagTotal(raekker)
  raekker[0].portions[0].grams = '0'
  const efter = retDagTotal(raekker)
  assert.ok(efter.kcal < foer.kcal)
  assert.equal(retDagPlan({ athleteId: ATHLETES.mine, dag: d, raekker }).meals[0].items.length, 3)
  raekker[1].portions[0].grams = 'abc'
  assert.equal(retDagTotal(raekker), null)
  assert.equal(retDagRaekker({ meals: [{ name: 'x', portions: [{ foodId: 'syn:ukendt', name: 'x', grams: 1 }] }] }), null)
})

test('4198: Gem på en sendt dag når atleten, og ugen viser de nye tal bagefter', { timeout: lt(90000) }, async () => {
  const s = await scene()
  try {
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    const sendt = await readClaudeWeek({ client: s.coach, athlete, today })
    const d = sendt.days.find(x => x.date === rettetDag)
    assert.equal(d.state, 'sendt')
    const raekker = retDagRaekker(d)
    raekker[3].portions[0].grams = '200'
    await gemRetDag({ client: s.coach, athlete, dag: d, raekker })
    assert.equal((await s.atletSer(rettetDag)).meals[3].foods[0].grams, 200)
    const efter = await readClaudeWeek({ client: s.coach, athlete, today })
    const ny = efter.days.find(x => x.date === rettetDag)
    assert.equal(ny.manual, true)
    assert.equal(ny.meals[3].portions[0].grams, 200)
    assert.ok(ny.kcal < d.kcal)
    assert.equal(efter.status, 'sendt')
    // De andre dage er urørte.
    assert.equal(efter.days.find(x => x.date === plusDage(today, 3)).meals[3].portions[0].grams, 400)
  } finally { await s.close() }
})
