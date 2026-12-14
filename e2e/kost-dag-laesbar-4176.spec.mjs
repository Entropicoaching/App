// 4176: Kost i dag og ugeoversigten ved 390 x 844 mod mocken, syntetisk atlet (samme seed som 4173).
// Kør: E2E_VITE_PORT=5476 E2E_MOCK_PORT=8476 VITE_SUPABASE_URL=http://127.0.0.1:8476 node e2e/kost-dag-laesbar-4176.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-se-opskrift-3947.seed.mjs'

const MOBILE = { width: 390, height: 844 }
const SKAERM = join(ROOT, 'plan', '4176')
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }

const s = seed()
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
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
  const tal = kost.locator('[data-kost-i-dag-tal]')
  await tal.waitFor({ timeout: 20000 })
  // Log morgenmad, så hovedlinjen har tal som i 4173 ("58 af 73 g protein").
  await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).click({ timeout: 10000 })
  await page.waitForTimeout(1500)
  noter('hovedlinje: ' + await tal.innerText())
  const bidder = await tal.locator('[data-tal-bid]').evaluateAll(ns => ns.map(n => [n.textContent, n.getClientRects().length]))
  noter('bidder [tekst, linjer]: ' + JSON.stringify(bidder))
  if (!bidder.length || bidder.some(([, linjer]) => linjer !== 1)) { ok = false; noter('FEJL: en bid er brudt over to linjer') }
  noter('hovedlinjens linjer: ' + await tal.evaluate(n => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight || '20'))))
  await kost.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -64) })
  await page.screenshot({ path: join(SKAERM, '1-kost-i-dag-390.png') })
  await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).click({ timeout: 15000 })
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 20000 })
  const faner = await ugen.getByRole('tab').allInnerTexts()
  noter('faner i Ugen: ' + JSON.stringify(faner))
  if (faner.includes('Aftensmad')) { ok = false; noter('FEJL: Aftensmad-fane uden aftensmad i planen') }
  noter('== UGEN ==\n' + await ugen.innerText())
  await ugen.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -64) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, '2-ugen-390.png') })
  noter('scrollWidth: ' + await page.evaluate(() => document.documentElement.scrollWidth))
  noter('tankestreg-tekst på siden: ' + await page.evaluate(() => document.body.innerText.includes('Ukendt –')))
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, 'gennemgang.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
process.exit(ok ? 0 : 1)
