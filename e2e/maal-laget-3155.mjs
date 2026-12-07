// ORDRE 3155: maaler gentagelser mellem Kost i dag og laget (mock, syntetisk atlet, 390 px).
// Koersel: E2E_VITE_PORT=5355 E2E_MOCK_PORT=8955 VITE_SUPABASE_URL=http://127.0.0.1:8955 node e2e/maal-laget-3155.mjs <navn>
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { coachLavPlan, atletTilKost } from './ny-klient-kost-hjaelp-2700.mjs'
const MAIL = 'klient@e2e.test', KODE = 'e2e-pass-klient-1'
const uuid = n => `69700000-0000-4000-8000-${String(n).padStart(12, '0')}`
const navn = process.argv[2] || 'foer'
const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
  const { cctx } = await coachLavPlan({ browser, mock, navn: 'Testklient', fejl, skaermbillede: join(OUT_DIR, '3155-coach.png') })
  await cctx.close()
  const { actx, a: page } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  await page.getByRole('button', { name: 'Uge og indkøb' }).click()
  await page.waitForSelector('[data-kost-detaljer="aaben"]')
  await page.waitForTimeout(2500)
  const r = await page.evaluate(() => {
    const items = root => [...root.querySelectorAll('button,input,select')].filter(e => e.offsetParent).map(e => (e.tagName + ':' + (e.getAttribute('aria-label') || e.textContent || e.placeholder || '')).trim().slice(0, 70))
    const kort = document.querySelector('[data-kost-i-dag]'), lag = document.querySelector('[data-kost-detaljer]')
    const a = items(kort), b = items(lag)
    const vand = [...document.querySelectorAll('section,div')].filter(e => /^Vand/.test(e.getAttribute('aria-label') || '')).length
    return { kortAntal: a.length, lagAntal: b.length, faelles: b.filter(x => a.includes(x)), lag: b, kort: a, lagHoejde: Math.round(lag.getBoundingClientRect().height), sideHoejde: document.documentElement.scrollHeight, vand }
  })
  console.log(JSON.stringify(r, null, 1))
  await page.screenshot({ path: `C:/Users/nugga/Hara/plan/3155/${navn}-390.png`, fullPage: true })
  await actx.close()
} finally { await browser.close(); await vite.stop(); await mock.close?.() }
process.exit(0)
