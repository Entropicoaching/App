// Ordre 4486: ugen fra skillen (lav-uge og skriv-forslag) holder aftenreglen fra 4417/4431, og coachen ser det over "Send uge
// til atleten" (Marc 18. dec. kl. 20:41: "backloade en del af kcal til om aftenen" og "for mange måltider mellem 7-16";
// kl. 21:24: "der skal være både en kontrol"). Bryder en dag reglen, nævnes dagen, og coachen sender alligevel med ét
// ekstra tryk. Ugen ændres aldrig. Scenen er 4471's: PGlite, appens PostgREST-kald, syntetiske brugere og mål.
import test from 'node:test'
import assert from 'node:assert/strict'
import { lt } from '../lastTimeout.mjs'
import { PostgrestClient } from '@supabase/postgrest-js'
import { ATHLETES, PEOPLE, createRehearsalDb } from '../../../../scripts/generalproeve/proeveDb.mjs'
import { listenPgRest } from '../../../../e2e/pglite-postgrest.mjs'
import { skrivForslag } from '../../../../scripts/kostplan/skriv-forslag.mjs'
import { lavUge } from '../../../../scripts/kostplan/lav-uge.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import * as regler from '../maaltidsRegler.mjs'
import { renderToStaticMarkup } from 'react-dom/server'
import { readClaudeWeek } from './claudeWeekModel.mjs'
import { aftenLinje } from './aftenLinje4486.mjs'
import { claudeWeekView } from './ClaudeWeek.mjs'

const byId = new Map(FOODS.map(food => [food.id, food]))
const kbh = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
const today = kbh.format(new Date())

