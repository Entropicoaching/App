// ORDRE 2969 · Indbakkens række viser "Check-in uge NN", når atleten har sendt ugens check-in efter coachens sidste åbning.
// Et tryk åbner atleten; bagefter er linjen væk. Syntetisk coach og atlet, mock (ingen RLS), Chromium.
// Kørsel: E2E_VITE_PORT=5969 E2E_MOCK_PORT=8969 VITE_SUPABASE_URL=http://127.0.0.1:8969 [E2E_BREDDE=1280] node e2e/coach-indbakke-checkin-2969.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const BREDDE = Number(process.env.E2E_BREDDE || 390)
const FAST = new Date('2026-12-06T09:00:00Z')

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-2969-4969-8969-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk besked',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = []
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: null, sent_at: '2026-12-05T18:00:00Z' },
  ]
  return s
}

async function aabnIndbakke(page) {
  const knap = page.getByRole('button', { name: /COACH BRIEFING/i })
  if (await knap.count()) await knap.last().click(); else await page.getByText(/COACH BRIEFING/i).first().click()
  await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: BREDDE, height: 844 }, colorScheme: 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    await aabnIndbakke(page)
    const raekker = page.locator('[data-coach-action]').filter({ hasText: /ulæst/ })
    await raekker.first().waitFor({ state: 'visible', timeout: 30000 })
    const linje = page.locator(`[data-coach-checkin="${ATHLETE_ID}"]`)
    await linje.waitFor({ state: 'visible', timeout: 15000 })
    // Ordre 3055: seedets uge har ét pas og intet log, så linjen siger det.
    assert.match(await linje.innerText(), /^Check-in uge 49 · 0 af 1 pas logget$/)
    assert.equal(await raekker.count(), 1, 'ingen ny række')
    assert.match(await raekker.first().innerText(), /1 ulæst besked/, 'ulæst-tallet er uændret')
    await page.screenshot({ path: join(process.env.E2E_2969_OUT || OUT_DIR, `coach-indbakke-checkin-2969-${BREDDE}.png`), fullPage: false })
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll, fandt ${bred}px`)
    // Et tryk åbner atleten på Oversigt og gemmer coachens åbning.
    await linje.click()
    await page.getByRole('button', { name: /Tilbage/i }).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(800)
    const gemt = mock.table('coach_signal_actions').find(r => r.detector === 'entropi2_checkin_set' && r.athlete_id === ATHLETE_ID)
    assert.ok(gemt?.acknowledged_at, 'åbningen er gemt som markør')
    // Tilbage i Indbakken er linjen væk.
    await page.goto(APP_URL)
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    await aabnIndbakke(page)
    await raekker.first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(1500)
    assert.equal(await page.locator('[data-coach-checkin]').count(), 0, 'linjen er væk efter åbningen')
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${BREDDE} px · Check-in uge 49 vist, ingen ny række, væk efter åbning`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-indbakke-checkin-2969.spec.mjs')) main()
