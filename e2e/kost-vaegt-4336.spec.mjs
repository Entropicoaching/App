// 4336 (Marc 15. dec. ca. 21:10: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge ... det skal være iniativt").
// 4331 fandt: med åben log stod dagens vægt både i toppen ("82,4 kg i dag") og i logblokken ("Vægt: 82,4 kg (i dag)"). Vægten står nu ét sted: toppen.
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, opdigtet atlet): ét måltid logget, vejet i dag.
// Al synlig tekst fra sidens top til første måltidskort i Ugen tælles med åben log lige efter Gem vægt, med åben log efter genindlæsning og med lukket log.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5436 E2E_MOCK_PORT=8436 VITE_SUPABASE_URL=http://127.0.0.1:8436 node e2e/kost-vaegt-4336.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4336')
const H = 844, VAEGT = '82,4'
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }
const tal = tekst => (String(tekst).match(/\d[\d.,]*/g) ?? []).map(n => n.replace(/[.,]$/, ''))
const gange = (tekst, n) => tal(tekst).filter(t => t === n).length

// Synlig tekst i dokumentets rækkefølge fra toppen til (ikke med) første måltidskort i Ugen.
const tekstOverFoersteMaaltid = page => page.evaluate(() => {
  const foerste = document.querySelector('section[data-uge-overblik] [data-maaltid-kort]')
  if (!foerste) return null
  const dele = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (foerste.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) break
    if (foerste.contains(n)) break
    const el = n.parentElement
    if (!el || !n.textContent.trim() || el.closest('script,style,[aria-hidden="true"]')) continue
    if (!el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) continue
    dele.push(n.textContent.trim())
  }
  return dele.join(' ').replace(/\s+/g, ' ')
})

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = MANDAG + 'T11:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  const ugen = page.locator('section[data-uge-overblik]')
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  noter(`== ${FASE.toUpperCase()} ==`)

  // 1. Halv dag: ét planmåltid spist, som atleten gør det.
  const naeste = kost.locator('[data-kost-naeste]')
  const id = await naeste.getAttribute('data-kost-naeste')
  noter(`logger: ${(await naeste.textContent()).trim()}`)
  await naeste.click()
  await ugen.locator(`[data-maaltid-dybde="${id}"]`).waitFor({ timeout: 10000 })
  await ugen.locator(`[data-maaltid-handling="${id}"]`).getByRole('button', { name: /Spist som planlagt$/ }).click()
  await page.waitForTimeout(1500)
  if (await ugen.locator('[data-tilbage]').count()) await ugen.locator('[data-tilbage]').click()
  await page.waitForTimeout(1000)

  // 2. Dagens vægt.
  await kost.getByRole('button', { name: 'Vej dig', exact: true }).click()
  const felt = kost.getByLabel('Vægt i kg')
  await felt.waitFor({ timeout: 10000 })
  await felt.fill(VAEGT)
  await kost.getByRole('button', { name: 'Gem vægt' }).click()
  await kost.getByText(/Vægt gemt|Vægt: 82,4 kg/).first().waitFor({ timeout: 10000 })
  await kost.locator('[data-kost-vaegt-top]').waitFor({ timeout: 10000 })
  await page.waitForTimeout(1500)

  // 3. Dagens vægt tælles i al synlig tekst over første måltid i tre tilstande.
  const vaegtTop = async () => (await kost.locator('[data-kost-vaegt-top]').textContent().catch(() => '')).trim()
  const logTilstand = () => kost.locator('[data-kost-log]').getAttribute('data-kost-log')
  const tael = async (navn, billede) => {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(800)
    const over = await tekstOverFoersteMaaltid(page)
    noter(`${navn}: log ${await logTilstand()}, top "${await vaegtTop()}"`)
    noter(`${navn} over første måltid: "${over}"`)
    tjek(over != null, `${navn}: første måltidskort i Ugen findes`)
    tjek(await vaegtTop() === `${VAEGT} kg i dag`, `${navn}: toppen siger "${VAEGT} kg i dag"`)
    if (over != null) {
      tjek(gange(over, VAEGT) === 1, `${navn}: vægten ${VAEGT} står én gang (${gange(over, VAEGT)})`)
      tjek(!/Vægt: /.test(over), `${navn}: ingen "Vægt: ..." i logblokken`)
    }
    tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, `${navn}: ingen vandret rulning`)
    if (billede) await page.screenshot({ path: join(SKAERM, `${FASE}-kost-vaegt-aaben-390.png`) })
  }
  tjek(await logTilstand() === 'aaben', 'loggen er åben efter Gem vægt')
  await tael('åben log efter Gem vægt', true)
  tjek(await kost.getByLabel('Vægt i kg').isVisible(), 'vægtfeltet står i den åbne log')
  await kost.locator('[data-kost-log-knap]').click()
  await page.waitForTimeout(800)
  tjek(await logTilstand() === 'lukket', 'loggen er lukket')
  await tael('lukket log')
  await page.reload()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await kost.locator('[data-kost-vaegt-top]').waitFor({ timeout: 10000 })
  await page.waitForTimeout(1500)
  await kost.locator('[data-kost-log-knap]').click()
  await page.waitForTimeout(800)
  tjek(await logTilstand() === 'aaben', 'loggen er åben efter genindlæsning')
  await tael('åben log efter genindlæsning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
