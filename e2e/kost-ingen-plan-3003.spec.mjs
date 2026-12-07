// 3003: kostpakke uden plan i dag viser "Ingen kostplan fra din coach i dag." i Kost i dag ved 390 px, over bundmenuen uden at rulle.
// Med en sendt uge, der står i dag (som i kost-set-paa-main), står linjen ikke. Kun syntetisk "Atlet W".
// Kør på egne porte: VITE_SUPABASE_URL=http://127.0.0.1:8993 E2E_VITE_PORT=5193 E2E_MOCK_PORT=8993 node e2e/kost-ingen-plan-3003.spec.mjs
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, kostPakkeTilAtlet, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const TEKST = 'Ingen kostplan fra din coach i dag. Du kan stadig logge mad og vand.'

function pakkeSeed(now = new Date()) {
  const s = buildSeed({ now })
  for (const a of s.tables.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W' })
  kostPakkeTilAtlet(s.tables, { now })
  return s
}

async function aabnKost(page) {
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
  return kost
}

async function koer(browser, s, forvent) {
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const fejl = []
  try {
    const page = await browser.newPage({ viewport: MOBILE })
    page.on('pageerror', e => fejl.push(e.message))
    const kost = await aabnKost(page)
    await page.waitForTimeout(1500)
    const linje = page.getByText(TEKST, { exact: true })
    const antal = await linje.count()
    if (forvent && antal !== 1) throw new Error(`Forventede linjen én gang, fandt ${antal}`)
    if (!forvent && antal !== 0) throw new Error('Linjen må ikke stå her')
    if (forvent) {
      const boks = await linje.boundingBox(), nav = await page.locator('[data-entropi2-bundnav]').boundingBox()
      if (!boks || !nav || boks.y < 0 || boks.y + boks.height > nav.y) throw new Error(`Linjen står ikke over bundmenuen uden at rulle: ${JSON.stringify({ boks, nav })}`)
      if (!(await kost.getByText(TEKST).count())) throw new Error('Linjen står ikke i Kost i dag')
    }
    if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
    await page.close()
  } finally { await mock.close?.() }
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    await koer(browser, pakkeSeed(), true)
    console.log('pakke uden plan i dag: linjen står over bundmenuen')
    await koer(browser, ugeSeed(), false)
    console.log('uge i dag: linjen står ikke')
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join("/")}`) main().catch(err => { console.error(err); process.exitCode = 1 })
