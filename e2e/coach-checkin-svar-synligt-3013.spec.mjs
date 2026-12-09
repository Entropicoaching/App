// ORDRE 3013 · Usvaret ugentligt check-in står først på atletens Oversigt, kommentaren er åben, og Send svar er synlig over bundmenuen uden rul.
// Er check-in besvaret, står kortet som før (efter dagens check-in). Syntetisk coach og atlet, mock (ingen RLS), Chromium.
// Kørsel: E2E_VITE_PORT=5013 E2E_MOCK_PORT=8013 VITE_SUPABASE_URL=http://127.0.0.1:8013 [E2E_BREDDE=1280] [E2E_TEMA=lys] node e2e/coach-checkin-svar-synligt-3013.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const BREDDE = Number(process.env.E2E_BREDDE || 390)
const LYS = process.env.E2E_TEMA === 'lys'
const FAST = new Date('2026-12-06T09:00:00Z')
const UD = process.env.E2E_3013_OUT || OUT_DIR

function seed(besvaret) {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-3013-4013-8013-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk besked',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
    ...(besvaret ? [{ id: 'cccccccc-3013-4013-8013-cccccccccc02', athlete_id: ATHLETE_ID, sender_role: 'coach', content: 'Svar på dit check-in uge 49: Syntetisk',
      category: 'besked', read_by_coach: true, created_at: '2026-12-05T20:00:00Z' }] : []),
  ]
  s.tables.video_analyses = []
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: 'Syntetisk kommentar', sent_at: '2026-12-05T18:00:00Z' },
  ]
  return s
}

async function aabnOversigt(page) {
  await page.goto(APP_URL, { timeout: 180000 })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
  const knap = page.getByRole('button', { name: /COACH BRIEFING/i })
  if (await knap.count()) await knap.last().click(); else await page.getByText(/COACH BRIEFING/i).first().click()
  await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.locator(`[data-coach-checkin="${ATHLETE_ID}"]`).click()
  await page.locator('[data-coach-weekly-checkin]').waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(500)
}

async function koer(besvaret) {
  const mock = createMockSupabase(seed(besvaret))
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const page = await browser.newPage({ viewport: { width: BREDDE, height: 844 }, colorScheme: LYS ? 'light' : 'dark' })
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(FAST)
    await aabnOversigt(page)
    const kort = page.locator('[data-coach-weekly-checkin]')
    const knap = kort.getByRole('button', { name: 'Send svar', exact: true })
    const dagens = page.getByText(/Ingen dagsform i dag|Seneste check-in:/).first()
    const kortY = (await kort.boundingBox()).y
    if (besvaret) {
      assert.equal(await kort.getAttribute('data-coach-weekly-checkin'), '', 'besvaret kort er ikke markeret usvaret')
      if (await dagens.count()) assert.ok((await dagens.boundingBox()).y < kortY, 'besvaret: dagens check-in står før kortet som i dag')
      console.log(`GRØN: ${BREDDE} px · besvaret check-in står som før`)
    } else {
      assert.equal(await kort.getAttribute('data-coach-weekly-checkin'), 'usvaret')
      if (await dagens.count()) assert.ok(kortY < (await dagens.boundingBox()).y, 'usvaret: kortet står før dagens check-in')
      assert.ok(await kort.getByText('Syntetisk kommentar').isVisible(), 'kommentaren er åben uden tryk')
      assert.equal(await page.evaluate(() => window.scrollY + document.documentElement.scrollTop), 0, 'ingen rul')
      const boks = await knap.boundingBox()
      const nav = await page.locator('nav').filter({ hasText: /Forside/ }).last().boundingBox()
      const bund = nav && BREDDE < 768 ? nav.y : 844
      assert.ok(boks.y >= 0 && boks.y + boks.height <= bund, `Send svar ${boks.y + boks.height} ligger over bundmenuen ${bund} uden rul`)
      await page.screenshot({ path: join(UD, `checkin-svar-${BREDDE}${LYS ? '-lys' : ''}.png`), fullPage: false })
      console.log(`GRØN: ${BREDDE} px · usvaret check-in først, kommentar åben, Send svar over bundmenuen (${Math.round(boks.y + boks.height)} af ${bund})`)
    }
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll, fandt ${bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}

async function main() {
  try { await koer(false); await koer(true) } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
}
if (process.argv[1] && process.argv[1].endsWith('coach-checkin-svar-synligt-3013.spec.mjs')) main()
