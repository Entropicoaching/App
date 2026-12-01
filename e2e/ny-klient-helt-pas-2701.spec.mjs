// ORDRE 2701: ny klient logger hele første pas (3 sæt med RPE) på tryk, og coachens forside skifter status (mock, 390x844, lys).
// UGE_I_DAG=1: programugen starter i dag (rækken viser "Pas påbegyndt: N af 1 planlagt"); uden: ugen starter næste mandag (rækken viser "starter om N dage" og "Seneste pas i dag").
// Egen koersel: UGE_I_DAG=1 E2E_VITE_PORT=5296 E2E_MOCK_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8996 node e2e/ny-klient-helt-pas-2701.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
let tryk = 0
let atletTryk = 0
const klik = async (loc, opts) => { await loc.click(opts); tryk++ }
const knapper = page => page.getByRole('button').evaluateAll(els => els.map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean))

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  const brudFoer = []
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL)
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
    await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
    await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')
    await coach.goto(APP_URL)

    // Fra forsiden til første uge, pas og øvelse: kun tryk og tekst.
    tryk = 0
    await klik(coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first(), { timeout: 20000 })
    await coach.waitForTimeout(1200)
    await klik(coach.getByRole('button', { name: '+ Ny uge' }).first())
    await klik(coach.getByRole('button', { name: 'Tilføj uge', exact: true }))
    await coach.getByText(/Uge 1/i).first().waitFor({ timeout: 10000 })
    await klik(coach.getByRole('button', { name: /^UGE 1/i }).first())
    await klik(coach.getByRole('button', { name: '+ Tilføj træning' }).first())
    await coach.getByLabel('Titel').fill('Dag 1 Squat')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Dag 1 Squat').first().waitFor({ timeout: 10000 })
    await klik(coach.getByRole('button', { name: /^Dag 1 Squat/ }).first())
    await klik(coach.getByRole('button', { name: '+ Tilføj øvelse' }).first())
    await coach.getByLabel('Navn', { exact: true }).fill('Squat')
    await coach.getByLabel('Sæt', { exact: true }).fill('3')
    await coach.getByLabel('Reps', { exact: true }).fill('5')
    await coach.getByLabel('Intensitet', { exact: true }).fill('8')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Squat', { exact: true }).first().waitFor({ timeout: 10000 })
    console.log(`TRYK coach (uge, pas, oevelse fra atletsiden): ${tryk}`)
    await coach.screenshot({ path: join(OUT_DIR, '2701-efter-oevelse.png') })

    if (process.env.UGE_I_DAG) for (const w of mock.table('weeks')) w.start_date = new Date().toISOString().slice(0, 10)
    const forsideFoerLogin = async () => { await coach.goto(APP_URL); await coach.waitForTimeout(2500); return (await coach.locator('body').innerText()).replace(/\s+/g, ' ') }
    const foerLogin = await forsideFoerLogin()
    if (!/Testklient Ikke tilknyttet/.test(foerLogin)) brudFoer.push('coachens forside viser ikke "Ikke tilknyttet" før atleten har login')
    // Atleten opretter login og ser passet.
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await atlet.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await atlet.goto(APP_URL)
    await atlet.getByText('Opret her').click({ timeout: 15000 })
    await atlet.locator('#athlete-auth-email').fill(MAIL)
    await atlet.locator('#athlete-auth-password').fill(KODE)
    await atlet.getByRole('button', { name: /Opret konto/ }).click()
    await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }
    await atlet.waitForTimeout(1500)
    const forsideTekst = async () => { await coach.goto(APP_URL); await coach.waitForTimeout(2500); await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(1200); return (await coach.locator('body').innerText()).replace(/\s+/g, ' ') }
    const foer = await forsideTekst()
    const iDag = !!process.env.UGE_I_DAG
    if (/Ikke tilknyttet/.test(foer)) brudFoer.push('"Ikke tilknyttet" står stadig efter atletens login')
    if (/Ingen log i/.test(foer)) brudFoer.push('"Ingen log i N dage" for en klient uden tidligere log')
    if (!/Intet pas logget/.test(foer)) brudFoer.push('forsiden viser ikke "Intet pas logget" før første pas')
    if (iDag && !/Pas påbegyndt: 0 af 1 planlagt/.test(foer)) brudFoer.push('forsiden viser ikke "Pas påbegyndt: 0 af 1 planlagt"')
    await coach.screenshot({ path: join(OUT_DIR, '2701-coach-foer.png') })
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click()
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: 15000 }); atletTryk++
    for (let i = 1; i <= 3; i++) {
      await atlet.getByText(`Sæt ${i} af 3`, { exact: true }).waitFor({ timeout: 10000 })
      await atlet.locator('[data-field="weight"]').fill('60')
      await atlet.locator('[data-field="reps"]').fill('5')
      const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) { await rpe.first().click(); atletTryk++ }
      await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click(); atletTryk++; await atlet.waitForTimeout(700)
    }
    const logs = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
    if (logs.length !== 3 || logs.some(r => r.rpe_actual !== 8 || r.skipped)) brudFoer.push(`forventede 3 loggede sæt med RPE 8, fandt ${JSON.stringify(logs.map(r => r.rpe_actual))}`)
    const hjemEfter = (await atlet.locator('body').innerText()).replace(/\s+/g, ' ')
    if (!/3 af 3 sæt klaret/.test(hjemEfter)) brudFoer.push('atleten ser ikke "3 af 3 sæt klaret"')
    console.log(`ATLETTRYK (pas, 3 sæt med RPE, godkend): ${atletTryk}`)
    const efter = await forsideTekst()
    if (/Intet pas logget/.test(efter)) brudFoer.push('forsiden viser stadig "Intet pas logget" efter første pas')
    if (!/Seneste pas i dag/.test(efter)) brudFoer.push('forsiden viser ikke "Seneste pas i dag"')
    if (iDag && !/Pas påbegyndt: 1 af 1 planlagt/.test(efter)) brudFoer.push('forsiden viser ikke "Pas påbegyndt: 1 af 1 planlagt"')
    if (/Ingen log i/.test(efter)) brudFoer.push('"Ingen log i N dage" efter første pas')
    await coach.screenshot({ path: join(OUT_DIR, '2701-coach-efter.png') })
    const brud = [...brudFoer]
    if (/NaN|undefined|null|\[object/.test(hjemEfter + efter)) brud.push('brud i teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (tryk > 12) brud.push(`coachens vej tog ${tryk} tryk (graense 12)`)
    if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    await atlet.screenshot({ path: join(OUT_DIR, '2701-atlet-pas-logget.png') })
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log(`ny-klient-helt-pas-2701: OK (${atletTryk} tryk for atleten, coachens forside skifter fra Ikke tilknyttet til Seneste pas i dag)`)
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
