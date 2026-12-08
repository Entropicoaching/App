// ORDRE 2765: ny klient ende til ende i moerkt tema. Coach sender kostplan, atleten ser den i Hjem og Kost, logger et planmaaltid, coachen ser det i Kost & maal (mock, 390x844 moerkt, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5765 E2E_MOCK_PORT=8765 VITE_SUPABASE_URL=http://127.0.0.1:8765 node e2e/kost-ny-klient-plan-2765.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { krav, coachLavPlan, atletTilKost, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'

const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `76500000-0000-4000-8000-${String(n).padStart(12, '0')}`

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const nyKontekst = browser.newContext.bind(browser)
browser.newContext = o => nyKontekst({ ...o, colorScheme: 'dark' })
const fejl = []
// "0 af 2.599,5 kcal · 0 af 156 g protein" -> [0, 2599.5, 0, 156] (dansk tusindtals-punktum og decimalkomma).
const tal = tekst => (tekst.match(/([\d.,]+)\s*af\s*([\d.,]+)\s*kcal\s*·\s*([\d.,]+)\s*af\s*([\d.,]+)\s*g protein/) || []).slice(1).map(x => Number(x.replace(/\./g, '').replace(',', '.')))
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)

  // Coachen laver planen med tryk (som 2697).
  const { tryk, cctx, c } = await coachLavPlan({ browser, mock, navn: 'Testklient', fejl })
  console.log(`coach: ${tryk} tryk til aktiv plan`)

  // Atleten logger Morgenmad fra planen.
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  await a.getByRole('button', { name: 'Hjem', exact: true }).first().click({ timeout: 15000 }); await a.waitForTimeout(2500)
  const hjemTekst = await a.locator('body').innerText()
  krav(/kcal|protein|plan/i.test(hjemTekst), `Hjem viser ikke planen: ${hjemTekst.slice(0, 300)}`)
  await a.screenshot({ path: join(OUT_DIR, '2765-atlet-hjem.png') })
  await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 15000 })
  await kost.waitFor({ timeout: 15000 }); await a.waitForTimeout(1500)
  krav(/Fra din kostplan/.test(await kost.innerText()), 'Kost viser ikke planen')
  const foer = tal(await kost.innerText())
  krav(foer.length === 4 && foer[0] === 0 && foer[2] === 0, `forkert startstand: ${foer}`)
  let atletTryk = 0
  await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).click({ timeout: 15000 }); atletTryk++
  await a.waitForTimeout(2500); await kost.getByText(/Spist: Morgenmad/).waitFor({ timeout: 15000 })
  await a.waitForTimeout(1500)
  const efter = tal(await kost.innerText())
  console.log(`ATLET: ${atletTryk} tryk fra Kost; foer ${foer.join('/')}, efter ${efter.join('/')}`)
  krav(efter[0] > 0 && efter[2] > 0, `kcal og protein steg ikke: ${efter}`)
  krav(!(await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).count()), 'Morgenmad kan logges igen')
  const raekker = mock.table('meal_logs').filter(r => r.athlete_id === klient.id)
  krav(raekker.length === 1 && raekker[0].meal === 'Morgenmad', `forventede én Morgenmad-række, fandt ${raekker.map(r => r.meal)}`)
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (atlet)')
  await a.screenshot({ path: join(OUT_DIR, '2765-atlet-logget.png') })
  await actx.close()

  // Coachen ser det i Kost & maal (ny indlaesning).
  await c.reload(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: 'Åbn programmet for Testklient' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByText('Seneste kostlog: i dag').waitFor({ timeout: 15000 })
  await c.waitForTimeout(4000)
  const coachTekst = await c.locator('body').innerText()
  console.log('COACH:', coachTekst.replace(/\s+/g, ' ').match(/Seneste kostlog[^]{0,400}/)?.[0])
  krav(/Seneste 7 dage mod kostplanen/.test(coachTekst), 'coachen ser ikke ugen mod kostplanen')
  krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (coach)')
  await c.screenshot({ path: join(OUT_DIR, '2765-coach-kostlog.png') })
  await cctx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 2765')
} catch (e) { console.error('FAIL 2765', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
