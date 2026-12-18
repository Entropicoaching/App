// ORDRE 4408: atletens fremgangsrapport med coachens kommentar. Coachen åbner "Månedsrapport" på atletkortet, skriver en
// kort kommentar og sender; atleten ser linjen på Hjem ("Din rapport for <måned> er klar"), åbner rapporten, gemmer den
// som billede og finder den under Fremgang. En kladde (ikke sendt) i mocken ses aldrig af atleten. Mock, opdigtet data.
// Kør: E2E_VITE_PORT=5408 E2E_MOCK_PORT=8408 VITE_SUPABASE_URL=http://127.0.0.1:8408 node e2e/fremgangsrapport-4408.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const MAANEDER = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december']
const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
const [Y, M] = idag.split('-').map(Number)
const fm = M === 1 ? { y: Y - 1, m: 12 } : { y: Y, m: M - 1 }
const ffm = fm.m === 1 ? { y: fm.y - 1, m: 12 } : { y: fm.y, m: fm.m - 1 }
const d = (mm, dag) => `${mm.y}-${String(mm.m).padStart(2, '0')}-${String(dag).padStart(2, '0')}`
const MAANED = MAANEDER[fm.m - 1]
const KOMMENTAR = 'Stærk måned. Squat gik op, og du loggede alle pas. Hold fast i søvnen i december.'

function seed() {
  const s = buildSeed()
  kostPakkeTilAtlet(s.tables)
  // To programuger i sidste måned og én i måneden før, med squat og bænkpres. Egne id'er pr. uge.
  const uger = [[ffm, 12], [fm, 3], [fm, 10], [fm, 17]]
  const vaerdier = [[140, 3, 100, 5], [145, 3, 102.5, 5], [147.5, 3, 102.5, 4], [150, 2, 105, 3]]
  s.tables.exercise_logs = s.tables.exercise_logs ?? []
  uger.forEach(([mm, dag], i) => {
    const n = String(i + 1).padStart(12, '0')
    const week = `44444444-4408-4408-8408-${n}`, session = `55555555-4408-4408-8408-${n}`
    const sq = `66666666-4408-4408-8408-${n}`, bp = `66666666-4408-4408-8418-${n}`
    s.tables.weeks.push({ id: week, athlete_id: ATHLETE_ID, week_number: 90 + i, block_name: 'Tidligere', start_date: d(mm, dag) })
    s.tables.sessions.push({ id: session, week_id: week, title: 'Dag 1', session_order: 1, weekday: 1 })
    s.tables.exercises.push({ id: sq, session_id: session, name: 'Squat', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1 },
      { id: bp, session_id: session, name: 'Bænkpres', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 2 })
    const [sqKg, sqR, bpKg, bpR] = vaerdier[i]
    const logget = `${d(mm, dag + 1)}T16:00:00.000Z`
    s.tables.exercise_logs.push(
      { id: `77777777-4408-4408-8408-${n}`, exercise_id: sq, athlete_id: ATHLETE_ID, set_number: 1, weight: sqKg, reps_completed: sqR, rpe_actual: 8, note: null, skipped: false, logged_at: logget },
      { id: `77777777-4408-4408-8418-${n}`, exercise_id: bp, athlete_id: ATHLETE_ID, set_number: 1, weight: bpKg, reps_completed: bpR, rpe_actual: 8, note: null, skipped: false, logged_at: logget })
  })
  s.tables.weight_logs = [[1, 80.2], [3, 80.4], [24, 79.6], [27, 79.4]].map(([dag, w], i) => ({ id: `88888888-4408-4408-8408-${String(i).padStart(12, '0')}`,
    athlete_id: ATHLETE_ID, weight: w, logged_at: d(fm, dag), created_at: `${d(fm, dag)}T07:00:00.000Z` }))
  s.tables.meal_logs = [...(s.tables.meal_logs ?? []), ...[2, 3, 5, 9].map((dag, i) => ({ id: `00000000-0000-4000-8000-0000044080${i}0`,
    athlete_id: ATHLETE_ID, date: d(fm, dag), meal: 'Opdigtet måltid', kcal: 600, protein: 40, carb: 70, fat: 15, created_at: `${d(fm, dag)}T12:00:00.000Z` }))]
  // En kladde for måneden før (ikke sendt). Mocken har ingen RLS, så appen selv må aldrig vise den til atleten.
  s.tables.fremgangsrapport_v1 = [{ id: 'aaaaaaaa-4408-4408-8408-000000000001', athlete_id: ATHLETE_ID, coach_id: COACH_USER.id,
    periode_fra: d(ffm, 1), periode_til: d(ffm, 28), label: `${MAANEDER[ffm.m - 1]} ${ffm.y}`, data: { periode: { label: 'kladde' }, loeft: [], hoejdepunkter: [], mangler: [] },
    kommentar: 'HEMMELIG KLADDE', sendt_at: null }]
  return s
}

