// 4419 kontrol: Ugen med uge-linje og Indkøb med overskrift ved 390 px mod mocken.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed } from './indkoeb-scroll-4293.seed.mjs'
const SKAERM = process.env.E2E_SKAERM || OUT_DIR
mkdirSync(SKAERM, { recursive: true })
const s = seed('2026-12-14')
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  const tid = '2026-12-14T11:00:00Z'
  mock.setClock(tid); await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const knap = page.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ })
  await knap.waitFor({ timeout: 20000 }); await page.waitForTimeout(1000)
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 15000 }).catch(() => noter('ingen Ugen-sektion'))
  const ugeLinje = await ugen.locator('[data-sendt-uge]').innerText().catch(() => '(ingen uge-linje)')
  noter('Ugen: ' + ugeLinje)
  await ugen.scrollIntoViewIfNeeded().catch(() => {})
  await page.screenshot({ path: join(SKAERM, 'ugen-390.png') })
  await knap.click()
  const sektion = page.locator('section[aria-label="Indkøb fra kostplanen"]')
  await sektion.getByRole('checkbox', { name: /^Købt:/ }).first().waitFor({ timeout: 15000 })
  noter('Indkøb h2: ' + await sektion.locator('h2').innerText())
  await sektion.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
  await page.screenshot({ path: join(SKAERM, 'indkoeb-390.png') })
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  noter('scrollWidth ' + bredde); if (bredde > 390) ok = false
  noter('browserfejl: ' + (fejl.join(' | ') || 'ingen'))
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + String(e?.message ?? e).split('\n')[0]) } finally {
  noter(ok ? 'PASS' : 'FAIL')
  writeFileSync(join(SKAERM, 'kontrol-log.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
