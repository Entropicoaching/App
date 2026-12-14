// ORDRE 3698: kost ende til ende for ny klient i én spec (mock, 390x844, Chromium, syntetisk data, lys og mørk).
// Coachen opretter atleten i appen (Ny atlet, Opret nu), laver og aktiverer kostplanen, atleten opretter login og logger ét måltid, coachen ser loggen i atletens Kost & mål.
// 3385 dækker resten af vejen, men lægger atleten direkte i mocken og kører kun lys.
// Egen kørsel: E2E_VITE_PORT=5698 E2E_MOCK_PORT=8698 VITE_SUPABASE_URL=http://127.0.0.1:8698 node e2e/ny-klient-kost-3698.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR, APP_URL } from './harness.mjs'
import { krav, MOBILE } from './ny-klient-kost-hjaelp-2700.mjs'

const NAVN = 'Testklient 3698'
const KODE = 'e2e-pass-klient-3698'
// "0 af 2.599,5 kcal · 0 af 156 g protein" -> [0, 2599.5, 0, 156].
const tal = tekst => (tekst.match(/([\d.,]+)\s*af\s*([\d.,]+)\s*kcal\s*·\s*([\d.,]+)\s*af\s*([\d.,]+)\s*g protein/) || []).slice(1).map(x => Number(x.replace(/\./g, '').replace(',', '.')))

const vite = await startVite(), browser = await launchBrowser()
let mock = null, sidst = null
const fejl = []

// Ny kontekst med temaet sat, som appen læser det (entropi:tema i localStorage før første tegning).
async function side(tema, hvem) {
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  await ctx.addInitScript(v => { try { localStorage.setItem('entropi:tema', v) } catch {} }, tema)
  // Vite bygger første side koldt og kan være langsom under last (3603 målte op til 30 s pr. side).
  const p = await ctx.newPage(); p.setDefaultTimeout(30000); p.setDefaultNavigationTimeout(180000); p.on('pageerror', e => fejl.push(`${hvem} ${tema}: ${e.message}`))
  return { ctx, p }
}
const temaVist = async p => (await p.evaluate(() => document.documentElement.getAttribute('data-tema'))) === 'lys' ? 'lys' : 'moerk'
const ingenScroll = async (p, hvem) => krav(await p.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `vandret scroll på 390 px (${hvem})`)

