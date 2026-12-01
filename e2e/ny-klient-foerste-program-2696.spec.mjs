// ORDRE 2696: coachen lægger en ny klients første uge, et pas og en øvelse med tryk (ingen seedede rækker), og atleten ser passet på Hjem (mock, 390x844, lys).
// Egen koersel: E2E_VITE_PORT=5296 E2E_MOCK_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8996 node e2e/ny-klient-foerste-program-2696.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
let tryk = 0
const klik = async (loc, opts) => { await loc.click(opts); tryk++ }
const knapper = page => page.getByRole('button').evaluateAll(els => els.map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean))

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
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
    await coach.screenshot({ path: join(OUT_DIR, '2696-efter-oevelse.png') })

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
    const hjem = (await atlet.locator('body').innerText()).replace(/\s+/g, ' ')
    const brud = []
    if (!/NÆSTE TRÆNING/i.test(hjem) || !/Dag 1 Squat/.test(hjem)) brud.push('atletens Hjem viser ikke passet Dag 1 Squat')
    if (!/0 af 3 sæt/.test(hjem)) brud.push('atletens Hjem viser ikke 0 af 3 sæt')
    if (/NaN|undefined|null|\[object/.test(hjem)) brud.push('brud i Hjem-teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (tryk > 12) brud.push(`coachens vej tog ${tryk} tryk (graense 12)`)
    if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    await atlet.screenshot({ path: join(OUT_DIR, '2696-atlet-hjem.png') })
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log(`ny-klient-foerste-program-2696: OK (${tryk} tryk fra atletsiden, atleten ser Dag 1 Squat paa Hjem)`)
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
