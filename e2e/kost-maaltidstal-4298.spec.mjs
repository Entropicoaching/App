// ORDRE 4298 (4295 KONTROL FAIL: 3.500 kcal med 4 valgte gav 6 måltider; editoren havde intet felt til antal):
// coachen vælger 4 måltider ved 3.500 kcal, Generér, Aktivér; atleten ser 4 måltider på Kost i dag. 390 px, mock, kun
// syntetisk "Atlet W". Bygget på 3603.
// Kør: E2E_VITE_PORT=5298 E2E_MOCK_PORT=8298 VITE_SUPABASE_URL=http://127.0.0.1:8298 BILLED_MAPPE=<mappe> node e2e/kost-maaltidstal-4298.spec.mjs
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'

const OUT = process.env.BILLED_MAPPE || OUT_DIR
const MOBILE = { width: 390, height: 844 }
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snap = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })
function ugeSeed() {
  const s = grundSeed()
  for (const v of s.tables.kostplan_v1_versions) { const { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale } = v; for (const k of Object.keys(v)) delete v[k]; Object.assign(v, { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale }, structuredClone(snap())) }
  return s
}
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
async function login(p, user) {
  await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(user.email); await p.locator('#athlete-auth-password').fill(user.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
}
// 4417: kortets etiket kan starte med tidsrummet ("kl. 16-17 · Mellemmåltid").
const MAALTID = /^(?:kl\. [\d.-]+ · )?(Morgenmad|Frokost|Aftensmad|Mellemmåltid(?: \d)?)$/

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  const s = ugeSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 80, goal: 'maintain' })
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await login(c, COACH_USER); await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
    const li = c.locator(`li[data-day="${s.today}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
    await c.locator('input[name="maintenanceKcal"]').fill('3500')
    // Som i 4295: måltiderne står tomme, så Generér foreslår varerne (Ret denne dag udfylder editoren med dagens varer).
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    // Valget står ved Generér; ved 390 px uden vandret scroll.
    const valg = c.locator('select[name="maaltidstal"]')
    await valg.waitFor({ timeout: 15000 }); await valg.selectOption('4')
    await valg.scrollIntoViewIfNeeded()
    krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'coach: vandret scroll ved valget')
    if (process.env.BILLED_MAPPE) { mkdirSync(OUT, { recursive: true }); await c.screenshot({ path: `${OUT}/coach-valg-4-390.png` }) }
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    await c.getByText('Dagsplan til gennemgang').first().waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText('Planen er aktiveret for atleten.').waitFor(); await c.waitForTimeout(1000)
    // Den aktiverede version (den nyeste for i dag) har 4 måltider.
    const ids = mock.table('kostplan_v1_plans').filter(x => x.valid_from === s.today).map(x => x.id)
    const v = mock.table('kostplan_v1_versions').filter(x => ids.includes(x.plan_id)).at(-1)
    const navne = (v?.meals ?? v?.plan?.meals ?? []).map(m => m.name)
    const kcal = Math.round((v?.meals ?? []).flatMap(m => m.portions ?? []).reduce((sum, x) => sum + x.food.nutrientsPer100g.energyKcal * x.grams / 100, 0))
    console.log(JSON.stringify({ maaltider: navne, kcal }))
    krav(kcal >= 3500 * 0.88, `coach: dagen skal ligge tæt på 3.500 kcal, fik ${kcal}`)
    krav(navne.length === 4, `coach: den aktiverede plan skal have 4 måltider, fik ${navne.length}: ${navne.join(', ')}`)
    await cctx.close()

    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click()
    const kost = a.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible' }); await a.waitForTimeout(2500)
    const tekst = await kost.innerText()
    const set = new Set([...tekst.matchAll(/(Morgenmad|Frokost|Aftensmad|Mellemmåltid(?: \d)?) som planlagt/g)].map(m => m[1]))
    console.log(JSON.stringify({ atletMaaltider: [...set] }))
    krav(/Fra din kostplan/.test(tekst), `atlet: planen skal vises: ${tekst.slice(0, 300)}`)
    krav(set.size === 4 && [...set].every(n => MAALTID.test(n)), `atlet: skal se 4 måltider, så ${set.size}: ${[...set].join(', ')}`)
    krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'atlet: vandret scroll')
    if (process.env.BILLED_MAPPE) await a.screenshot({ path: `${OUT}/efter-maaltidstal-390.png`, fullPage: false })
    await actx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log('RESULTAT: FAIL') } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
