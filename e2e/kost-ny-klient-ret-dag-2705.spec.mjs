// ORDRE 2705: ny klient. Atleten logger Morgenmad, coachen retter dagen i Kost & maal ("Ret denne dag", Frokost byttes, Aktiver), atleten ser den nye Frokost og Morgenmad staar urort (mock, 390x844 lys, syntetisk data).
// Plan kun som enkeltdag giver ingen uge i coachens Kost & maal (claudeWeekModel.mjs:43), saa "Ret denne dag" kraever en sendt uge: ugen seedes som i 2704 og coachen sender den.
// Egen koersel: E2E_VITE_PORT=5275 E2E_MOCK_PORT=8975 VITE_SUPABASE_URL=http://127.0.0.1:8975 node e2e/kost-ny-klient-ret-dag-2705.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { krav, atletTilKost, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
import { APP_URL } from './harness.mjs'

const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snapshot = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }, { grams: 50, food: food(FOODS[1]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 1425, protein_target: 95, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(100 + i), athlete_id: klient.id, valid_from: plus(today, i), status: 'godkendt' }
    mock.table('kostplan_v1_plans').push(plan)
    mock.table('kostplan_v1_versions').push({ id: uuid(120 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
      portion_guidance: null, basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 2705', ...structuredClone(snapshot) })
  }
  // Coachen sender ugen (som 2704), atleten logger Morgenmad.
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(15000); c.on('pageerror', e => fejl.push(`coach: ${e.message}`))
  await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch {} }); await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: 'Åbn programmet for Testklient' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByRole('button', { name: 'Send uge til atleten' }).click({ timeout: 20000 })
  await c.getByText(/^Sendt /).first().waitFor({ timeout: 20000 })
  krav(mock.table('kostplan_v1_approvals').length === 7, `forventede 7 godkendelser, fandt ${mock.table('kostplan_v1_approvals').length}`)
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).click({ timeout: 15000 })
  await kost.getByText(/Spist: Morgenmad/).waitFor({ timeout: 15000 }); await a.waitForTimeout(1500)
  const loggetFoer = JSON.stringify(mock.table('meal_logs').filter(r => r.athlete_id === klient.id))
  krav(mock.table('meal_logs').filter(r => r.athlete_id === klient.id).length === 1, 'forventede én Morgenmad-række før rettelsen')

  // Coachen retter dagen: Ret denne dag, byt Frokost, Aktiver.
  await c.reload(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: 'Åbn programmet for Testklient' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  const li = c.locator('[data-claude-week] li[data-day]').first()
  await li.waitFor({ timeout: 20000 })
  await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    // 4198: Ret denne dag retter gram under dagen; den udfyldte editor ligger bag Flere rettelser.
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
  await c.getByText('Plandato', { exact: true }).waitFor({ timeout: 15000 }); await c.waitForTimeout(1500)
  const sel = c.locator('select[name="template-food-1-0"]')
  const foer = await sel.inputValue()
  const valg = await sel.locator('option').evaluateAll(o => o.map(x => ({ v: x.value, t: x.text })).filter(x => x.v))
  const nyt = valg.find(x => x.v !== foer)
  await sel.selectOption(nyt.v)
  await c.locator('input[name="maintenanceKcal"]').fill('2400'); await c.locator('input[name="fat"]').fill('70')
  await c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }).click()
  await c.getByRole('button', { name: 'Gem som kladde' }).click({ timeout: 15000 }); await c.getByText('Kladde gemt.').waitFor({ timeout: 15000 })
  await c.getByRole('button', { name: 'Aktivér for atleten' }).click(); await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 20000 })
  await c.screenshot({ path: join(OUT_DIR, '2705-coach-ret-dag.png') })
  await cctx.close()

  // Atleten ser den nye Frokost; Morgenmad staar urort.
  await a.reload(); await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost2 = a.getByRole('region', { name: 'Kost i dag' }); await kost2.waitFor({ timeout: 20000 }); await a.waitForTimeout(2500)
  const tekst = await kost2.innerText()
  console.log('ATLET:', tekst.replace(/\s+/g, ' ').slice(0, 500))
  const foerNavn = valg.find(x => x.v === foer).t
  const linjer = tekst.split('\n'), frokostRet = linjer[linjer.indexOf('Frokost som planlagt') + 1] ?? ''
  krav(frokostRet.startsWith(nyt.t), `Frokost viser ikke det byttede maaltid ${nyt.t}: ${tekst.slice(0, 400)}`)
  krav(!frokostRet.includes(foerNavn), `gammel frokostret staar stadig: ${frokostRet}`)
  krav(/Logget: Morgenmad/.test(tekst) && /Logget i dag\s+Morgenmad/.test(tekst) && /I dag 375 af/.test(tekst), `det loggede Morgenmad staar ikke uroert: ${tekst.slice(0, 300)}`)
  krav(JSON.stringify(mock.table('meal_logs').filter(r => r.athlete_id === klient.id)) === loggetFoer, 'meal_logs er aendret af rettelsen')
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll paa 390 px (atlet)')
  await a.screenshot({ path: join(OUT_DIR, '2705-atlet-ny-frokost.png') })
  await actx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log(`PASS 2705 (${foerNavn} -> ${nyt.t})`)
} catch (e) { console.error('FAIL 2705', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
