// ORDRE 2729: ny klient logger 2 af 4 saet, trykker Afslut pas og derefter "Spring resten over (2 saet)". Atlet og coach skal se passet som klaret. Mock, 390x844, lys.
// Koersel: E2E_VITE_PORT=5729 E2E_MOCK_PORT=8929 VITE_SUPABASE_URL=http://127.0.0.1:8929 node e2e/ny-klient-afslut-resten-2729.spec.mjs
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMockSupabase } from './mock-supabase.mjs'
import WeekEvaluation from '../src/entropi2/coach/evaluering/WeekEvaluationView.mjs'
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
    await coach.getByLabel('Sæt', { exact: true }).fill('4')
    await coach.getByLabel('Reps', { exact: true }).fill('5')
    await coach.getByLabel('Intensitet', { exact: true }).fill('8')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Squat', { exact: true }).first().waitFor({ timeout: 10000 })
    console.log(`TRYK coach (uge, pas, oevelse fra atletsiden): ${tryk}`)
    await coach.screenshot({ path: join(OUT_DIR, '2729-efter-oevelse.png') })

    const ses1 = mock.table('sessions')[0]; const ex1 = mock.table('exercises')[0]
    for (const [i, titel] of [[2, 'Dag 2 Bænk'], [3, 'Dag 3 Dødløft']]) {
      const sid = 's-2729-' + i
      mock.table('sessions').push({ ...ses1, id: sid, title: titel, name: titel, session_order: i - 1 })
      mock.table('exercises').push({ ...ex1, id: 'e-2729-' + i, session_id: sid, name: titel.split(' ')[2], exercise_order: 0 })
    }
    for (const w of mock.table('weeks')) w.start_date = new Date().toISOString().slice(0, 10)
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push('atlet: ' + e.message))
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
    const txt = async p => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
    const dump = async (navn, p) => { const t = await txt(p); console.log(`TEKST ${navn}: ${t.slice(0, 1400)}`); return t }
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: 15000 })
    for (let i = 1; i <= 2; i++) {
      await atlet.getByText('Sæt ' + i + ' af 4', { exact: true }).waitFor({ timeout: 10000 })
      await atlet.locator('[data-field="weight"]').fill('60')
      await atlet.locator('[data-field="reps"]').fill('5')
      const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) await rpe.first().click()
      await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click(); await atlet.waitForTimeout(700)
    }
    await atlet.getByText('Sæt 3 af 4', { exact: true }).waitFor({ timeout: 10000 })
    console.log('KNAPPER foer afslut: ' + JSON.stringify(await knapper(atlet)))
    await atlet.getByRole('button', { name: 'Afslut pas', exact: true }).first().click(); await atlet.waitForTimeout(1500)
    const efterAfslut = await dump('efter Afslut pas', atlet)
    console.log('KNAPPER efter afslut: ' + JSON.stringify(await knapper(atlet)))
    await atlet.screenshot({ path: join(OUT_DIR, '2729-atlet-efter-afslut.png') })
    if (!/Squat: 2 sæt tilbage/.test(efterAfslut) || !/Fortsæt passet/.test(efterAfslut)) brud.push('opsummeringen siger ikke "2 sæt tilbage" og "Fortsæt passet"')
    // Ordre 2729: ét tryk springer resten over med samme rækker som "Spring øvelsen over".
    const springRest = atlet.getByRole('button', { name: 'Spring resten over (2 sæt)', exact: true })
    if (!(await springRest.count())) brud.push('opsummeringen viser ikke "Spring resten over (2 sæt)"')
    await springRest.first().click(); await atlet.waitForTimeout(2000)
    const efterSpring = await dump('efter Spring resten over', atlet)
    console.log('KNAPPER efter spring: ' + JSON.stringify(await knapper(atlet)))
    await atlet.screenshot({ path: join(OUT_DIR, '2729-atlet-efter-spring.png') })
    const logs = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
    console.log('LOGS ' + JSON.stringify(logs.map(r => [r.exercise_id, r.set_number, r.skipped])))
    if (logs.length !== 4 || logs.filter(r => r.skipped).map(r => r.set_number).sort().join() !== '3,4') brud.push('forventede 2 loggede og saet 3 og 4 sprunget over: ' + JSON.stringify(logs.map(r => [r.set_number, r.skipped])))
    if (/Spring resten over/.test(efterSpring)) brud.push('knappen staar stadig efter trykket')
    if (!/Squat · Sæt 3: Sprunget over/.test(efterSpring) || !/Fortryd spring over: Squat, sæt 3/.test(efterSpring + JSON.stringify(await knapper(atlet)))) brud.push('opsummeringen viser ikke de sprungne saet med Fortryd')
    await atlet.getByRole('button', { name: 'Luk pas', exact: true }).first().click().catch(() => {}); await atlet.waitForTimeout(1000)
    const hjem = await dump('Hjem', atlet)
    await atlet.screenshot({ path: join(OUT_DIR, '2729-atlet-hjem.png') })
    if (!/Ugen: 1 af 3 pas/.test(hjem)) brud.push('Hjem viser ikke "Ugen: 1 af 3 pas"')
    await coach.goto(APP_URL); await coach.waitForTimeout(2500); await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(1200)
    const coachTekst = await dump('coach', coach)
    await coach.screenshot({ path: join(OUT_DIR, '2729-coach.png') })
    // Coachens raekke er uaendret (ordre 2730 tager den).
    if (!/Pas påbegyndt: 1 af 3 planlagte/.test(coachTekst)) brud.push('coachens raekke aendret fra "Pas påbegyndt: 1 af 3 planlagte"')
    let program = '', fremgang = ''
    for (const fane of ['Program', 'Fremgang']) {
      await atlet.getByRole('button', { name: fane, exact: true }).last().click(); await atlet.waitForTimeout(1500)
      if (fane === 'Fremgang') { await atlet.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await atlet.waitForTimeout(1200) }
      const t = await dump(fane, atlet)
      if (fane === 'Program') program = t; else fremgang = t
      if (/NaN|undefined|null|\[object|0 af 0/.test(t)) brud.push('brud i teksten paa ' + fane)
    }
    // Program skriver det som "2/4 sæt logget · 2 skippet Afsluttet" (alle 4 adresseret), ikke "4/4".
    if (!/Dag 1 Squat ▼ 1 øvelse · 2\/4 sæt logget · 2 skippet Afsluttet/.test(program)) brud.push('Program viser ikke Dag 1 som afsluttet med 2 logget og 2 skippet')
    // Ugerapporten (analysis/ugerapport, sessionCounts) taeller passet som gennemfoert.
    const ugerapport = fremgang.match(/Pas gennemført: \d+ af \d+ planlagt/)?.[0]
    console.log('UGERAPPORT ' + ugerapport)
    if (ugerapport !== 'Pas gennemført: 1 af 3 planlagt') brud.push('ugerapporten siger ikke "Pas gennemført: 1 af 3 planlagt": ' + ugerapport)
    // Coachens ugeevaluering vises kun for en afsluttet uge. Komponenten tegnes med mockens raekker efter trykket,
    // som dagen efter ugens slut (samme WeekEvaluation, som coachens fold "Ugeevaluering" monterer).
    const week = mock.table('weeks')[0], from = week.start_date
    const dag = n => new Date(Date.parse(from + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
    const sessions = mock.table('sessions').filter(s => s.week_id === week.id).map(s => ({ ...s,
      exercises: mock.table('exercises').filter(e => e.session_id === s.id) }))
    const rows = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
    const training = { athleteId: klient.id, state: 'ready', complete: true, from, through: dag(6), week: { ...week, sessions }, rows }
    const evaluering = renderToStaticMarkup(createElement(WeekEvaluation, { enabled: true,
      input: { athleteId: klient.id, athleteName: 'Testklient', today: dag(7), weekStart: from, training } })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    console.log('TEKST coachens ugeevaluering: ' + evaluering.slice(0, 600))
    const evalLinje = evaluering.match(/Pas gennemført:? \d+ af \d+ planlagt/)?.[0]?.replace('gennemført ', 'gennemført: ')
    console.log('EVALUERING ' + evalLinje)
    if (evalLinje !== 'Pas gennemført: 1 af 3 planlagt') brud.push('coachens ugeevaluering siger ikke "Pas gennemført: 1 af 3 planlagt": ' + evalLinje)
    if (/NaN|undefined|null|\[object|0 af 0/.test(efterSpring + hjem + coachTekst)) brud.push('brud i teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push('browserfejl: ' + fejl.join(' | ').slice(0, 300))
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log('ny-klient-afslut-resten-2729: OK (2 af 4 saet, Spring resten over skriver 2 sprungne saet, Hjem 1 af 3, Program afsluttet, ugerapport og coachens evaluering 1 af 3 gennemfoert)')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
