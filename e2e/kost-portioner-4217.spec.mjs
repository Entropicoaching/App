// 4217: realistiske portioner ved 390 x 844 mod mocken, syntetisk atlet. Ugen uden boksen "Ugen pr. måltid", og et
// morgenmåltid (coachens køleskabshavre i normale portioner) med antal portioner i opskriften.
// Kør: E2E_VITE_PORT=5417 E2E_MOCK_PORT=8417 VITE_SUPABASE_URL=http://127.0.0.1:8417 node e2e/kost-portioner-4217.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed, GRAM } from './kost-opskrifter-4206.seed.mjs'

// Seedet fra 4206 med morgenmaden byttet til køleskabshavre i normale portioner (havregryn 80 g, mælk 2,5 gange).
GRAM.morgen = [['Havregryn', 80], ['Mælk minimælk', 200], ['Skyr naturel', 200], ['Banan', 130]]
const MOBILE = { width: 390, height: 844 }
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4217')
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
  tjek(await ugen.locator('[data-uge-tabel]').count() === 0, 'ingen boks "Ugen pr. måltid"')
  tjek(!(await ugen.innerText()).includes('Ugen pr. måltid'), 'teksten "Ugen pr. måltid" står ikke i Ugen')
  noter('== UGEN ==\n' + await ugen.innerText())
  await ugen.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, 'ugen-390.png') })
  // 4368: siden 4301 står næste måltid som én linje uden ret i Ugen; retten står i kortets aria-label.
  const havreKort = ugen.locator('[data-maaltid-kort][aria-label*="Køleskabshavre"]')
  tjek(await havreKort.count() === 1, 'morgenmaden med køleskabshavre står i Ugen i dag')
  await havreKort.first().click()
  const dybde = ugen.locator('[data-maaltid-dybde]')
  await dybde.waitFor({ timeout: 5000 })
  const plads = dybde.locator('[data-opskrift-plads="koeleskabshavre"]')
  tjek(await plads.count() === 1, 'Opskrift-pladsen viser køleskabshavre')
  tjek((await plads.innerText()).includes('1 portion'), 'antal portioner står ved opskriften')
  const ingredienser = await dybde.locator('[data-ingredienser]').innerText()
  tjek(/Havregryn\s+80 g/.test(ingredienser) && /Mælk minimælk\s+200 g/.test(ingredienser), 'havregryn 80 g og mælk 200 g')
  noter('== MÅLTIDET ==\n' + await dybde.innerText())
  await dybde.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, 'maaltid-top-390.png') })
  await plads.evaluate(n => { n.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SKAERM, 'maaltid-med-opskrift-390.png') })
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
