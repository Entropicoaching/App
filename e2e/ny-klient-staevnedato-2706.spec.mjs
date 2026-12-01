// ORDRE 2706: coachen sætter stævnedato for en ny klient (første program), og atleten får fanen Stævnedag med datoen (mock, 390x844, lys, fast ur).
// Egen koersel: E2E_VITE_PORT=5306 E2E_MOCK_PORT=8906 VITE_SUPABASE_URL=http://127.0.0.1:8906 node e2e/ny-klient-staevnedato-2706.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const FAST = new Date('2026-11-28T08:00:00Z')
const DATO = '2027-01-23' // 8 uger efter fast ur
const initScript = () => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } }

async function main() {
  const seed = buildSeed({ now: FAST }); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await coach.addInitScript(initScript); await coach.clock.setFixedTime(FAST)
    await coach.goto(APP_URL)
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
    await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
    await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 10000 })
    if (!mock.table('athletes').find(a => a.email === MAIL)) throw new Error('klienten blev ikke oprettet')
    await coach.goto(APP_URL)
    await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 })
    await coach.waitForTimeout(1200)
    await coach.getByRole('button', { name: '+ Ny uge' }).first().click()
    await coach.getByRole('button', { name: 'Tilføj uge', exact: true }).click()
    await coach.getByText(/Uge 1/i).first().waitFor({ timeout: 10000 })
    await coach.getByRole('button', { name: /^UGE 1/i }).first().click()
    await coach.getByRole('button', { name: '+ Tilføj træning' }).first().click()
    await coach.getByLabel('Titel').fill('Dag 1 Squat')
    await coach.getByRole('button', { name: 'Tilføj', exact: true }).click()
    await coach.getByText('Dag 1 Squat').first().waitFor({ timeout: 10000 })
    await coach.getByRole('button', { name: /^Dag 1 Squat/ }).first().click()
    await coach.getByRole('button', { name: '+ Tilføj øvelse' }).first().click()
    await coach.getByLabel('Navn', { exact: true }).fill('Squat')
    await coach.getByLabel('Sæt', { exact: true }).fill('3')
    await coach.getByLabel('Reps', { exact: true }).fill('5')
    await coach.getByLabel('Intensitet', { exact: true }).fill('8')
    await coach.getByRole('button', { name: 'Tilføj', exact: true }).click()
    await coach.getByText('Squat', { exact: true }).first().waitFor({ timeout: 10000 })

    // Atleten opretter login: ingen Stævnedag-fane endnu.
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await atlet.addInitScript(initScript); await atlet.clock.setFixedTime(FAST)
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
    await atlet.getByText(/NÆSTE TRÆNING/i).first().waitFor({ timeout: 15000 })
    const staevneKnap = page => page.locator('[data-entropi2-bundnav]').getByRole('button', { name: /^Stævne$/ })
    const brud = []
    await atlet.locator('[data-entropi2-bundnav] summary').first().click().catch(() => {})
    if (await staevneKnap(atlet).count()) brud.push('atleten har fanen Stævne før coachen har sat en dato')
    console.log('FØR (bundnav):', (await atlet.locator('[data-entropi2-bundnav]').innerText()).replace(/\s+/g, ' '))
    await atlet.screenshot({ path: join(OUT_DIR, '2706-atlet-foer.png') })

    // Coachen: Oversigt, Tilføj stævnedato, dato 8 uger frem, Gem.
    await coach.getByRole('button', { name: /^Oversigt/ }).first().click()
    await coach.getByRole('button', { name: 'Tilføj stævnedato' }).click()
    await coach.locator('input[type="date"]').fill(DATO)
    await coach.getByRole('button', { name: 'Gem', exact: true }).click()
    await coach.getByText('8 uger til stævne').waitFor({ timeout: 10000 })
    await coach.screenshot({ path: join(OUT_DIR, '2706-coach-gemt.png') })
    const rk = mock.table('athletes').find(a => a.email === MAIL)
    if (rk.competition_date !== DATO) brud.push(`athletes.competition_date er ${rk.competition_date}, ikke ${DATO}`)

    // Atleten genindlæser: fanen Stævnedag med rigtig dato.
    await atlet.reload()
    await atlet.getByText(/NÆSTE TRÆNING/i).first().waitFor({ timeout: 15000 })
    await atlet.locator('[data-entropi2-bundnav] summary').first().click().catch(() => {})
    if (!(await staevneKnap(atlet).count())) brud.push('atleten ser ikke fanen Stævne (Stævnedag) efter datoen er sat')
    else {
      await staevneKnap(atlet).first().click()
      await atlet.waitForTimeout(1000)
      const tekst = (await atlet.locator('body').innerText()).replace(/\s+/g, ' ')
      console.log('STÆVNEDAG-TEKST:', tekst.slice(0, 400))
      if (!/lørdag den 23\. januar 2027/.test(tekst)) brud.push(`Stævnedag viser ikke datoen: ${tekst.slice(0, 300)}`)
      if (/NaN|undefined|\[object/.test(tekst)) brud.push('brud i Stævnedag-teksten')
    }
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    await atlet.screenshot({ path: join(OUT_DIR, '2706-atlet-efter.png') })
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log('ny-klient-staevnedato-2706: OK (coach saetter dato, atleten ser Stævnedag)')
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
