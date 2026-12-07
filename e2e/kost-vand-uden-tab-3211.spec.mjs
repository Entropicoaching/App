// 3211 (F3181 F11): tre hurtige vandtryk giver 750 ml efter genindlæsning, også når serverens
// svar kommer i omvendt rækkefølge. Headless ved 390 px mod den ægte app og mock-backenden.
// Kørsel: E2E_VITE_PORT=5711 E2E_MOCK_PORT=8711 VITE_SUPABASE_URL=http://127.0.0.1:8711 node e2e/kost-vand-uden-tab-3211.spec.mjs [billedmappe]
// Kun syntetiske data.
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { u7Seed } from './u7-kost-data.spec.mjs'

const VP = { width: 390, height: 844 }

function danishToday() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
const waitFor = async (check, ms = 15000) => {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await check()) return true; await new Promise(r => setTimeout(r, 150)) }
  return false
}

async function openKost(page) {
  await page.goto(APP_URL)
  const home = page.locator('[data-entropi2-home]')
  const email = page.locator('#athlete-auth-email')
  await Promise.race([home.waitFor({ state: 'visible', timeout: 30000 }), email.waitFor({ state: 'visible', timeout: 30000 })])
  if (await email.isVisible()) {
    await email.fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await home.waitFor({ state: 'visible', timeout: 30000 })
  }
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const line = page.locator('[data-water-compact]').first()
  await line.waitFor({ state: 'visible', timeout: 20000 })
  return line
}

async function main() {
  const outDir = process.argv[2] || OUT_DIR
  mkdirSync(outDir, { recursive: true })
  const seed = u7Seed(true), today = danishToday()
  // Dagen starter uden vand i databasen.
  seed.tables.tracking_daily_v1 = seed.tables.tracking_daily_v1.filter(r => r.logged_date !== today)
  const mock = createMockSupabase(seed)
  await mock.listen(MOCK_PORT)
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  const errors = []
  try {
    const context = await browser.newContext({ viewport: VP })
    await context.addInitScript(({ id }) => {
      try { localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1') } catch { /* syntetisk */ }
    }, { id: ATHLETE_ID })
    const page = await context.newPage()
    page.on('pageerror', err => errors.push(err.message))
    // Første skrivning af dagens vand holdes 2 s tilbage, de næste går straks: svarene kommer omvendt.
    let writes = 0
    await page.route('**/rest/v1/tracking_daily_v1**', async route => {
      const method = route.request().method()
      if (method === 'PATCH' || method === 'POST') {
        writes += 1
        if (writes === 1) await new Promise(r => setTimeout(r, 2000))
      }
      await route.continue()
    })
    let line = await openKost(page)
    await page.waitForTimeout(1200)
    const tap = line.getByRole('button', { name: 'Drukket 250 ml vand', exact: true })
    await tap.click(); await tap.click(); await tap.click()
    await line.getByText('750', { exact: false }).waitFor({ timeout: 5000 })
    const saved = await waitFor(async () => {
      const row = mock.table('tracking_daily_v1').find(r => r.athlete_id === ATHLETE_ID && r.logged_date === today)
      return row?.water_ml === 750 && writes >= 3
    }, 15000)
    await page.waitForTimeout(2500)
    const row = mock.table('tracking_daily_v1').find(r => r.athlete_id === ATHLETE_ID && r.logged_date === today)
    if (!saved || row?.water_ml !== 750) throw new Error('Databasen har ikke 750 ml efter tre tryk: ' + JSON.stringify(row))
    // Genindlæsning på samme telefon.
    await page.unroute('**/rest/v1/tracking_daily_v1**')
    await page.reload()
    line = await openKost(page)
    await line.getByText('750', { exact: false }).waitFor({ timeout: 15000 })
    // Ny telefon (tom lagring): dagens 750 ml kommer fra databasen.
    const other = await browser.newContext({ viewport: VP })
    await other.addInitScript(({ id }) => {
      try { localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1') } catch { /* syntetisk */ }
    }, { id: ATHLETE_ID })
    const second = await other.newPage()
    second.on('pageerror', err => errors.push(err.message))
    const line2 = await openKost(second)
    await line2.getByText('750', { exact: false }).waitFor({ timeout: 15000 })
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
    if (scroll > VP.width + 1) throw new Error(`Vandret scroll på ${VP.width} px: ${scroll}px`)
    await line.screenshot({ path: join(outDir, 'kost-vand-3211-390.png') })
    if (errors.length) throw new Error(`browserfejl: ${errors.join('; ')}`)
    console.log(`GRØN 3211: tre tryk ved 390 px gav ${row.water_ml} ml i databasen (${writes} skrivninger, første holdt 2 s), 750 efter genindlæsning og på ny telefon`)
    await other.close(); await context.close()
  } finally {
    await browser.close(); await vite.stop(); await mock.close?.()
  }
}

main().catch(err => { console.error(err); process.exitCode = 1 })