async function koer(tema) {
  const MAIL = `klient3698-${tema}@e2e.test`
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
  mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)

  // 1. Coachen logger ind og opretter atleten i appen.
  const { ctx: cctx, p: c } = await side(tema, 'coach'); sidst = c
  await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  krav(await temaVist(c) === tema, `coachen ser ikke tema ${tema}`)
  await c.getByRole('button', { name: /Ny atlet/i }).first().click()
  await c.getByPlaceholder('For- og efternavn').fill(NAVN)
  await c.getByPlaceholder('email@eksempel.dk').fill(MAIL)
  await c.getByRole('button', { name: 'Opret nu', exact: true }).click()
  await c.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 15000 })
  const klienter = mock.table('athletes').filter(a => a.email === MAIL)
  krav(klienter.length === 1 && klienter[0].coach_id === COACH_USER.id, `forventede én ny atlet hos coachen, fandt ${klienter.length}`)
  const ID = klienter[0].id

  // 2. Coachen laver kostplanen og aktiverer den (samme vej som 3385/2700).
  await c.goto(APP_URL); await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await c.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByText('Ret', { exact: true }).first().click()
  await c.getByRole('button', { name: 'Åbn kostplan med Frida-fødevarer' }).click(); await c.waitForTimeout(2500)
  for (let m = 0; m < 3; m++) {
    const sel = c.locator(`select[name="template-food-${m}-0"]`)
    const valg = await sel.locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean))
    await sel.selectOption(valg[m])
    await c.locator(`input[name="template-grams-${m}-0"]`).fill('250')
  }
  await c.locator('input[name="maintenanceKcal"]').fill('2600')
  const fedt = c.locator('input[name="fat"]'); if (await fedt.count()) await fedt.fill('70')
  const prot = c.locator('input[name="protein"]'); if (await prot.count()) await prot.fill('160')
  await c.getByRole('button', { name: /Brug måltider og generér dagsplan/ }).click()
  await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText('Kladde gemt.').waitFor()
  await c.getByRole('button', { name: 'Aktivér for atleten' }).click(); await c.getByText('Planen er aktiveret for atleten.').waitFor({ timeout: 20000 })
  const planer = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ID)
  krav(planer.length === 1 && planer[0].status === 'godkendt', `forventede én godkendt plan, fandt ${planer.map(p => p.status)}`)
  krav(mock.table('kostplan_v1_approvals').filter(r => r.athlete_id === ID).length === 1, 'forventede præcis én godkendelse')

  // 3. Atleten opretter login med coachens mail og ser planen i Kost.
  const { ctx: actx, p: a } = await side(tema, 'atlet')
  await a.goto(APP_URL)
  await a.getByText('Opret her').click()
  await a.locator('#athlete-auth-email').fill(MAIL); await a.locator('#athlete-auth-password').fill(KODE)
  await a.getByRole('button', { name: /Opret konto/ }).click()
  sidst = a
  await a.getByRole('button', { name: /Videre|Spring guiden over/i }).or(a.getByRole('button', { name: 'Kost', exact: true })).first().waitFor({ timeout: 60000 })
  for (let i = 0; i < 8; i++) {
    const v = a.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
    if (!(await v.count())) break
    await v.first().click(); await a.waitForTimeout(500)
  }
  const spring = a.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click().catch(() => {})
  await a.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = a.getByRole('region', { name: 'Kost i dag' }); await kost.waitFor({ timeout: 20000 })
  // Vent på planen frem for en fast pause; under last står "Henter dagens kost…" længe.
  await kost.getByText('Fra din kostplan').waitFor({ timeout: 60000 }).catch(() => {})
  await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).waitFor({ timeout: 30000 }).catch(() => {})
  krav(await temaVist(a) === tema, `atleten ser ikke tema ${tema}`)
  krav(/Fra din kostplan/.test(await kost.innerText()), 'Kost viser ikke planen')
  const foer = tal(await kost.innerText())
  krav(foer.length === 4 && foer[0] === 0 && foer[2] === 0 && foer[1] > 0 && foer[3] > 0, `forkert startstand: ${foer}`)

  // 4. Atleten logger Morgenmad fra planen.
  await kost.getByRole('button', { name: 'Morgenmad: spist som planlagt' }).click()
  await kost.getByText(/Spist: Morgenmad/).first().waitFor()
  await a.waitForTimeout(1500)
  const efter = tal(await kost.innerText())
  krav(efter[0] > 0 && efter[2] > 0 && efter[1] === foer[1], `kcal og protein steg ikke: ${efter}`)
  const raekker = mock.table('meal_logs').filter(r => r.athlete_id === ID)
  krav(raekker.length === 1 && raekker[0].meal === 'Morgenmad' && Math.abs(Number(raekker[0].kcal) - efter[0]) <= 1, `forventede én Morgenmad-række med ${efter[0]} kcal, fandt ${JSON.stringify(raekker)}`)
  await ingenScroll(a, 'atlet')
  if (tema === 'lys') await a.screenshot({ path: join(OUT_DIR, '3698-atlet-logget-lys.png') })
  await actx.close(); sidst = c

  // 5. Coachen ser loggen i atletens Kost & mål efter ny indlæsning.
  await c.reload(); await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await c.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.getByText('Seneste kostlog: i dag').waitFor()
  await c.waitForTimeout(2500)
  const coachTekst = (await c.locator('body').innerText()).replace(/\s+/g, ' ')
  krav(/Kostplanen: i dag ikke nået endnu\./.test(coachTekst), 'coachen ser ikke ugen mod kostplanen') // 3972 (119b15eb): ugelinjen siger nu Kostplanen: i dag ikke nået endnu.
  krav(coachTekst.includes(`1 af 7 dage logget · ${efter[0].toLocaleString('da-DK')} kcal registreret`), `coachen ser ikke atletens ${efter[0]} kcal`)
  await ingenScroll(c, 'coach')
  await c.getByText('Seneste kostlog: i dag').scrollIntoViewIfNeeded()
  if (tema === 'moerk') await c.screenshot({ path: join(OUT_DIR, '3698-coach-kostlog-moerk.png') })
  await cctx.close()
  await mock.close?.(); mock = null
  console.log(`OK ${tema}: atlet ${foer.join('/')} -> ${efter.join('/')}, coach ser ${efter[0]} kcal`)
}

try {
  for (const tema of ['lys', 'moerk']) await koer(tema)
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 3698')
} catch (e) {
  console.error('FAIL 3698', e); process.exitCode = 1
  const tekst = await sidst?.locator('body').innerText().catch(() => '')
  if (tekst) console.error('SKAERM:', tekst.replace(/\s+/g, ' ').slice(0, 600))
}
finally { await browser.close(); await vite.stop(); await mock?.close?.() }
