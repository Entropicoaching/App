// ORDRE 2735: blok 1 (4 uger, alle pas logget) er slut og coachen har ikke lagt blok 2; atleten ser uge 4 gennemfoert uden tomme sider eller 0 af 0, coachen ser Programmet er udloebet (mock, 390x844, lys).
// Egen koersel: E2E_VITE_PORT=5335 E2E_MOCK_PORT=8935 VITE_SUPABASE_URL=http://127.0.0.1:8935 node e2e/ny-klient-blok-slut-2735.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
let tryk = 0
const klik = async (loc, opts) => { await loc.click(opts); tryk++ }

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
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')

    // Blok 1: Base, uge 1 til 4, ét pas pr. uge, alle 3 sæt logget; uge 4 er den forrige kalenderuge.
    const dag = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d }
    const iso = d => d.toISOString().slice(0, 10)
    const mandag = (() => { const d = dag(0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d })()
    const mandagPlus = n => { const d = new Date(mandag); d.setDate(d.getDate() + n); return d }
    for (let u = 1; u <= 4; u++) {
      const start = mandagPlus(-7 * (5 - u)); const wid = `w-2735-${u}`; const sid = `s-2735-${u}`; const eid = `e-2735-${u}`
      mock.table('weeks').push({ id: wid, athlete_id: klient.id, week_number: u, block_name: 'Base', start_date: iso(start), coach_note: null, block_description: null })
      mock.table('sessions').push({ id: sid, week_id: wid, title: 'Dag 1 Squat', name: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
      mock.table('exercises').push({ id: eid, session_id: sid, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
      for (let s = 1; s <= 3; s++) {
        const lt = new Date(start); lt.setDate(lt.getDate() + 1); lt.setHours(10, s, 0, 0)
        mock.table('exercise_logs').push({ id: `l-2735-${u}-${s}`, exercise_id: eid, athlete_id: klient.id, set_number: s, weight: 60 + 2.5 * u, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: lt.toISOString() })
      }
    }

    // Ingen blok 2: coachen har ikke lagt næste blok endnu. Mål coachens forside og række.
    await coach.goto(APP_URL); await coach.waitForTimeout(2500)
    const txt = async p => (await p.locator('body').innerText()).replace(/s+/g, ' ')
    const forside = await txt(coach)
    console.log('COACH forside: ' + forside.slice(0, 1500))
    await coach.screenshot({ path: join(OUT_DIR, '2735-coach-forside.png') })
    if (!/Te.?tklient/.test(forside) || !/Kræver dig i dag/.test(forside)) brud.push('coachens forside viser ikke klienten under Kræver dig i dag')
    await klik(coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first(), { timeout: 20000 })
    await coach.waitForTimeout(1500)
    const raekke = await txt(coach)
    console.log('COACH program: ' + raekke.slice(0, 1500))
    if (!/Programmet er udløbet/.test(raekke)) brud.push('coachens program siger ikke Programmet er udløbet')
    if (/Ny atlet.*Ny atlet/.test(raekke)) brud.push('uventet tekst')
    await coach.screenshot({ path: join(OUT_DIR, '2735-coach-program.png') })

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
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click()
    const hjem = await txt(atlet)
    console.log('HJEM tekst: ' + hjem.slice(0, 700))
    if (!/Uge 4/.test(hjem) || !/Gennemført/.test(hjem)) brud.push('Hjem viser ikke uge 4 som gennemfoert')
    if (/0 af 0/.test(hjem)) brud.push('Hjem viser 0 af 0')
    await atlet.screenshot({ path: join(OUT_DIR, '2735-atlet-hjem.png') })
    await atlet.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 10000 }); await atlet.waitForTimeout(2000)
    const program = await txt(atlet)
    console.log('PROGRAM tekst: ' + program.slice(0, 1000))
    if (!/Uge 4/.test(program) || !/Ba.?e/.test(program)) brud.push('Program viser ikke uge 4 i blokken Base')
    if (/0 af 0/.test(program)) brud.push('Program viser 0 af 0')
    if (!(await atlet.getByRole('button', { name: /Næste uge/ }).first().isDisabled())) brud.push('Næste uge er ikke slaaet fra uden blok 2')
    await atlet.screenshot({ path: join(OUT_DIR, '2735-atlet-program.png') })
    await atlet.getByText('Fremgang', { exact: true }).last().click(); await atlet.waitForTimeout(2500)
    await atlet.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await atlet.waitForTimeout(800)
    const fremgang = await txt(atlet)
    console.log('FREMGANG tekst: ' + fremgang.slice(0, 2500))
    if (/0 af 0/.test(fremgang)) brud.push('Fremgang viser 0 af 0')
    if (!fremgang.includes("1/1 pa")) brud.push('Fremgang viser ikke 1/1 pas')
    await atlet.screenshot({ path: join(OUT_DIR, '2735-atlet-fremgang.png') })
    // Ordre 2740: blokken er slut uden ny blok; Hjem (fanen) siger præcis én gang, at coachen lægger næste blok.
    await atlet.getByRole('button', { name: /^Hjem$/ }).last().click({ timeout: 10000 }); await atlet.waitForTimeout(2000)
    const hjemRaa = await atlet.locator('body').innerText()
    console.log('HJEM-FANE tekst: ' + hjemRaa.slice(0, 900))
    if ((hjemRaa.match(/Blokken er slut. Din coach lægger næste blok./g) || []).length !== 1) brud.push('Hjem viser ikke linjen om næste blok præcis én gang')
    await atlet.screenshot({ path: join(OUT_DIR, '2740-atlet-hjem.png') })
    if (/NaN|undefined|null|\[object|Infinity/.test(hjem + program + fremgang)) brud.push('NaN/undefined i Hjem, Program eller Fremgang')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log(`ny-klient-blok-slut-2735: OK (atleten ser uge 4 gennemfoert, coachen ser Programmet er udloebet)`)
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
