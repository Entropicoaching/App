// ORDRE 4441 (kopi af 4437-spec; Marc 18. dec.: kosten skal "gøre det nemt at organisere og planlægge sine måltider").
// Under "Valget gælder [man][ons][fre][søn]" står de andre dage som et tryk med hvor mange måltider der er valgt; trykket
// fører direkte til deres valg, og når de er færdige, står "valgt" ved dem. Mock, 390 px, dansk tid, lørdag 19. dec. 10:00,
// kun syntetiske navne og tal. Næste uge (21. til 27. dec.) er sendt med 2 til 3 retter pr. måltid i to dagtyper.
// Kør: E2E_VITE_PORT=5441 E2E_MOCK_PORT=8441 VITE_SUPABASE_URL=http://127.0.0.1:8441 node e2e/kost-andre-dage-4441.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4441'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T09:00:00Z'
const uuid = n => `44410000-0000-4000-8000-${String(n).padStart(12, '0')}`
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
  if (today !== LOERDAG) throw new Error('Seed-dagen er ikke lørdag: ' + today)
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) t[name] = t[name] ?? []
  let n = 1
  for (let i = -5; i <= 8; i++) {
    const dato = plus(today, i), naeste = i >= 2, dagtype = i % 2 === 0 ? 0 : 1
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    const meals = MAALTIDER.map(m => maaltid(m, RETTER[m][0]))
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4441', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals })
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
  const kontekster = []
  const nyCtx = async () => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
    await c.clock.install({ time: new Date(NU) }); kontekster.push(c); return c }
  const ctx = await nyCtx()
  const fejl = [], log = [], ud = { brud: [] }
  const t = taeller(log)
  const brud = tekst => { ud.brud.push(tekst); log.push('BRUD: ' + tekst) }
  const chips = async page => (await page.locator('[data-kost-dagchip]').allInnerTexts()).map(x => x.trim()).join(' ')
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
    const andre = a.locator('[data-kost-andre-dage]')
    await andre.first().waitFor({ timeout: 30000 }).catch(() => {})
    ud.chipsFoer = await chips(a)
    ud.andreFoer = await andre.count() ? (await andre.first().innerText()).trim() : null
    if (ud.chipsFoer !== 'man ons fre søn') brud(`første trin gælder ikke man ons fre søn: ${ud.chipsFoer}`)
    if (!/^Vælg morgenmad, frokost og aftensmad til tir, tor, lør \(0 af 3 valgt\)/.test(ud.andreFoer ?? '')) brud(`trykket til de andre dage: ${ud.andreFoer}`)
    if (await a.locator('text=på et andet trin').count()) brud('teksten "på et andet trin" står stadig')
    await a.locator('[data-kost-vaelg]').screenshot({ path: join(OUT, '1-andre-dage-tryk-390.png') })

    await t.tryk('Atlet: Vælg morgenmad, frokost og aftensmad til tir, tor, lør', () => andre.first().click())
    await a.waitForTimeout(400)
    ud.chipsTir = await chips(a)
    if (ud.chipsTir !== 'tir tor lør') brud(`trykket førte ikke til tir, tor, lør: ${ud.chipsTir}`)
    await a.locator('[data-kost-vaelg]').screenshot({ path: join(OUT, '3-efter-tryk-tir-tor-loer-390.png') })
    for (let i = 0; i < 3; i++) {
      await t.tryk(`Atlet: vælger ret til tir, tor, lør (${i + 1} af 3)`, () => a.locator('[data-kost-ret]').first().click())
      await a.waitForTimeout(400)
    }
    ud.chipsEfter = await chips(a)
    ud.andreEfter = await andre.count() ? (await andre.first().innerText()).trim() : null
    if (ud.chipsEfter !== 'man ons fre søn') brud(`efter tir, tor, lør er næste trin ikke man ons fre søn: ${ud.chipsEfter}`)
    if (!/^Tir, tor, lør: valgt ✓/.test(ud.andreEfter ?? '')) brud(`tir, tor, lør står ikke som valgt: ${ud.andreEfter}`)
    await a.locator('[data-kost-vaelg]').screenshot({ path: join(OUT, '2-andre-dage-valgt-390.png') })

    for (let i = 0; i < 6 && await a.locator('[data-kost-vaelg]').count(); i++) {
      await t.tryk(`Atlet: vælger ret til man, ons, fre, søn (${i + 1})`, () => a.locator('[data-kost-ret]').first().click())
      await a.waitForTimeout(400)
    }
    if (!await a.locator('[data-kost-vaelg-faerdig]').count()) brud('Færdig viser ikke indkøbslisten efter alle valg')
    await t.tryk('Atlet: Færdig', () => a.getByRole('button', { name: 'Færdig', exact: true }).click())
    await a.waitForTimeout(800)
    if (await linje.count()) brud('linjen står stadig efter valget')
    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)
    await a.close()
  } catch (e) {
    brud('fejl: ' + e.message.split('\n')[0])
  } finally {
    ud.fejl = fejl
    ud.log = log
    writeFileSync(join(OUT, 'resultat.json'), JSON.stringify(ud, null, 1))
    console.log(JSON.stringify({ brud: ud.brud, andreFoer: ud.andreFoer, andreEfter: ud.andreEfter, fejl: fejl.slice(0, 5) }, null, 1))
    console.log(`BRUD ${ud.brud.length}`)
    for (const k of kontekster) await k.close().catch(() => {}); await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop()
    process.exitCode = ud.brud.length ? 1 : 0
  }
}

main()
