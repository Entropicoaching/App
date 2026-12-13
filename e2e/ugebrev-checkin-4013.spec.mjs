// ORDRE 4013: coachens ugebrev-udkast viser ugens check-in (ingen readiness_logs). 1280 px, mock, syntetisk.
// Kørsel: E2E_VITE_PORT=5313 E2E_MOCK_PORT=9013 VITE_SUPABASE_URL=http://127.0.0.1:9013 node e2e/ugebrev-checkin-4013.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'

const NU = new Date('2026-12-10T12:00:00Z')
const s = buildSeed({ now: NU }); const t = s.tables
t.readiness_logs = []; t.messages = []
t.weekly_checkin_v1 = [{ athlete_id: ATHLETE_ID, week_start: '2026-12-07', sleep_hours: 7.5, energy: 4, stress: 2, pain: 3, comment: 'Fin uge, men lidt stiv i ryggen.', sent_at: '2026-12-09T08:00:00Z' }]
t.tracking_daily_v1 = [{ athlete_id: ATHLETE_ID, logged_date: '2026-12-09', sleep_quality: 4, pain: 3 }]
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
let kode = 0
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' })
  const p = await ctx.newPage(); p.setDefaultTimeout(15000)
  await p.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await p.clock.setFixedTime(NU)
  await p.goto(APP_URL)
  await p.locator('#athlete-auth-email').fill(COACH_USER.email)
  await p.locator('#athlete-auth-password').fill(COACH_USER.password)
  await p.getByRole('button', { name: 'Log ind' }).click()
  await p.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
  await p.getByRole('button', { name: /Beskeder/ }).first().click()
  const felt = p.locator('[placeholder^="Skriv en besked"]'); await felt.waitFor()
  await p.getByRole('button', { name: /Lav udkast til ugebrev/ }).first().click()
  await p.waitForFunction(() => { const f = document.querySelector('textarea'); return f && f.value.trim().length > 20 })
  const v = await felt.inputValue()
  console.log('UDKAST:\n' + v)
  console.log('Ingen kendte registreringer?', /Ingen kendte registreringer/.test(v))
  await p.screenshot({ path: join(ROOT, 'plan', '4013', 'ugebrev-checkin-1280.png') })
} catch (e) { console.log('FEJL', e.message); kode = 1 } finally {
  await browser.close(); await vite.stop(); await mock.close?.()
}
process.exit(kode)
