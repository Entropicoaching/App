// ORDRE 2704: ny klient. Coachen trykker "Send uge til atleten" paa et udkast, atleten ser ugen i Kost (mock, 390x844 lys, syntetisk data).
// Ingen godkendelser er seedet: godkendelsen skrives af coachens tryk. Mocken har ingen RLS.
// Egen koersel: E2E_VITE_PORT=5280 E2E_MOCK_PORT=8980 VITE_SUPABASE_URL=http://127.0.0.1:8980 node e2e/kost-ny-klient-send-uge-2704.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { krav, atletTilKost, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `72000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// 300 g + 400 g af 150 kcal/100 g = 1050 kcal og 70 g protein pr. dag; klientens maal er sat til det samme, saa ugen ikke er laast.
const snapshot = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
const tal = tekst => (tekst.match(/(\d[\d.]*)\s*af\s*(\d[\d.]*)\s*kcal\s*·\s*(\d[\d.]*)\s*af\s*(\d[\d.]*)\s*g protein/) || []).slice(1).map(x => Number(x.replace(/\./g, '')))

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 1050, protein_target: 70, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)
  // Uge 1 som udkast: plan + version 1 pr. dag, ingen godkendelser.
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(100 + i), athlete_id: klient.id, valid_from: plus(today, i), status: 'godkendt' }
    mock.table('kostplan_v1_plans').push(plan)
    mock.table('kostplan_v1_versions').push({ id: uuid(120 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
      portion_guidance: null, basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 2704', ...structuredClone(snapshot) })
  }

  // Atleten foer Send: Kost er tom.
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  const foerTekst = (await kost.innerText()).replace(/\s+/g, ' ')
  console.log('ATLET FOER:', foerTekst.slice(0, 400))
  krav(!/Fra din kostplan/.test(foerTekst), 'atleten ser kostplan foer Send')
  krav(mock.table('kostplan_v1_approvals').length === 0, 'godkendelser findes foer Send')

  // Coachen: Aabn programmet -> Kost & maal -> Send uge til atleten.
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(15000); c.on('pageerror', e => fejl.push(`coach: ${e.message}`))
  await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch {} }); await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  let tryk = 0
  const klik = async l => { tryk++; await l.click({ timeout: 15000 }) }
  await klik(c.getByRole('button', { name: 'Åbn programmet for Testklient' }))
  await klik(c.getByRole('button', { name: /Kost & mål/ }).first())
  const udkast = c.locator('[data-claude-week]').first(); await udkast.waitFor({ timeout: 20000 })
  console.log('COACH FOER:', (await udkast.innerText()).replace(/\s+/g, ' ').slice(0, 300))
  await klik(c.getByRole('button', { name: 'Send uge til atleten' }))
  await c.getByText(/^Sendt /).first().waitFor({ timeout: 20000 })
  const sendt = (await c.getByText(/^Sendt /).first().innerText())
  console.log(`COACH: ${tryk} tryk; mærke "${sendt}"; godkendelser ${mock.table('kostplan_v1_approvals').length}`)
  krav(mock.table('kostplan_v1_approvals').length === 7, `forventede 7 godkendelser, fandt ${mock.table('kostplan_v1_approvals').length}`)
  krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (coach)')
  await c.screenshot({ path: join(OUT_DIR, '2704-coach-sendt.png') })

  // Atleten ser ugen i Kost efter ny indlaesning.
  await a.reload()
  await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost2 = a.getByRole('region', { name: 'Kost i dag' }); await kost2.waitFor({ timeout: 20000 }); await a.waitForTimeout(2500)
  const efterTekst = (await kost2.innerText()).replace(/\s+/g, ' ')
  console.log('ATLET EFTER:', efterTekst.slice(0, 600))
  krav(/Fra din kostplan/.test(efterTekst), 'atleten ser ikke "Fra din kostplan" efter Send')
  const efter = tal(efterTekst)
  console.log('TAL EFTER:', efter.join('/'))
  krav(efter.length === 4 && efter[0] === 0 && efter[1] > 0, `forventede "0 af X kcal", fandt ${efter}`)
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (atlet)')
  await a.screenshot({ path: join(OUT_DIR, '2704-atlet-ser-uge.png') })
  await actx.close(); await cctx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 2704')
} catch (e) { console.error('FAIL 2704', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
