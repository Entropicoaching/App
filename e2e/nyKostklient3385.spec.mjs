// ORDRE 3385: kost ende til ende for ny klient (mock, 390x844, Chromium, syntetisk data).
// Coachen laver og aktiverer kostplanen, atleten ser den, logger et maaltid fra planen, coachen ser loggen.
// Egen koersel: E2E_VITE_PORT=5385 E2E_MOCK_PORT=8385 VITE_SUPABASE_URL=http://127.0.0.1:8385 node e2e/nyKostklient3385.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { krav, coachLavPlan, atletTilKost, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'

const MAIL = 'klient3385@e2e.test'
const KODE = 'e2e-pass-klient-3385'
const NAVN = 'Testklient 3385'
const ID = '33850000-0000-4000-8000-000000000900'

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
// "0 af 2.599,5 kcal · 0 af 156 g protein" -> [0, 2599.5, 0, 156] (dansk tusindtals-punktum og decimalkomma).
const tal = tekst => (tekst.match(/([\d.,]+)\s*af\s*([\d.,]+)\s*kcal\s*·\s*([\d.,]+)\s*af\s*([\d.,]+)\s*g protein/) || []).slice(1).map(x => Number(x.replace(/\./g, '').replace(',', '.')))
try {
  mock.table('athletes').push({ id: ID, coach_id: COACH_USER.id, name: NAVN, email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })

  // 1+2. Coachen laver planen og aktiverer den (godkendelse).
  const { tryk, cctx, c } = await coachLavPlan({ browser, mock, navn: NAVN, fejl })
  const planer = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ID)
  krav(planer.length === 1 && planer[0].status === 'godkendt', `forventede én godkendt plan, fandt ${planer.map(p => p.status)}`)
  krav(mock.table('kostplan_v1_approvals').some(r => r.athlete_id === ID), 'ingen godkendelse i kostplan_v1_approvals')
  console.log(`COACH: ${tryk} tryk til godkendt plan`)

  // 3. Atleten opretter login og ser planen i Kost.
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  const foer = tal(await kost.innerText())
  krav(/Fra din kostplan/.test(await kost.innerText()), 'Kost viser ikke planen')
  krav(foer.length === 4 && foer[0] === 0 && foer[2] === 0 && foer[1] > 0 && foer[3] > 0, `forkert startstand: ${foer}`)
  await a.screenshot({ path: join(OUT_DIR, '3385-atlet-kost.png') })

  // 4. Atleten logger Morgenmad fra planen med et tryk.
  await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).click({ timeout: 15000 })
  await kost.getByText(/Spist: Morgenmad/).first().waitFor({ timeout: 15000 })
  await a.waitForTimeout(1500)
  const efter = tal(await kost.innerText())
  console.log(`ATLET: foer ${foer.join('/')}, efter ${efter.join('/')}`)
  krav(efter[0] > 0 && efter[2] > 0 && efter[1] === foer[1], `kcal og protein steg ikke: ${efter}`)
  krav(!(await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).count()), 'Morgenmad kan logges igen')
  const raekker = mock.table('meal_logs').filter(r => r.athlete_id === ID)
  krav(raekker.length === 1 && raekker[0].meal === 'Morgenmad' && Number(raekker[0].kcal) > 0, `forventede én Morgenmad-række, fandt ${JSON.stringify(raekker)}`)
  krav(Math.abs(Number(raekker[0].kcal) - efter[0]) <= 1, `loggens kcal ${raekker[0].kcal} passer ikke med Kost ${efter[0]}`)
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (atlet)')
  await a.screenshot({ path: join(OUT_DIR, '3385-atlet-logget.png') })
  await actx.close()

  // 5. Coachen ser loggen i Kost & maal efter ny indlaesning.
  await c.reload(); await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  await c.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByText('Seneste kostlog: i dag').waitFor({ timeout: 15000 })
  await c.waitForTimeout(2500)
  const coachTekst = (await c.locator('body').innerText()).replace(/\s+/g, ' ')
  console.log('COACH:', coachTekst.match(/Seneste kostlog[^]{0,500}/)?.[0])
  krav(/Kostplanen: i dag ikke nået endnu\./.test(coachTekst), 'coachen ser ikke ugen mod kostplanen') // 3972 (119b15eb): ugelinjen siger nu Kostplanen: i dag ikke nået endnu.
  krav(coachTekst.includes(`1 af 7 dage logget · ${efter[0].toLocaleString('da-DK')} kcal registreret`), `coachen ser ikke atletens ${efter[0]} kcal`)
  krav(await c.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px (coach)')
  await c.screenshot({ path: join(OUT_DIR, '3385-coach-kostlog.png') })
  await cctx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 3385')
} catch (e) { console.error('FAIL 3385', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
