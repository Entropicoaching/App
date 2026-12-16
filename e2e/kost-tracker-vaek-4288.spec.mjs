// 4288 (Marc 15. dec.: "kode det gamle væk så det hele styres fra et sted"; "i sær når den samme ting opstår 2 gnge").
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, tirsdag). Vægt, måltidslog og vand findes hver præcis
// ét sted på siden (også bag lukkede knapper), og et måltid logget med egne tal rettes og slettes i den nye log.
// Kør: E2E_VITE_PORT=5588 E2E_MOCK_PORT=8588 VITE_SUPABASE_URL=http://127.0.0.1:8588 node e2e/kost-tracker-vaek-4288.spec.mjs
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
  const kort = page.getByRole('region', { name: 'Kost i dag' })
  await kort.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)
  // Alle felter på siden tælles, også dem bag lukkede knapper (det gamle lag).
  const tael = sel => page.evaluate(sel => document.querySelectorAll(sel).length, sel)
  const vaegt = await tael('input[aria-label="Vægt i kg"], input[data-focus="field-Vægt (kg)"]')
  const maaltid = await tael('input[aria-label="Nyt måltid"], input[data-focus="field-Måltid"], input[data-focus="food-search"]')
  const vand = await tael('[data-water-compact], [data-kost-vand-log]')
  const gamle = await page.evaluate(() => [...document.querySelectorAll('h2, summary, button')].map(n => n.textContent.trim())
    .filter(t => ['Din vægt', 'Log hurtigt', 'Notér et måltid', 'Kostlog, vægt og vand', 'Log mad', 'Vand og væskemål', 'Kostlog og vejning'].includes(t)))
  noter(`== ${FASE}: Kost som atlet, 390 x ${H} ==`)
  noter(`| måling | værdi |\n|---|---|\n| vægtfelter på siden | ${vaegt} |\n| felter til nyt måltid på siden | ${maaltid} |\n| vandlog på siden | ${vand} |\n| gamle trackertekster | ${gamle.join(', ') || 'ingen'} |`)
  tjek(vaegt === 1, `ét vægtfelt (${vaegt})`)
  tjek(maaltid === 1, `ét felt til nyt måltid (${maaltid})`)
  tjek(vand === 1, `én vandlog (${vand})`)
  tjek(!gamle.length, 'gamle trackertekster: ' + gamle.join(', '))
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-390.png`) })
  // Log et måltid med egne tal, ret det og slet det i den nye log.
  await kort.getByRole('button', { name: 'Log mad eller vægt i dag', exact: true }).click()
  await kort.getByRole('searchbox', { name: 'Nyt måltid' }).fill('Syntetisk e2e-ret')
  await kort.getByRole('button', { name: /Egne tal|notér med egne tal/ }).first().click()
  const egne = kort.locator('[data-egne-tal]')
  for (const [navn, v] of [['Energi (kcal)', '300'], ['Protein (g)', '20'], ['Kulhydrat (g)', '30'], ['Fedt (g)', '10']]) await egne.getByLabel(navn).fill(v)
  await egne.getByRole('button', { name: 'Log egne tal' }).click()
  const ret = kort.getByRole('button', { name: 'Ret måltid: Syntetisk e2e-ret' })
  await ret.waitFor({ timeout: 15000 }).catch(() => {})
  const kanRette = await ret.count() > 0
  tjek(kanRette, 'Ret måltid står i den nye log')
  if (kanRette) {
    await ret.click()
    await kort.getByLabel('Energi (kcal)').fill('350')
    await kort.getByRole('button', { name: 'Gem ændring' }).click()
    await kort.getByText('Syntetisk e2e-ret er rettet.').waitFor({ timeout: 15000 })
    noter('Ret måltid i den nye log: ja')
    await page.screenshot({ path: join(SKAERM, `${FASE}-kost-390-log.png`) })
    await kort.getByRole('button', { name: 'Fjern måltid: Syntetisk e2e-ret' }).click()
    await kort.getByText('Syntetisk e2e-ret er fjernet.').waitFor({ timeout: 15000 })
    tjek(await kort.getByRole('button', { name: 'Ret måltid: Syntetisk e2e-ret' }).count() === 0, 'måltidet er væk efter Fjern')
    noter('Fjern måltid i den nye log: ja')
  }
  const historik = kort.getByRole('button', { name: 'Se historik', exact: true })
  tjek(await historik.count() === 1, 'Se historik står i den nye log')
  if (await historik.count()) { await historik.click(); await kort.getByRole('heading', { name: 'Historik · seneste 30 dage' }).waitFor({ timeout: 15000 }); noter('Se historik i den nye log: ja') }
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  tjek(!fejl.length, 'browserfejl: ' + fejl.join(' | '))
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + String(e?.message ?? e).split('\n')[0]) } finally {
  noter(ok ? 'kost-tracker-vaek-4288: PASS' : 'kost-tracker-vaek-4288: FAIL')
  writeFileSync(join(SKAERM, `kost-tracker-vaek-4288-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
