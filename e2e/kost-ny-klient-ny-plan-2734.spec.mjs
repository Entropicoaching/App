// ORDRE 2734: plan A (2400 kcal, 160 g protein) godkendt mandag, logs mandag og tirsdag, plan B (2200 kcal, 170 g) onsdag.
// Maaler atletens Kost i dag, Hjem og Mine tal samt coachens kostlinje (mock, 390x844, lys, fast ur, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5734 E2E_MOCK_PORT=8734 VITE_SUPABASE_URL=http://127.0.0.1:8734 node e2e/kost-ny-klient-ny-plan-2734.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const NU = new Date('2026-12-02T10:00:00Z') // onsdag
const LOR = '2026-11-28', SON = '2026-11-29', MAN = '2026-11-30', TIR = '2026-12-01', ONS = '2026-12-02'
const uuid = n => `73400000-0000-4000-8000-${String(n).padStart(12, '0')}`
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const snapshot = (navn, kcal, protein) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Hele dagen', portions: [{ grams: 1000, food: { id: `syn:${navn}`, name: `Syntetisk ${navn}`, preparation: 'syntetisk', basisGrams: 100,
    nutrientsPer100g: { energyKcal: kcal / 10, proteinG: protein / 10, carbohydrateG: 20, fatG: 5 },
    source: { citation: 'syntetisk fixture', verification: 'syntetisk' } } }] }] })
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const MAAL = process.env.MAAL === '1'

