// ORDRE 2711: ny klient. Atleten logger Morgenmad fra planen, soeger derefter en foedevare uden for planen (skyr) i Nyt maaltid og logger den, dagens tal stiger, coachen ser maaltidet i Kost & maal (mock, 390x844 lys, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5271 E2E_MOCK_PORT=8971 VITE_SUPABASE_URL=http://127.0.0.1:8971 node e2e/kost-ny-klient-egen-mad-2711.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { krav, coachLavPlan, atletTilKost, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'

const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
// 3943: planens maal vises nu med decimalkomma (2.599,5 kcal) og '(mål 160 g)' efter protein; regexen tager begge dele.
const tal = tekst => (tekst.match(/(\d[\d.]*(?:,\d+)?)\s*af\s*(\d[\d.]*(?:,\d+)?)\s*kcal\s*·\s*(\d[\d.]*(?:,\d+)?)\s*af\s*(\d[\d.]*(?:,\d+)?)\s*g protein/) || []).slice(1).map(x => Number(x.replace(/\./g, '').replace(',', '.')))
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)

  // Coachen laver planen med tryk (som 2697).
  const { tryk, cctx, c } = await coachLavPlan({ browser, mock, navn: 'Testklient', fejl })
  console.log(`coach: ${tryk} tryk til aktiv plan`)

  // Atleten logger Morgenmad fra planen.
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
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
  await a.screenshot({ path: join(OUT_DIR, '2711-atlet-logget.png') })
  // 2711: foedevare uden for planen via Nyt maaltid (soeg, vaelg, log standardmaengde).
  await kost.getByLabel('Nyt måltid').fill('skyr'); atletTryk++
  await kost.getByRole('button', { name: /^Vælg / }).first().click({ timeout: 15000 }); atletTryk++
  await kost.getByRole('button', { name: /^Log / }).click(); atletTryk++
  await a.waitForTimeout(2500)
  const egen = mock.table('meal_logs').filter(r => r.athlete_id === klient.id && /skyr/i.test(r.meal))
  krav(egen.length === 1 && egen[0].kcal > 0 && egen[0].protein > 0, `forventede én skyr-række med tal, fandt ${JSON.stringify(egen)}`)
  await kost.getByRole('button', { name: /^Ret mængde: .*[Ss]kyr/ }).waitFor({ timeout: 15000 })
  await a.waitForTimeout(1500)
  const efter2 = tal(await kost.innerText())
  console.log(`ATLET egen mad: ${atletTryk} tryk i alt; efter ${efter2.join('/')}`)
  krav(efter2[0] > efter[0] && efter2[2] > efter[2], `dagens kcal og protein steg ikke af skyr: ${efter} -> ${efter2}`)
  krav(Math.abs(efter2[0] - efter[0] - Math.round(egen[0].kcal)) <= 1, `kcal steg ikke med fødevarens tal: ${efter2[0] - efter[0]} mod ${egen[0].kcal}`)
  krav(mock.table('meal_logs').filter(r => r.athlete_id === klient.id).length === 2, 'forventede to rækker i meal_logs')
  await a.screenshot({ path: join(OUT_DIR, '2711-atlet-egen-mad.png') })
  await actx.close()

  // Coachen ser det i Kost & maal (ny indlaesning).
  await c.reload(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: 'Åbn programmet for Testklient' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByText('Seneste kostlog: i dag').waitFor({ timeout: 15000 })
  await c.waitForTimeout(4000)
  const maaltider = c.getByText(/^Måltider \d/).first(); if (await maaltider.count()) { await maaltider.click(); await c.waitForTimeout(1500) }
  const coachTekst = await c.locator('body').textContent() // 3943: rapporten ligger i en lukket fold (2876), så textContent
  console.log('COACH:', coachTekst.replace(/\s+/g, ' ').match(/Seneste kostlog[^]{0,900}/)?.[0])
  krav(/Seneste 7 dage mod kostplanen/.test(coachTekst), 'coachen ser ikke ugen mod kostplanen')
  krav(/791 kcal registreret/.test(coachTekst) && /63 g registreret/.test(coachTekst), 'coachen ser ikke dagens samlede tal inkl. skyr (791 kcal, 63 g)')
  krav(/skyr/i.test(coachTekst), 'coachen ser ikke skyr i måltidslisten')
  krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (coach)')
  await c.screenshot({ path: join(OUT_DIR, '2711-coach-kostlog.png') })
  await cctx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 2711')
} catch (e) { console.error('FAIL 2711', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