async function logInd(browser, user, height = 844) {
  const ctx = await browser.newContext({ viewport: { width: 390, height }, hasTouch: true, acceptDownloads: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}
const ingenSidelaens = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  try {
    // 1. Coachen: Månedsrapport på atletkortet, kommentar og Send til atleten.
    const c = await logInd(browser, COACH_USER, 1800)
    try {
      const knap = c.page.locator(`[data-4408-rapport-knap="${ATHLETE_ID}"]`).first()
      await knap.waitFor({ state: 'visible', timeout: 30000 })
      await knap.click()
      const panel = c.page.locator(`[data-4408-rapport-panel="${ATHLETE_ID}"]`).first()
      await panel.locator('[data-4408-kommentar]').waitFor({ state: 'visible', timeout: 20000 })
      const tekst = await panel.innerText()
      kraev(tekst.includes(`${MAANED} ${fm.y}`), `rapporten er for ${MAANED} ${fm.y}`)
      kraev(/Squat: top set 150 kg × 2/.test(tekst), 'squat top set fra sidste måned')
      kraev(/Ny rekord i squat/.test(tekst), 'højdepunkt: ny rekord i squat')
      kraev(/Pas logget: 3 af 3 planlagte/.test(tekst), 'pas logget 3 af 3')
      kraev(/Kost logget 4 af/.test(tekst), 'kostdage')
      kraev(/Vægt: 80,3 kg ved start og 79,5 kg ved slut/.test(tekst), 'vægt start og slut')
      await panel.locator('[data-4408-kommentar]').fill('x'.repeat(520))
      kraev((await panel.locator('[data-4408-kommentar]').inputValue()).length === 500, 'kommentaren stopper ved 500 tegn')
      await panel.locator('[data-4408-kommentar]').fill(KOMMENTAR)
      kraev((await panel.innerText()).includes(KOMMENTAR), 'kommentaren vises i forhåndsvisningen')
      kraev(await ingenSidelaens(c.page), 'ingen sidelæns rulning hos coachen')
      await panel.screenshot({ path: join(DIR, 'coach-maanedsrapport-4408-390.png') })
      await panel.locator('[data-4408-send]').click()
      await panel.locator('[data-4408-sendt]').waitFor({ state: 'visible', timeout: 15000 })
      const rows = mock.table('fremgangsrapport_v1')
      const ny = rows.find(r => r.sendt_at && r.kommentar === KOMMENTAR)
      kraev(!!ny, 'rækken er gemt med kommentaren og sendt_at')
      kraev(ny?.data?.loeft?.[0]?.top?.weight === 150 && ny?.periode_fra === d(fm, 1), 'øjebliksbilledet har tallene og perioden')
      kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
      await panel.screenshot({ path: join(DIR, 'coach-maanedsrapport-sendt-4408-390.png') })
    } finally { await c.ctx.close() }

    // 2. Atleten: linjen på Hjem, rapporten åbnet, Gem som billede, og under Fremgang.
    const a = await logInd(browser, ATHLETE_USER)
    try {
      const linje = a.page.locator('[data-4408-hjem-linje]').first()
      await linje.waitFor({ state: 'visible', timeout: 30000 })
      kraev((await linje.innerText()).trim() === `Din rapport for ${MAANED} er klar`, `linjen siger "Din rapport for ${MAANED} er klar"`)
      kraev(!(await a.page.content()).includes('HEMMELIG KLADDE'), 'kladden ses ikke af atleten')
      await a.page.screenshot({ path: join(DIR, 'atlet-hjem-linje-4408-390.png') })
      await linje.click()
      const rapport = a.page.locator('[data-4408-hjem-rapport] [data-4408-rapport]').first()
      await rapport.waitFor({ state: 'visible', timeout: 15000 })
      const titler = await rapport.locator('[data-4408-afsnit]').evaluateAll(els => els.map(e => e.getAttribute('data-4408-afsnit')))
      kraev(JSON.stringify(titler) === JSON.stringify(['Højdepunkter', 'Løft', 'Vægt', 'Logning', 'Coachens kommentar']), `rækkefølge ${titler.join(', ')}`)
      kraev((await rapport.innerText()).includes(KOMMENTAR), 'coachens kommentar vises')
      kraev(await ingenSidelaens(a.page), 'ingen sidelæns rulning hos atleten')
      await rapport.screenshot({ path: join(DIR, 'atlet-rapport-4408-390.png') })
      const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 15000 }), rapport.locator('[data-4408-gem-billede]').click()])
      const sti = join(DIR, 'atlet-rapport-billede-4408.png')
      await dl.saveAs(sti)
      kraev(dl.suggestedFilename() === `fremgangsrapport-${d(fm, 1).slice(0, 7)}.png`, `billedfil ${dl.suggestedFilename()}`)
      const { readFileSync } = await import('node:fs')
      const png = readFileSync(sti)
      kraev(png.subarray(1, 4).toString() === 'PNG' && png.length > 5000, `billedet er en PNG (${png.length} byte)`)
      // Teksten skal kunne ses: lyse pixels i billedets øverste halvdel (titel, højdepunkter, løft), ikke kun kommentaren.
      const lyse = await a.page.evaluate(async b64 => {
        const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode()
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height
        const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0)
        const px = cx.getImageData(0, 0, img.width, Math.floor(img.height / 2)).data
        let n = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 200 && px[i + 1] > 200 && px[i + 2] > 190) n++
        return n
      }, png.toString('base64'))
      kraev(lyse > 2000, `billedets tekst er synlig (lyse pixels i øverste halvdel: ${lyse})`)
      await a.page.getByText('Fremgang', { exact: true }).last().click()
      const fremgang = a.page.locator('[data-4408-fremgang-rapporter]').first()
      await fremgang.waitFor({ state: 'visible', timeout: 20000 })
      kraev((await fremgang.innerText()).includes(KOMMENTAR), 'rapporten ligger under Fremgang med kommentaren')
      kraev(!(await a.page.content()).includes('HEMMELIG KLADDE'), 'kladden ses heller ikke under Fremgang')
      await fremgang.screenshot({ path: join(DIR, 'atlet-fremgang-rapporter-4408-390.png') })
      kraev(a.sidefejl.length === 0, `ingen sidefejl hos atleten ${a.sidefejl.join(' | ')}`)
    } finally { await a.ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: fremgangsrapport 4408')
