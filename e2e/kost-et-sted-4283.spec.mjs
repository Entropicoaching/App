// 4283 (Marc 15. dec.: "for meget fylde på kost siden ... over 10 sek at scrolle ... hente efter behov").
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, tirsdag). Måler sidens højde og hvor Indkøb, Næste og log står,
// og kræver at alle tre ses i første skærm over bundmenuen uden scroll. Log og den gamle kostlog åbnes og vejes for dobbelte veje.
// Kør: E2E_VITE_PORT=5583 E2E_MOCK_PORT=8583 VITE_SUPABASE_URL=http://127.0.0.1:8583 node e2e/kost-et-sted-4283.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const H = 844, FASE = process.env.E2E_FASE || 'efter', SKAERM = process.env.E2E_SKAERM || OUT_DIR
mkdirSync(SKAERM, { recursive: true })
const s = seed('2026-12-14')
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } }

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = '2026-12-15T11:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  await page.getByRole('region', { name: 'Kost i dag' }).locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  const indkoeb = page.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ })
  await indkoeb.waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.scrollTo(0, 0))
  // Bundmenuen dækker skærmens nederste del; "første skærm" er alt over dens top.
  const navTop = await page.evaluate(() => Math.round(Math.min(innerHeight, ...[...document.querySelectorAll('nav')].map(n => n.getBoundingClientRect().top).filter(t => t > innerHeight / 2))))
  const bund = async loc => { const b = await loc.first().boundingBox(); return b ? Math.round(b.y + b.height) : null }
  const maal = {
    side: await page.evaluate(() => document.documentElement.scrollHeight),
    indkoeb: await bund(indkoeb),
    naeste: await bund(page.getByRole('button', { name: /^Åbn næste måltid: / })),
    log: await bund(page.getByRole('button', { name: 'Log mad eller vægt i dag', exact: true })),
  }
  const skaerme = px => px === null ? 'mangler' : (Math.max(0, px - navTop) / H).toFixed(2)
  noter(`== ${FASE}: Kost i dag som atlet, 390 x ${H}, bundmenu fra ${navTop} px ==`)
  noter(`| måling | værdi |\n|---|---|\n| sidens højde | ${maal.side} px (${(maal.side / H).toFixed(2)} skærmhøjder) |` +
    `\n| Indkøb, bund | ${maal.indkoeb} px, scroll ${skaerme(maal.indkoeb)} skærm |\n| Næste ret, bund | ${maal.naeste} px, scroll ${skaerme(maal.naeste)} skærm |` +
    `\n| Log måltid, bund | ${maal.log} px, scroll ${skaerme(maal.log)} skærm |`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-390.png`) })
  for (const [navn, px] of [['Indkøb', maal.indkoeb], ['Næste ret', maal.naeste], ['Log måltid', maal.log]]) tjek(px !== null && px <= navTop, `${navn} ses i første skærm uden scroll (${px} px, bundmenu ${navTop} px)`)
  // Dobbelte veje: vægt og nyt måltid med log åbent og den gamle kostlog lukket.
  await page.getByRole('button', { name: 'Log mad eller vægt i dag', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Nyt måltid' }).locator('visible=true').first().waitFor({ timeout: 15000 })
  const synlige = async loc => { let n = 0; for (const el of await loc.all()) if (await el.isVisible()) n++; return n }
  const vaegtFelter = await synlige(page.getByLabel(/^Vægt/))
  const maaltidFelter = await synlige(page.getByRole('searchbox', { name: 'Nyt måltid' }))
  noter(`| synlige vægtfelter med log åbent | ${vaegtFelter} |\n| synlige felter til nyt måltid | ${maaltidFelter} |`)
  tjek(vaegtFelter === 1 && maaltidFelter === 1, 'ét vægtfelt og ét måltidsfelt, når log er åbent')
  // Indkøb åbner listen efter behov.
  await page.getByRole('button', { name: 'Luk log for i dag', exact: true }).click()
  await indkoeb.click()
  await page.locator('section[aria-label="Indkøb fra kostplanen"]').getByRole('checkbox', { name: /^Købt:/ }).first().waitFor({ timeout: 15000 })
  noter('Indkøb åbner listen: ja')
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  tjek(!fejl.length, 'browserfejl: ' + fejl.join(' | '))
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + String(e?.message ?? e).split('\n')[0]) } finally {
  noter(ok ? 'kost-et-sted-4283: PASS' : 'kost-et-sted-4283: FAIL')
  writeFileSync(join(SKAERM, `kost-et-sted-4283-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
