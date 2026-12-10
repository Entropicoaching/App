// ORDRE 3767: coachen dobbeltklikker Tilføj uge og Tilføj pas (mock med 300 ms svar); én uge og ét pas lander, atleten ser passet én gang (390x844, lys og mørk).
// Egen koersel: E2E_VITE_PORT=5296 E2E_MOCK_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8996 node e2e/programeditor-dobbelttryk-3767.spec.mjs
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
    const coach = await cctx.newPage(); coach.setDefaultTimeout(40000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL, { timeout: 180000 })
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 600000 })
    await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
    await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: 60000 })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')
    await coach.goto(APP_URL, { timeout: 180000 })

    // Dobbelttryk med 300 ms svar fra mocken: kun én uge og ét pas må lande.
    await cctx.route(`http://127.0.0.1:${MOCK_PORT}/**`, async route => { await new Promise(r => setTimeout(r, 300)); await route.continue().catch(() => {}) })
    await klik(coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first(), { timeout: 600000 })
    await coach.waitForTimeout(1200)
    await klik(coach.getByRole('button', { name: '+ Ny uge' }).first())
    await coach.getByRole('button', { name: 'Tilføj uge', exact: true }).dblclick()
    await coach.getByText(/Uge 1/i).first().waitFor({ timeout: 60000 })
    await coach.waitForTimeout(1500)
    const tilfoej = coach.getByRole('button', { name: '+ Tilføj træning' })
    // Ugen kan allerede være åbnet af auto-åbning; åbn kun hvis knappen ikke ses.
    for (let i = 0; i < 3 && !(await tilfoej.count()); i++) {
      await klik(coach.getByRole('button', { name: /^UGE 1/i }).first()); await coach.waitForTimeout(2500)
    }
    await klik(coach.getByRole('button', { name: '+ Tilføj træning' }).first())
    await coach.getByLabel('Titel').fill('Dag 1 Squat')
    await coach.getByRole('button', { name: 'Tilføj', exact: true }).dblclick()
    await coach.getByText('Dag 1 Squat').first().waitFor({ timeout: 60000 })
    await coach.waitForTimeout(1500)
    const uger = mock.table('weeks').filter(w => w.athlete_id === klient.id).length
    const pas = mock.table('sessions').length
    console.log(`MOCK uger: ${uger}, pas: ${pas}`)
    await coach.screenshot({ path: join(OUT_DIR, '3767-coach-efter-dobbelttryk.png') })

    // Atleten opretter login og ser passet.
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(40000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await atlet.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await atlet.goto(APP_URL, { timeout: 180000 })
    await atlet.getByText('Opret her').click({ timeout: 600000 })
    await atlet.locator('#athlete-auth-email').fill(MAIL)
    await atlet.locator('#athlete-auth-password').fill(KODE)
    await atlet.getByRole('button', { name: /Opret konto/ }).click()
    await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 600000 })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }
    await atlet.waitForTimeout(1500)
    const hjem = (await atlet.locator('body').innerText()).replace(/\s+/g, ' ')
    const brud = []
    if (!/Dag 1 Squat/.test(hjem)) brud.push('atleten ser ikke passet Dag 1 Squat')
    if ((hjem.match(/Dag 1 Squat/g) || []).length !== 1) brud.push('atleten ser passet flere gange')
    if (uger !== 1) brud.push(`dobbelttryk gav ${uger} uger i mocken (skal vaere 1)`)
    if (pas !== 1) brud.push(`dobbelttryk gav ${pas} pas i mocken (skal vaere 1)`)
    if (/NaN|undefined|null|\[object/.test(hjem)) brud.push('brud i Hjem-teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
        if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    await atlet.screenshot({ path: join(OUT_DIR, '3767-atlet-hjem-lys.png') })
    await atlet.emulateMedia({ colorScheme: 'dark' }); await atlet.waitForTimeout(500)
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll i moerk tilstand')
    await atlet.screenshot({ path: join(OUT_DIR, '3767-atlet-hjem-moerk.png') })
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log(`e2e-programeditor-dobbelt-3767: OK (1 uge, 1 pas, atleten ser passet en gang)`)
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