async function main() {
  const seed = buildSeed({ now: NU }); const t = seed.tables
  for (const n of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = t[n] ?? []
  Object.assign(t.athletes[0], { kcal_target: 2400, protein_target: 160 })
  t.meal_logs = [[LOR, 2400, 160], [SON, 2400, 160], [MAN, 2300, 150], [TIR, 2400, 145]].map(([date, kcal, protein], i) => ({ id: uuid(10 + i), athlete_id: ATHLETE_ID, date,
    meal: 'Syntetisk dagsmåltid', kcal, protein, carb: 200, fat: 50, created_at: `${date}T12:00:00Z` }))
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const plan = (n, valid, navn, kcal, protein, godkendt) => {
    mock.table('kostplan_v1_plans').push({ id: uuid(n), athlete_id: ATHLETE_ID, valid_from: valid, status: 'godkendt' })
    mock.table('kostplan_v1_versions').push({ id: uuid(n + 1), plan_id: uuid(n), version_no: 1, effective_from: valid, portion_guidance: null,
      basis_as_of: MAN, rationale: 'Syntetisk 2734', ...structuredClone(snapshot(navn, kcal, protein)) })
    mock.table('kostplan_v1_approvals').push({ version_id: uuid(n + 1), plan_id: uuid(n), athlete_id: ATHLETE_ID, approved_at: godkendt, approval_kind: 'coach' })
  }
  plan(100, LOR, 'plan-a', 2400, 160, '2026-11-27T10:00:00.000001Z')
  plan(200, ONS, 'plan-b', 2200, 170, '2026-12-02T06:00:00.000001Z')
  const vite = await startVite(), browser = await launchBrowser(); const fejl = []; const ud = {}
  try {
    const opts = { viewport: { width: 390, height: 844 }, colorScheme: 'light' }
    const ny = async rolle => {
      const page = await (await browser.newContext(opts)).newPage(); page.setDefaultTimeout(15000)
      page.on('pageerror', e => fejl.push(`${rolle}: ${e.message}`)); await page.clock.setFixedTime(NU)
      await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
      await page.goto(APP_URL)
      const u = rolle === 'coach' ? COACH_USER : ATHLETE_USER
      await page.locator('#athlete-auth-email').fill(u.email); await page.locator('#athlete-auth-password').fill(u.password)
      await page.getByRole('button', { name: 'Log ind' }).click(); return page
    }
    const atlet = await ny('atlet')
    await atlet.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 }); await atlet.waitForTimeout(2000)
    ud.hjem = await tekst(atlet)
    await atlet.getByRole('button', { name: 'Kost', exact: true }).first().click(); await atlet.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
    await atlet.waitForTimeout(1500); ud.kostIdag = await tekst(atlet)
    await atlet.screenshot({ path: join(OUT_DIR, '2734-atlet-kost.png') })
    await atlet.getByText('Fremgang', { exact: true }).last().click(); await atlet.waitForTimeout(2500)
    await atlet.locator('summary', { hasText: 'Ugerapport og flere analyser' }).click({ timeout: 5000 })
    const mine = atlet.locator('summary', { hasText: 'Mine data' }); if (await mine.count()) await mine.first().click().catch(() => {})
    await atlet.waitForTimeout(800); ud.fremgang = await tekst(atlet)

    const coach = await ny('coach')
    const linje = coach.locator(`[data-coach-nutrition="${ATHLETE_ID}"]`)
    await coach.locator('[data-coach-idag]').waitFor({ timeout: 25000 }); await coach.waitForTimeout(3000)
    const flere = coach.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary`)
    if (await flere.count()) { await flere.first().scrollIntoViewIfNeeded(); await flere.first().click() }
    ud.coachLinje = (await linje.count()) ? (await linje.first().innerText()).replace(/\s+/g, ' ') : 'INGEN KOSTLINJE'
    const rapport = coach.locator('details[data-coach-fold="ugerapport"] > summary')
    if (await rapport.count()) { await coach.evaluate(() => { for (let d = document.querySelector('details[data-coach-fold="ugerapport"]'); d; d = d.parentElement?.closest('details')) d.open = true }); await coach.waitForTimeout(800) }
    ud.coachRapport = (await coach.locator('details[data-coach-fold="ugerapport"]').allInnerTexts()).join(' ').replace(/\s+/g, ' ')
    await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(800); ud.coachForside = await tekst(coach)
    // Onsdag: coachen sætter profilens mål til plan B (2200 kcal, 170 g) i Kost & mål og trykker Gem.
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
    await coach.getByRole('button', { name: /Kost & mål/ }).first().click()
    const region = coach.getByRole('region', { name: 'Kostmål og vægtgrundlag' }); await region.waitFor({ timeout: 20000 })
    await coach.waitForFunction(() => /Energi\s+2\.200 kcal/.test(document.querySelector('[data-entropi2-kost-maal]')?.innerText ?? ''), null, { timeout: 12000 }).catch(() => {}) // planreferencerne læses asynkront
    ud.coachMaalFoerGem =(await region.innerText()).replace(/\s+/g, ' ') // 2739: foer Gem
    await region.getByRole('button', { name: 'Rediger', exact: true }).click()
    const tal = region.locator('input[type=number]'); const n = await tal.count()
    await tal.nth(n - 2).fill('2200'); await tal.nth(n - 1).fill('170')
    await region.getByRole('button', { name: 'Gem', exact: true }).click(); await coach.waitForTimeout(1500)
    ud.coachMaal = (await region.innerText()).replace(/\s+/g, ' ')
    const kostFane = await tekst(coach); ud.coachKostFane = kostFane
    await atlet.reload(); await atlet.waitForTimeout(2500)
    await atlet.getByRole('button', { name: 'Kost', exact: true }).first().click(); await atlet.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
    await atlet.waitForTimeout(1500); ud.kostIdagEfterGem = await tekst(atlet)
    await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(800); ud.coachSide = await tekst(coach)
    await coach.screenshot({ path: join(OUT_DIR, '2734-coach-kostlinje.png') })
    for (const [k, v] of Object.entries(ud)) console.log(`UD-${k}:`, k === 'coachLinje' ? v : v.slice(0, MAAL ? 6000 : 1500))
    console.log('LOGS:', JSON.stringify(mock.table('meal_logs').map(m => [m.date, m.kcal, m.protein])))
    // Regel: hver dag maales mod den godkendte plan, der gaelder den dag (A for lor-tir, B fra onsdag); logs uaendrede.
    krav(/af 1 måltid · [\d.]+ af 2\.200 kcal · [\d.]+ af 170 g protein/.test(ud.hjem), // 4169: kosttallet, ikke den gamle planlinje
      'Hjem viser ikke plan B onsdag: ' + ud.hjem.slice(0, 400))
    // 2739: ét mål. Plan B er målet hos atleten og coachen allerede før Gem; profilens 2400 vises ikke ved siden af.
    krav(/I dag [\d.]+ af 2\.200 kcal/.test(ud.kostIdag) && !/Mål 2\.400|Dagens plan 2\.200/.test(ud.kostIdag), 'Kost i dag viser ikke plan B 2200 som eneste maal foer Gem: ' + ud.kostIdag.slice(0, 300))
    // 3943: Kostmål viser nu planens mål og "Profilens mål: 2.400 kcal ..." (bruges på dage uden plan); profilens tal må kun stå i den linje, ikke som mål.
    krav(/Energi 2\.200 kcal Protein 170 g/.test(ud.coachMaalFoerGem) && !/Energi 2\.400/.test(ud.coachMaalFoerGem) && /Profilens mål: 2\.400 kcal/.test(ud.coachMaalFoerGem), 'coachens Kostmaal foelger ikke plan B foer Gem: ' + ud.coachMaalFoerGem.slice(0, 200))
    krav(/Kostdage mod mål 4 af 4 kostdage med vurderbart mål/.test(ud.fremgang), 'Mine tal maaler ikke mandag og tirsdag mod plan A')
    krav(/4 af 4 vurderede dage ramt/.test(ud.coachLinje), 'coachens kostlinje maaler ikke mod plan A: ' + ud.coachLinje)
    krav(/Proteinmål nået mod kostplan: 4 af 4 loggede dage/.test(ud.coachForside), 'ugerapportens proteindage maaler ikke mod plan A')
    krav(/Energi 2.200 kcal Protein 170 g/.test(ud.coachMaal), 'coachens Gem gav ikke 2200 og 170: ' + ud.coachMaal.slice(0, 200))
    krav(/0 af 2.200 kcal · 0 af 170 g protein/.test(ud.kostIdagEfterGem) && !/Mål 2.400/.test(ud.kostIdagEfterGem), 'atleten ser ikke 2200 og 170 efter Gem')
    krav(JSON.stringify(mock.table('meal_logs').map(m => [m.date, m.kcal, m.protein])) === JSON.stringify([[LOR, 2400, 160], [SON, 2400, 160], [MAN, 2300, 150], [TIR, 2400, 145]]), 'logs aendret')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => console.log('GRØN'), e => { console.error('FEJL:', e.message); process.exit(1) })
