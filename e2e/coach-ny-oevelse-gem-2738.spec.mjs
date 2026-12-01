// ORDRE 2738: coachen skriver en ny oevelse uden for biblioteket med soegelisten aaben; ét tryk paa Gem gemmer, og atleten ser oevelsen og vaegten. Mock, 390x844, lys.
// Koersel: E2E_VITE_PORT=5738 E2E_MOCK_PORT=8938 VITE_SUPABASE_URL=http://127.0.0.1:8938 node e2e/coach-ny-oevelse-gem-2738.spec.mjs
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
    await coach.screenshot({ path: join(OUT_DIR, '2738-efter-oevelse.png') })


    const ses1 = mock.table('sessions')[0]; const ex1 = mock.table('exercises')[0]
    ex1.recommended_weight = 100
    for (const [i, titel] of [[2, 'Dag 2 Bænk'], [3, 'Dag 3 Dødløft']]) {
      const sid = 's-2738-' + i
      mock.table('sessions').push({ ...ses1, id: sid, title: titel, name: titel, session_order: i - 1 })
      mock.table('exercises').push({ ...ex1, id: 'e-2738-' + i, session_id: sid, name: titel.split(' ')[2], exercise_order: 0, recommended_weight: 80 })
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
    const dump = async (navn, p) => { const t = await txt(p); console.log(`TEKST ${navn}: ${t.slice(0, 1500)}`); return t }
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: 15000 })
    for (let i = 1; i <= 4; i++) {
      await atlet.getByText('Sæt ' + i + ' af 4', { exact: true }).waitFor({ timeout: 10000 })
      await atlet.locator('[data-field="weight"]').fill('60')
      await atlet.locator('[data-field="reps"]').fill('5')
      const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) await rpe.first().click()
      await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click(); await atlet.waitForTimeout(700)
    }
    await atlet.waitForTimeout(1500)
    console.log('KNAPPER efter pas 1: ' + JSON.stringify(await knapper(atlet)))
    await dump('atlet efter pas 1', atlet)
    const lukPas = atlet.getByRole('button', { name: /^(Luk pas|Gå til forsiden)$/ }); if (await lukPas.count()) { await lukPas.first().click().catch(() => {}); await atlet.waitForTimeout(1200) }
    const logRaekker = () => JSON.stringify(mock.table('exercise_logs').filter(r => r.athlete_id === klient.id).map(r => [r.exercise_id, r.set_number, r.weight, r.reps, r.skipped]))
    const loggetFoer = logRaekker()
    console.log('LOGS foer coachens rettelser ' + loggetFoer)
    await dump('atlet Hjem foer retning', atlet)

    // Coachen retter midt i ugen: (a) vaegt pas 2, (b) bytter oevelse pas 2, (c) vaegt paa oevelse i det loggede pas 1.
    await coach.goto(APP_URL); await coach.waitForTimeout(2500)
    await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 20000 }); await coach.waitForTimeout(1200)
    await coach.getByRole('button', { name: /^Dag 2 Bænk/ }).or(coach.getByRole('button', { name: /^UGE 1/i })).first().waitFor({ timeout: 20000 })
    if (!(await coach.getByRole('button', { name: /^Dag 2 Bænk/ }).count())) { await coach.getByRole('button', { name: /^UGE 1/i }).first().click(); await coach.waitForTimeout(800) }
    const retVaegt = async (oevelse, kg) => {
      await coach.getByRole('button', { name: 'Rediger anbefalet vægt for ' + oevelse }).last().click({ timeout: 8000 })
      await coach.getByLabel('Anbefalet vægt (kg)').fill(String(kg)); await coach.getByRole('button', { name: 'Gem', exact: true }).last().click(); await coach.waitForTimeout(1000)
    }
    await coach.getByRole('button', { name: /^Dag 2 Bænk/ }).first().click({ timeout: 20000 }); await coach.waitForTimeout(600)
    await retVaegt('Bænk', 90)
    await coach.getByRole('button', { name: 'Rediger Bænk' }).first().click(); await coach.getByLabel('Navn', { exact: true }).fill('Frontbøjning')
    // ORDRE 2738: soegelisten staar aaben, og ét tryk paa Gem skal gemme det skrevne navn.
    if (!(await coach.getByText(/Tilføj "Frontbøjning" til bibliotek/).count())) brud.push('soegelisten stod ikke aaben foer Gem')
    await coach.getByRole('button', { name: 'Gem', exact: true }).last().click(); await coach.waitForTimeout(1500)
    await coach.screenshot({ path: join(OUT_DIR, '2738-coach-efter-ret.png') })
    await coach.getByRole('button', { name: /^Dag 1 Squat/ }).first().click(); await coach.waitForTimeout(600)
    await retVaegt('Squat', 110)
    console.log('EXERCISES efter ret ' + JSON.stringify(mock.table('exercises').map(e => [e.id, e.name, e.recommended_weight])))
    const loggetEfter = logRaekker()
    console.log('LOGS efter coachens rettelser ' + loggetEfter)
    if (loggetFoer !== loggetEfter) brud.push('loggede saet er aendret efter coachens rettelser')
    if (mock.table('exercise_logs').filter(r => r.athlete_id === klient.id).length !== 4) brud.push('forventede 4 loggede saet')
    if (mock.table('exercises').find(e => e.id === 'e-2738-2')?.name !== 'Frontbøjning' || mock.table('exercises').find(e => e.id === 'e-2738-2')?.recommended_weight !== 90) brud.push('pas 2 byttet oevelse eller vaegt ikke gemt')
    if (mock.table('exercises')[0].recommended_weight !== 110) brud.push('pas 1 vaegt ikke gemt')

    await atlet.reload(); await atlet.waitForTimeout(2500)
    const hjemEfter = await dump('atlet Hjem efter retning', atlet)
    await atlet.screenshot({ path: join(OUT_DIR, '2738-atlet-hjem.png') })
    if (!/Ugen: 1 af 3 pas/.test(hjemEfter)) brud.push('Hjem viser ikke "Ugen: 1 af 3 pas" efter coachens rettelser')
    await atlet.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click({ timeout: 15000 }); await atlet.waitForTimeout(1500)
    const dagensPas = await dump('atlet dagens pas efter retning', atlet)
    if (!/Frontbøjning/.test(dagensPas) || /Bænk(?!\s*Start)/.test(dagensPas.replace(/Dag 2 Bænk/g, ''))) brud.push('dagens pas viser ikke den byttede oevelse Frontboejning')
    if (!/90 ?kg/.test(dagensPas)) brud.push('dagens pas viser ikke den nye vaegt 90 kg')
    await atlet.getByRole('button', { name: 'Luk pas', exact: true }).first().click().catch(() => {}); await atlet.waitForTimeout(1000)
    let program = '', fremgang = ''
    for (const fane of ['Program', 'Fremgang']) {
      await atlet.getByRole('button', { name: fane, exact: true }).last().click(); await atlet.waitForTimeout(1500)
      await atlet.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await atlet.waitForTimeout(1000)
      const t = await dump(fane, atlet)
      if (fane === 'Program') program = t; else fremgang = t
      if (/NaN|undefined|null|\[object|0 af 0/.test(t)) brud.push('brud i teksten paa ' + fane)
    }
    await atlet.screenshot({ path: join(OUT_DIR, '2738-atlet-fremgang.png') })
    const ugerapport = fremgang.match(/Pas gennemført: \d+ af \d+ planlagt/)?.[0]
    console.log('UGERAPPORT ' + ugerapport)
    if (ugerapport !== 'Pas gennemført: 1 af 3 planlagt') brud.push('ugerapporten siger ikke 1 af 3: ' + ugerapport)
    await coach.goto(APP_URL); await coach.waitForTimeout(2500); await coach.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true })); await coach.waitForTimeout(1200)
    const coachTekst = await dump('coach raekke', coach)
    if (!/Pas (påbegyndt|gennemført): 1 af 3 planlagte?/.test(coachTekst)) brud.push('coachens raekke siger ikke 1 af 3')
    if (await atlet.evaluate(() => document.documentElement.scrollWidth) > MOBILE.width + 1) brud.push('vandret scroll paa 390 px')
    if (fejl.length) brud.push('browserfejl: ' + fejl.join(' | ').slice(0, 300))
    if (brud.length) { console.error('BRUD:', brud.join('; ')); process.exitCode = 1 } else console.log('coach-ny-oevelse-gem-2738: OK (coachen retter vaegt og oevelse i pas 2 og vaegt i loggede pas 1, 4 loggede saet uaendrede, Hjem og ugerapport 1 af 3)')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
