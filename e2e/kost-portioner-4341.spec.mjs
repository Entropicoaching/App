// ORDRE 4341 (Marc 15. dec.: "250g skyr go 200g havgryn hvilket er meget svært at få end uden noget"): coachen vælger
// 3 måltider ved 3.600 kcal og selv skyr og havregryn til morgenmad, Generér. Morgenmaden får tilbehør i stedet for
// store portioner, og ingen vare bryder 4341's grænser. 390 px, mock, kun syntetisk "Atlet W". Bygget på 4298.
// Kør: E2E_VITE_PORT=5341 E2E_MOCK_PORT=8341 VITE_SUPABASE_URL=http://127.0.0.1:8341 BILLED_MAPPE=<mappe> node e2e/kost-portioner-4341.spec.mjs
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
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
    // Frokost og aftensmad står tomme (Generér foreslår); morgenmaden er coachens skyr og havregryn i normale spænd.
    for (let mi = 1; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    await c.locator('select[name="template-food-0-0"]').selectOption({ label: 'Skyr naturel' })
    await c.locator('input[name="template-minGrams-0-0"]').fill('150'); await c.locator('input[name="template-maxGrams-0-0"]').fill('300')
    await c.getByRole('button', { name: 'Tilføj fødevare' }).first().click()
    await c.locator('select[name="template-food-0-1"]').selectOption({ label: 'Havregryn' })
    await c.locator('input[name="template-minGrams-0-1"]').fill('50'); await c.locator('input[name="template-maxGrams-0-1"]').fill('100')
    await c.locator('select[name="maaltidstal"]').selectOption('3')
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    const plan = c.getByText('Dagsplan til gennemgang').first()
    await plan.waitFor(); await c.waitForTimeout(1000)
    krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'coach: vandret scroll ved planen')
    // Gram-felterne i planen hedder "Gram af <vare> i <måltid>"; morgenmaden har coachens skyr og havregryn plus tilbehør.
    const raekker = await c.locator('label').evaluateAll(els => els.map(l => {
      const m = /^Gram af (.+) i (.+)$/.exec(l.textContent.trim()), input = l.control ?? l.querySelector('input')
      return m && input ? { vare: m[1], maaltid: m[2], gram: Number(input.value) } : null
    }).filter(Boolean))
    console.log(JSON.stringify(raekker))
    const morgen = raekker.filter(r => r.maaltid === 'Morgenmad')
    krav(morgen.some(r => r.vare === 'Skyr naturel') && morgen.some(r => r.vare === 'Havregryn') && morgen.length > 2, `coach: morgenmaden skal have tilbehør: ${JSON.stringify(morgen)}`)
    for (const r of raekker) {
      if (r.vare === 'Havregryn') krav(r.gram >= 40 && r.gram <= 120, `havregryn ${r.gram} g`)
      if (/^(?:Skyr|Græsk yoghurt|Yoghurt)/.test(r.vare)) krav(r.gram >= 150 && r.gram <= 500, `${r.vare} ${r.gram} g`)
      if (/mælk$/i.test(r.vare)) krav(r.gram <= 400, `${r.vare} ${r.gram} g`)
    }
    if (process.env.BILLED_MAPPE) {
      mkdirSync(OUT, { recursive: true })
      await c.getByText('Dagsplan til gennemgang').first().scrollIntoViewIfNeeded(); await c.screenshot({ path: `${OUT}/genereret-dag-390.png` })
      const tredje = morgen[2]; await c.getByText(`Gram af ${tredje.vare} i Morgenmad`, { exact: true }).scrollIntoViewIfNeeded(); await c.evaluate(() => window.scrollBy(0, 250))
      await c.screenshot({ path: `${OUT}/genereret-morgenmad-390.png` })
    }
    await cctx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log('RESULTAT: FAIL') } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
