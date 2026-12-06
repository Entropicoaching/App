// ORDRE 3050: ny klient, første uge starter næste mandag; Hjem viser dag og dato ved passet og "Din første uge starter ..." (mock, 390x844, lys).
// Samme forløb som ny-klient-helt-pas-2701 uden UGE_I_DAG. Bygger ugen med coachens "+ Ny uge" og læser datoen fra mocken.
// Egen koersel: E2E_VITE_PORT=5297 E2E_MOCK_PORT=8997 VITE_SUPABASE_URL=http://127.0.0.1:8997 node e2e/foerste-uge-dato-3050.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const DAGE = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const MDR = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const dagDato = iso => `${DAGE[(new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7]} ${Number(iso.slice(8))}. ${MDR[Number(iso.slice(5, 7)) - 1]}`

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  const brud = []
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
    await coach.getByRole('button', { name: 'Tilføj', exact: true }).click()
    await coach.getByText('Squat', { exact: true }).first().waitFor({ timeout: 10000 })

    const uger = mock.table('weeks')
    const start = uger[0]?.start_date
    const iDag = new Date().toISOString().slice(0, 10)
    if (uger.length !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(String(start))) throw new Error(`forventede én uge med dato, fandt ${JSON.stringify(uger.map(w => w.start_date))}`)
    // Coachens "+ Ny uge" lægger ugen fra næste mandag; er det i dag mandag, flyttes ugen en uge frem, så den ikke er begyndt.
    if (start <= iDag) { const d = new Date(`${start}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 7); uger[0].start_date = d.toISOString().slice(0, 10) }
    const forventet = dagDato(uger[0].start_date)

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
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click()
    await atlet.locator('[data-u9-pas]').waitFor({ timeout: 15000 })
    await atlet.waitForTimeout(1500)
    const kort = (await atlet.locator('[data-u9-pas]').innerText()).replace(/\s+/g, ' ')
    const dato = (await atlet.locator('[data-kommende-dato]').innerText().catch(() => '')).trim()
    const linje = (await atlet.locator('[data-foerste-uge]').innerText().catch(() => '')).trim()
    console.log(`HJEM: ${kort}`)
    if (dato.toLowerCase() !== forventet) brud.push(`dag og dato ved passet er "${dato}", forventede "${forventet}"`)
    if (linje !== `Din første uge starter ${forventet}`) brud.push(`linjen om første uge er "${linje}"`)
    if (!/Start næste pas/.test(kort)) brud.push('knappen hedder ikke "Start næste pas"')
    if (/NaN|undefined|null|\[object/.test(kort)) brud.push('brud i teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    await atlet.screenshot({ path: join(OUT_DIR, '3050-atlet-foerste-uge.png') })
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log(`foerste-uge-dato-3050: OK (${dato} · ${linje})`)
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
