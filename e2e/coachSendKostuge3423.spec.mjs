// ORDRE 3423: coachen sender kostugen ("Send uge til atleten"), atleten ser planen i Kost i dag og logger et maaltid fra den, coachens kostlinje viser loggen (mock, 390x844, syntetisk data).
// Ingen godkendelser er seedet: godkendelsen skrives af coachens tryk. Mocken har ingen RLS.
// Egen koersel: E2E_VITE_PORT=5423 E2E_MOCK_PORT=8423 VITE_SUPABASE_URL=http://127.0.0.1:8423 node e2e/coachSendKostuge3423.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { krav, atletTilKost, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MAIL = 'klient3423@e2e.test'
const KODE = 'e2e-pass-klient-3423'
const NAVN = 'Testklient 3423'
const uuid = n => `34230000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 },
  source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
// 300 g + 400 g af 150 kcal/100 g = 1050 kcal og 70 g protein pr. dag; klientens maal er det samme, saa ugen ikke er laast.
const snapshot = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Frokost', portions: [{ grams: 300, food: food('syn:frokost', 'Syntetisk frokostret') }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food('syn:aften', 'Syntetisk aftensret') }] }] })
// "0 af 2.599,5 kcal · 0 af 156 g protein" -> [0, 2599.5, 0, 156] (dansk tusindtals-punktum og decimalkomma).
const tal = tekst => (tekst.match(/([\d.,]+)\s*af\s*([\d.,]+)\s*kcal\s*·\s*([\d.,]+)\s*af\s*([\d.,]+)\s*g protein/) || []).slice(1).map(x => Number(x.replace(/\./g, '').replace(',', '.')))

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: NAVN, email: MAIL, kcal_target: 1050, protein_target: 70, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)
  // Uge som udkast: plan + version 1 pr. dag, ingen godkendelser.
  for (let i = 0; i < 7; i++) {
    const plan = { id: uuid(100 + i), athlete_id: klient.id, valid_from: plus(today, i), status: 'godkendt' }
    mock.table('kostplan_v1_plans').push(plan)
    mock.table('kostplan_v1_versions').push({ id: uuid(120 + i), plan_id: plan.id, version_no: 1, effective_from: plan.valid_from,
      portion_guidance: null, basis_as_of: plus(today, -1), rationale: 'Syntetisk uge til 3423', ...structuredClone(snapshot) })
  }

  // 1. Atleten foer Send: Kost viser ingen plan.
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  krav(!/Fra din kostplan/.test(await kost.innerText()), 'atleten ser kostplan foer Send')
  krav(mock.table('kostplan_v1_approvals').length === 0, 'godkendelser findes foer Send')

  // 2. Coachen sender ugen.
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(15000); c.on('pageerror', e => fejl.push(`coach: ${e.message}`))
  await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch {} }); await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.locator('[data-claude-week]').first().waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: 'Send uge til atleten' }).click()
  await c.getByText(/^Sendt /).first().waitFor({ timeout: 20000 })
  krav(mock.table('kostplan_v1_approvals').length === 7, `forventede 7 godkendelser, fandt ${mock.table('kostplan_v1_approvals').length}`)
  krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (coach, efter Send)')
  await c.screenshot({ path: join(OUT_DIR, '3423-coach-sendt.png') })

  // 3. Atleten ser planen i Kost i dag efter ny indlaesning.
  await a.reload()
  await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost2 = a.getByRole('region', { name: 'Kost i dag' }); await kost2.waitFor({ timeout: 20000 }); await a.waitForTimeout(2500)
  const foerTekst = (await kost2.innerText()).replace(/\s+/g, ' ')
  krav(/Fra din kostplan/.test(foerTekst), `atleten ser ikke "Fra din kostplan" efter Send: ${foerTekst.slice(0, 300)}`)
  const foer = tal(foerTekst)
  krav(foer.length === 4 && foer[0] === 0 && foer[2] === 0 && foer[1] > 0, `forkert startstand: ${foer}`)
  await a.screenshot({ path: join(OUT_DIR, '3423-atlet-ser-uge.png') })

  // 4. Atleten logger Frokost fra planen.
  await kost2.getByRole('button', { name: 'Frokost: spist som planlagt' }).click({ timeout: 15000 })
  await kost2.getByText(/Spist: Frokost/).first().waitFor({ timeout: 15000 })
  await a.waitForTimeout(1500)
  const efter = tal(await kost2.innerText())
  console.log(`ATLET: foer ${foer.join('/')}, efter ${efter.join('/')}`)
  krav(efter[0] > 0 && efter[2] > 0 && efter[1] === foer[1], `kcal og protein steg ikke: ${efter}`)
  krav(!(await kost2.getByRole('button', { name: 'Frokost: spist som planlagt' }).count()), 'Frokost kan logges igen')
  const raekker = mock.table('meal_logs').filter(r => r.athlete_id === klient.id)
  krav(raekker.length === 1 && raekker[0].meal === 'Frokost' && Number(raekker[0].kcal) > 0, `forventede én Frokost-række, fandt ${JSON.stringify(raekker)}`)
  krav(Math.abs(Number(raekker[0].kcal) - efter[0]) <= 1, `loggens kcal ${raekker[0].kcal} passer ikke med Kost ${efter[0]}`)
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (atlet)')
  await a.screenshot({ path: join(OUT_DIR, '3423-atlet-logget.png') })
  await actx.close()

  // 5. Coachens kostlinje viser loggen efter ny indlaesning.
  await c.reload(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByText('Seneste kostlog: i dag').waitFor({ timeout: 15000 })
  await c.waitForTimeout(2500)
  const coachTekst = (await c.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log('COACH:', coachTekst.match(/Seneste kostlog[^]{0,400}/)?.[0])
  krav(coachTekst.includes(`1 af 7 dage med log · ${efter[0].toLocaleString('da-DK')} kcal registreret`), `coachen ser ikke atletens ${efter[0]} kcal`)
  krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (coach, kostlog)')
  await c.screenshot({ path: join(OUT_DIR, '3423-coach-kostlog.png') })
  await cctx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 3423')
} catch (e) { console.error('FAIL 3423', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
