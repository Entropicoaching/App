import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'
const MANDAG = '2026-12-15'
const s = seed('2026-12-14')
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  const tid = MANDAG + 'T11:00:00Z'; mock.setClock(tid); await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  await page.getByRole('region', { name: 'Kost i dag' }).locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(3000); await page.evaluate(() => window.scrollTo(0, 0))
  const d = await page.evaluate(() => ({ h: document.documentElement.scrollHeight, items: [...document.querySelectorAll('button, summary, a, h1, h2, h3, h4, input, select, section[aria-label], [aria-label]')].filter(e => e.offsetParent !== null).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.y + scrollY), Math.round(r.height), e.tagName, e.getAttribute('aria-label') || '', (e.innerText || e.placeholder || '').replace(/\s+/g, ' ').slice(0, 70)] }) }))
  console.log('HOEJDE', d.h); for (const i of d.items) console.log(i.join(' | '))
  await page.screenshot({ path: process.env.SKUD, fullPage: true })
  await ctx.close()
} finally { await mock.close?.(); await browser.close(); await vite.stop() }
