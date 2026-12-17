// ORDRE 4350 (KONTROL 4341: banan 210 af 260 g i et mellemmåltid med lille hovedret): coachen sætter 2.200 kcal, egen
// skyr, havregryn og banan i frokosten, 5 måltider, Generér. Ingen frugt fylder over 60 % af et måltid med hovedret, og
// et genereret mellemmåltid ses ved 390 px. Mock, kun syntetisk "Atlet W". Bygget på kost-portioner-4341.spec.mjs.
// Kør: E2E_VITE_PORT=5350 E2E_MOCK_PORT=8350 VITE_SUPABASE_URL=http://127.0.0.1:8350 BILLED_MAPPE=<mappe> node e2e/kost-frugt-4350.spec.mjs
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { frugtAndel } from '../src/entropi2/kostplan/maaltidsRegler.mjs'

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
    await c.locator('input[name="maintenanceKcal"]').fill('2200')
    // Coachens skyr, havregryn og banan i frokosten; resten foreslår Generér, 5 måltider (to mellemmåltider).
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    const frokost = [['Skyr naturel', '150', '300'], ['Havregryn', '40', '100'], ['Banan', '80', '250']]
    for (const [k, [vare, min, max]] of frokost.entries()) {
      if (k) await c.getByRole('button', { name: 'Tilføj fødevare' }).nth(1).click()
      await c.locator(`select[name="template-food-1-${k}"]`).selectOption({ label: vare })
      await c.locator(`input[name="template-minGrams-1-${k}"]`).fill(min); await c.locator(`input[name="template-maxGrams-1-${k}"]`).fill(max)
    }
    await c.locator('select[name="maaltidstal"]').selectOption('5')
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    await c.getByText('Dagsplan til gennemgang').first().waitFor(); await c.waitForTimeout(1000)
    krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'coach: vandret scroll ved planen')
    const raekker = await c.locator('label').evaluateAll(els => els.map(l => {
      const m = /^Gram af (.+) i (.+)$/.exec(l.textContent.trim()), input = l.control ?? l.querySelector('input')
      return m && input ? { vare: m[1], maaltid: m[2], gram: Number(input.value) } : null
    }).filter(Boolean))
    console.log(JSON.stringify(raekker))
    // 4350: frugt fylder højst 60 % af et måltid med hovedret (samme regel som generatoren, maaltidsRegler.mjs).
    const maaltider = [...new Set(raekker.map(r => r.maaltid))]
    for (const navn of maaltider) {
      const brud = frugtAndel(raekker.filter(r => r.maaltid === navn).map(r => ({ name: r.vare, grams: r.gram })))
      krav(!brud, `${navn}: frugt over 60 %: ${JSON.stringify(raekker.filter(r => r.maaltid === navn))}`)
    }
    const mellem = maaltider.find(n => /^Mellemmåltid/.test(n) && raekker.some(r => r.maaltid === n && /^(?:Banan|Æble)/.test(r.vare)))
      ?? maaltider.find(n => /^Mellemmåltid/.test(n))
    krav(mellem, 'coach: intet mellemmåltid i planen')
    if (process.env.BILLED_MAPPE) {
      mkdirSync(OUT, { recursive: true })
      const foerste = raekker.find(r => r.maaltid === mellem)
      await c.getByText(`Gram af ${foerste.vare} i ${mellem}`, { exact: true }).scrollIntoViewIfNeeded(); await c.evaluate(() => window.scrollBy(0, 150))
      await c.screenshot({ path: `${OUT}/genereret-mellemmaaltid-390.png` })
    }
    await cctx.close()
  } finally { await mock.close?.() }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log('RESULTAT: FAIL') } finally { await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
