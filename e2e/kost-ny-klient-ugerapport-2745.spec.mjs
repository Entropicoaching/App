// ORDRE 2745: ny klient med godkendt plan (2400 kcal, 160 g protein) logger syv dage, 4 over og 3 under protein; atlet og coach skal vise samme proteindage og kostmaal.
// Maaler atletens Kost i dag, Hjem og Mine tal samt coachens kostlinje (mock, 390x844, lys, fast ur, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5734 E2E_MOCK_PORT=8734 VITE_SUPABASE_URL=http://127.0.0.1:8734 node e2e/kost-ny-klient-ny-plan-2745.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const NU = new Date('2026-12-02T10:00:00Z') // onsdag
const DAGE = [['2026-11-25', 2450, 170], ['2026-11-26', 1800, 100], ['2026-11-27', 2400, 165], ['2026-11-28', 1700, 90], ['2026-11-29', 2500, 175], ['2026-11-30', 1900, 110], ['2026-12-01', 2450, 180]]
const uuid = n => `74500000-0000-4000-8000-${String(n).padStart(12, '0')}`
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
  t.meal_logs = DAGE.map(([date, kcal, protein], i) => ({ id: uuid(10 + i), athlete_id: ATHLETE_ID, date,
    meal: 'Syntetisk dagsmåltid', kcal, protein, carb: 200, fat: 50, created_at: `${date}T12:00:00Z` }))
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  mock.table('kostplan_v1_plans').push({ id: uuid(100), athlete_id: ATHLETE_ID, valid_from: DAGE[0][0], status: 'godkendt' })
  mock.table('kostplan_v1_versions').push({ id: uuid(101), plan_id: uuid(100), version_no: 1, effective_from: DAGE[0][0], portion_guidance: null,
    basis_as_of: DAGE[0][0], rationale: 'Syntetisk 2745', ...structuredClone(snapshot('plan-a', 2400, 160)) })
  mock.table('kostplan_v1_approvals').push({ version_id: uuid(101), plan_id: uuid(100), athlete_id: ATHLETE_ID, approved_at: '2026-11-24T10:00:00.000001Z', approval_kind: 'coach' })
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
    await atlet.screenshot({ path: join(OUT_DIR, '2745-atlet-kost.png') })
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
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
    await coach.getByRole('button', { name: /Kost & mål/ }).first().click()
    const region = coach.getByRole('region', { name: 'Kostmål og vægtgrundlag' }); await region.waitFor({ timeout: 20000 })
    await coach.waitForTimeout(2500); ud.coachMaal = (await region.innerText()).replace(/s+/g, ' ')
    ud.coachKostFane = await tekst(coach)
    await coach.screenshot({ path: join(OUT_DIR, '2745-coach-kostfane.png') })
    for (const [k, v] of Object.entries(ud)) console.log(`UD-${k}:`, k === 'coachLinje' ? v : v.slice(0, MAAL ? 6000 : 1500))
    console.log('LOGS:', JSON.stringify(mock.table('meal_logs').map(m => [m.date, m.kcal, m.protein])))
    // KRAV: ét kostmål (plan A) overalt; proteindage ens i de vinduer, siderne deler.
    // Vinduer (efter design): ugerapporten = kun protein, 7 dage til og med i dag (26.11-2.12: 3 af 6 loggede dage);
    // Mine tal og coachens kostlinje = kcal inden for 10 % og protein mindst 90 %, 14 dage uden i dag (25.11-1.12: 4 af 7, ekstra dag er 25.11).
    krav(/af 1 måltid · [\d.]+ af 2\.400 kcal · [\d.]+ af 160 g protein/.test(ud.hjem), // 4169: kosttallet, ikke den gamle planlinje
      'Hjem viser ikke plan-maalet 2400/160: ' + ud.hjem.slice(0, 300))
    krav(/I dag 0 af 2\.400 kcal · 0 af 160 g protein/.test(ud.kostIdag) && !/Mål 2\.[0-3]\d\d/.test(ud.kostIdag), 'Kost i dag viser ikke ét maal 2400/160: ' + ud.kostIdag.slice(0, 300))
    krav(/Kostmål Energi 2\.400 kcal Protein 160 g/.test(ud.coachKostFane), 'coachens Kost og maal viser ikke 2400/160')
    krav(/Kostdage mod mål 4 af 7 kostdage med vurderbart mål/.test(ud.fremgang), 'Mine tal: ikke 4 af 7 proteindage: ' + ud.fremgang.slice(0, 300))
    krav(/4 af 7 vurderede dage ramt/.test(ud.coachLinje), 'coachens kostlinje: ikke 4 af 7: ' + ud.coachLinje)
    krav(/Kostdage logget: 6\/7/.test(ud.coachForside) && /Proteinmål nået mod kostplan: 3 af 6 loggede dage/.test(ud.coachForside), 'ugerapportens proteindage er ikke 3 af 6 over 26.11-1.12')
    // Ordre 2748: vinduet star ved hvert proteindage-tal.
    krav(/Proteinmål nået mod kostplan: 3 af 6 loggede dage \(seneste 7 dage\)/.test(ud.coachForside), 'ugerapporten nævner ikke vinduet seneste 7 dage')
    krav(/seneste 14 dage/.test(ud.coachLinje), 'coachens kostlinje nævner ikke 14 dage')
    krav(/De seneste 14 dage, uden i dag/.test(ud.fremgang), 'Mine tal nævner ikke 14 dage uden i dag')
    krav(JSON.stringify(mock.table('meal_logs').map(m => [m.date, m.kcal, m.protein])) === JSON.stringify(DAGE), 'logs aendret')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main().then(() => console.log('GRØN'), e => { console.error('FEJL:', e.message); process.exit(1) })
