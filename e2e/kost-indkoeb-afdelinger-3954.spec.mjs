// Ordre 3954: indkøbslisten i afdelinger, tørvægt for kogte varer og kompakte rækker ved 390 px. Bygget på 3854 (opdigtet uge i mocken).
// Kør: E2E_VITE_PORT=5374 E2E_MOCK_PORT=8974 VITE_SUPABASE_URL=http://127.0.0.1:8974 UD_MAPPE=<mappe> node e2e/kost-indkoeb-afdelinger-3954.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3954')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
const MANDAG = new Date('2026-12-07T10:00:00Z')

const s = ugeSeed(MANDAG)
s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
s.tables.kostplan_v1_plans.forEach((p, i) => { p.valid_from = plus(s.today, i) })
s.tables.kostplan_v1_versions.forEach((v, i) => { v.effective_from = plus(s.today, i) })
// Opdigtet uge: kogte varer, frugt, mejeri, kød, brød og frost, så listen får flere afdelinger.
const mad = (id, name) => ({ id: 'syn:' + id, name, preparation: 'unspecified', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const ret = (navn, gram) => ({ grams: gram, food: mad(navn.toLowerCase().replace(/[^a-z]/g, ''), navn) })
const ugeSnapshot = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [ret('Skyr naturel', 250), ret('Banan', 120), ret('Havregryn', 50), ret('Blåbær frost', 80)] },
  { name: 'Frokost', portions: [ret('Rugbrød', 90), ret('Æg helt', 110), ret('Agurk', 100), ret('Hummus', 30)] },
  { name: 'Aftensmad', portions: [ret('Kyllingebryst', 200), ret('Ris kogt', 280), ret('Broccoli', 120), ret('Gulerod', 80), ret('Pasta kogt', 240)] }] })
s.tables.kostplan_v1_versions.forEach(v => Object.assign(v, structuredClone(ugeSnapshot())))
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
try {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
  const page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.clock.install({ time: MANDAG })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.click({ timeout: 20000 })
  const indkoeb = page.getByRole('region', { name: 'Indkøb fra kostplanen' })
  await indkoeb.waitFor({ state: 'visible', timeout: 20000 })
  await indkoeb.getByRole('button', { name: 'Hele ugen', exact: true }).click({ timeout: 20000 })
  const liste = indkoeb.getByRole('list', { name: 'Samlet bruttobehov' })
  await liste.waitFor({ state: 'visible', timeout: 20000 })
  const tekst = await indkoeb.innerText()
  const overskrifter = await liste.locator('h3').allInnerTexts()
  const rader = await liste.locator('ul > li').count()
  const hoejde = await liste.evaluate(el => Math.round(el.getBoundingClientRect().height))
  console.log(JSON.stringify({ overskrifter, rader, hoejde, kogt: /kogt|kogte/i.test(await liste.innerText()) }))
  krav(overskrifter.length >= 2, 'listen skal stå i mindst to afdelinger')
  krav(!/[.][.]/.test(tekst.split('Valgte dage:')[1]?.split('Hent indkøbsgrundlag')[0] ?? ''), 'dobbelt punktum i Valgte dage')
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await liste.scrollIntoViewIfNeeded()
  await indkoeb.screenshot({ path: join(UD, 'indkoeb-afdelinger-390.png') })
  await page.screenshot({ path: join(UD, 'indkoeb-afdelinger-390-fuld.png'), fullPage: true })
  krav(errors.length === 0, 'pageerror: ' + errors.join(' | '))
} catch (e) { fejl = e } finally { await mock.close?.(); await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
