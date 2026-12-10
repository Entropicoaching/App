// ORDRE 3490: coachen tager sikkerhedskopi og traeningseksport, og kostlisten med over 1000 planraekker viser alle kostklienter (mock, 390 px, lys og moerk, syntetiske data).
// Egen koersel: E2E_VITE_PORT=5490 E2E_MOCK_PORT=8990 VITE_SUPABASE_URL=http://127.0.0.1:8990 node e2e/coach-eksport-og-kostliste-3490.spec.mjs
import assert from 'node:assert/strict'
import { readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const FORNAVNE = ['Kost A', 'Kost B', 'Kost C', 'Kost D']
const FILLER = 1100
const id = (blok, n) => `${blok}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const dagOm = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date(Date.now() + n * 86400000))

function seed() {
  const data = buildSeed(), t = data.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []; t.messages = []; t.video_analyses = []
  t.kostplan_v1_plans = []
  // Over 1000 kladder (forslag) til foerste klient fylder foerste side.
  for (let n = 1; n <= FILLER; n++) t.kostplan_v1_plans.push({ id: id('0', n), athlete_id: id('a', 1), valid_from: dagOm(-(n % 20)), status: 'forslag' })
  FORNAVNE.forEach((navn, i) => {
    t.athletes.push({ id: id('a', i + 1), user_id: null, name: navn, coach_id: COACH_USER.id, email: `kost${i + 1}@e2e.test`, status: 'active', hidden: false,
      snooze_until: null, competition_date: null, onboarding_completed_at: '2026-09-01T08:00:00Z' })
    // Den sendte uge er slut (3 dage siden), saa coachen skal se 'Mangler ny kostuge'. Den ligger sidst i id-raekkefoelgen: uden sideloesning ligger den efter raekke 1000.
    t.kostplan_v1_plans.push({ id: id('f', i + 1), athlete_id: id('a', i + 1), valid_from: dagOm(-3), status: 'godkendt' })
  })
  return data
}

const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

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
  const mock = createMockSupabase(seed(), { maxRows: 1000 })
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    assert.ok(mock.table('kostplan_v1_plans').length > 1000, 'mocken har over 1000 planraekker')
    for (const tema of ['dark', 'light']) {
      const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: tema, acceptDownloads: true })
      const page = await ctx.newPage(); page.setDefaultTimeout(90000)
      page.on('pageerror', e => fejl.push(`${tema}: ${e.message}`))
      page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(`${tema} console: ${m.text()}`) })
      if (tema === 'light') { await page.goto(APP_URL, { waitUntil: 'domcontentloaded' }); await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys')) }
      await loginCoach(page)

      // Kostlisten: alle fire kostklienter, ogsaa dem hvis sendte uge ligger efter raekke 1000.
      await page.getByText(/Ugen · ny uge/).first().waitFor({ timeout: 30000 })
      await page.waitForTimeout(1500)
      const forside = await tekst(page)
      const antal = Number((/Ugen · ny uge (\d+)/.exec(forside) || [])[1] ?? -1)
      console.log(`[${tema}] Ugen, ny uge: ${antal}`)
      if (antal !== FORNAVNE.length) console.log('FORSIDE:', forside.slice(0, 2500))
      assert.equal(antal, FORNAVNE.length, `[${tema}] alle ${FORNAVNE.length} kostklienter skal ses, fandt ${antal}`)
      if (tema === 'dark') await page.screenshot({ path: join(OUT_DIR, '3490-kostliste-390-moerk.png'), fullPage: true })

      // Sikkerhedskopi: filen indeholder tabellerne, og last_backup_at gemmes paa coachens profil.
      await aabnMenu(page)
      const [bk] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Sikkerhedskopi/ }).first().click()])
      assert.match(bk.suggestedFilename(), /^entropi-backup-\d{4}-\d{2}-\d{2}\.json$/)
      const sti = join(tmpdir(), `eksport-3490-${process.pid}-${tema}-bk.json`)
      await bk.saveAs(sti)
      const backup = JSON.parse(readFileSync(sti, 'utf8')); rmSync(sti, { force: true })
      assert.ok(Array.isArray(backup.tables?.athletes) && backup.tables.athletes.length === FORNAVNE.length, `[${tema}] backup har ${FORNAVNE.length} atleter`)
      assert.ok(Object.keys(backup.tables).length >= 15, `[${tema}] backup har alle 15 tabeller (${Object.keys(backup.tables).length})`)
      await page.waitForTimeout(1000)
      const profil = mock.table('profiles').find(p => p.id === COACH_USER.id)
      assert.ok(profil?.last_backup_at, `[${tema}] last_backup_at er gemt efter lykket backup`)
      console.log(`[${tema}] backup ${bk.suggestedFilename()} tabeller=${Object.keys(backup.tables).length} last_backup_at=${profil.last_backup_at}`)

      // Traeningseksport.
      await page.keyboard.press('Escape').catch(() => {})
      if (!(await page.getByRole('button', { name: /Træningsdata/ }).first().isVisible().catch(() => false))) await aabnMenu(page)
      const [tr] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Træningsdata/ }).first().click()])
      assert.match(tr.suggestedFilename(), /^entropi-traening-\d{4}-\d{2}-\d{2}\.json$/)
      const sti2 = join(tmpdir(), `eksport-3490-${process.pid}-${tema}-tr.json`)
      await tr.saveAs(sti2)
      const traening = JSON.parse(readFileSync(sti2, 'utf8')); rmSync(sti2, { force: true })
      assert.equal(traening.athletes.length, FORNAVNE.length, `[${tema}] traeningseksport har alle atleter`)
      console.log(`[${tema}] traening ${tr.suggestedFilename()} atleter=${traening.athletes.length}`)
      if (tema === 'light') await page.screenshot({ path: join(OUT_DIR, '3490-menu-390-lys.png') })
      const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert.ok(bred <= 1, `[${tema}] ingen vandret scroll (${bred} px)`)
      await ctx.close()
    }
    assert.deepEqual(fejl, [], 'ingen browserfejl: ' + fejl.join(' | ').slice(0, 400))
    console.log('PASS')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
