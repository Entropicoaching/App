// 4205: Kost, Ugen på ét blik og ét måltid i dybden ved 390 x 844 mod mocken, syntetisk atlet (samme seed som 3947: måltid 0 og 1 har opskrift).
// Kør: E2E_VITE_PORT=5405 E2E_MOCK_PORT=8405 VITE_SUPABASE_URL=http://127.0.0.1:8405 node e2e/kost-ugen-overblik-4205.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-se-opskrift-3947.seed.mjs'

const MOBILE = { width: 390, height: 844 }
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4205')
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
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  // Afkrydsning virker stadig: første åbne planmåltid spist som planlagt.
  const spisKnap = kost.getByRole('button', { name: /: spist som planlagt$/ }).first()
  const spistNavn = (await spisKnap.getAttribute('aria-label')).replace(/: spist som planlagt$/, '')
  await spisKnap.click({ timeout: 10000 })
  await page.waitForTimeout(1500)
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 20000 })
  const dage = ugen.locator('[data-uge-dag]')
  tjek(await dage.count() === 7, '7 dagknapper')
  tjek(await ugen.locator('[data-uge-dag][aria-current="date"][aria-pressed="true"]').count() === 1, 'i dag fremhævet og valgt')
  const kort = ugen.locator('[data-maaltid-kort]')
  noter('kort i dag: ' + JSON.stringify(await kort.allInnerTexts()))
  tjek(await kort.count() > 0, 'kort for dagens måltider')
  noter('sum: ' + (await ugen.locator('[data-dag-sum]').innerText()).replace(/\n/g, ' '))
  tjek(await ugen.locator('[data-dag-sum="spist"] [role="meter"]').count() === 2, 'to bjælker med spist i dag')
  tjek(await ugen.locator('[data-spist]').count() >= 1, `${spistNavn} står som spist i Ugen`)
  await ugen.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, '1-ugen-390.png') })
  // Dyk ned i et måltid med opskrift.
  const medOpskrift = kort.first()
  await medOpskrift.click()
  const dybde = ugen.locator('[data-maaltid-dybde]')
  await dybde.waitFor({ timeout: 5000 })
  noter('== MÅLTIDET ==\n' + await dybde.innerText())
  tjek(await dybde.locator('[data-ingredienser] li').count() > 0, 'ingredienser med gram')
  tjek(await dybde.locator('details[data-foedevaredata]:not([open])').count() === 1, 'fødevaredata foldet')
  noter('opskriftsplads: ' + await dybde.locator('[data-opskrift-plads]').count())
  await dybde.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, '2-maaltid-390.png') })
  await dybde.locator('[data-tilbage]').click()
  tjek(await ugen.locator('[data-maaltid-dybde]').count() === 0 && await kort.count() > 0, 'Tilbage viser dagens kort igen')
  noter('scrollWidth: ' + await page.evaluate(() => document.documentElement.scrollWidth))
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  // Indkøb står stadig i Uge og indkøb.
  await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).click({ timeout: 15000 })
  noter('indkøb synligt: ' + await page.getByText(/Indkøb/).first().isVisible())
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, 'gennemgang.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
process.exit(ok ? 0 : 1)
