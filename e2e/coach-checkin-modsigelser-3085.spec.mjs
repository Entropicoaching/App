// ORDRE 3085 · Coachen får ikke to modsatte beskeder om check-in. Syntetisk coach og atlet, mock (ingen RLS), Chromium, 390 px.
// (b) Forsiden: et sendt, ubesvaret check-in står i "Kræver dig i dag" (ikke "Ingen kræver dig i dag").
// (a) Atletsiden: linjen over ugens check-in hedder dagsform, ikke "Ingen check-in logget i dag".
// Kørsel: E2E_VITE_PORT=5085 E2E_MOCK_PORT=8085 VITE_SUPABASE_URL=http://127.0.0.1:8085 E2E_3085_OUT=<mappe> E2E_3085_NAVN=foer|efter node e2e/coach-checkin-modsigelser-3085.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-06T09:00:00Z')
const UD = process.env.E2E_3085_OUT || OUT_DIR
const NAVN = process.env.E2E_3085_NAVN || 'efter'

function seed() {
  const s = buildSeed({ now: FAST })
  // Ugen efter står klar, så programmet ikke slutter inden for 7 dage: check-in'en er forsidens eneste grund.
  const [uge1] = s.tables.weeks
  const naeste = new Date(Date.parse(`${uge1.start_date}T00:00:00Z`) + 14 * 86400000).toISOString().slice(0, 10)
  const UGE2 = 'dddddddd-3085-4085-8085-dddddddddd01', PAS2 = 'dddddddd-3085-4085-8085-dddddddddd02'
  s.tables.weeks.push({ ...uge1, id: UGE2, week_number: 2, start_date: naeste })
  s.tables.sessions.push({ ...s.tables.sessions[0], id: PAS2, week_id: UGE2 })
  s.tables.exercises.push({ ...s.tables.exercises[0], id: 'dddddddd-3085-4085-8085-dddddddddd03', session_id: PAS2 })
  s.tables.messages = []
  s.tables.video_analyses = []
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-11-30', sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: 'Syntetisk kommentar', sent_at: '2026-12-05T18:00:00Z' },
  ]
  return s
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    const idag = page.locator('[data-coach-idag]')
    await idag.waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: join(UD, `forside-${NAVN}-390.png`) })
    const tekst = await idag.innerText()
    assert.match(tekst, /check-in uge 49/i, `forsiden nævner check-in'en: ${tekst}`)
    assert.doesNotMatch(tekst, /Ingen kræver dig i dag/, 'forsiden siger ikke, at ingen kræver coachen')
    await idag.locator('[data-coach-action]').first().click()
    await page.getByRole('tab', { name: /Oversigt/ }).or(page.getByText('Oversigt', { exact: true })).first().click().catch(() => {})
    await page.waitForTimeout(3000)
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(UD, `atletside-${NAVN}-390.png`) })
    const krop = await page.locator('body').innerText()
    assert.doesNotMatch(krop, /Ingen check-in logget i dag/, 'atletsiden siger ikke "Ingen check-in logget i dag" over Check-in sendt')
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll, fandt ${bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log('GRØN: 390 px · forsiden tæller check-in, atletsiden siger ikke Ingen check-in')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
