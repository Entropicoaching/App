// 4206: et åbent måltid med rigtig opskrift ved 390 x 844 mod mocken, syntetisk atlet. Måltidet er sat med coachens
// opskriftsvalg (ingen opskrift_id), så opskriften findes via måltidets fødevarer.
// Kør: E2E_VITE_PORT=5406 E2E_MOCK_PORT=8406 VITE_SUPABASE_URL=http://127.0.0.1:8406 node e2e/kost-opskrifter-4206.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-opskrifter-4206.seed.mjs'

const MOBILE = { width: 390, height: 844 }
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4206')
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }

const s = seed()
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } }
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
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 20000 })
  const kort = ugen.locator('[data-maaltid-kort]')
  await kort.first().waitFor({ timeout: 20000 })
  noter('kort i dag: ' + JSON.stringify(await kort.allInnerTexts()))
  tjek((await kort.allInnerTexts()).some(t => t.includes('Tofu med ris og ærter')), 'aftensmaden står med rettens navn fra opskriften')
  await ugen.locator('[data-maaltid-kort]', { hasText: 'Tofu med ris og ærter' }).first().click()
  const dybde = ugen.locator('[data-maaltid-dybde]')
  await dybde.waitFor({ timeout: 5000 })
  const plads = dybde.locator('[data-opskrift-plads="tofu-ris"]')
  tjek(await plads.count() === 1, 'Opskrift-pladsen viser tofu-ris')
  tjek(await plads.locator('li').count() >= 4, 'fremgangsmåden har mindst 4 trin')
  tjek((await plads.innerText()).includes('20 min'), 'tiden står ved opskriften')
  noter('== MÅLTIDET ==\n' + await dybde.innerText())
  await plads.evaluate(n => { n.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, 'maaltid-med-opskrift-390.png') })
  await dybde.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, 'maaltid-top-390.png') })
  // Mellemmåltidet (en løs vare) får ingen opskrift.
  await dybde.locator('[data-tilbage]').click()
  await ugen.locator('[data-maaltid-kort]', { hasText: 'Æble' }).first().click()
  await dybde.waitFor({ timeout: 5000 })
  tjek(await dybde.locator('[data-opskrift-plads]').count() === 0, 'løs vare uden opskrift')
  noter('scrollWidth: ' + await page.evaluate(() => document.documentElement.scrollWidth))
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, 'gennemgang.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
process.exit(ok ? 0 : 1)
