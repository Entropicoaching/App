// 3222 (F3181 F23): atleten gemmer søvnkvalitet straks efter åbning, mens en læsning af dagens række,
// der startede før gemmet, stadig er undervejs. Når den gamle læsning lander, skal tallet stå.
// Læsningen hentes fra mocken, når den starter, og leveres først 5 s senere (et gammelt svar).
// Headless ved 390 px mod den ægte app og mock-backenden. Kun syntetiske data.
// Kørsel: E2E_VITE_PORT=5722 E2E_MOCK_PORT=8722 VITE_SUPABASE_URL=http://127.0.0.1:8722 node e2e/gemte-tal-3222.spec.mjs [billedmappe]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { u7Seed } from './u7-kost-data.spec.mjs'

const VP = { width: 390, height: 844 }
const HOLD_MS = 5000

function danishToday() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

async function main() {
  const outDir = process.argv[2] || OUT_DIR
  mkdirSync(outDir, { recursive: true })
  const seed = u7Seed(true), today = danishToday()
  // Dagens række findes uden søvn; gemmet bliver en rettelse af rækken.
  seed.tables.tracking_daily_v1 = seed.tables.tracking_daily_v1.filter(r => r.logged_date !== today)
  seed.tables.tracking_daily_v1.push({ athlete_id: ATHLETE_ID, logged_date: today, water_ml: 500 })
  const mock = createMockSupabase(seed)
  await mock.listen(MOCK_PORT)
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  const errors = []
  try {
    const context = await browser.newContext({ viewport: VP })
    // Telefonen har vand fra i går, som ikke er flyttet op endnu. Efter flytningen læser kortet
    // dagens række igen; det er den læsning, der holdes.
    const yesterday = new Date(`${today}T12:00:00Z`); yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    const day = yesterday.toISOString().slice(0, 10)
    await context.addInitScript(({ id, day }) => {
      try {
        localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
        if (!sessionStorage.getItem('e2e-3222')) {
          sessionStorage.setItem('e2e-3222', '1')
          localStorage.setItem(`entropi2:water-intake:v1:${encodeURIComponent(id)}:${day}`, JSON.stringify({ schema: 'entropi2-water-day/v1', athleteId: id, date: day,
            entries: [{ id: 1, ml: 250, at: `${day}T10:00:00.000Z` }] }))
        }
      } catch { /* syntetisk */ }
    }, { id: ATHLETE_ID, day })
    const page = await context.newPage()
    page.on('pageerror', err => errors.push(err.message))
    // Første læsning af dagen går straks (kortet vises). Senere læsninger (fx efter flytning af
    // telefonens data) får mockens svar, da de startede, men leveres først efter HOLD_MS.
    let reads = 0, held = 0, landed = 0
    await page.route('**/rest/v1/tracking_daily_v1**', async route => {
      const url = route.request().url()
      if (route.request().method() !== 'GET' || !url.includes(`gte.${today}`) || !url.includes(`lte.${today}`)) return route.continue()
      reads += 1
      if (reads === 1) return route.continue()
      held += 1
      const response = await route.fetch()
      await new Promise(r => setTimeout(r, HOLD_MS))
      await route.fulfill({ response }).catch(() => {})
      landed += 1
    })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-entropi2-home]').waitFor({ state: 'visible', timeout: 30000 })
    const feeling = page.locator('[data-u5-today] [data-u7-day-feeling]')
    await feeling.waitFor({ state: 'visible', timeout: 20000 })
    // Straks efter åbning: kortet læser dagens række igen, når telefonens data er flyttet op.
    // Den læsning holdes; søvnkvalitet 4 gemmes, mens den stadig er undervejs.
    const waitStart = Date.now()
    while (held === 0 && Date.now() - waitStart < 15000) await page.waitForTimeout(100)
    const sleep4 = feeling.getByRole('button', { name: 'Søvnkvalitet 4' })
    await sleep4.click()
    await feeling.getByText('Gemt. Din coach kan se tallene.').waitFor({ timeout: 10000 })
    if (held === 0) throw new Error('ingen læsning var undervejs, da tallet blev gemt; prøven måler intet')
    if (landed > 0) throw new Error('den holdte læsning landede før gemmet; prøven måler intet')
    const row = mock.table('tracking_daily_v1').find(r => r.athlete_id === ATHLETE_ID && r.logged_date === today)
    if (row?.sleep_quality !== 4) throw new Error('databasen har ikke søvnkvalitet 4: ' + JSON.stringify(row))
    // Vent til den gamle læsning er leveret, og lidt mere.
    const start = Date.now()
    while (landed < held && Date.now() - start < HOLD_MS + 10000) await page.waitForTimeout(200)
    await page.waitForTimeout(800)
    if (landed < held) throw new Error('den holdte læsning blev aldrig leveret')
    const pressed = await sleep4.getAttribute('aria-pressed')
    if (pressed !== 'true') throw new Error(`søvnkvalitet 4 står ikke valgt efter den gamle læsning (aria-pressed=${pressed})`)
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
    if (scroll > VP.width + 1) throw new Error(`Vandret scroll på ${VP.width} px: ${scroll}px`)
    await feeling.screenshot({ path: join(outDir, 'gemte-tal-3222-390.png') })
    if (errors.length) throw new Error(`browserfejl: ${errors.join('; ')}`)
    console.log(`GRØN 3222: søvnkvalitet 4 gemt ved 390 px mens ${held} gammel læsning var undervejs; tallet står efter læsningen`)
  } finally {
    await browser.close()
    await vite.stop()
    await mock.close?.()
  }
}

main().catch(err => { console.error(err); process.exitCode = 1 })
