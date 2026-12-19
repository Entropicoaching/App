// 4293 (Marc 15. dec.: "indkøbslsiten ... over 10 sek at scrolle ... hente efter behov").
// Atletens Indkøb ved 390 x 844 mod mocken med en opdigtet fuld kostuge (5 måltider, 7 dage, se seed). Måler den åbne
// listes højde og antal linjer og kræver: fra Indkøbs top til listens bund højst 2 skærmhøjder, én linje pr. vare, og at ét tryk lægger varen i "I kurven".
// Kør: E2E_VITE_PORT=5593 E2E_MOCK_PORT=8593 VITE_SUPABASE_URL=http://127.0.0.1:8593 node e2e/indkoeb-scroll-4293.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed, VARENAVNE, MAALTIDER } from './indkoeb-scroll-4293.seed.mjs'

const H = 844, FASE = process.env.E2E_FASE || 'efter', SKAERM = process.env.E2E_SKAERM || OUT_DIR
mkdirSync(SKAERM, { recursive: true })
const s = seed('2026-12-14')
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } }
const mangler = async sektion => {
  const t = await sektion.getByText(/^(Køb \d+ varer?|\d+ af \d+ købt|Alt er købt)$/).first().textContent()
  const [, k, alle] = t.match(/^(?:(\d+) af )?(?:Køb )?(\d+)/) || []; return { rest: Number(alle) - Number(k || 0), alle: Number(alle) }
}

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = '2026-12-14T11:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const knap = page.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ })
  await knap.waitFor({ timeout: 20000 })
  await page.waitForTimeout(1000)
  await knap.click()
  const sektion = page.locator('section[aria-label="Indkøb fra kostplanen"]')
  const liste = sektion.getByRole('list', { name: 'Samlet bruttobehov' })
  await liste.getByRole('checkbox', { name: /^Købt:/ }).first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(500)
  const dage = await sektion.getByText(/^Valgte dage: /).first().textContent()
  const linjer = async () => { let n = 0; for (const el of await liste.getByRole('checkbox', { name: /^Købt:/ }).all()) if (await el.isVisible()) n++; return n }
  const hoejde = async loc => Math.round((await loc.boundingBox())?.height ?? 0)
  // Listen er alt fra Indkøbs top (Luk indkøb) til sidste varelinje; dage, kopiér og print må stå under den.
  const tilBund = async () => { const a = await sektion.boundingBox(), b = await liste.boundingBox(); return Math.round(b.y + b.height - a.y) }
  const foer = { sektion: await hoejde(sektion), liste: await tilBund(), linjer: await linjer(), ...(await mangler(sektion)) }
  noter(`== ${FASE}: Indkøb åbent som atlet, 390 x ${H}, ${MAALTIDER} måltider, 7 dage, ${VARENAVNE} forskellige varenavne ==`)
  noter(dage)
  noter(`| måling | værdi |\n|---|---|\n| Indkøb åbent, højde | ${foer.sektion} px (${(foer.sektion / H).toFixed(2)} skærmhøjder) |` +
    `\n| fra Indkøbs top til listens bund | ${foer.liste} px (${(foer.liste / H).toFixed(2)} skærmhøjder) |\n| synlige varelinjer | ${foer.linjer} |\n| varer i grundlaget | ${foer.alle} |`)
  await sektion.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(SKAERM, `indkoeb-390-${FASE}.png`) })
  tjek(/søndag/.test(dage) && /mandag/.test(dage), 'hele ugen er valgt: ' + dage)
  tjek(foer.liste <= 2 * H, `hele listen ses på højst 2 skærmhøjder (${foer.liste} px > ${2 * H} px)`)
  tjek(foer.linjer === VARENAVNE, `én linje pr. vare (${foer.linjer} linjer, ${VARENAVNE} varenavne)`)
  // Ét tryk på første linje: varen er købt, falder ud af listen og står i den sammenfoldede "I kurven".
  const foerste = liste.getByRole('checkbox', { name: /^Købt:/ }).locator('visible=true').first()
  const navn = (await foerste.getAttribute('aria-label')).replace(/^Købt: /, '').split(':')[0]
  await foerste.click()
  await page.waitForTimeout(300)
  const efter = { linjer: await linjer(), ...(await mangler(sektion)) }
  const kurv = sektion.locator('details[data-i-kurven]')
  noter(`Ét tryk på "${navn}": synlige varelinjer ${foer.linjer} -> ${efter.linjer}, mangler ${foer.rest} -> ${efter.rest} af ${efter.alle}`)
  tjek(efter.rest < foer.rest, 'ét tryk markerer varen som købt')
  tjek(efter.linjer === foer.linjer - 1, 'den købte vare falder ud af listen')
  tjek(await kurv.count() === 1 && !(await kurv.first().evaluate(d => d.open)), '"I kurven" findes og er sammenfoldet')
  if (await kurv.count()) {
    await kurv.first().locator('summary').click()
    tjek(await kurv.getByRole('checkbox', { name: new RegExp('^Købt: ' + navn) }).count() === 1, `"${navn}" står i "I kurven"`)
    await kurv.getByRole('checkbox', { name: new RegExp('^Købt: ' + navn) }).first().click()
    await page.waitForTimeout(300)
    tjek((await mangler(sektion)).rest === foer.rest && await linjer() === foer.linjer, 'ét tryk i "I kurven" lægger varen tilbage')
  }
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  tjek(!fejl.length, 'browserfejl: ' + fejl.join(' | '))
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + String(e?.message ?? e).split('\n')[0]) } finally {
  noter(ok ? 'indkoeb-scroll-4293: PASS' : 'indkoeb-scroll-4293: FAIL')
  writeFileSync(join(SKAERM, `indkoeb-scroll-4293-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
