// ORDRE 4396 (Marc 17. dec.: "ja til flere måltider ved store kcal-mål"): ved 3.600 kcal vælger Generér selv 6
// måltider; vælger coachen 4, vises "6 måltider anbefales ved 3.600 kcal" med Skift til 6. Atleten ser 6 måltider på
// Kost i dag. 390 px, mock, kun syntetisk "Atlet W". Bygget på 4298.
// Kør: E2E_VITE_PORT=5396 E2E_MOCK_PORT=8396 VITE_SUPABASE_URL=http://127.0.0.1:8396 BILLED_MAPPE=<mappe> node e2e/kost-generer-4396.spec.mjs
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
    await c.locator('input[name="maintenanceKcal"]').fill('3600')
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    const valg = c.locator('select[name="maaltidstal"]')
    await valg.waitFor({ timeout: 15000 })
    // Uden valg siger editoren, hvor mange måltider forslaget får.
    const auto = c.locator('[data-auto-antal]')
    await auto.waitFor({ timeout: 15000 })
    krav(/6 måltider ved 3\.600 kcal/.test(await auto.innerText()), `coach: autolinjen: ${await auto.innerText()}`)
    // Et lavere valg giver anbefalingen med ét tryk for at skifte.
    await valg.selectOption('4')
    const anbefal = c.locator('[data-anbefalet-antal]')
    await anbefal.waitFor({ timeout: 15000 })
    krav(/6 måltider anbefales ved 3\.600 kcal/.test(await anbefal.innerText()), `coach: anbefaling: ${await anbefal.innerText()}`)
    await anbefal.scrollIntoViewIfNeeded()
    krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'coach: vandret scroll ved anbefalingen')
    if (process.env.BILLED_MAPPE) { mkdirSync(OUT, { recursive: true }); await c.screenshot({ path: `${OUT}/coach-anbefaling-390.png` }) }
    await anbefal.getByRole('button', { name: 'Skift til 6' }).click()
    krav(await valg.inputValue() === '6', 'coach: Skift til 6 skal sætte valget til 6')
    krav(await anbefal.count() === 0, 'coach: anbefalingen skal forsvinde efter skiftet')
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
    krav(Math.abs(kcal - 3600) <= 180, `coach: dagen skal ligge inden for 5 % af 3.600 kcal, fik ${kcal}`)
    krav(navne.length === 6, `coach: den aktiverede plan skal have 6 måltider, fik ${navne.length}: ${navne.join(', ')}`)
    await cctx.close()

    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), a = await actx.newPage(); a.setDefaultTimeout(240000)
    a.on('pageerror', e => errors.push(`atlet: ${e.message}`))
    await login(a, ATHLETE_USER)
    await a.getByRole('button', { name: 'Kost', exact: true }).first().click()
    const kost = a.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible' }); await a.waitForTimeout(2500)
    // 4383: Kost i dag viser dagens tal og næste måltid; måltiderne står som kort i ugeoverblikket.
    await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
    const tekst = await kost.innerText()
    // 4301/4372: næste måltid står som ét linjekort (Næste-knappen viser det); mellemmåltider hedder alle Mellemmåltid.
    const kortLoc = a.locator('section[data-uge-overblik] [data-maaltid-kort]')
    const kortIds = await kortLoc.evaluateAll(el => el.map(e => e.getAttribute('data-maaltid-kort')))
    const etiketter = await kortLoc.evaluateAll(el => el.map(e => e.getAttribute('aria-label').split(':')[0]))
    console.log(JSON.stringify({ atletKort: etiketter }))
    krav(new RegExp(`af ${kcal.toLocaleString('da-DK')} kcal`).test(tekst), `atlet: dagens mål fra planen skal vises: ${tekst.slice(0, 300)}`)
    krav(new Set(kortIds).size === 6 && etiketter.every(n => MAALTID.test(n)), `atlet: skal se 6 måltider, så ${kortIds.length}: ${etiketter.join(', ')}`)
    krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'atlet: vandret scroll')
    if (process.env.BILLED_MAPPE) await a.screenshot({ path: `${OUT}/atlet-6-maaltider-390.png`, fullPage: false })
    await actx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log('RESULTAT: FAIL') } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
