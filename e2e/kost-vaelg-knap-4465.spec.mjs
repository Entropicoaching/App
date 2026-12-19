// ORDRE 4465 (4461s blindtest, Marc 18. dec. kl. 20:41: kosten forvirrer en atlet). Knappen til de andre dage hedder "Skift til tir, tor, lør",
// hjælpeteksten peger på måltidslinjen, og overskriften fylder højst to linjer. Ét billede. Mock, 390 px, kun syntetiske data.
// Kør: E2E_VITE_PORT=5461 E2E_MOCK_PORT=8461 VITE_SUPABASE_URL=http://127.0.0.1:8461 node e2e/kost-vaelg-knap-4465.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4465'
mkdirSync(OUT, { recursive: true })
const SOENDAG = '2026-12-20', NU = '2026-12-20T09:00:00Z'
const uuid = n => `44650000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snap = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return supportedFoodSnapshot(f) }
const maaltid = (name, varer) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [{ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) }] }).meals[0]
const RETTER = {
  Morgenmad: [[['Skyr naturel', 250], ['Havregryn', 60], ['Banan', 100]], [['Æg helt', 150], ['Rugbrød', 80], ['Agurk', 80]], [['Havregryn', 80], ['Mælk minimælk', 250], ['Æble', 120]]],
  Frokost: [[['Rugbrød', 120], ['Kyllingebryst', 100], ['Agurk', 80]], [['Pasta kogt', 220], ['Tun i vand', 100], ['Majs kogt', 60]]],
  Aftensmad: [[['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]], [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]], [['Hakket oksekød 8%', 160], ['Kartofler kogte', 300], ['Ærter frosne', 100]]],
}
const MAALTIDER = ['Morgenmad', 'Frokost', 'Aftensmad']

function seed() {
  const s = familieSeed(new Date(NU))
  const { tables: t, today } = s
  if (today !== SOENDAG) throw new Error('Seed-dagen er ikke søndag: ' + today)
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) t[name] = t[name] ?? []
  let n = 1
  for (let i = -5; i <= 7; i++) {
    const dato = plus(today, i), naeste = i >= 1, dagtype = i % 2 === 0 ? 1 : 0
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = MAALTIDER.map(m => maaltid(m, RETTER[m][0]))
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4465', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
    if (naeste) MAALTIDER.forEach((m, j) => {
      const retter = dagtype === 1 && m === 'Aftensmad' ? RETTER[m].slice(0, 2) : RETTER[m]
      retter.forEach((r, k) => t.kost_valg_v1_alternativer.push({ version_id: vid, dagtype, maaltid_nr: j, alternativ_nr: k, meal: maaltid(m, r), created_at: plus(today, -1) + 'T09:00:00Z' }))
    })
  }
  return s
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = seed()
  const mock = createMockSupabase({ users, tables })
  mock.setClock?.(NU)
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.clock.install({ time: new Date(NU) })
  const fejl = [], log = [], ud = { brud: [] }
  const t = taeller(log)
  const brud = tekst => { ud.brud.push(tekst); log.push('BRUD: ' + tekst) }
  try {
    const varm = await ctx.newPage()
    for (let i = 0; i < 2; i++) { await varm.goto(APP_URL, { timeout: 600000 }); await varm.locator('#athlete-auth-email').waitFor({ timeout: 300000 }).catch(() => {}); await varm.waitForTimeout(5000) }
    await varm.close()

    const a = await nySide(ctx, fejl)
    a.setDefaultTimeout(60000)
    await logInd(a, ATHLETE_USER, t, 'Atlet')
    await t.tryk('Atlet: fanen Kost', () => a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 60000 }))
    const linje = a.locator('[data-kost-vaelg-linje]')
    await linje.waitFor({ timeout: 60000 }).catch(() => {})
    await a.waitForTimeout(1500)
    if (!await linje.count()) brud('linjen "Vælg dine retter til næste uge" står ikke i Kost')
    await t.tryk('Atlet: Vælg dine retter til næste uge', () => linje.click())
    const v = a.locator('[data-kost-vaelg]')
    await v.waitFor({ timeout: 30000 }).catch(() => {})
    const tekst = async sel => await a.locator(sel).count() ? (await a.locator(sel).first().innerText()).trim() : null
    ud.overskrift1 = await tekst('[data-kost-vaelg-overskrift]'); ud.andre1 = await tekst('[data-kost-andre-dage]')
    ud.chips1 = (await a.locator('[data-kost-dagchip]').allInnerTexts()).map(x => x.trim())
    if (ud.overskrift1 !== 'Vælg morgenmad: i morgen man, ons, fre, søn') brud(`overskrift før: ${ud.overskrift1}`)
    if (ud.chips1[0] !== 'i morgen man') brud(`dagchips: ${ud.chips1}`)
    if (!/^Skift til tir, tor, lør/.test(ud.andre1 ?? '')) brud(`knappen til de andre dage: ${ud.andre1}`)
    // Knappen til de andre dage og "Vælg denne" har samme form (radius, fyld, centreret tekst).
    const form = sel => a.locator(sel).first().evaluate(n => { const s = getComputedStyle(n); return [s.borderRadius, s.backgroundColor, s.color, s.textAlign, s.fontWeight].join(' ') })
    ud.formAndre = await form('[data-kost-andre-dage]'); ud.formDenne = await form('[data-kost-vaelg-denne]')
    if (ud.formAndre !== ud.formDenne) brud(`formen afviger: ${ud.formAndre} / ${ud.formDenne}`)
    ud.overskriftLinjer = await a.locator('[data-kost-vaelg-overskrift]').evaluate(n => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight === 'normal' ? parseFloat(getComputedStyle(n).fontSize) * 1.2 : getComputedStyle(n).lineHeight)))
    if (ud.overskriftLinjer > 2) brud(`overskriften fylder ${ud.overskriftLinjer} linjer`)
    await v.screenshot({ path: join(OUT, 'kost-vaelger-knaptekst-390.png') })

    await t.tryk('Atlet: trin Aftensmad', () => a.locator('[data-kost-trin]').nth(2).click())
    await a.waitForTimeout(500)
    ud.overskrift2 = await tekst('[data-kost-vaelg-overskrift]')
    if (ud.overskrift2 !== 'Vælg aftensmad: i morgen man, ons, fre, søn') brud(`overskrift aftensmad: ${ud.overskrift2}`)

    await t.tryk('Atlet: Skift til tir, tor, lør', () => a.locator('[data-kost-andre-dage]').first().click())
    await a.waitForTimeout(500)
    ud.overskrift3 = await tekst('[data-kost-vaelg-overskrift]')
    if (ud.overskrift3 !== 'Vælg morgenmad: tir, tor, lør') brud(`overskrift efter Til: ${ud.overskrift3}`)

    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)
    await a.close()
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ ...ud, log: undefined, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    await ctx.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
