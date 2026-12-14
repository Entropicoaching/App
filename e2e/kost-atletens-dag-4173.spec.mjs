// 4173: atletens mandag ende til ende ved 390 x 844 mod mocken, syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5473 E2E_MOCK_PORT=8473 VITE_SUPABASE_URL=http://127.0.0.1:8473 node e2e/kost-atletens-dag-4173.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-se-opskrift-3947.seed.mjs'

const MOBILE = { width: 390, height: 844 }
const SKAERM = join(ROOT, 'plan', '4173')
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }

const s = seed()
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
try {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  noter('== KOST I DAG ==\n' + await kost.innerText())
  await page.screenshot({ path: join(SKAERM, '1-kost-i-dag.png') })
  for (const navn of ['Morgenmad', 'Frokost']) {
    await kost.getByRole('button', { name: `${navn}: spist som planlagt` }).click({ timeout: 10000 })
    await page.waitForTimeout(1500)
    noter(`== efter ${navn} ==\n` + await kost.innerText())
  }
  noter('meal_logs i mock: ' + JSON.stringify((mock.tables?.meal_logs ?? []).map(r => [r.meal, r.kcal, r.protein])))
  const ret = kost.getByRole('button', { name: 'Ret mængde: Frokost' }).first()
  await ret.click({ timeout: 10000 })
  const felt = kost.getByRole('textbox', { name: /Ny mængde/ }).first()
  noter('ret-felt start: ' + await felt.inputValue())
  await felt.fill('200')
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, '2-efter-log-og-ret.png') })
  noter('== ret-gruppe ==\n' + await kost.getByRole('group', { name: /Ret mængde/ }).innerText())
  await kost.getByRole('button', { name: 'Gem Frokost' }).click()
  await page.waitForTimeout(1500)
  noter('== efter ret ==\n' + await kost.innerText())
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  noter('scrollWidth kost: ' + bredde)
  // Hele kostsiden under kortet (detaljer, vitaminer)
  noter('== HELE SIDEN ==\n' + await page.locator('main, body').first().innerText())
  await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).click({ timeout: 15000 })
  await page.waitForTimeout(2500)
  noter('== UGE OG INDKØB ==\n' + await page.locator('main, body').first().innerText())
  await page.screenshot({ path: join(SKAERM, '3-uge-og-indkoeb.png'), fullPage: true })
  const plan = page.locator('details[aria-label="Dagens plan"]')
  if (!(await plan.evaluate(n => n.open))) await plan.locator('> summary').click()
  await page.locator('section[aria-label="Frokost"]:visible').first().waitFor({ timeout: 15000 })
  const fdKnap = page.locator('summary[aria-label="Frokost: Fødevaredata for dette måltid"]:visible').first()
  await fdKnap.click()
  noter('== FØDEVAREDATA FROKOST ==\n' + await fdKnap.locator('..').innerText())
  noter('scrollWidth uge: ' + await page.evaluate(() => document.documentElement.scrollWidth))
  noter('browserfejl: ' + JSON.stringify(fejl))
  await ctx.close()
} finally {
  writeFileSync(join(SKAERM, 'gennemgang.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
