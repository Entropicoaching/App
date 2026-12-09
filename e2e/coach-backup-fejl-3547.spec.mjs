// ORDRE 3547: coachens sikkerhedskopi fejler synligt (mock svarer fejl paa en tabel, 390 px, lys og moerk, syntetiske data).
// Egen koersel: E2E_VITE_PORT=5547 E2E_MOCK_PORT=8947 VITE_SUPABASE_URL=http://127.0.0.1:8947 node e2e/coach-backup-fejl-3547.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const FEJLTEKST = /Sikkerhedskopien blev ikke lavet\. Én tabel kunne ikke hentes\. Prøv igen\./
const id = n => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function seed() {
  const data = buildSeed(), t = data.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []; t.messages = []; t.video_analyses = []
  t.kostplan_v1_plans = []
  ;['Backup A', 'Backup B'].forEach((navn, i) => t.athletes.push({ id: id(i + 1), user_id: null, name: navn, coach_id: COACH_USER.id, email: `backup${i + 1}@e2e.test`, status: 'active', hidden: false,
    snooze_until: null, competition_date: null, onboarding_completed_at: '2026-09-01T08:00:00Z' }))
  return data
}

async function loginCoach(page) {
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded' })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
}
async function aabnMenu(page) {
  await page.getByRole('button', { name: /^Menu$/ }).first().click()
  await page.getByRole('button', { name: /Sikkerhedskopi/ }).first().waitFor({ state: 'visible', timeout: 10000 })
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    for (const tema of ['dark', 'light']) {
      const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: tema, acceptDownloads: true })
      const page = await ctx.newPage(); page.setDefaultTimeout(90000)
      page.on('pageerror', e => fejl.push(`${tema}: ${e.message}`))
      // Den ventede 500 fra mocken logges af browseren som "Failed to load resource" og tælles ikke som fejl.
      page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(`${tema} console: ${m.text()}`) })
      let downloads = 0; page.on('download', () => { downloads++ })
      if (tema === 'light') { await page.goto(APP_URL, { waitUntil: 'domcontentloaded' }); await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys')) }
      // Mocken svarer 500 paa tabellen meal_logs; alt andet svarer som normalt.
      let ramt = 0
      await page.route(/\/rest\/v1\/meal_logs/, route => { ramt++; route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'mock: tabelfejl', code: 'XX000' }) }) })
      await loginCoach(page)

      await aabnMenu(page)
      const knap = page.getByRole('button', { name: /Sikkerhedskopi/ }).first()
      await knap.click()
      await page.getByText(FEJLTEKST).first().waitFor({ timeout: 30000 })
      assert.ok(ramt >= 1, `[${tema}] fejlen blev ramt (${ramt})`)
      assert.equal(await page.getByText(FEJLTEKST).count() >= 1, true)
      if (tema === 'dark') await page.screenshot({ path: join(OUT_DIR, '3547-backup-fejl-390-moerk.png') })
      if (tema === 'light') await page.screenshot({ path: join(OUT_DIR, '3547-backup-fejl-390-lys.png') })
      await page.waitForTimeout(1500)
      // Knappen slippes igen, og intet er hentet eller stemplet som gemt.
      await page.getByRole('button', { name: /Sikkerhedskopi/ }).first().waitFor({ state: 'visible' })
      assert.equal(await page.getByRole('button', { name: /Sikkerhedskopi/ }).first().isDisabled(), false, `[${tema}] knappen er ikke laast`)
      assert.equal(downloads, 0, `[${tema}] ingen fil hentet`)
      const profil = mock.table('profiles').find(p => p.id === COACH_USER.id)
      assert.ok(!profil?.last_backup_at, `[${tema}] last_backup_at er ikke gemt efter fejlet backup`)
      const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert.ok(bred <= 1, `[${tema}] ingen vandret scroll (${bred} px)`)
      console.log(`[${tema}] fejl vist, kald=${ramt}, downloads=${downloads}, last_backup_at=${profil?.last_backup_at ?? 'ingen'}`)

      // Naar fejlen er væk, virker samme knap igen (ikke staaende i optaget-tilstand).
      await page.unroute(/\/rest\/v1\/meal_logs/)
      const [bk] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Sikkerhedskopi/ }).first().click()])
      assert.match(bk.suggestedFilename(), /^entropi-backup-\d{4}-\d{2}-\d{2}\.json$/)
      await page.waitForTimeout(1000)
      assert.ok(mock.table('profiles').find(p => p.id === COACH_USER.id)?.last_backup_at, `[${tema}] last_backup_at gemmes foerst ved lykket backup`)
      await ctx.close()
      mock.table('profiles').find(p => p.id === COACH_USER.id).last_backup_at = null
    }
    assert.deepEqual(fejl, [], 'ingen browserfejl: ' + fejl.join(' | ').slice(0, 400))
    console.log('PASS')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
