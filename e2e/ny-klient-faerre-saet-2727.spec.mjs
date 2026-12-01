// ORDRE 2727: ny klient logger 2 af 4 planlagte saet i pas 1 og afslutter passet; hvad siger atlet (Hjem, Program, Fremgang) og coach (raekke, ugerapport)? Mock, 390x844, lys.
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
    await coach.screenshot({ path: join(OUT_DIR, '2727-efter-oevelse.png') })

    const ses1 = mock.table('sessions')[0]; const ex1 = mock.table('exercises')[0]
    for (const [i, titel] of [[2, 'Dag 2 Bænk'], [3, 'Dag 3 Dødløft']]) {
      const sid = 's-2727-' + i
      mock.table('sessions').push({ ...ses1, id: sid, title: titel, name: titel, session_order: i - 1 })
      mock.table('exercises').push({ ...ex1, id: 'e-2727-' + i, session_id: sid, name: titel.split(' ')[2], exercise_order: 0 })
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
    await atlet.screenshot({ path: join(OUT_DIR, '2727-atlet-efter-afslut.png') })
    const logs = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
    console.log('LOGS ' + JSON.stringify(logs.map(r => [r.exercise_id, r.set_number, r.skipped])))
    await atlet.getByRole('button', { name: 'Luk pas', exact: true }).first().click().catch(() => {}); await atlet.waitForTimeout(1000)
    const hjem = await dump('Hjem', atlet)
    console.log('NAV ' + JSON.stringify(await knapper(atlet)))
    await atlet.screenshot({ path: join(OUT_DIR, '2727-atlet-hjem.png') })
    await coach.goto(APP_URL); await coach.waitForTimeout(2500); await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(1200)
    const coachTekst = await dump('coach', coach)
    await coach.screenshot({ path: join(OUT_DIR, '2727-coach.png') })
    for (const fane of ['Program', 'Fremgang']) {
      await atlet.getByRole('button', { name: fane, exact: true }).last().click(); await atlet.waitForTimeout(1500)
      const t = await dump(fane, atlet)
      if (/NaN|undefined|null|\[object|0 af 0/.test(t)) brud.push('brud i teksten paa ' + fane)
      if (fane === 'Program') await atlet.screenshot({ path: join(OUT_DIR, '2727-atlet-program.png') })
    }
    // Maalt 1. dec. 2026: "Afslut pas" lukker ikke passet med usete saet; det viser en opsummering med "Fortsaet passet".
    if (!/2 af 4 sæt klaret/.test(efterAfslut) || !/Squat: 2 sæt tilbage/.test(efterAfslut) || !/Fortsæt passet/.test(efterAfslut)) brud.push('opsummeringen siger ikke "2 af 4 sæt klaret", "2 sæt tilbage" og "Fortsæt passet"')
    if (logs.length !== 2 || logs.some(r => r.skipped)) brud.push('Afslut pas skrev raekker for de usete saet: ' + JSON.stringify(logs.map(r => [r.set_number, r.skipped])))
    // Et pas med usete saet er ikke klaret: Hjem taeller 0 af 3 og siger "2 af 4 saet klaret" ved passet.
    if (!/Ugen: 0 af 3 pas/.test(hjem) || !/2 af 4 sæt klaret/.test(hjem)) brud.push('Hjem viser ikke "Ugen: 0 af 3 pas" og "2 af 4 sæt klaret"')
    // KENDT FORSKEL (ikke rettet, se plan/2727/TJEK.md): coachens raekke taeller et pas som logget ved ét logget saet (weeklyReportModel.mjs:84).
    if (!/Pas påbegyndt: 1 af 3 planlagte/.test(coachTekst)) brud.push('coachens raekke aendret fra kendt vaerdi "Pas påbegyndt: 1 af 3 planlagte"')
    if (/NaN|undefined|null|\[object|0 af 0/.test(efterAfslut + hjem + coachTekst)) brud.push('brud i teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push('browserfejl: ' + fejl.join(' | ').slice(0, 300))
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log('ny-klient-faerre-saet-2727: OK (2 af 4 saet, Afslut pas giver opsummering, ingen raekker skrevet, Hjem 0 af 3, coach 1 af 3 kendt forskel)')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
