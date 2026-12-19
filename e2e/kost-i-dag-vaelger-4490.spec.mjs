// ORDRE 4490 (4484s blindtest fund 3: I dag viser dagens ret, mens valget gælder i morgen; 2 måltider i I dag mod 4 i vælgeren).
// Lørdag med 2 planlagte måltider, i morgen søndag og næste uge med 4. Efter valg af søndagens retter står "I morgen: ..." under
// knappen og "2 måltider planlagt i dag, 4 i morgen." i I dag-kortet; dagens retter er urørte. Mock, 390 px, syntetiske data.
// Kør: E2E_VITE_PORT=5490 E2E_MOCK_PORT=8490 VITE_SUPABASE_URL=http://127.0.0.1:8490 node e2e/kost-i-dag-vaelger-4490.spec.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, vandret } from './familie-start-4191.foer.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { supportedFoodSnapshot } from '../src/entropi2/kostplan/sqlSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4490'
mkdirSync(OUT, { recursive: true })
const LOERDAG = '2026-12-19', NU = '2026-12-19T09:00:00Z'
const uuid = n => `44900000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const snap = navn => { const f = FOODS.find(x => x.name === navn); if (!f) throw new Error('Ukendt vare ' + navn); return supportedFoodSnapshot(f) }
const maaltid = (name, varer) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [{ name, portions: varer.map(([n, g]) => ({ grams: g, food: snap(n) })) }] }).meals[0]
const RETTER = {
  Morgenmad: [[['Skyr naturel', 250], ['Havregryn', 60], ['Banan', 100]], [['Æg helt', 150], ['Rugbrød', 80], ['Agurk', 80]]],
  Frokost: [[['Rugbrød', 120], ['Kyllingebryst', 100], ['Agurk', 80]], [['Pasta kogt', 220], ['Tun i vand', 100], ['Majs kogt', 60]]],
  Mellemmåltid: [[['Skyr naturel', 200], ['Banan', 100]], [['Æble', 150], ['Rugbrød', 50]]],
  Aftensmad: [[['Laks fersk', 180], ['Ris kogt', 250], ['Broccoli', 150]], [['Kyllingebryst', 180], ['Pasta kogt', 250], ['Gulerod', 100]]],
}
const I_DAG = ['Frokost', 'Aftensmad'], FREM = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad']

function seed() {
  const s = familieSeed(new Date(NU))
  const { tables: t, today } = s
  if (today !== LOERDAG) throw new Error('Seed-dagen er ikke lørdag: ' + today)
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) t[name] = t[name] ?? []
  let n = 1
  for (let i = -5; i <= 8; i++) {
    const dato = plus(today, i), naeste = i >= 1, navne = naeste ? FREM : I_DAG
    const plan = { id: uuid(n++), athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' }, vid = uuid(n++)
    t.kostplan_v1_plans.push(plan)
    t.kostplan_v1_versions.push({ id: vid, plan_id: plan.id, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: plus(today, -9),
      rationale: 'Syntetisk uge til 4490', goal: 'vedligehold', intensity: 0, calculation_basis: null, meals: navne.map(m => maaltid(m, RETTER[m][0])) })
    t.kostplan_v1_approvals.push({ version_id: vid, plan_id: plan.id, athlete_id: ATHLETE_ID, approved_at: plus(today, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
    if (naeste) navne.forEach((m, j) => RETTER[m].forEach((r, k) => t.kost_valg_v1_alternativer.push({ version_id: vid, dagtype: (i + 6) % 7, maaltid_nr: j,
      alternativ_nr: k, meal: maaltid(m, r), created_at: plus(today, -1) + 'T09:00:00Z' })))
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
    if (!await linje.count()) brud('knappen "Vælg dine retter" står ikke i Kost')
    ud.maaltiderIDag = await a.locator('[data-i-dag-maaltid]').count()
    ud.antalFoer = await a.locator('[data-kost-i-dag-antal]').innerText().catch(() => null)
    if (ud.antalFoer !== '2 måltider planlagt i dag, 4 i morgen.') brud(`antalslinjen: ${ud.antalFoer}`)
    ud.iMorgenFoer = await a.locator('[data-kost-i-morgen-valg]').count()
    if (ud.iMorgenFoer) brud('i morgen-linjen står før et valg')

    await t.tryk('Atlet: Vælg dine retter', () => linje.click())
    const v = a.locator('[data-kost-vaelg]')
    await v.waitFor({ timeout: 30000 }).catch(() => {})
    if (!await v.count()) brud('vælgeren åbner ikke')
    ud.faner = await a.locator('[data-kost-vaelg-overskrift]').innerText().catch(() => null)
    // Søndagens 4 måltider vælges (anden ret hver gang), så lukkes vælgeren.
    for (let i = 0; i < 4 && await v.count(); i++) { await a.locator('[data-kost-ret]').nth(1).click(); await a.waitForTimeout(500) }
    await t.tryk('Atlet: Luk', () => a.getByRole('button', { name: 'Luk', exact: true }).first().click())
    await a.waitForTimeout(1000)
    ud.iMorgen = await a.locator('[data-kost-i-morgen-valg]').innerText().catch(() => null)
    if (!ud.iMorgen || !/^I morgen: .+, .+/.test(ud.iMorgen)) brud(`i morgen-linjen efter valg: ${ud.iMorgen}`)
    ud.maaltiderEfter = await a.locator('[data-i-dag-maaltid]').count()
    if (ud.maaltiderEfter !== ud.maaltiderIDag) brud(`dagens måltider ændret: ${ud.maaltiderIDag} til ${ud.maaltiderEfter}`)
    ud.bredde = await vandret(a)
    if (ud.bredde > 390) brud(`vandret rul: ${ud.bredde} px`)
    await a.evaluate(() => window.scrollTo(0, 0))
    await a.screenshot({ path: join(OUT, 'kost-i-dag-efter-valg-390.png') })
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