// Samme dagtyper som 4417; fra 3.400 kcal en tættere udgave (nødder og rugbrød), så lav-uge kan nå målet.
const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Skyr naturel', 'Æble'] }
const frokost = { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat'] }
const dagtyper = tung => [
  [morgen, { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan', ...tung ? ['Mandler'] : []] }, frokost,
    { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie', ...tung ? ['Rugbrød'] : []] }],
  [morgen, frokost, { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan', ...tung ? ['Mandler'] : []] },
    { name: 'Aftensmad', items: ['Pasta kogt', 'Hakket oksekød 8%', 'Peberfrugt rød', 'Olivenolie', ...tung ? ['Rugbrød'] : []] }],
]
const ind = (kcal, protein) => {
  const fat = Math.round(0.3 * kcal / 9 / 5) * 5
  return { athleteId: ATHLETES.mine, goal: 'vedligehold', intensity: 0.5, rationale: 'Syntetisk kostklient fra skillen.',
    basisAsOf: today, targets: { kcal, protein, as_of: today }, fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5,
    start: today, dagtyper: dagtyper(kcal >= 3400) }
}
const NIVEAUER = [[1600, 120], [2600, 165], [3400, 200], [4200, 250]]

// Uafhængig måling på skillens egen uge (katalogets tal), som 4417's prøve.
const maal = day => regler.aftenRegel(day.meals.map(meal => ({ name: meal.name,
  kcal: meal.portions.reduce((s, p) => s + p.grams * byId.get(p.foodId).nutrientsPer100g.energyKcal / 100, 0) })))

async function scene(ugeplan, kcal, protein) {
  const rehearsal = await createRehearsalDb()
  // Skriv-forslag kræver, at atletens kostmål er ugens mål (syntetisk atlet).
  await rehearsal.db.query('update public.athletes set kcal_target = $1, protein_target = $2 where id = $3', [kcal, protein, ATHLETES.mine])
  await rehearsal.db.exec((await skrivForslag(ugeplan)).sql)
  const server = await listenPgRest(rehearsal.rest, 0)
  const rest = new PostgrestClient(`${server.url}/rest/v1`, { schema: 'public',
    headers: { apikey: 'anon-proeve', Authorization: `Bearer tok-${PEOPLE.coach.id}` } })
  const athlete = { id: ATHLETES.mine, kcal_target: kcal, protein_target: protein }
  const rows = async sql => (await rehearsal.db.query(sql)).rows
  return { athlete, rows, coach: { from: table => rest.from(table) }, close: async () => { await server.close(); await rehearsal.db.close() } }
}
const versioner = s => s.rows('select id, version_no from public.kostplan_v1_versions order by id')

// Finder knappen med den givne tekst i et React-træ (uden DOM).
const knap = (node, tekst) => {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) { for (const x of node) { const f = knap(x, tekst); if (f) return f } return null }
  if (node.type === 'button' && [].concat(node.props.children).includes(tekst)) return node
  return knap(node.props?.children, tekst)
}

test('4486: aftenRegel måler som 4417 (andel efter kl. 16, måltider før kl. 16)', () => {
  assert.deepEqual(regler.aftenRegel([{ name: 'Morgenmad', kcal: 400 }, { name: 'Frokost', kcal: 500 }, { name: 'Mellemmåltid', kcal: 300 },
    { name: 'Aftensmad', kcal: 800 }]), { efter: 0.55, foer: 2, ok: true })
  const tre = regler.aftenRegel([{ name: 'Morgenmad', kcal: 400 }, { name: 'Mellemmåltid', kcal: 300 }, { name: 'Frokost', kcal: 500 }, { name: 'Aftensmad', kcal: 800 }])
  assert.equal(tre.foer, 3)
  assert.equal(tre.ok, false)
  assert.equal(regler.AFTEN_ANDEL_MIN, 0.55)
  assert.equal(regler.FOER_KL16_MAX, 2)
})

for (const [kcal, protein] of NIVEAUER) {
  test(`4486: skillens uge på ${kcal} kcal holder aftenreglen, og coachen ser det over Send uge`, { timeout: lt(240000) }, async () => {
    const { ugeplan } = lavUge(ind(kcal, protein))
    for (const day of ugeplan.days) {
      const m = maal(day)
      assert.ok(m.ok, `${kcal} ${day.date}: ${Math.round(m.efter * 100)} % efter kl. 16, ${m.foer} før kl. 16`)
    }
    const s = await scene(ugeplan, kcal, protein)
    try {
      const shown = await readClaudeWeek({ client: s.coach, athlete: s.athlete, today })
      assert.equal(shown.state, 'ready')
      const foer = await versioner(s)
      const aften = aftenLinje(shown)
      const laveste = Math.min(...ugeplan.days.map(d => maal(d).efter)), flest = Math.max(...ugeplan.days.map(d => maal(d).foer))
      assert.deepEqual(aften.brud, [])
      assert.equal(aften.tekst, `Aften: mindst ${Math.floor(laveste * 100)} % efter kl. 16, højst ${flest} måltider før kl. 16`)
      const html = renderToStaticMarkup(claudeWeekView(shown, { aften }))
      assert.ok(html.indexOf(aften.tekst) > 0 && html.indexOf(aften.tekst) < html.indexOf('Send uge til atleten'))
      assert.deepEqual(await versioner(s), foer, 'målingen ændrer ikke ugen')
    } finally { await s.close() }
  })
}

test('4486: en dag, der bryder reglen, nævnes, og Send uge kræver ét ekstra tryk', { timeout: lt(240000) }, async () => {
  const { ugeplan } = lavUge(ind(2600, 165))
  // Dag 3: formiddagens mellemmåltid før frokost (3 før kl. 16). Dag 5: aftensmaden spises til frokost (under 55 % efter).
  const d3 = ugeplan.days[2], d5 = ugeplan.days[4]
  const type = navn => d3.meals.find(meal => regler.maaltidsType(meal.name) === navn)
  const flyttet = [type('morgenmad'), type('snack'), type('frokost')]
  d3.meals = [...flyttet, ...d3.meals.filter(meal => !flyttet.includes(meal))]
  const frok = d5.meals.find(meal => regler.maaltidsType(meal.name) === 'frokost'), aft = d5.meals.find(meal => regler.maaltidsType(meal.name) === 'aftensmad')
  ;[frok.portions, aft.portions] = [aft.portions, frok.portions]
  assert.equal(maal(d3).foer, 3)
  assert.ok(maal(d5).efter < 0.55)
  const s = await scene(ugeplan, 2600, 165)
  try {
    const shown = await readClaudeWeek({ client: s.coach, athlete: s.athlete, today })
    const foer = await versioner(s)
    const aften = aftenLinje(shown)
    const navn = date => shown.days.find(d => d.date === date).label
    assert.deepEqual(aften.brud.map(b => b.date), [d3.date, d5.date])
    assert.match(aften.brud[0].tekst, new RegExp(`^${navn(d3.date)}: 3 måltider før kl\\. 16`))
    assert.match(aften.brud[1].tekst, new RegExp(`^${navn(d5.date)}: \\d+ % efter kl\\. 16$`))
    let sendt = 0, spurgt = 0
    const view = claudeWeekView(shown, { aften, onSend: () => { sendt++ }, onAftenSpoerg: () => { spurgt++ } })
    const html = renderToStaticMarkup(view)
    for (const b of aften.brud) assert.ok(html.includes(b.tekst) && html.indexOf(b.tekst) < html.indexOf('Send uge til atleten'))
    // Første tryk sender ikke; det spørger. Med spørgsmålet åbent sender "Send alligevel".
    knap(view, 'Send uge til atleten').props.onClick()
    assert.deepEqual([sendt, spurgt], [0, 1])
    const spoerg = claudeWeekView(shown, { aften, aftenSpoerg: true, onSend: () => { sendt++ }, onAftenSpoerg: () => { spurgt++ } })
    assert.match(renderToStaticMarkup(spoerg), /Send alligevel/)
    knap(spoerg, 'Send alligevel').props.onClick()
    assert.deepEqual([sendt, spurgt], [1, 1])
    // Uden brud sender første tryk som før.
    const ren = claudeWeekView(shown, { aften: { tekst: aften.tekst, brud: [] }, onSend: () => { sendt++ }, onAftenSpoerg: () => { spurgt++ } })
    knap(ren, 'Send uge til atleten').props.onClick()
    assert.deepEqual([sendt, spurgt], [2, 1])
    assert.deepEqual(await versioner(s), foer, 'ugen ændres aldrig automatisk')
  } finally { await s.close() }
})
