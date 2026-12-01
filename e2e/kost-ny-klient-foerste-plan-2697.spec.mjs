// ORDRE 2697: ny klient uden kostplan. Coachen laver første kostplan med tryk (kladde, aktivér), atleten ser den i Kost (mock, 390x844 lys, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5270 E2E_MOCK_PORT=8970 VITE_SUPABASE_URL=http://127.0.0.1:8970 node e2e/kost-ny-klient-foerste-plan-2697.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `69700000-0000-4000-8000-${String(n).padStart(12, '0')}`
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
let tryk = 0
const klik = async l => { tryk++; await l.click({ timeout: 15000 }) }

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)
  krav(!mock.table('kostplan_v1_plans').length, 'klienten skal starte uden kostplan')

  // Coachen laver første kostplan.
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(15000); c.on('pageerror', e => fejl.push(`coach: ${e.message}`))
  await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch {} }); await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await klik(c.getByRole('button', { name: 'Åbn programmet for Testklient' }))
  await klik(c.getByRole('button', { name: /Kost & mål/ }).first())
  await klik(c.getByText('Ret', { exact: true }).first())
  await klik(c.getByRole('button', { name: 'Åbn kostplan med Frida-fødevarer' })); await c.waitForTimeout(2500)
  for (let m = 0; m < 3; m++) {
    const sel = c.locator(`select[name="template-food-${m}-0"]`)
    const valg = await sel.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean))
    await sel.selectOption(valg[m])
    await c.locator(`input[name="template-grams-${m}-0"]`).fill('250')
  }
  await c.locator('input[name="maintenanceKcal"]').fill('2600')
  const fedt = c.locator('input[name="fat"]'); if (await fedt.count()) await fedt.fill('70')
  const prot = c.locator('input[name="protein"]'); if (await prot.count()) await prot.fill('160')
  await klik(c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }))
  await klik(c.getByRole('button', { name: 'Gem som kladde' })); await c.getByText('Kladde gemt.').waitFor()
  await klik(c.getByRole('button', { name: 'Aktivér for atleten' })); await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 20000 })
  console.log(`coach: ${tryk} tryk fra atletsiden`)
  await c.screenshot({ path: join(OUT_DIR, '2697-coach-aktiveret.png') })
  const planer = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === klient.id)
  krav(planer.length > 0, 'ingen kostplan_v1_plans for klienten efter aktivering')
  krav(mock.table('kostplan_v1_approvals').length > 0, 'ingen godkendelse efter aktivering')
  await cctx.close()

  // Atleten opretter login og ser planen i Kost.
  const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), a = await actx.newPage()
  a.setDefaultTimeout(15000); a.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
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
  await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = a.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ timeout: 20000 }); await a.waitForTimeout(2500)
  const tekst = await kost.innerText()
  console.log('ATLET-KOST:', tekst.replace(/\s+/g, ' ').slice(0, 500))
  await a.screenshot({ path: join(OUT_DIR, '2697-atlet-kost.png') })
  krav(/0 af 2\.600 kcal · 0 af 160 g protein/.test(tekst) && /Fra din kostplan/.test(tekst), `atleten ser ikke dagens plan: ${tekst.slice(0, 300)}`)
  krav(/Morgenmad som planlagt/.test(tekst) && /Frokost som planlagt/.test(tekst) && /Aftensmad som planlagt/.test(tekst), `måltider mangler: ${tekst.slice(0, 300)}`)
  krav(/protein/i.test(tekst), 'protein vises ikke i Kost i dag')
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await actx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 2697')
} catch (e) { console.error('FAIL 2697', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
