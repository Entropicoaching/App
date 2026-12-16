// 4233 (Marc 15. dec.: "for meget fylde på kost ... kode det gamle væk så det hele styres fra et sted ... indkøbslisten ... hente efter behov").
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, mandag). Måler hver sektion i px og kræver:
// hele Kost-siden kan ses med højst 2 skærmhøjders scroll, når indkøb er lukket; indkøb er én knap "Indkøb (N varer)", der åbner listen;
// ingen gamle dobbeltvisninger på siden (gammel dagsliste "Dagens plan", gammel ugetabel); log, Ret gram og familie findes stadig.
// 4294: afkrydsning, nyt måltid, vægt og vand prøves i loggen i Kost i dag (åbnet med ét tryk).
// Kør: E2E_VITE_PORT=5433 E2E_MOCK_PORT=8433 VITE_SUPABASE_URL=http://127.0.0.1:8433 node e2e/kost-et-sted-4233.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4233')
const H = 844
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } }

// Hver synlig sektion i Kost (KostShoppingFrame og ét niveau ned i KostLag og laget), med top og højde i px.
const maal = page => page.evaluate(() => {
  const kost = document.querySelector('section[aria-label="Kost i dag"]')
  const lag = kost?.parentElement, ramme = lag?.parentElement
  const navn = el => el.getAttribute('aria-label') || el.querySelector('h2,h3,summary,button')?.textContent?.trim().slice(0, 50) || el.tagName
  const rk = (el, dybde) => { const r = el.getBoundingClientRect(); return { dybde, navn: navn(el), top: Math.round(r.top + scrollY), hoejde: Math.round(r.height) } }
  const ud = []
  for (const el of ramme ? ramme.children : []) {
    if (!el.getBoundingClientRect().height) continue
    ud.push(rk(el, 0))
    if (el === lag) for (const b of el.children) {
      if (!b.getBoundingClientRect().height) continue
      ud.push(rk(b, 1))
      if (b.hasAttribute('data-kost-detaljer')) for (const c of b.children) if (c.getBoundingClientRect().height) ud.push(rk(c, 2))
    }
  }
  return { sider: document.documentElement.scrollHeight, rammeTop: Math.round((ramme?.getBoundingClientRect().top ?? 0) + scrollY), sektioner: ud }
})
const tabel = m => [`Sidehøjde ${m.sider} px (${(m.sider / H).toFixed(2)} skærmhøjder à ${H}), scroll ${m.sider - H} px; Kost starter ved ${m.rammeTop} px.`,
  '| niveau | sektion | top px | højde px |', '|---|---|---|---|',
  ...m.sektioner.map(x => `| ${x.dybde} | ${x.navn.replace(/\|/g, '/')} | ${x.top} | ${x.hoejde} |`)].join('\n')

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
  const lukket = await maal(page)
  noter(`== ${FASE.toUpperCase()}: Kost som atleten møder den (indkøb lukket) ==\n` + tabel(lukket))
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-hel-390.png`), fullPage: true })
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-top-390.png`) })

  if (FASE === 'foer') {
    // Det gamle lag "Uge og indkøb" åbnet, så alt det gamle kan måles.
    await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).click({ timeout: 15000 })
    await page.waitForTimeout(2500)
    const aaben = await maal(page)
    noter('== FOER: med "Uge og indkøb" åbnet ==\n' + tabel(aaben))
    await page.screenshot({ path: join(SKAERM, 'foer-kost-aaben-hel-390.png'), fullPage: true })
  }

  // Kravet: højst 2 skærmhøjders scroll med indkøb lukket.
  tjek(lukket.sider - H <= 2 * H, `Kost kan ses med højst 2 skærmhøjders scroll (scroll ${lukket.sider - H} px, grænse ${2 * H})`)
  // Ingen gamle dobbeltvisninger.
  // Den gamle dagsliste (Dagens plan) rummer stadig Ret gram før spist og kontrol af blokerede måltider; den står kun bag laget.
  tjek(!(await page.locator('details[aria-label="Dagens plan"]').isVisible().catch(() => false)), 'gammel dagsliste "Dagens plan" ses ikke på Kost')
  tjek(await ugen.locator('[role="tablist"][aria-label="Måltid"]').count() === 0, 'ingen gammel ugetabel pr. måltidstype i atletens Ugen')
  tjek(await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).count() === 0, 'det gamle lag "Uge og indkøb" er væk')
  tjek(await page.getByRole('button', { name: /^Dine kostønsker \(/ }).count() === 1, 'kostønsker bag én lukket knap')
  // Indkøb er én lukket knap med antal varer; listen hentes efter behov.
  const indkoeb = page.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ })
  tjek(await indkoeb.count() === 1, 'én knap "Indkøb (N varer)"')
  tjek(await page.locator('section[aria-label="Indkøb fra kostplanen"]').count() === 0, 'indkøbslisten er ikke tegnet, før knappen trykkes')
  if (await indkoeb.count() === 1) {
    const tekst = await indkoeb.innerText()
    noter('indkøbsknap: ' + tekst)
    tjek(!/\(0 varer?\)/.test(tekst), 'antal varer over 0 med en sendt uge')
    await indkoeb.click()
    const liste = page.locator('section[aria-label="Indkøb fra kostplanen"]')
    await liste.waitFor({ timeout: 15000 })
    await liste.getByRole('checkbox', { name: /^Købt:/ }).first().waitFor({ timeout: 15000 })
    await liste.evaluate(n => { n.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8) })
    await page.screenshot({ path: join(SKAERM, `${FASE}-indkoeb-aaben-390.png`) })
    tjek(await liste.getByRole('checkbox', { name: /^Købt:/ }).count() > 0, 'listen viser varer')
    await page.getByRole('button', { name: /^Luk indkøb/ }).click()
    tjek(await page.locator('section[aria-label="Indkøb fra kostplanen"]').count() === 0, 'Luk indkøb lukker listen igen')
  }
  // Det, der kun fandtes i det gamle, findes stadig: afkrydsning, Ret gram/mængde, log mad, vægt, vand, familie.
  // 4294: siden 4241 står loggen i Kost i dag bag ét tryk, og siden 4288 står vægt, nyt måltid og vand kun dér; loggen åbnes først.
  await kost.locator('[data-kost-log-knap]').click()
  await kost.locator('[data-kost-log="aaben"]').waitFor({ timeout: 15000 })
  // Kompakt viser Kost i dag "Alt som planlagt (N)"; afkrydsningen pr. måltid står i måltidskortet i Ugen.
  tjek(await kost.getByRole('button', { name: /^Alt som planlagt \(\d+\)$/ }).count() === 1, 'Alt som planlagt i Kost i dag')
  tjek(await kost.getByRole('searchbox', { name: 'Nyt måltid' }).count() === 1, 'Nyt måltid (log egen mad) i Kost i dag')
  tjek(await kost.getByRole('textbox', { name: 'Vægt i kg' }).count() === 1, 'vægt i Kost i dag')
  tjek(await page.locator('[data-kost-vand-log]').count() === 1 && await kost.locator('[data-kost-vand-log] [data-water-goal]').count() === 1, 'vand findes ét sted, i Kost i dag')
  tjek(await page.getByRole('button', { name: 'Log mad', exact: true }).count() === 0, 'den gamle knap Log mad er væk')
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-log-390.png`) })
  await ugen.locator('[data-maaltid-kort]').first().click()
  const spist = page.getByRole('button', { name: /: Spist som planlagt$/ })
  await spist.first().waitFor({ timeout: 15000 }).catch(() => {})
  tjek(await spist.count() > 0, 'afkrydsning spist som planlagt (måltidskortet i Ugen)')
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
