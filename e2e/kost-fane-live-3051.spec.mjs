// ORDRE 3051: atleten er logget ind uden kostplan. Coachen aktiverer første kostplan, mens atletens app er åben.
// Kost-fanen og "Log mad" kommer, når appen kommer i forgrunden, uden genindlæsning (mock, 390x844 lys, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5271 E2E_MOCK_PORT=8971 VITE_SUPABASE_URL=http://127.0.0.1:8971 node e2e/kost-fane-live-3051.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR, APP_URL } from './harness.mjs'
import { MOBILE, krav, coachLavPlan } from './ny-klient-kost-hjaelp-2700.mjs'
const MAIL = 'klient3051@e2e.test'
const KODE = 'e2e-pass-klient-3051'
const uuid = n => `30510000-0000-4000-8000-${String(n).padStart(12, '0')}`

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })

  // Atleten opretter login og går guiden igennem, før coachen har aktiveret noget.
  const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), a = await actx.newPage()
  a.setDefaultTimeout(15000); a.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
  let navigationer = 0
  a.on('framenavigated', f => { if (f === a.mainFrame()) navigationer++ })
  await a.goto(APP_URL)
  await a.getByText('Opret her').click({ timeout: 15000 })
  await a.locator('#athlete-auth-email').fill(MAIL); await a.locator('#athlete-auth-password').fill(KODE)
  await a.getByRole('button', { name: /Opret konto/ }).click()
  await a.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
  for (let i = 0; i < 8; i++) {
    const v = a.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
    if (!(await v.count())) break
    await v.first().click(); await a.waitForTimeout(500)
  }
  const spring = a.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click().catch(() => {})
  const loggetInd = Date.now()
  await a.waitForTimeout(1500)
  const kostFane = a.getByRole('button', { name: 'Kost', exact: true })
  // En klient med program får "Log mad" i dagens kort; en ren kostklient får "Åbn kost" på Hjem (ordre 2370).
  const logMad = a.getByRole('button', { name: /^(Log mad|Åbn kost)$/ })
  krav(!(await kostFane.count()), 'Kost-fanen vises før coachen har aktiveret en kostplan')
  krav(!(await logMad.count()), '"Log mad" eller "Åbn kost" vises før coachen har aktiveret en kostplan')
  await a.evaluate(() => { window.__e2e3051 = 'samme side' })
  const foerNav = navigationer
  await a.screenshot({ path: join(OUT_DIR, '3051-atlet-foer.png') })

  // Coachen aktiverer første kostplan, mens atletens app er åben.
  const { cctx } = await coachLavPlan({ browser, mock, navn: 'Testklient', fejl })
  krav(mock.table('kostplan_v1_plans').some(p => p.athlete_id === uuid(900)), 'ingen kostplan efter aktivering')
  await cctx.close()

  // Grænsen er én læsning pr. 60 s; login-læsningen tæller med.
  const vent = 61000 - (Date.now() - loggetInd)
  if (vent > 0) await a.waitForTimeout(vent)
  await a.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')) })
  await kostFane.first().waitFor({ timeout: 15000 })
  await logMad.first().waitFor({ timeout: 15000 })
  console.log('HJEM-KOST:', await logMad.first().innerText())
  krav(await a.evaluate(() => window.__e2e3051) === 'samme side', 'siden blev genindlæst')
  krav(navigationer === foerNav, `siden navigerede ${navigationer - foerNav} gange`)
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await a.screenshot({ path: join(OUT_DIR, '3051-atlet-efter.png') })
  await kostFane.first().click()
  await a.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 20000 })
  await actx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 3051')
} catch (e) { console.error('FAIL 3051', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
