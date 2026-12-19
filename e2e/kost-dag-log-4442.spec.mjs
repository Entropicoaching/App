// ORDRE 4442 (Marc 18. dec.: kosten "skal have alt men samtidig gøre det nemt at organisere og planlægge sine måltider").
// Mock, 390 px, dansk tid, lørdag 19. dec. kl. 13, kun syntetiske navne og tal; samme sendte uge som 4425. Atleten vælger
// spist ude til frokost og bytter aftensmad (4425's 2 tryk hver), og logger så begge med ét tryk på måltidet. Rækkerne
// lander i meal_logs, dagens tal stemmer med summen af dem, og coachens sendte uge er uændret.
// Kør: E2E_VITE_PORT=5442 E2E_MOCK_PORT=8442 VITE_SUPABASE_URL=http://127.0.0.1:8442 node e2e/kost-dag-log-4442.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4442'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T12:00:00Z'
const uuid = n => `44420000-0000-4000-8000-${String(n).padStart(12, '0')}`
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
  for (let i = -5; i <= 1; i++) {
    const dato = plus(today, i)
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = Object.entries(RETTER).map(([m, r]) => maaltid(m, r[(i + 5) % r.length]))
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4442', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -6) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  return s
}

const tal = s => Number(String(s ?? 'NaN').replace(/\./g, ''))

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const planFoer = JSON.stringify(tables.kostplan_v1_versions)
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(NU)
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.clock.install({ time: new Date(NU) })
  const fejl = [], log = [], ud = { brud: [] }
  const t = taeller(log)
  const brud = tekst => { ud.brud.push(tekst); log.push('BRUD: ' + tekst) }
  const skud = (page, navn, fuld = false) => page.screenshot({ path: join(OUT, navn + '.png'), fullPage: fuld })
  const egne = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === LOERDAG)
  // "1.234 af 2.000 kcal · 56 af 150 g protein": spist kcal og protein.
  const dagTal = async a => {
    const s = (await a.locator('[data-i-dag-tal]').first().innerText()).replace(/\s+/g, ' ')
    const m = s.match(/([\d.]+)(?: af [\d.]+)? kcal · ([\d.]+)/)
    return m ? { kcal: tal(m[1]), protein: tal(m[2]), tekst: s } : { tekst: s }
  }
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
    const raekke = navn => a.locator('[data-i-dag-maaltid]').filter({ hasText: navn }).first()
    const tekster = async () => (await a.locator('[data-i-dag-maaltid]').allInnerTexts()).map(x => x.replace(/\n+/g, ' | '))
    ud.foer = await tekster()
    ud.talFoer = await dagTal(a)
    const raekkerFoer = egne().length

    await t.tryk('Atlet: Tilpas frokost', () => a.getByRole('button', { name: 'Tilpas frokost', exact: true }).click())
    await t.tryk('Atlet: Spiste ude, normal', () => a.locator('[data-tilpas="ude-normal"]').click())
    await a.waitForTimeout(800)
    await t.tryk('Atlet: Tilpas aftensmad', () => a.getByRole('button', { name: 'Tilpas aftensmad', exact: true }).click())
    const byt = a.locator('[data-tilpas="byt-0"]')
    await byt.waitFor({ timeout: 15000 }).catch(() => {})
    if (!await byt.count()) brud('ingen retter at bytte til fra ugen')
    else await t.tryk('Atlet: byt aftensmad', () => byt.click())
    await a.waitForTimeout(800)
    ud.foerLog = await tekster()
    await liste.scrollIntoViewIfNeeded()
    await skud(a, 'a1-ude-og-byttet-390', true)
    const frokostTekst = (await raekke('Frokost').innerText()).replace(/\n+/g, ' | ')
    const aftenTekst = (await raekke('Aftensmad').innerText()).replace(/\n+/g, ' | ')
    if (!/Log som spist/.test(frokostTekst)) brud('frokosten (spist ude) kan ikke logges: ' + frokostTekst)
    if (await raekke('Aftensmad').isDisabled()) brud('aftensmaden (byttet) er spærret')
    const ca = tal(frokostTekst.match(/ca\. ([\d.]+) kcal/)?.[1])
    const vistAften = tal(aftenTekst.match(/([\d.]+) kcal/)?.[1])

    // Ét tryk hver.
    let start = t.antal
    await t.tryk('Atlet: logger frokost (spist ude)', () => raekke('Frokost').click())
    await a.locator('[data-i-dag-maaltid]').filter({ hasText: 'Frokost' }).filter({ hasText: '✓ Spist' }).first().waitFor({ timeout: 20000 }).catch(() => {})
    ud.trykUde = t.antal - start
    start = t.antal
    await t.tryk('Atlet: logger aftensmad (byttet)', () => raekke('Aftensmad').click())
    await a.locator('[data-i-dag-maaltid]').filter({ hasText: 'Aftensmad' }).filter({ hasText: '✓ Spist' }).first().waitFor({ timeout: 20000 }).catch(() => {})
    ud.trykByt = t.antal - start
    await a.waitForTimeout(1500)
    ud.efterLog = await tekster()
    ud.talEfter = await dagTal(a)
    await liste.scrollIntoViewIfNeeded()
    await skud(a, 'a2-begge-logget-390', true)
    await skud(a, 'a3-begge-logget-skaerm-390')
    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)

    const nye = egne().slice(raekkerFoer)
    ud.meal_logs = nye.map(r => ({ meal: r.meal, kcal: r.kcal, protein: r.protein, carb: r.carb, fat: r.fat }))
    if (nye.length !== 2) brud(`meal_logs fik ${nye.length} rækker, ikke 2`)
    const frokost = nye.find(r => /Frokost/.test(r.meal)), aften = nye.find(r => /Aftensmad/.test(r.meal))
    if (!frokost || Number(frokost.kcal) !== ca) brud(`frokostens række (${frokost?.kcal}) er ikke de anslåede ${ca} kcal`)
    if (!aften || Math.abs(Number(aften.kcal) - vistAften) > 1) brud(`aftensmadens række (${aften?.kcal}) er ikke de viste ${vistAften} kcal`)
    for (const r of nye) for (const k of ['kcal', 'protein', 'carb', 'fat']) if (!Number.isInteger(Number(r[k]))) brud(`${r.meal}: ${k} er ikke et helt tal`)
    const sum = nye.reduce((s, r) => ({ kcal: s.kcal + Number(r.kcal), protein: s.protein + Number(r.protein) }), { kcal: 0, protein: 0 })
    ud.forventet = { kcal: ud.talFoer.kcal + sum.kcal, protein: ud.talFoer.protein + sum.protein }
    if (ud.talEfter.kcal !== ud.forventet.kcal || ud.talEfter.protein !== ud.forventet.protein) brud(`dagens tal "${ud.talEfter.tekst}" stemmer ikke med ${JSON.stringify(ud.forventet)}`)
    if (!ud.efterLog.some(x => /Frokost/.test(x) && /✓ Spist/.test(x) && /Spist ude \(normal\)/.test(x))) brud('frokosten står ikke som spist (spist ude)')
    if (!ud.efterLog.some(x => /Aftensmad/.test(x) && /✓ Spist/.test(x))) brud('aftensmaden står ikke som spist')
    if (ud.trykUde !== 1 || ud.trykByt !== 1) brud(`tryk: ude ${ud.trykUde}, byt ${ud.trykByt}`)
    if (JSON.stringify(mock.table('kostplan_v1_versions')) !== planFoer) brud('coachens sendte uge er ændret')
    await a.close()
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ brud: ud.brud, trykUde: ud.trykUde, trykByt: ud.trykByt, talFoer: ud.talFoer, talEfter: ud.talEfter, meal_logs: ud.meal_logs, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    await ctx.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
