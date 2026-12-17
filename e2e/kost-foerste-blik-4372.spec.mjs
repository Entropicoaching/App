// 4372 (Marc 15. dec. ca. 21:10: "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt").
// En atlet, der kun kigger på første skærm af Kost ved 390 x 844 uden at scrolle, skal kunne svare på tre spørgsmål:
//   1. hvad spiser jeg nu, 2. hvor meget mangler jeg i dag, 3. hvor er indkøbslisten.
// Hvert svar skal stå helt inden for første skærm, ét sted, uden forklaring. Visninger: A start på dagen, B ét måltid spist.
// Mock med den syntetiske testuge fra 4229 (opdigtet atlet).
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5472 E2E_MOCK_PORT=8472 VITE_SUPABASE_URL=http://127.0.0.1:8472 node e2e/kost-foerste-blik-4372.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4372')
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

// Al synlig tekst helt inden for første skærm (0 til 844 px), blok for blok i læserækkefølge.
const foersteSkaerm = page => page.evaluate(h => {
  const ud = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement
    if (!el || !n.textContent.trim() || el.closest('script,style,[aria-hidden="true"]')) continue
    if (!el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) continue
    const r = document.createRange(); r.selectNodeContents(n)
    const b = r.getBoundingClientRect()
    if (b.height === 0 || b.top < 0 || b.bottom > h) continue
    ud.push(n.textContent.trim())
  }
  return ud.join(' | ').replace(/\s+/g, ' ')
}, H)

// Antal steder på første skærm, der svarer på spørgsmålet (synlige elementer, hvis tekst matcher).
const steder = (page, re) => page.evaluate(([kilde, h]) => {
  const re = new RegExp(kilde)
  return [...document.querySelectorAll('button, p, summary, a, h2, h3, span, small, strong')]
    .filter(el => el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }))
    .filter(el => { const b = el.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= h })
    .filter(el => re.test(el.textContent) && ![...el.children].some(c => re.test(c.textContent)))
    .map(el => el.textContent.trim().replace(/\s+/g, ' '))
}, [re.source, H])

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
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  await page.evaluate(() => window.scrollTo(0, 0))
  noter(`== ${FASE.toUpperCase()} ==`)

  const tre = async navn => {
    const tekst = await foersteSkaerm(page)
    noter(`${navn} første skærm: "${tekst}"`)
    // 1. Hvad spiser jeg nu: ét sted med "Næste" og rettens måltid.
    const nu = await steder(page, /Næste/)
    noter(`${navn} næste måltid står: ${JSON.stringify(nu)}`)
    tjek(nu.length === 1, `${navn}: hvad spiser jeg nu står ét sted på første skærm (${nu.length})`)
    // 2. Hvor meget mangler jeg i dag: én linje med dagens kcal-rest, uden at regne selv
    //    ("Mangler N kcal", eller "I dag 0 af N kcal", når intet er spist; hele målet er resten).
    const rest = await steder(page, /Mangler [\d.]+ kcal|I dag 0 af [\d.]+ kcal/)
    noter(`${navn} rest står: ${JSON.stringify(rest)}`)
    tjek(rest.length === 1, `${navn}: dagens rest står i én linje på første skærm (${rest.length})`)
    // 3. Hvor er indkøbslisten: én knap Indkøb på første skærm.
    const indkoeb = await steder(page, /^Indkøb/)
    noter(`${navn} indkøb står: ${JSON.stringify(indkoeb)}`)
    tjek(indkoeb.length === 1, `${navn}: indkøbslisten står ét sted på første skærm (${indkoeb.length})`)
  }

  // A. Start på dagen.
  await tre('A')
  await page.screenshot({ path: join(SKAERM, `${FASE}-a-foerste-blik-390.png`) })

  // B. Første måltid spist som planlagt via Næste; tilbage til toppen.
  const naeste = kost.locator('[data-kost-naeste]')
  const id = await naeste.getAttribute('data-kost-naeste')
  await naeste.click()
  const dybde = page.locator(`section[data-uge-overblik] [data-maaltid-dybde="${id}"]`)
  await dybde.waitFor({ timeout: 10000 })
  await dybde.locator('[data-maaltid-handling]').getByRole('button', { name: /Spist som planlagt$/ }).click()
  await page.waitForTimeout(1500)
  if (await page.locator('section[data-uge-overblik] [data-tilbage]').count()) await page.locator('section[data-uge-overblik] [data-tilbage]').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1500)
  await tre('B')
  await page.screenshot({ path: join(SKAERM, `${FASE}-b-et-maaltid-spist-390.png`) })

  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
