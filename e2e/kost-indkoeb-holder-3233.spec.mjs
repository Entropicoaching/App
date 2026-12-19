// Ordre 3233 (Marc 6. dec.: "kost og appens funktionalitet er helt sikkert prioritet"): indkøbslistens afkrydsninger holder over et døgnskifte i samme uge. 390 px, to dage (mandag og tirsdag).
// Kør: E2E_VITE_PORT=5373 E2E_MOCK_PORT=8973 VITE_SUPABASE_URL=http://127.0.0.1:8973 UD_MAPPE=<mappe> node e2e/kost-indkoeb-holder-3233.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3233')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
// Mandag og tirsdag i samme uge, midt på dagen dansk tid.
const MANDAG = new Date('2026-12-07T10:00:00Z'), TIRSDAG = new Date('2026-12-08T10:00:00Z')

const s = ugeSeed(MANDAG)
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
  await page.goto(APP_URL)
  if (log) {
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await kost.getByRole('button', { name: /: spist som planlagt$/ }).first().waitFor({ timeout: 15000 })
  // Visningen husker, at detaljerne var åbne; åbn kun hvis de er lukkede.
  const aabn = page.getByRole('button', { name: 'Uge og indkøb' })
  if (await aabn.count()) await aabn.click({ timeout: 20000 })
  const indkoeb = page.getByRole('region', { name: 'Indkøb fra kostplanen' })
  await indkoeb.waitFor({ state: 'visible', timeout: 20000 })
  const hele = indkoeb.getByRole('button', { name: 'Hele ugen', exact: true })
  if (await hele.count()) await hele.click({ timeout: 20000 })
  const liste = indkoeb.getByRole('list', { name: 'Samlet bruttobehov' })
  await liste.waitFor({ state: 'visible', timeout: 20000 })
  await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).waitFor({ timeout: 20000 })
  return { page, indkoeb, liste }
}
const mangler = async indkoeb => (await indkoeb.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).innerText()).trim()
try {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
  const mandag = await aabnListe(ctx, MANDAG, true)
  const foer = await mangler(mandag.indkoeb)
  await mandag.liste.locator('[aria-checked]').first().click()
  const efterMandag = await mangler(mandag.indkoeb)
  krav(efterMandag !== foer, `afkrydsningen skal ændre tælleren: ${foer} mod ${efterMandag}`)
  await mandag.page.close()
  // Tirsdag: samme enhed, nyt døgn, vinduet er gledet en dag.
  const tirsdag = await aabnListe(ctx, TIRSDAG, false)
  const efterTirsdag = await mangler(tirsdag.indkoeb)
  if (efterTirsdag !== efterMandag) console.error(await tirsdag.page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.includes('purchases')).map(([k, v]) => [k, JSON.parse(JSON.parse(v).scope)]))).then(t => t.slice(0, 1500)), await tirsdag.indkoeb.innerText().then(t => t.slice(0, 700)))
  krav(efterTirsdag === efterMandag, `afkrydsningen skal holde over døgnskiftet: ${efterMandag} mod ${efterTirsdag}`)
  krav(await tirsdag.liste.locator('[aria-checked="true"]').count() === 1, 'præcis én vare skal stadig være afkrydset')
  krav(await tirsdag.page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await tirsdag.indkoeb.scrollIntoViewIfNeeded()
  await tirsdag.page.screenshot({ path: join(UD, '3233-indkoeb-holder-tirsdag.png') })
  console.log(JSON.stringify({ mandag: efterMandag, tirsdag: efterTirsdag }))
  await ctx.close()
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
} catch (e) { fejl = e } finally { await mock.close?.(); await browser.close(); await vite.stop() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
