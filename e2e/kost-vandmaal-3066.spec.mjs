// 3066: uden vandmål viser vandkortet kun Vand, +250, +500 og "Sæt mål"; målfeltet åbnes først ved tryk. Nyt måltid står uden rul ved 390 px. Kun syntetisk "Atlet W".
// Kør på egne porte: VITE_SUPABASE_URL=http://127.0.0.1:8994 E2E_VITE_PORT=5194 E2E_MOCK_PORT=8994 node e2e/kost-vandmaal-3066.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, kostPakkeTilAtlet, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }

function pakkeSeed(now = new Date()) {
  const s = buildSeed({ now })
  for (const a of s.tables.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W' })
  kostPakkeTilAtlet(s.tables, { now })
  return s
}

async function main() {
  const s = pakkeSeed()
  const vite = await startVite()
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    const page = await browser.newPage({ viewport: MOBILE })
    const sidefejl = []
    page.on('pageerror', e => sidefejl.push(e.message))
    await page.goto(APP_URL)
    await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    const kost = page.getByRole('region', { name: 'Kost i dag' })
    await kost.waitFor({ state: 'visible', timeout: 20000 })
    await kost.getByText(/^I dag /).first().waitFor({ timeout: 15000 })
    const vand = kost.locator('[data-water-compact]')
    await vand.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForTimeout(1000)
    if (await kost.getByLabel('Dagens væskemål i milliliter').count()) throw new Error('Målfeltet står i kortet, før der er trykket')
    if (await kost.getByRole('button', { name: 'Gem mål' }).count()) throw new Error('Gem mål står i kortet, før der er trykket')
    await vand.getByRole('button', { name: 'Sæt mål' }).waitFor({ timeout: 5000 })
    const nyt = kost.getByText('Nyt måltid', { exact: true }).first()
    await nyt.waitFor({ state: 'visible', timeout: 10000 })
    const boks = await nyt.boundingBox(), nav = await page.locator('[data-entropi2-bundnav]').boundingBox()
    if (!boks || !nav || boks.y < 0 || boks.y + boks.height > nav.y) throw new Error(`Nyt måltid kræver rul: ${JSON.stringify({ boks, nav })}`)
    await page.screenshot({ path: join(OUT_DIR, 'kost-vandmaal-3066-390.png') })
    await vand.getByRole('button', { name: 'Sæt mål' }).click()
    await kost.getByLabel('Dagens væskemål i milliliter').waitFor({ timeout: 5000 })
    await kost.getByRole('button', { name: 'Gem mål' }).waitFor({ timeout: 5000 })
    if (sidefejl.length) throw new Error('browserfejl: ' + sidefejl.join('; '))
    console.log('vandmål: kun Sæt mål i kortet, Nyt måltid uden rul, feltet åbnes ved tryk')
  } catch (e) { fejl = e } finally { await browser.close(); await mock.close?.(); await vite.stop() }
  if (fejl) throw fejl
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join("/")}`) main().catch(err => { console.error(err); process.exitCode = 1 })
