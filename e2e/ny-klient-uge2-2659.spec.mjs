// ORDRE 2659: en ny klient, uge 2 (mock, 390x844, Chromium, syntetisk data).
// Efter uge 1 med logget pas: coachen kopierer seneste uge (forsoeg 1), derefter genererer en naeste uge (forsoeg 2, hver for sig),
// ser uge 2 i Program; atleten ser paa dag 8 uge 2's pas paa Hjem og i Program, logger et saet, og coachen ser det.
// Mocken har ingen edge-funktion draft-next-week: forsoeg 2 koerer mod en stub i proeven (preview og commit), kun appens skaerm og
// skrivning af ugen er afproevet, ikke funktionens egen progressionslogik.
// Egen koersel: E2E_VITE_PORT=5259 E2E_MOCK_PORT=8959 VITE_SUPABASE_URL=http://127.0.0.1:8959 node e2e/ny-klient-uge2-2659.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const DAG1 = '2026-12-07' // en mandag, uge 1 starter her
const DAG8 = '2026-12-14' // mandag i uge 2
const stops = []
const stop = (niv, hvor, tekst) => { stops.push({ niv, hvor, tekst }); console.log(`STOP ${niv} [${hvor}] ${tekst}`) }
const uuid = n => `59000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const nu = dag => new Date(dag + 'T10:00:00+01:00')

async function trin(page, navn, niv, fn) {
  try { await fn(); console.log(`OK ${navn}`); return true }
  catch (e) {
    stop(niv, navn, String(e.message).split('\n')[0].slice(0, 220))
    try { await page.screenshot({ path: join(OUT_DIR, `2659-stop-${navn.replace(/\W+/g, '-')}.png`) }) } catch { /* ignoreret */ }
    return false
  }
}
async function ingenScroll(page, hvor) {
  const b = await page.evaluate(() => document.documentElement.scrollWidth)
  if (b > MOBILE.width + 1) stop(2, hvor, `vandret scroll paa 390 px (${b} px)`)
}
async function login(page, bruger) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
async function logEtSaet(atlet, mock, klient, antalFoer, hvor) {
  await atlet.getByRole('button', { name: 'Start dagens pas' }).first().click()
  await atlet.getByText('Sæt 1 af 3', { exact: true }).waitFor({ timeout: 10000 })
  await atlet.locator('[data-field="weight"]').fill('62.5')
  await atlet.locator('[data-field="reps"]').fill('5')
  const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) await rpe.first().click()
  await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click()
  for (let w = 0; w < 30 && mock.table('exercise_logs').filter(r => r.athlete_id === klient.id).length <= antalFoer; w++) await atlet.waitForTimeout(200)
  if (mock.table('exercise_logs').filter(r => r.athlete_id === klient.id).length <= antalFoer) throw new Error(`saettet blev ikke logget (${hvor})`)
}

// Stub af edge-funktionen draft-next-week: preview laver udkast af seneste uge, commit skriver ugen.
function stubDraft(mock, klient) {
  return async route => {
    const req = route.request()
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: h })
    const body = JSON.parse(req.postData() || '{}')
    const uger = mock.table('weeks').filter(w => w.athlete_id === klient.id).sort((a, b) => b.week_number - a.week_number)
    const kilde = uger[0]
    const dato = new Date(Date.parse(kilde.start_date + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10)
    const pas = mock.table('sessions').filter(s => s.week_id === kilde.id).map(s => ({ ...s, exercises: mock.table('exercises').filter(e => e.session_id === s.id) }))
    if (body.mode === 'preview') {
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify({
        draft: { start_date: dato, source_week_id: kilde.id, target_week_number: kilde.week_number + 1, p_payload: { week: kilde.week_number + 1, sessions: pas } },
        source_week: kilde, changes: [], warnings: [], progression: { can_commit: true } }) })
    }
    if (body.mode === 'commit') {
      const nr = kilde.week_number + 1
      const ny = { id: uuid(500 + nr), athlete_id: klient.id, week_number: nr, block_name: kilde.block_name, start_date: dato }
      mock.table('weeks').push(ny)
      pas.forEach((s, i) => {
        const sid = uuid(600 + nr * 10 + i)
        mock.table('sessions').push({ id: sid, week_id: ny.id, title: s.title, session_order: s.session_order, weekday: s.weekday, athlete_rating: null, athlete_comment: null })
        s.exercises.forEach((e, j) => mock.table('exercises').push({ ...e, id: uuid(700 + nr * 10 + i * 3 + j), session_id: sid }))
      })
      return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ week_number: nr }) })
    }
    return route.fulfill({ status: 200, headers: h, body: JSON.stringify({ ok: true }) })
  }
}

async function main() {
  const seed = buildSeed(); const t = seed.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  for (const n of ['weight_logs', 'meal_logs']) t[n] = t[n] ?? []
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, permissions: ['clipboard-read', 'clipboard-write'] })
    const coach = await cctx.newPage(); coach.setDefaultTimeout(9000); coach.on('pageerror', e => fejl.push(`coach: ${e.message}`))
    const actx = await browser.newContext({ viewport: MOBILE })
    let atlet = await actx.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await coach.clock.setFixedTime(nu(DAG1)); await atlet.clock.setFixedTime(nu(DAG1))

    // 1. Coach opretter klienten, atleten opretter login.
    await login(coach, COACH_USER)
    await trin(coach, 'coach-opret-klient', 1, async () => {
      await coach.getByRole('button', { name: /Ny atlet/i }).first().click({ timeout: 15000 })
      await coach.getByPlaceholder('For- og efternavn').fill('Testklient')
      await coach.getByPlaceholder('email@eksempel.dk').fill(MAIL)
      await coach.getByRole('button', { name: 'Opret nu', exact: true }).click()
      await coach.getByRole('button', { name: 'Kopiér invitation' }).click({ timeout: 10000 })
    })
    const klient = mock.table('athletes').find(a => a.email === MAIL)
    if (!klient) throw new Error('klienten blev ikke oprettet')

    // 2. Uge 1 som skillen lægger den: mandag og torsdag, RPE og anbefalet vaegt.
    mock.table('weeks').push({ id: uuid(100), athlete_id: klient.id, week_number: 1, block_name: 'Base', start_date: DAG1, coach_note: 'Syntetisk note' })
    mock.table('sessions').push({ id: uuid(101), week_id: uuid(100), title: 'Dag 1 Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
    mock.table('sessions').push({ id: uuid(103), week_id: uuid(100), title: 'Dag 2 Bænk', session_order: 2, weekday: 3, athlete_rating: null, athlete_comment: null })
    mock.table('exercises').push({ id: uuid(102), session_id: uuid(101), name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 60 })
    mock.table('exercises').push({ id: uuid(104), session_id: uuid(103), name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 50 })

    await atlet.goto(APP_URL)
    await trin(atlet, 'atlet-opret-login', 1, async () => {
      await atlet.getByText('Opret her').click({ timeout: 15000 })
      await atlet.locator('#athlete-auth-email').fill(MAIL)
      await atlet.locator('#athlete-auth-password').fill(KODE)
      await atlet.getByRole('button', { name: /Opret konto/ }).click()
      await atlet.getByRole('button', { name: /Videre/i }).first().waitFor({ timeout: 15000 })
    })
    for (let i = 0; i < 8; i++) {
      const v = atlet.getByRole('button', { name: /Videre|Se dit program|Gå til forsiden/i })
      if (!(await v.count())) break
      await v.first().click(); await atlet.waitForTimeout(600)
    }
    // 3. Dag 1: atleten logger mandagspasset (3 saet) og lukker det.
    await trin(atlet, 'uge1-log-pas', 1, async () => {
      const spring = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await spring.count()) await spring.first().click()
      await atlet.getByRole('button', { name: 'Start dagens pas' }).first().click()
      for (let i = 1; i <= 3; i++) {
        await atlet.getByText(`Sæt ${i} af 3`, { exact: true }).waitFor({ timeout: 10000 })
        await atlet.locator('[data-field="weight"]').fill('60')
        await atlet.locator('[data-field="reps"]').fill('5')
        const rpe = atlet.getByRole('button', { name: 'RPE 8', exact: true }); if (await rpe.count()) await rpe.first().click()
        await atlet.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first().click(); await atlet.waitForTimeout(700)
        for (let w = 0; w < 30 && mock.table('exercise_logs').filter(r => !r.skipped).length < i; w++) await atlet.waitForTimeout(200)
      }
      const luk = atlet.getByRole('button', { name: 'Luk pas' })
      if (await luk.first().isVisible().catch(() => false)) await luk.first().click()
    })
    const loggeUge1 = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id).length
    console.log(`uge 1 logrækker: ${loggeUge1}`)

    // 4. Coach aabner Program og laver uge 2 med "Kopiér seneste uge" (forsoeg 1).
    await coach.goto(APP_URL)
    await trin(coach, 'coach-aabn-program', 1, async () => {
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.getByRole('button', { name: /Kopiér seneste uge/ }).first().waitFor({ timeout: 15000 })
      console.log('PROGRAM-UGE1:', (await tekst(coach)).slice(0, 700))
    })
    await coach.screenshot({ path: join(OUT_DIR, '2659-coach-program-uge1.png') })
    const harUge = nr => mock.table('weeks').some(x => x.athlete_id === klient.id && x.week_number === nr)
    await trin(coach, 'forsoeg1-kopier-seneste-uge', 1, async () => {
      await coach.getByRole('button', { name: /Kopiér seneste uge/ }).first().click()
      await coach.waitForTimeout(800)
      if (!harUge(2)) {
        // Valgfri kopi-formular (programCopy): bekraeft den.
        console.log('KOPI-FORMULAR:', (await tekst(coach)).slice(0, 600))
        const ok = coach.getByRole('button', { name: /^(Kopiér|Kopier|Opret kopi)/ })
        if (await ok.count()) await ok.last().click()
      }
      for (let w = 0; w < 40 && !harUge(2); w++) await coach.waitForTimeout(250)
      if (!harUge(2)) throw new Error('uge 2 blev ikke oprettet af kopien')
    })
    const uge2k = mock.table('weeks').find(w => w.athlete_id === klient.id && w.week_number === 2)
    if (uge2k) {
      console.log('KOPI-UGE2:', JSON.stringify(uge2k))
      if (uge2k.start_date !== DAG8) stop(1, 'kopi-dato', `uge 2 starter ${uge2k.start_date}, forventede ${DAG8}`)
      const sk = mock.table('sessions').filter(s => s.week_id === uge2k.id)
      const ek = mock.table('exercises').filter(e => sk.some(s => s.id === e.session_id))
      console.log('KOPI-SESSIONER:', JSON.stringify(sk.map(s => [s.title, s.weekday, s.session_order])), 'OEVELSER:', JSON.stringify(ek.map(e => [e.name, e.sets, e.reps, e.intensity, e.recommended_weight])))
      if (sk.length !== 2) stop(1, 'kopi-pas', `kopien har ${sk.length} pas, forventede 2`)
      const dage = sk.map(s => s.weekday).sort().join(',')
      if (dage !== '0,3') stop(1, 'kopi-ugedage', `kopiens ugedage er ${dage}, forventede 0,3`)
      if (ek.some(e => !/^RPE/.test(e.intensity || ''))) stop(1, 'kopi-rpe', 'RPE (intensity) fulgte ikke med kopien')
      if (ek.some(e => e.recommended_weight == null)) stop(2, 'kopi-vaegt', 'anbefalet vægt fulgte ikke med kopien')
      if (mock.table('exercise_logs').some(r => ek.some(e => e.id === r.exercise_id))) stop(1, 'kopi-logs', 'kopien har arvet logrækker fra uge 1')
    }
    await coach.waitForTimeout(800)
    await trin(coach, 'forsoeg1-ser-uge2-i-program', 1, async () => {
      const p = await tekst(coach); console.log('PROGRAM-EFTER-KOPI:', p.slice(0, 900))
      if (!/2 uger/i.test(p)) stop(2, 'program-uger', 'Program viser ikke "2 uger" efter kopien')
      if (!/Uge 2|UGE 2/.test(p)) throw new Error('uge 2 findes ikke i Program')
      await ingenScroll(coach, 'coach-program')
    })
    await coach.screenshot({ path: join(OUT_DIR, '2659-coach-program-uge2.png') })

    // 5. Atleten paa dag 8: Hjem og Program viser uge 2, uge 1 er afsluttet.
    // Et spring paa 7 dage faar appen til at fornye tokenet, og mockens fornyelse giver coachens bruger tilbage. Derfor ny kontekst
    // paa dag 8 med nyt login (som en rigtig klient efter en uge); lokale flag (guiden husket, 2654) tages med, login-token ikke.
    const lokalt = await atlet.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => !/^sb-|auth-token/.test(k))))
    await actx.close()
    const actx2 = await browser.newContext({ viewport: MOBILE })
    await actx2.addInitScript(d => { for (const [k, v] of Object.entries(d)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v) }, lokalt)
    atlet = await actx2.newPage(); atlet.setDefaultTimeout(9000); atlet.on('pageerror', e => fejl.push(`atlet: ${e.message}`))
    await atlet.clock.setFixedTime(nu(DAG8))
    await login(atlet, { email: MAIL, password: KODE })
    await trin(atlet, 'dag8-hjem-viser-uge2', 1, async () => {
      await atlet.waitForTimeout(3000); console.log('DAG8-RAA:', (await tekst(atlet)).slice(0, 900)); const sg = atlet.getByRole('button', { name: /Spring guiden over/ }); if (await sg.count()) { stop(2, 'dag8-guide', 'guiden kommer igen paa dag 8 (lokalt flag taget med)'); await sg.first().click() } await atlet.getByRole('button', { name: 'Start dagens pas' }).first().waitFor({ timeout: 20000 })
      const h = await tekst(atlet); console.log('DAG8-HJEM:', h.slice(0, 800))
      if (!/Squat/.test(h)) stop(3, 'dag8-hjem-oevelse', 'dagens øvelse (Squat) står ikke på Hjem på dag 8')
      await ingenScroll(atlet, 'dag8-hjem')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2659-atlet-dag8-hjem.png') })
    await trin(atlet, 'dag8-program-viser-uge2', 1, async () => {
      await atlet.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 10000 })
      await atlet.waitForTimeout(1500)
      const p = await tekst(atlet); console.log('DAG8-PROGRAM:', p.slice(0, 900))
      if (!/Uge 2|UGE 2/.test(p)) stop(2, 'dag8-program-uge', 'atletens Program nævner ikke uge 2 på dag 8')
      if (/Uge 1|UGE 1/.test(p) && !/afsluttet|færdig|logget|✓/i.test(p)) stop(3, 'dag8-uge1-afsluttet', 'uge 1 står uden synlig afsluttet-markering')
      await ingenScroll(atlet, 'dag8-program')
    })
    await atlet.screenshot({ path: join(OUT_DIR, '2659-atlet-dag8-program.png') })
    await trin(atlet, 'dag8-uge1-afsluttet', 2, async () => {
      await atlet.getByRole('button', { name: /Forrige uge/ }).first().click({ timeout: 8000 })
      await atlet.waitForTimeout(1000)
      const p = await tekst(atlet); console.log('DAG8-UGE1:', p.slice(0, 900))
      if (!/Uge 1/i.test(p)) throw new Error('uge 1 kan ikke ses fra uge 2')
      if (!/1\/3 sæt logget|3\/3|1 af 2|logget/i.test(p)) stop(3, 'uge1-logget', 'uge 1 viser ikke hvad der blev logget')
      await atlet.getByRole('button', { name: /Næste uge/ }).first().click({ timeout: 8000 })
    })
    await trin(atlet, 'dag8-log-et-saet', 1, async () => {
      await atlet.getByRole('button', { name: 'Hjem', exact: true }).click()
      await logEtSaet(atlet, mock, klient, loggeUge1, 'dag 8')
      const nyt = mock.table('exercise_logs').filter(r => r.athlete_id === klient.id).slice(loggeUge1)
      const u2 = mock.table('weeks').find(w => w.athlete_id === klient.id && w.week_number === 2)
      const u2pas = mock.table('sessions').filter(s => s.week_id === u2.id)
      const u2e = mock.table('exercises').filter(e => u2pas.some(s => s.id === e.session_id))
      if (!nyt.every(r => u2e.some(e => e.id === r.exercise_id))) stop(1, 'dag8-log-uge', 'det nye saet hører ikke til uge 2s øvelse (exercise_id)')
    })

    // 6. Coachen ser saettet fra uge 2.
    await coach.clock.setFixedTime(nu(DAG8))
    await trin(coach, 'coach-ser-uge2-saet', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.waitForTimeout(2000)
      const p = await tekst(coach); console.log('COACH-DAG8:', p.slice(0, 1000))
      if (!/62[,.]5/.test(p) && !/LOGGET|logget/.test(p)) stop(2, 'coach-ser-saet', 'coachens Program viser ikke det loggede saet')
    })
    await coach.screenshot({ path: join(OUT_DIR, '2659-coach-dag8.png') })

    // 7. Forsoeg 2: Generér næste uge fra uge 2 til uge 3 (stub af edge-funktionen).
    await coach.route('**/functions/v1/draft-next-week', stubDraft(mock, klient))
    await trin(coach, 'forsoeg2-generer-naeste-uge', 1, async () => {
      await coach.goto(APP_URL)
      await coach.getByRole('button', { name: /Åbn programmet for Testklient/ }).first().click({ timeout: 15000 })
      await coach.getByRole('button', { name: /Generér næste uge/ }).first().click({ timeout: 15000 })
      await coach.getByText(/Udkast: uge 3/).waitFor({ timeout: 10000 })
      console.log('UDKAST:', (await tekst(coach)).slice(0, 600))
      await coach.getByRole('button', { name: /Send til atleten/ }).click()
      for (let w = 0; w < 30 && !harUge(3); w++) await coach.waitForTimeout(250)
      const u3 = mock.table('weeks').find(x => x.week_number === 3)
      if (!u3) throw new Error('uge 3 blev ikke skrevet')
      if (u3.start_date !== '2026-12-21') stop(1, 'generer-dato', `uge 3 starter ${u3.start_date}, forventede 2026-12-21`)
      await coach.waitForTimeout(1200)
      const p = await tekst(coach); if (!/3 uger/i.test(p)) stop(2, 'generer-program', 'Program viser ikke "3 uger" efter generering')
    })
    if (fejl.length) stop(1, 'browserfejl', fejl.join(' | ').slice(0, 300))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  console.log('\nSTOPS:', JSON.stringify(stops, null, 1))
  process.exitCode = stops.some(s => s.niv === 1) ? 1 : 0
}
main().catch(e => { console.error(e); process.exit(1) })
