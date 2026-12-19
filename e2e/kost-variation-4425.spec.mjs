// ORDRE 4425 (Marc 18. dec.: "der skal være både en kontrol men også en mulighed for individuel variation på dagen alt efter
// hvad der passer i livet"). Mock, 390 px, dansk tid, lørdag 19. dec. kl. 13, kun syntetiske navne og tal. Ugen 14. til 20. dec.
// er sendt med skiftende retter. Atleten: spiste ude til frokost (2 tryk), byt aftensmad til en anden ret fra ugen (2 tryk);
// resten af dagen får nye gram. Coachen: én linje "1 dag tilpasset, 1 spist ude" og detaljerne bag ét tryk.
// Kør: E2E_VITE_PORT=5425 E2E_MOCK_PORT=8425 VITE_SUPABASE_URL=http://127.0.0.1:8425 node e2e/kost-variation-4425.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4425'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T12:00:00Z'
const uuid = n => `44250000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snap = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return supportedFoodSnapshot(f) }
const maaltid = (name, varer) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [{ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) }] }).meals[0]
const RETTER = {
  Morgenmad: [[['Skyr naturel', 250], ['Havregryn', 60], ['Banan', 100]], [['Æg helt', 150], ['Rugbrød', 80], ['Agurk', 80]]],
  Frokost: [[['Rugbrød', 120], ['Kyllingebryst', 100], ['Agurk', 80]], [['Pasta kogt', 220], ['Tun i vand', 100], ['Majs kogt', 60]]],
  'Kl. 15:30 · Mellemmåltid': [[['Skyr naturel', 200], ['Æble', 120]]],
  Aftensmad: [[['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]], [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]], [['Hakket oksekød 8%', 160], ['Kartofler kogte', 300], ['Ærter frosne', 100]]],
}

function seed() {
  const s = familieSeed(new Date(NU))
  const { tables: t, today } = s
  if (today !== LOERDAG) throw new Error('Seed-dagen er ikke lørdag: ' + today)
  t.kost_dag_afvigelser_v1 = []
  let n = 1
  // Ugen mandag 14. til søndag 20. dec.; retterne skifter fra dag til dag.
  for (let i = -5; i <= 1; i++) {
    const dato = plus(today, i)
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = Object.entries(RETTER).map(([m, r]) => maaltid(m, r[(i + 5) % r.length]))
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4425', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -6) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  return s
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const planFoer = JSON.stringify(tables.kostplan_v1_versions)
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(NU)
  await mock.listen(MOCK_PORT)
  const kontekster = []
  const nyCtx = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
    await c.clock.install({ time: new Date(NU) }); kontekster.push(c); return c }
  const ctx = await nyCtx()
  const fejl = [], log = [], ud = { brud: [] }
  const t = taeller(log)
  const brud = tekst => { ud.brud.push(tekst); log.push('BRUD: ' + tekst) }
  const skud = (page, navn, fuld = false) => page.screenshot({ path: join(OUT, navn + '.png'), fullPage: fuld })
  try {
    const varm = await ctx.newPage()
    for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(5000) }
    await varm.close()

    const a = await nySide(ctx, fejl)
    a.setDefaultTimeout(60000)
    await logInd(a, ATHLETE_USER, t, 'Atlet')
    await t.tryk('Atlet: fanen Kost', () => a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 }))
    const liste = a.locator('[data-i-dag-liste]')
    await liste.waitFor({ timeout: 60000 }).catch(() => {})
    await a.waitForTimeout(1500)
    if (!await liste.count()) brud('I dag-listen står ikke i Kost')
    const tekster = async () => (await a.locator('[data-i-dag-maaltid]').allInnerTexts()).map(x => x.replace(/\n+/g, ' | '))
    ud.foer = await tekster()
    await liste.scrollIntoViewIfNeeded()
    await skud(a, 'a1-i-dag-390')

    // Spiste ude til frokost: Tilpas frokost + Normal = 2 tryk.
    let start = t.antal
    await t.tryk('Atlet: Tilpas frokost', () => a.getByRole('button', { name: 'Tilpas frokost', exact: true }).click())
    await a.locator('[data-tilpas-panel]').waitFor()
    await a.locator('[data-tilpas-panel]').scrollIntoViewIfNeeded()
    await skud(a, 'a2-tilpas-frokost-390')
    await t.tryk('Atlet: Spiste ude, normal', () => a.locator('[data-tilpas="ude-normal"]').click())
    await a.waitForTimeout(800)
    ud.trykUde = t.antal - start
    ud.efterUde = await tekster()
    if (!ud.efterUde.some(x => /Spist ude \(normal\)/.test(x))) brud('frokosten står ikke som spist ude')
    if (JSON.stringify(ud.efterUde.slice(-2)) === JSON.stringify(ud.foer.slice(-2))) brud('resten af dagen fik ikke nye gram')
    await liste.scrollIntoViewIfNeeded()
    await skud(a, 'a3-efter-spist-ude-390', true)

    // Byt aftensmad til en anden ret fra ugens indkøb: 2 tryk.
    start = t.antal
    await t.tryk('Atlet: Tilpas aftensmad', () => a.getByRole('button', { name: 'Tilpas aftensmad', exact: true }).click())
    const byt = a.locator('[data-tilpas="byt-0"]')
    await byt.waitFor({ timeout: 15000 }).catch(() => {})
    ud.bytMuligheder = await a.locator('[data-tilpas^="byt-"]').allInnerTexts()
    await a.locator('[data-tilpas-panel]').scrollIntoViewIfNeeded()
    await skud(a, 'a4-byt-aftensmad-390')
    if (!await byt.count()) brud('ingen retter at bytte til fra ugen')
    else await t.tryk('Atlet: byt til ' + ud.bytMuligheder[0], () => byt.click())
    await a.waitForTimeout(800)
    ud.trykByt = t.antal - start
    ud.efterByt = await tekster()
    ud.besked = await a.locator('[data-variation-besked]').count() ? await a.locator('[data-variation-besked]').innerText() : null
    await skud(a, 'a5-efter-byt-390', true)
    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)
    ud.raekker = mock.table('kost_dag_afvigelser_v1').map(r => ({ dato: r.dato, handlinger: r.handlinger.map(h => h.type + (h.skoen ? ':' + h.skoen : '')) }))
    if (!ud.raekker.length) brud('afvigelserne blev ikke gemt i kost_dag_afvigelser_v1')
    if (JSON.stringify(mock.table('kostplan_v1_versions')) !== planFoer) brud('coachens sendte uge er ændret')
    if (ud.trykUde > 2 || ud.trykByt > 2) brud(`tryk: ude ${ud.trykUde}, byt ${ud.trykByt}`)
    await a.close()

    const c = await nySide(await nyCtx(), fejl)
    c.setDefaultTimeout(60000)
    await logInd(c, COACH_USER, t, 'Coach')
    const linje = c.locator(`[data-coach-kost-variation="${ATHLETE_ID}"]`)
    await linje.waitFor({ timeout: 90000 }).catch(() => {})
    ud.coach = await linje.count() ? (await linje.locator('summary').innerText()).trim() : null
    if (ud.coach !== 'Kost denne uge: 1 dag tilpasset, 1 spist ude') brud(`coachens linje: ${ud.coach}`)
    if (await linje.count()) {
      await linje.scrollIntoViewIfNeeded()
      await skud(c, 'c1-coach-linje-390')
      await t.tryk('Coach: åbner detaljerne', () => linje.locator('summary').click())
      ud.coachDetaljer = (await linje.innerText()).replace(/\n+/g, ' | ')
      await skud(c, 'c2-coach-detaljer-390')
    }
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ brud: ud.brud, trykUde: ud.trykUde, trykByt: ud.trykByt, coach: ud.coach, raekker: ud.raekker, besked: ud.besked, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    for (const k of kontekster) await k.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
