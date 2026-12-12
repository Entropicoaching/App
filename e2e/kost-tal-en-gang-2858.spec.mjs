// ORDRE 2858: dagens kcal står én gang i Kost, og det gamle kostkort ligger ikke under det nye Kost i dag (mock, 390x844 lys, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5280 E2E_MOCK_PORT=8980 VITE_SUPABASE_URL=http://127.0.0.1:8980 node e2e/kost-tal-en-gang-2858.spec.mjs
// Med FOER=1 tages kun skærmbilledet (til før/efter); ellers kontrolleres teksten.
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { MOBILE, krav, coachLavPlan, atletTilKost } from './ny-klient-kost-hjaelp-2700.mjs'
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `69700000-0000-4000-8000-${String(n).padStart(12, '0')}`
const FOER = process.env.FOER === '1'

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
  const { cctx } = await coachLavPlan({ browser, mock, navn: 'Testklient', fejl, skaermbillede: join(OUT_DIR, '2858-coach.png') })
  await cctx.close()
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  await kost.getByRole('button', { name: /Alt som planlagt/ }).click()
  await a.waitForTimeout(2500)
  await a.getByRole('button', { name: 'Uge og indkøb' }).click()
  await a.waitForTimeout(2500)
  const tekst = (await a.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log('KOST:', tekst.slice(0, 1500))
  await a.screenshot({ path: join(OUT_DIR, `2858-kost-${FOER ? 'foer' : 'efter'}.png`), fullPage: true })
  if (!FOER) {
    const kcalTal = tekst.match(/\d[\d.]* af 2\.(?:600|599,5) kcal/g) || []
    krav(kcalTal.length === 1, `dagens energi skal stå én gang som "X af 2.600 kcal", fandt ${kcalTal.length}: ${kcalTal.join(' | ')}`)
    krav(/Tilbage i dag/.test(tekst), 'Tilbage i dag mangler')
    krav(!/Dagens kostvane[^.]*Energi \d/.test(tekst) && !/Energi \d[\d.]* af 2\.(?:600|599,5)/.test(tekst), 'Dagens kostvane gentager energien')
    krav(!/Registreret indtag Energi/.test(tekst), 'Registreret indtag gentager energien')
    krav(!/Dit næste måltid/.test(tekst), 'det gamle kostkort står under det nye')
    // Din vægt bliver under Uge og indkøb: to src-prøver (upcomingPlan, waterDayLog) læser vægtfeltet der.
    krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  }
  await actx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 2858')
} catch (e) { console.error('FAIL 2858', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
