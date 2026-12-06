// Ordre 2991: søvn og smerte tastes ét sted, i dagsformens kort "I dag" på Hjem. Mod den ægte app og mock-backenden, kun syntetiske data.
// Tæller tryk for søvnkvalitet og smerte (før: Mere i dag + 2, efter: 2) og ser, at coachens smertesignal stadig viser smerten.
// Egen kørsel: E2E_VITE_PORT=5991 E2E_MOCK_PORT=8992 VITE_SUPABASE_URL=http://127.0.0.1:8992 node e2e/soevn-smerte-2991.spec.mjs [foer|efter] [billedmappe]
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { u7Seed } from './u7-kost-data.spec.mjs'

const VP = { width: 390, height: 844 }
const danishToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const waitFor = async (check, ms = 15000) => {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await check()) return true; await new Promise(r => setTimeout(r, 150)) }
  return false
}

async function login(page, user) {
  await page.addInitScript(id => {
    try { localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1') } catch { /* syntetisk */ }
  }, ATHLETE_ID)
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function athlete(page, mode, outDir, mock) {
  await login(page, ATHLETE_USER)
  await page.locator('[data-entropi2-home]').waitFor({ state: 'visible', timeout: 30000 })
  await page.locator('[data-u5-today]').waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
  let taps = 0
  const inCard = page.locator('[data-u5-today] [data-u7-day-feeling]')
  if (mode === 'efter') {
    await inCard.waitFor({ state: 'visible', timeout: 20000 })
    if (await page.locator('[data-home-mere] [data-u7-day-feeling]').count()) throw new Error('Søvn og smerte står også under Mere i dag')
  } else {
    if (await inCard.count()) throw new Error('foer: søvn og smerte står allerede i I dag')
    await page.locator('[data-home-mere] > summary').click(); taps++
  }
  const feeling = page.locator('[data-u7-day-feeling]')
  if (await feeling.count() !== 1) throw new Error(`Søvn og smerte står ${await feeling.count()} steder`)
  await feeling.waitFor({ state: 'visible', timeout: 20000 })
  await feeling.evaluate(el => el.scrollIntoView({ block: 'center' }))
  await feeling.getByRole('button', { name: 'Søvnkvalitet 4' }).click(); taps++
  await feeling.getByText('Gemt. Din coach kan se tallene.').waitFor({ timeout: 10000 })
  await feeling.getByRole('button', { name: 'Smerte 8' }).click(); taps++
  const saved = await waitFor(() => mock.table('tracking_daily_v1').some(r => r.logged_date === danishToday() && r.sleep_quality === 4 && r.pain === 8))
  if (!saved) throw new Error('Søvn og smerte blev ikke gemt: ' + JSON.stringify(mock.table('tracking_daily_v1')))
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth)
  if (scroll > VP.width + 1) throw new Error(`Vandret scroll på 390 px: ${scroll}px`)
  await page.screenshot({ path: join(outDir, `${mode}-hjem-soevn-smerte-390.png`), fullPage: true })
  return { taps }
}

async function coach(page, mode, outDir) {
  await login(page, COACH_USER)
  await page.getByText(/Kræver di(g i dag|t blik)/).first().waitFor({ state: 'visible', timeout: 30000 })
  await page.waitForTimeout(2000)
  await page.locator('[data-coach-fold="mere"] > summary').click()
  const section = page.locator('section[aria-label="Signaler fra appen"]')
  await section.locator(`[data-u11-detaljer="${ATHLETE_ID}"] > summary`).click()
  await section.locator(`[data-u7-day="${ATHLETE_ID}"]`).waitFor({ state: 'visible', timeout: 20000 })
  const text = (await section.textContent()).replace(/\s+/g, ' ')
  const smerte = text.match(/Smerte \d+\/10( \([^)]*\))?/)?.[0]
  if (!smerte) throw new Error('Coachens smertesignal mangler: ' + text.slice(0, 400))
  if (mode === 'efter') await section.screenshot({ path: join(outDir, 'efter-coach-smertesignal-390.png') })
  return { smerte }
}

async function main() {
  const mode = process.argv[2]
  if (!['foer', 'efter'].includes(mode)) throw new Error('Angiv foer eller efter')
  const outDir = process.argv[3] || OUT_DIR
  mkdirSync(outDir, { recursive: true })
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  const mock = createMockSupabase(u7Seed(true))
  await mock.listen(MOCK_PORT)
  const errors = []
  try {
    const run = async fn => {
      const page = await browser.newPage({ viewport: VP })
      page.on('pageerror', err => errors.push(err.message))
      try { return await fn(page) } finally { await page.close() }
    }
    const a = await run(page => athlete(page, mode, outDir, mock))
    const c = await run(page => coach(page, mode, outDir))
    if (errors.length) throw new Error(`browserfejl: ${errors.join('; ')}`)
    if (mode === 'efter' && a.taps !== 2) throw new Error(`efter skal være 2 tryk, var ${a.taps}`)
    console.log(`GRØN (${mode}): søvn og smerte på ${a.taps} tryk ved 390 px; coachen ser "${c.smerte}"`)
  } finally {
    await mock.close?.(); await browser.close(); await vite.stop()
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
