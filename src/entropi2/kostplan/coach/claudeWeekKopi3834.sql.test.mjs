// Ordre 3834: "Start fra sidste uge" mod prøvedatabasen med de live kostplan_v1-tabeller og deres RLS.
// Viser, at coachens egen klient må skrive kopien (ingen migration), og at atleten intet får. Kun syntetiske data.
import test from 'node:test'
import { lt } from '../lastTimeout.mjs'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../../e2e/pglite-postgrest.mjs'
import { skrivForslag } from '../../../../scripts/kostplan/skriv-forslag.mjs'
import { FOODS } from '../foedevarer/catalog.mjs'
import { copyLastWeek, plusDage, readClaudeWeek, sendClaudeWeek } from './claudeWeekModel.mjs'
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
const ugeplan = (start, rationale) => ({ athleteId: ATHLETES.mine, goal: 'vedligehold', intensity: 0.5, rationale,
  basisAsOf: today, targets: { kcal: 2800, protein: 180, as_of: today },
  days: Array.from({ length: 7 }, (_, i) => ({ date: plusDage(start, i), meals: dag() })) })

async function scene() {
  const rehearsal = await createRehearsalDb()
  await rehearsal.db.exec((await skrivForslag(ugeplan(today, 'Syntetisk testuge fra Claude.'))).sql)
  const server = await listenPgRest(rehearsal.rest, 0)
  const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
    headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${PEOPLE.coach.id}` } })
  const coach = { from: table => rest.from(table) }
  await sendClaudeWeek({ client: coach, athlete, today, shown: await readClaudeWeek({ client: coach, athlete, today }) })
  const status = async () => (await rehearsal.db.query(
    `select status, count(*)::int n from public.kostplan_v1_plans group by status order by status`)).rows
  return { ...rehearsal, coach, status, close: async () => { await server.close(); await rehearsal.db.close() } }
}

test('coachens klient kopierer den sendte uge som 7 usendte dage næste uge; ingen godkendelse', { timeout: lt(60000) }, async () => {
  const s = await scene()
  try {
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    assert.equal(shown.copy.start, plusDage(today, 7))
    assert.match(renderToStaticMarkup(claudeWeekView(shown, { onKopi: () => {} })), /<button[^>]*>Start fra sidste uge<\/button>/)
    const { week } = await copyLastWeek({ client: s.coach, athlete, today, shown: shown.copy })
    assert.equal(await s.count('kostplan_v1_approvals'), 7)
    assert.deepEqual(await s.status(), [{ status: 'forslag', n: 7 }, { status: 'godkendt', n: 7 }])
    assert.equal(week.status, 'udkast')
    assert.deepEqual(week.days.map(d => d.date), Array.from({ length: 7 }, (_, i) => plusDage(today, 7 + i)))
    for (const d of week.days) {
      assert.equal(d.state, 'udkast'); assert.equal(d.mealCount, 5); assert.equal(d.ok, true)
      assert.equal(Math.round(d.kcal), 2816)
    }
    assert.equal(week.lock, null)
    const html = renderToStaticMarkup(claudeWeekView(week, { onKopi: () => {} }))
    assert.match(html, /Udkast fra Claude/)
    assert.doesNotMatch(html, /Start fra sidste uge/)
  } finally { await s.close() }
})

test('Claudes udkast for næste uge erstattes kun efter ja og bliver arkiveret', { timeout: lt(60000) }, async () => {
  const s = await scene()
  try {
    await s.db.exec((await skrivForslag(ugeplan(plusDage(today, 7), 'Claudes næste uge.'))).sql)
    const shown = await readClaudeWeek({ client: s.coach, athlete, today, start: plusDage(today, 7) })
    assert.equal(shown.rationale, 'Claudes næste uge.')
    assert.equal(shown.copy.drafts, 7)
    await assert.rejects(copyLastWeek({ client: s.coach, athlete, today, shown: shown.copy }), /Bekræft/)
    assert.deepEqual(await s.status(), [{ status: 'forslag', n: 7 }, { status: 'godkendt', n: 7 }])
    const { week } = await copyLastWeek({ client: s.coach, athlete, today, shown: shown.copy, overwrite: true })
    assert.deepEqual(await s.status(), [{ status: 'arkiveret', n: 7 }, { status: 'forslag', n: 7 }, { status: 'godkendt', n: 7 }])
    assert.match(week.rationale, /^Kopi af ugen/)
    assert.equal(await s.count('kostplan_v1_approvals'), 7)
  } finally { await s.close() }
})
