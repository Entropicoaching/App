// Ordre 3727 (Marc 6. dec.: "kost og appens funktionalitet er helt sikkert prioritet"): indkøbslistens afkrydsninger overlever genindlæsning, og en tredje vare tæller ikke dobbelt. 390 px, lys og mørk.
// Kør: E2E_VITE_PORT=5373 E2E_MOCK_PORT=8973 VITE_SUPABASE_URL=http://127.0.0.1:8973 UD_MAPPE=<mappe> node e2e/kost-indkoeb-genindlaes-3727.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3727')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
// Mandag og tirsdag i samme uge, midt på dagen dansk tid.
const MANDAG = new Date('2026-12-07T10:00:00Z')

const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const treVarer = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food('syn:morgen', 'Syntetisk morgenret') }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
const s = ugeSeed(MANDAG)
s.tables.kostplan_v1_versions.forEach(v => Object.assign(v, structuredClone(treVarer())))
s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
s.tables.kostplan_v1_plans.forEach((p, i) => { p.valid_from = plus(s.today, i) })
s.tables.kostplan_v1_versions.forEach((v, i) => { v.effective_from = plus(s.today, i) })
const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)

async function aabnListe(ctx, nu, log) {
  const page = await ctx.newPage()
  page.on('pageerror', err => errors.push(err.message))
  await page.clock.install({ time: nu })
  await page.goto(APP_URL, { timeout: 180000 })
  if (log) {
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 90000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 90000 })
  await kost.getByRole('button', { name: /: spist som planlagt$/ }).first().waitFor({ timeout: 60000 })
  // Visningen husker, at detaljerne var åbne; åbn kun hvis de er lukkede.
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.click({ timeout: 90000 })
  const indkoeb = page.getByRole('region', { name: 'Indkøb fra kostplanen' })
  await indkoeb.waitFor({ state: 'visible', timeout: 90000 })
  const hele = indkoeb.getByRole('button', { name: 'Hele ugen', exact: true })
  if (await hele.count()) await hele.click({ timeout: 90000 })
  const liste = indkoeb.getByRole('list', { name: 'Samlet bruttobehov' })
  await liste.waitFor({ state: 'visible', timeout: 90000 })
  await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).waitFor({ timeout: 90000 })
  return { page, indkoeb, liste }
}
const mangler = async indkoeb => (await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).innerText()).trim()
async function aabnIgen(page) {
  await page.reload({ timeout: 180000 })
  const kost = await page.getByRole('button', { name: 'Kost', exact: true }).first()
  await kost.click({ timeout: 90000 })
  const region = page.getByRole('region', { name: 'Kost i dag' })
  await region.waitFor({ state: 'visible', timeout: 90000 })
  await region.getByRole('button', { name: /: spist som planlagt$/ }).first().waitFor({ timeout: 60000 })
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.click({ timeout: 90000 })
  const indkoeb = page.getByRole('region', { name: 'Indkøb fra kostplanen' })
  await indkoeb.waitFor({ state: 'visible', timeout: 90000 })
  const hele = indkoeb.getByRole('button', { name: 'Hele ugen', exact: true })
  if (await hele.count()) await hele.click({ timeout: 90000 })
  const liste = indkoeb.getByRole('list', { name: 'Samlet bruttobehov' })
  await liste.waitFor({ state: 'visible', timeout: 90000 })
  await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).waitFor({ timeout: 90000 })
  return { indkoeb, liste }
}
try {
  for (const [i, skema] of ['light', 'dark'].entries()) {
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: skema })
    const { page, indkoeb, liste } = await aabnListe(ctx, MANDAG, true)
    const varer = liste.locator('[aria-checked]')
    const antal = await varer.count(); krav(antal >= 3, 'listen skal have mindst tre varer: ' + antal)
    const foer = await mangler(indkoeb)
    await varer.nth(0).click(); await varer.nth(1).click()
    krav(await liste.locator('[aria-checked="true"]').count() === 2, `${skema}: to varer skal være krydset før genindlæsning`)
    const to = await mangler(indkoeb)
    krav(to !== foer, `${skema}: tælleren skal ændre sig: ${foer} mod ${to}`)
    // Genindlæs: samme enhed, samme dag.
    const a = await aabnIgen(page)
    krav(await a.liste.locator('[aria-checked="true"]').count() === 2, `${skema}: de to varer skal stadig være krydset efter genindlæsning`)
    krav(await mangler(a.indkoeb) === to, `${skema}: tælleren skal holde efter genindlæsning`)
    // Tredje vare: præcis én mere, ikke dobbelt.
    await a.liste.locator('[aria-checked="false"]').first().click()
    krav(await a.liste.locator('[aria-checked="true"]').count() === 3, `${skema}: tredje vare skal give præcis tre krydsede`)
    const tre = await mangler(a.indkoeb)
    krav(tre !== to, `${skema}: tredje vare skal ændre tælleren`)
    const b = await aabnIgen(page)
    krav(await b.liste.locator('[aria-checked="true"]').count() === 3, `${skema}: tre krydsede efter anden genindlæsning`)
    krav(await mangler(b.indkoeb) === tre, `${skema}: tælleren skal være uændret efter anden genindlæsning`)
    krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${skema}: vandret scroll på 390 px`)
    if (i === 0 || i === 1) { await b.indkoeb.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(UD, `3727-indkoeb-genindlaest-${skema}.png`) }) }
    console.log(JSON.stringify({ skema, foer, to, tre }))
    await ctx.close()
  }
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await mock.close?.(); await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
