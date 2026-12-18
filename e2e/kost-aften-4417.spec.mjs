// ORDRE 4417 (Marc 18. dec.: "backloade en del af kcal til om aftenen og ikke så meget om morgenen, [atletens] feedback
// er også der er for mange måltider mellem 7-16"): coachens Generér uden valg ved 2.000 kcal giver 4 måltider, højst 2 før
// kl. 16 og mindst 55 % af dagens kcal efter kl. 16; coachen ser tidsrummet ved hvert måltid, og atleten ser det på
// kortene i Ugen. 390 px, mock, kun syntetisk "Atlet W". Bygget på 4396.
// Kør: E2E_VITE_PORT=5417 E2E_MOCK_PORT=8417 VITE_SUPABASE_URL=http://127.0.0.1:8417 BILLED_MAPPE=<mappe> node e2e/kost-aften-4417.spec.mjs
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
const TIDSRUM = /^kl\. ([\d.]+)(?:-[\d.]+)? · (Morgenmad|Frokost|Aftensmad|Mellemmåltid)$/

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
try {
  const s = ugeSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 65, goal: 'maintain' })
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
    await c.locator('input[name="maintenanceKcal"]').fill('2000')
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    // Uden valg får forslaget 4 måltider også under 2.800 kcal.
    const auto = c.locator('[data-auto-antal]')
    await auto.waitFor({ timeout: 15000 })
    krav(/4 måltider ved 2\.000 kcal/.test(await auto.innerText()), `coach: autolinjen: ${await auto.innerText()}`)
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    await c.getByText('Dagsplan til gennemgang').first().waitFor()
    const tider = await c.locator('[data-tidsrum]').allInnerTexts()
    console.log(JSON.stringify({ coachTider: tider }))
    krav(tider.length === 4 && tider[2] === 'kl. 16-17', `coach: tidsrum ved måltiderne: ${tider.join(', ')}`)
    krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'coach: vandret scroll')
    if (process.env.BILLED_MAPPE) { mkdirSync(OUT, { recursive: true }); await c.locator('[data-tidsrum]').first().scrollIntoViewIfNeeded(); await c.screenshot({ path: `${OUT}/coach-tidsrum-390.png` }) }
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    await c.getByRole('button', { name: 'Aktivér for atleten' }).click()
    await c.getByText('Planen er aktiveret for atleten.').waitFor(); await c.waitForTimeout(1000)
    const ids = mock.table('kostplan_v1_plans').filter(x => x.valid_from === s.today).map(x => x.id)
    const v = mock.table('kostplan_v1_versions').filter(x => ids.includes(x.plan_id)).at(-1)
    const meals = (v?.meals ?? []).map(m => ({ navn: m.name, kcal: (m.portions ?? []).reduce((sum, x) => sum + x.food.nutrientsPer100g.energyKcal * x.grams / 100, 0) }))
    const kcal = meals.reduce((sum, m) => sum + m.kcal, 0), dag = meals.filter(m => /^(Morgenmad|Frokost)$/.test(m.navn)).reduce((sum, m) => sum + m.kcal, 0)
    console.log(JSON.stringify({ maaltider: meals.map(m => `${m.navn} ${Math.round(m.kcal)}`), kcal: Math.round(kcal), efterKl16: Math.round((1 - dag / kcal) * 100) }))
    krav(Math.abs(kcal - 2000) <= 100, `coach: dagen skal ligge inden for 5 % af 2.000 kcal, fik ${Math.round(kcal)}`)
    krav(meals.length === 4 && 1 - dag / kcal >= 0.55, `coach: 4 måltider og mindst 55 % efter kl. 16: ${meals.map(m => m.navn).join(', ')}`)
    await cctx.close()

    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click()
    const kost = a.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible' }); await a.waitForTimeout(2500)
    await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
    const kortLoc = a.locator('section[data-uge-overblik] [data-maaltid-kort]:not([data-naeste-over])')
    const etiketter = await kortLoc.evaluateAll(el => el.map(e => e.getAttribute('aria-label').split(':')[0]))
    console.log(JSON.stringify({ atletKort: etiketter }))
    const kl = etiketter.map(n => TIDSRUM.exec(n)).filter(Boolean)
    krav(etiketter.length >= 3 && kl.length === etiketter.length, `atlet: kortene skal vise tidsrum: ${etiketter.join(', ')}`)
    krav(kl.filter(m => Number(m[1]) < 16).length <= 2, `atlet: højst 2 måltider før kl. 16: ${etiketter.join(', ')}`)
    krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'atlet: vandret scroll')
    if (process.env.BILLED_MAPPE) { await kortLoc.first().scrollIntoViewIfNeeded(); await a.screenshot({ path: `${OUT}/atlet-tidsrum-390.png`, fullPage: false }) }
    await actx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log('RESULTAT: FAIL') } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
