// ORDRE 4197: coachen trykker "Generér næste uge" i mocken og ser næste uges dage, øvelser, sæt og kg (390 px).
// Kun syntetiske data (Testatlet fra fixtures). Udkastet gemmes ikke; scriptet tjekker, at ingen uge 2 er skrevet.
// Kør: E2E_VITE_PORT=5197 E2E_MOCK_PORT=8197 VITE_SUPABASE_URL=http://127.0.0.1:8197 node e2e/naeste-uge-udkast-4197.skaerm.mjs <mappe>
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { ATHLETE_ID, COACH_USER, SESSION_ID, WEEK_ID, buildSeed } from './fixtures.mjs'

const ud = process.argv[2]; mkdirSync(ud, { recursive: true })
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

const s = buildSeed()
const PAS2 = 'e4197000-0000-4000-8000-000000000002'
s.tables.sessions = [{ ...s.tables.sessions[0], title: 'Dag 1 Squat', weekday: 0 },
  { id: PAS2, week_id: WEEK_ID, title: 'Dag 2 Bænk', session_order: 2, weekday: 3, athlete_rating: null, athlete_comment: null }]
s.tables.exercises = [
  { ...s.tables.exercises[0], sets: 4, reps: '5', recommended_weight: 80 },
  { id: 'e4197000-0000-4000-8000-000000000011', session_id: SESSION_ID, name: 'Rumænsk dødløft', sets: 3, reps: '8', intensity: 'RPE 7', note: null, exercise_order: 2, recommended_weight: 70 },
  { id: 'e4197000-0000-4000-8000-000000000012', session_id: PAS2, name: 'Bænkpres', sets: 4, reps: '6', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 55 },
  { id: 'e4197000-0000-4000-8000-000000000013', session_id: PAS2, name: 'Rows', sets: 3, reps: '10', intensity: null, note: null, exercise_order: 2, recommended_weight: 40 },
]
// Squat føltes let (RPE 6,5 mod plan 8): udkastet lægger 2,5 kg på.
s.tables.exercise_logs = [1, 2, 3].map(i => ({ id: `e4197000-0000-4000-8000-00000000010${i}`, exercise_id: s.tables.exercises[0].id, athlete_id: ATHLETE_ID,
  set_number: i, weight: 80, reps_completed: 5, note: null, rpe_actual: 6.5, rpe_planned: 8, skipped: false, logged_at: new Date().toISOString() }))

const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await ctx.newPage(); page.setDefaultNavigationTimeout(120000)
  const sideFejl = []; page.on('pageerror', e => sideFejl.push(e.message))
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
  const knap = page.getByRole('button', { name: /Generér næste uge/ })
  await knap.waitFor({ timeout: 40000 })
  await knap.click()
  const panel = page.locator('[data-udkast-dage="4197"]')
  await panel.waitFor({ timeout: 20000 })
  const status = page.getByRole('status').filter({ hasText: /Udkast: uge 2/ })
  await status.scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(ud, '4197-udkast-390.png') })
  await status.evaluate(el => el.scrollIntoView({ block: 'start' }))
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(ud, '4197-udkast-dage-390.png') })
  await page.screenshot({ path: join(ud, '4197-udkast-hele-390.png'), fullPage: true })
  const tekst = await panel.innerText()
  console.log(tekst)
  kraev(/Mandag · Dag 1 Squat/.test(tekst) && /Torsdag · Dag 2 Bænk/.test(tekst), 'dagene står i udkastet')
  kraev(/Squat: 4 × 5 · 82,5 kg · RPE 8/.test(tekst), 'Squat har sæt, reps og ny vægt')
  kraev(/Bænkpres: 4 × 6 · 55 kg · RPE 8/.test(tekst) && /Rows: 3 × 10 · 40 kg/.test(tekst), 'Bænkpres og Rows står med sæt og kg')
  kraev(!(await page.getByText('Udkastet kunne ikke dannes').count()), 'ingen fejltekst')
  kraev(!mock.table('weeks').some(w => w.week_number === 2), 'udkastet er ikke gemt af sig selv')
  kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
  kraev(sideFejl.length === 0, `ingen sidefejl ${sideFejl.join(' | ')}`)
} finally {
  await browser.close(); await vite.stop(); await mock.close()
}
console.log(fejl ? `FEJL ${fejl}` : 'ALT OK')
process.exit(fejl ? 1 : 0)
