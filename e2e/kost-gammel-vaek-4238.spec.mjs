// 4238 (Marc 15. dec.: "kode det gamle væk så det hele styres fra et sted"). Atletens Kost ved 390 x 844 mod mocken
// (syntetisk testuge fra 4229, mandag). Kræver: den gamle dagsliste "Dagens kostplan" findes ikke i siden; Ugens måltid for i dag
// har Ret gram og Spist; rettede gram gemmes og Ugen viser ✓ Spist; Kost i dag er uændret.
// Kør: E2E_VITE_PORT=5438 E2E_MOCK_PORT=8438 VITE_SUPABASE_URL=http://127.0.0.1:8438 node e2e/kost-gammel-vaek-4238.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4238')
const H = 844
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = MANDAG + 'T07:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 20000 })
  await page.waitForTimeout(2500)
  await page.evaluate(() => window.scrollTo(0, 0))
  const hoejde = await page.evaluate(() => document.documentElement.scrollHeight)
  noter(`${FASE}: sidehøjde ${hoejde} px (${(hoejde / H).toFixed(2)} skærmhøjder)`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-hel-390.png`), fullPage: true })

  // Den gamle dagsliste er væk fra siden, også bag laget.
  tjek(await page.locator('section[aria-label="Dagens kostplan"]').count() === 0, 'ingen "Dagens kostplan" i siden (heller ikke skjult)')
  tjek(await page.locator('details[aria-label="Dagens plan"]').count() === 0, 'ingen "Vis dagens plan"-fold')
  // 4368: siden 4241 står dagens måltider kun i Ugen; Kost i dag har Næste-knappen og Alt som planlagt bag Log-laget.
  tjek(await kost.getByRole('button', { name: /: spist som planlagt$/ }).count() === 0, 'Kost i dag gentager ikke måltidernes egne knapper (4241)')
  tjek(await kost.locator('[data-kost-naeste]').count() === 1, 'Kost i dag har Næste-knappen til Ugens måltid')

  // Ugens måltid for i dag: Ret gram og Spist.
  const kort = ugen.locator('[data-maaltid-kort]').first()
  const mealId = await kort.getAttribute('data-maaltid-kort')
  await kort.click()
  const dybde = ugen.locator(`[data-maaltid-dybde="${mealId}"]`)
  await dybde.waitFor({ timeout: 10000 })
  const handling = dybde.locator('[data-maaltid-handling]')
  tjek(await handling.count() === 1, 'Ugens måltid i dag har registrering (Spist og Ret gram)')
  const summary = handling.locator('summary', { hasText: /^Ret gram: / })
  tjek(await summary.count() === 1, 'Ret gram findes i Ugens måltid')
  await summary.click()
  const felt = handling.locator('input[inputmode="decimal"]').first()
  await felt.waitFor({ timeout: 5000 })
  const foer = await felt.inputValue()
  const nyt = String(Math.max(1, Math.round(Number(String(foer).replace(',', '.')) * 0.8)))
  await felt.fill(nyt)
  const spist = handling.getByRole('button', { name: /: Spist med rettede gram$/ })
  tjek(await spist.count() === 1, `knappen skifter til Spist med rettede gram (${foer} til ${nyt} g)`)
  await handling.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -120) })
  await page.screenshot({ path: join(SKAERM, `${FASE}-ugens-maaltid-ret-gram-390.png`) })
  await spist.click()
  await handling.getByRole('status').filter({ hasText: /^Spist$/ }).waitFor({ timeout: 15000 })
  tjek(true, 'måltidet står som Spist i Ugens måltid')
  await dybde.locator('[data-tilbage]').click()
  await ugen.locator(`[data-maaltid-kort="${mealId}"] [data-spist]`).waitFor({ timeout: 10000 })
  tjek(true, 'Ugen viser ✓ Spist på kortet')
  // 4368: Kost i dag logger stadig resten af dagen som planlagt, bag ét tryk (4241).
  await kost.getByRole('button', { name: 'Log mad eller vægt i dag', exact: true }).click()
  tjek(await kost.getByRole('button', { name: /^Alt som planlagt \(\d+\)$/ }).isVisible(), 'Kost i dag har Alt som planlagt i Log-laget')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-efter-spist-hel-390.png`), fullPage: true })
  noter('scrollWidth: ' + await page.evaluate(() => document.documentElement.scrollWidth))
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
process.exit(ok ? 0 : 1)
