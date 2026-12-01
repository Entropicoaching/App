// ORDRE 2743: blok 1 er slut, atleten ser "Blokken er slut"; coachen lægger blok 2 via + Ny uge; atleten genindlæser Hjem: linjen er væk, blok 2 og dagens pas vises (mock, 390x844).
// Egen koersel: E2E_VITE_PORT=5343 E2E_MOCK_PORT=8943 VITE_SUPABASE_URL=http://127.0.0.1:8943 node e2e/ny-klient-blok-to-efter-blokslut-2743.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const LINJE = /Blokken er slut\. Din coach lægger næste blok./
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
      const start = mandagPlus(-7 * (5 - u)); const wid = `w-2743-${u}`; const sid = `s-2743-${u}`; const eid = `e-2743-${u}`
      mock.table('weeks').push({ id: wid, athlete_id: klient.id, week_number: u, block_name: 'Base', start_date: iso(start), coach_note: null, block_description: null })
      mock.table('sessions').push({ id: sid, week_id: wid, title: 'Dag 1 Squat', name: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
      mock.table('exercises').push({ id: eid, session_id: sid, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
      for (let s = 1; s <= 3; s++) {
        const lt = new Date(start); lt.setDate(lt.getDate() + 1); lt.setHours(10, s, 0, 0)
        mock.table('exercise_logs').push({ id: `l-2743-${u}-${s}`, exercise_id: eid, athlete_id: klient.id, set_number: s, weight: 60 + 2.5 * u, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: lt.toISOString() })
      }
    }

    // Atleten opretter konto og ser blokslut-linjen på Hjem.
    const txt = async p => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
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
    await atlet.getByRole('button', { name: /^Hjem$/ }).last().click({ timeout: 10000 }).catch(() => {}); await atlet.waitForTimeout(1500)
    const foer = await txt(atlet)
    console.log('HJEM foer blok 2: ' + foer.slice(0, 700))
    if ((foer.match(new RegExp(LINJE, "g")) || []).length !== 1) brud.push('Hjem viser ikke blokslut-linjen præcis én gang før blok 2')
    await atlet.screenshot({ path: join(OUT_DIR, '2743-atlet-hjem-foer.png') })

    // Coachen lægger blok 2 ad sin egen vej: + Ny uge med nyt bloknavn og startdato i dag, pas og øvelse.
    await coach.goto(APP_URL)
    tryk = 0
    await klik(coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first(), { timeout: 20000 })
    await coach.waitForTimeout(1500)
    await klik(coach.getByRole('button', { name: '+ Ny uge' }).first())
    await coach.getByLabel('Startdato').first().fill(iso(mandagPlus(0)))
    await coach.getByLabel('Blok', { exact: true }).first().fill('Opbygning')
    await klik(coach.getByRole('button', { name: 'Tilføj uge', exact: true }))
    await coach.getByText(/Uge 5/i).first().waitFor({ timeout: 10000 })
    await klik(coach.getByRole('button', { name: /^UGE 5/i }).first())
    await klik(coach.getByRole('button', { name: '+ Tilføj træning' }).first())
    await coach.getByLabel('Titel').fill('Dag 1 Dødløft')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Dag 1 Dødløft').first().waitFor({ timeout: 10000 })
    await klik(coach.getByRole('button', { name: /^Dag 1 Dødløft/ }).first())
    await klik(coach.getByRole('button', { name: '+ Tilføj øvelse' }).first())
    await coach.getByLabel('Navn', { exact: true }).fill('Dødløft')
    await coach.getByLabel('Sæt', { exact: true }).fill('3')
    await coach.getByLabel('Reps', { exact: true }).fill('5')
    await coach.getByLabel('Intensitet', { exact: true }).fill('8')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Dødløft', { exact: true }).first().waitFor({ timeout: 10000 })
    console.log(`TRYK coach (blok 2: uge, pas, oevelse): ${tryk}`)
    const ny = mock.table('weeks').find(w => w.block_name === 'Opbygning')
    if (!ny || ny.start_date !== iso(mandagPlus(0))) brud.push('blok 2 fik ikke bloknavn Opbygning og startdato i dag: ' + JSON.stringify(ny))
    await coach.screenshot({ path: join(OUT_DIR, '2743-coach-blok2.png') })

    // Atleten genindlæser Hjem: linjen er væk, blok 2 og dagens pas vises.
    await atlet.reload(); await atlet.waitForTimeout(2500)
    const spring2 = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await spring2.count()) await spring2.first().click()
    await atlet.getByRole('button', { name: /^Hjem$/ }).last().click({ timeout: 10000 }).catch(() => {}); await atlet.waitForTimeout(1500)
    const efter = await txt(atlet)
    console.log('HJEM efter blok 2: ' + efter.slice(0, 900))
    if (LINJE.test(efter)) brud.push('Hjem viser stadig blokslut-linjen efter blok 2')
    if (!/UGE 5 · OPBYGNING/i.test(efter)) brud.push("Hjem viser ikke ugen i blok 2 (Uge 5 Opbygning)")
    if (!/Dag 1 Dødløft/.test(efter)) brud.push('Hjem viser ikke dagens pas Dag 1 Dødløft')
    if (!/0 af 3 sæt/.test(efter)) brud.push('Hjem viser ikke 0 af 3 sæt')
    await atlet.screenshot({ path: join(OUT_DIR, '2743-atlet-hjem-efter.png') })
    await atlet.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 10000 }); await atlet.waitForTimeout(2000)
    const program = await txt(atlet)
    console.log('PROGRAM tekst: ' + program.slice(0, 1000))
    if (!/Opbygning/.test(program) || !/Dødløft/.test(program)) brud.push('Program viser ikke blok 2 Opbygning med Dødløft')
    if (/NaN|undefined|null|\[object|Infinity/.test(efter + program)) brud.push('NaN/undefined på Hjem eller Program')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push(`browserfejl: ${fejl.join(' | ').slice(0, 300)}`)
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log(`ny-klient-blok-to-efter-blokslut-2743: OK (${tryk} tryk, linjen væk, blok 2 og dagens pas på Hjem)`)
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
