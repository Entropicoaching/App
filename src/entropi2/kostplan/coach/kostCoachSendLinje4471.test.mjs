// Ordre 4471: coachen ser over "Send uge til atleten", hvor mange retter atleten kan vælge mellem, regnet af de samme rækker,
// som sendClaudeWeek skriver (Marc 18. dec. kl. 21:24: "både en kontrol men også en mulighed for individuel variation").
// Uden alternativer (ingen tabeller) står intet. Scenen er 4444's: PGlite, appens PostgREST-kald, syntetiske brugere.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { lt } from '../lastTimeout.mjs'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../../e2e/pglite-postgrest.mjs'
import { skrivForslag } from '../../../../scripts/kostplan/skriv-forslag.mjs'
import { FOODS } from '../foedevarer/catalog.mjs'
import { renderToStaticMarkup } from 'react-dom/server'
import { claudeValgLinje, plusDage, readClaudeWeek, sendClaudeWeek } from './claudeWeekModel.mjs'
import { claudeWeekView } from './ClaudeWeek.mjs'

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


const sendtRetter = async s => {
  const rows = await s.rows('select version_id, maaltid_nr, count(*)::int n from public.kost_valg_v1_alternativer group by 1, 2')
  return { dage: new Set(rows.map(r => r.version_id)).size, lav: Math.min(...rows.map(r => r.n)), hoej: Math.max(...rows.map(r => r.n)) }
}

test('4471: linjen over Send uge følger de retter, som Send uge faktisk skriver', { timeout: lt(240000) }, async () => {
  const s = await scene()
  try {
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    const linje = await claudeValgLinje({ client: s.coach, athlete, today, shown })
    assert.match(linje, /^Atleten kan vælge mellem \d( til \d)? retter på \d dage$/)
    assert.equal(await s.count('kost_valg_v1_alternativer'), 0, 'linjen skriver intet')
    await sendClaudeWeek({ client: s.coach, athlete, today, shown })
    const { dage, lav, hoej } = await sendtRetter(s)
    assert.equal(linje, `Atleten kan vælge mellem ${lav === hoej ? lav : `${lav} til ${hoej}`} retter på ${dage} dage`)
    // Linjen står kun over knappen, mens ugen er et udkast.
    const html = renderToStaticMarkup(claudeWeekView(shown, { valg: linje }))
    assert.ok(html.indexOf(linje) > 0 && html.indexOf(linje) < html.indexOf('Send uge til atleten'))
    assert.equal(renderToStaticMarkup(claudeWeekView(await readClaudeWeek({ client: s.coach, athlete, today }), { valg: linje })).includes(linje), false)
    assert.equal(await claudeValgLinje({ client: s.coach, athlete, today, shown: await readClaudeWeek({ client: s.coach, athlete, today }) }), null)
  } finally { await s.close() }
})

test('4471: uden alternativer (ingen tabeller) står ingen linje', { timeout: lt(120000) }, async () => {
  const s = await scene({ medTabel: false })
  try {
    const shown = await readClaudeWeek({ client: s.coach, athlete, today })
    assert.equal(await claudeValgLinje({ client: s.coach, athlete, today, shown }), null)
    assert.equal(renderToStaticMarkup(claudeWeekView(shown, {})).includes('Atleten kan vælge'), false)
  } finally { await s.close() }
})
