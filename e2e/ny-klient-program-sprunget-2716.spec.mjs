// ORDRE 2716: ny klient logger pas 1 helt og springer alle sæt i pas 2 over med Spring over; hvad ser atleten og coachen (mock, 390x844, lys).
// UGE_I_DAG=1: programugen starter i dag (rækken viser "Pas påbegyndt: N af 1 planlagt"); uden: ugen starter næste mandag (rækken viser "starter om N dage" og "Seneste pas i dag").
// Egen koersel: UGE_I_DAG=1 E2E_VITE_PORT=5297 E2E_MOCK_PORT=8997 VITE_SUPABASE_URL=http://127.0.0.1:8996 node e2e/ny-klient-sprunget-pas-2716.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const TX = n => n * Number(process.env.E2E_TIMEOUT_X || 1)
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
    const coach = await cctx.newPage(); coach.setDefaultTimeout(Number(process.env.E2E_GOTO_MS || 9000)); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL)
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email)
    await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: TX(15000) })
    await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
    await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
    await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
    await coach.getByRole('button', { name: 'Kopiér invitation' }).waitFor({ timeout: TX(10000) })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')
    await coach.goto(APP_URL)

    // Fra forsiden til første uge, pas og øvelse: kun tryk og tekst.
    tryk = 0
    await klik(coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first(), { timeout: TX(20000) })
    await coach.waitForTimeout(1200)
    await klik(coach.getByRole('button', { name: '+ Ny uge' }).first())
    await klik(coach.getByRole('button', { name: 'Tilføj uge', exact: true }))
    await coach.getByText(/Uge 1/i).first().waitFor({ timeout: TX(10000) })
    // Ugen kan allerede vaere aaben (auto-aabning i ProgramTab, ordre 3005); klik kun hvis lukket, ellers lukker et blindt klik den igen.
    await coach.waitForTimeout(1500)
    const ugeKnap = coach.locator('[aria-expanded]').filter({ hasText: /^Uge 1/i }).first()
    if ((await ugeKnap.getAttribute('aria-expanded')) !== 'true') await klik(coach.getByRole('button', { name: /^UGE 1/i }).first())
    await klik(coach.getByRole('button', { name: '+ Tilføj træning' }).first())
    await coach.getByLabel('Titel').fill('Dag 1 Squat')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Dag 1 Squat').first().waitFor({ timeout: TX(10000) })
    // Samme som ugen: passet kan allerede vaere aabent, saa klik kun hvis der ikke er en Tilfoej oevelse-knap.
    await coach.waitForTimeout(1500)
    if (!(await coach.getByRole('button', { name: '+ Tilføj øvelse' }).first().isVisible())) await klik(coach.getByRole('button', { name: /^Dag 1 Squat/ }).first())
    await klik(coach.getByRole('button', { name: '+ Tilføj øvelse' }).first())
    await coach.getByLabel('Navn', { exact: true }).fill('Squat')
    await coach.getByLabel('Sæt', { exact: true }).fill('3')
    await coach.getByLabel('Reps', { exact: true }).fill('5')
    await coach.getByLabel('Intensitet', { exact: true }).fill('8')
    await klik(coach.getByRole('button', { name: 'Tilføj', exact: true }))
    await coach.getByText('Squat', { exact: true }).first().waitFor({ timeout: TX(10000) })
    console.log(`TRYK coach (uge, pas, oevelse fra atletsiden): ${tryk}`)
    await coach.screenshot({ path: join(OUT_DIR, '2716-efter-oevelse.png') })

    const ses1 = mock.table('sessions')[0]; const ex1 = mock.table('exercises')[0]
    for (const [i, titel] of [[2, 'Dag 2 Bænk'], [3, 'Dag 3 Dødløft']]) {
      const sid = 's-2716-' + i
      mock.table('sessions').push({ ...ses1, id: sid, title: titel, name: titel, session_order: i - 1 })
      mock.table('exercises').push({ ...ex1, id: 'e-2716-' + i, session_id: sid, name: titel.split(' ')[2], exercise_order: 0 })
    }
    for (const w of mock.table('weeks')) w.start_date = new Date().toISOString().slice(0, 10)
    const actx = await browser.newContext({ viewport: MOBILE, colorScheme: 'light' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(Number(process.env.E2E_GOTO_MS || 9000)); atlet.on('pageerror', e => fejl.push('atlet: ' + e.message))
    await atlet.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await atlet.goto(APP_URL)
    await atlet.getByText('Opret her').click({ timeout: TX(15000) })
    await atlet.locator('#athlete-auth-email').fill(MAIL)
    await atlet.locator('#athlete-auth-password').fill(KODE)
    await atlet.getByRole('button', { name: /Opret konto/ }).click()
    await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: TX(15000) })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }
    await atlet.waitForTimeout(1500)
    const spring = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click()
    const txt = async p => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: TX(15000) })
    for (let i = 1; i <= 3; i++) {
      await atlet.getByText('Sæt ' + i + ' af 3', { exact: true }).waitFor({ timeout: TX(10000) })
      await atlet.locator('[data-field="weight"]').fill('60')
      await atlet.locator('[data-field="reps"]').fill('5')
      const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) await rpe.first().click()
      await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click(); await atlet.waitForTimeout(700)
    }
    await atlet.waitForTimeout(1000)
    const hjemEtPas = await txt(atlet)
    if (!/Ugen: 1 af 3 pas/.test(hjemEtPas)) brud.push('Hjem viser ikke "Ugen: 1 af 3 pas" efter pas 1')
    await atlet.getByRole('button', { name: 'Luk pas', exact: true }).first().click(); await atlet.waitForTimeout(800)
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: TX(15000) })
    await atlet.getByText('Sæt 1 af 3', { exact: true }).waitFor({ timeout: TX(10000) })
    await atlet.getByRole('button', { name: 'Spring øvelsen over', exact: true }).first().click(); await atlet.waitForTimeout(1500)
    await atlet.getByRole('button', { name: 'Ja, spring resten af øvelsen over', exact: true }).click(); await atlet.waitForTimeout(1500)
    await atlet.waitForTimeout(1000)
    const logs = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id)
    const sprunget = logs.filter(r => r.skipped)
    if (logs.filter(r => !r.skipped).length !== 3 || sprunget.length !== 3 || sprunget.some(r => r.weight !== 0 || r.reps_completed !== 0 || r.rpe_actual != null || r.exercise_id !== 'e-2716-2')) brud.push('forventede 3 loggede sæt i pas 1 og 3 sprungne sæt (skipped, 0 kg, 0 reps, ingen RPE) i pas 2, fandt ' + JSON.stringify(logs.map(r => [r.set_number, r.skipped, r.weight, r.reps_completed])))
    await atlet.getByRole('button', { name: 'Luk pas', exact: true }).first().click().catch(() => {}); await atlet.waitForTimeout(800)
    const hjemSprunget = await txt(atlet)
    if (!/Dag 3 Dødløft/.test(hjemSprunget)) brud.push('Hjem går ikke videre til pas 3 efter det sprungne pas')
    // Program: pas 2 maa ikke se klaret ud; Fremgang: pas 2 maa ikke tælle som træning.
    await atlet.getByRole('button', { name: /^Program$/ }).first().click({ timeout: TX(10000) }); await atlet.waitForTimeout(2000)
    const programTekst = await txt(atlet)
    const toner = await atlet.evaluate(() => [...document.querySelectorAll('[data-program-session-tone]')].map(e => e.getAttribute('data-program-session-tone') + ': ' + (e.innerText || '').replace(/\s+/g, ' ').slice(0, 140)))
    console.log('PROGRAM toner: ' + JSON.stringify(toner))
    console.log('PROGRAM tekst: ' + programTekst.slice(0, 900))
    const pas2 = toner.find(x => /Bænk/.test(x))
    if (!pas2) brud.push('Program viser ikke pas 2 (Bænk)')
    else if (/^done/.test(pas2)) brud.push('Program viser pas 2 som klaret: ' + pas2)
    await atlet.screenshot({ path: join(OUT_DIR, '2716-program.png') })
    await atlet.getByText('Fremgang', { exact: true }).last().click(); await atlet.waitForTimeout(2500)
    const fremgangTekst = await txt(atlet)
    console.log('FREMGANG tekst: ' + fremgangTekst.slice(0, 1200))
    await atlet.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await atlet.waitForTimeout(500)
    for (const navn of [/Se registreret volumen/, /Om datagrundlaget/, /Flere analyser og rekorder/]) {
      const k = atlet.getByText(navn).first(); if (await k.count()) { await k.click().catch(() => {}); await atlet.waitForTimeout(1500); console.log('FREMGANG ' + navn + ': ' + (await txt(atlet)).slice(1400, 3200)) }
    }
    await atlet.screenshot({ path: join(OUT_DIR, '2716-fremgang.png') })
    if (/NaN|undefined|null|\[object|Infinity/.test(programTekst + fremgangTekst)) brud.push('NaN/undefined i Program eller Fremgang')
    if ((fremgangTekst.match(/Pas gennemført: \d af 3/g) || []).some(m => m !== 'Pas gennemført: 1 af 3')) brud.push('Fremgang taeller sprunget pas som gennemfoert')
    if (/\b0 kg\b/i.test(fremgangTekst)) brud.push('Fremgang viser "0 kg"')
    if (/\b[2-9] pas\b/.test(fremgangTekst)) brud.push('Fremgang taeller mere end 1 pas')
    await coach.goto(APP_URL); await coach.getByText(/Pas påbegyndt/).first().waitFor({ state: 'attached', timeout: TX(15000) }).catch(() => {}); await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(1200)
    const coachTekst = await txt(coach)
    if (!/Pas påbegyndt: 1 af 3 planlagte/.test(coachTekst)) brud.push('coachens forside viser ikke "Pas påbegyndt: 1 af 3 planlagte"')
    if (/NaN|undefined|null|\[object|0 af 0/.test(hjemEtPas + hjemSprunget + coachTekst)) brud.push('brud i teksten')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push('browserfejl: ' + fejl.join(' | ').slice(0, 300))
    await coach.screenshot({ path: join(OUT_DIR, '2716-coach-forside.png') })
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log('ny-klient-program-sprunget-2716: OK (Program viser pas 2 som afsluttet/sprunget, Fremgang taeller 1 af 3 pas)')
  } finally {
    console.log('FEJL', JSON.stringify(fejl))
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
