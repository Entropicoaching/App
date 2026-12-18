// ORDRE 4412: smerte vises ét sted på coachens forside, ved 390 x 844 som coach. Samme opdigtede atleter som 4405
// (fuld uge, smerte 6/10, ingen check-in), mock, uret styres (mandag 21. dec. 2026, ugen 14.-20. dec. er slut).
// Smerten står i "Kræver dig i dag"; ugereviewet har kun henvisningen. Kvitteres den ét sted, er den væk begge steder.
// Kør: E2E_VITE_PORT=5196 E2E_MOCK_PORT=8996 VITE_SUPABASE_URL=http://127.0.0.1:8996 node -r C:/Users/nugga/Hara/ordrer/koe/4405-lav.cjs e2e/smerte-et-sted-4412.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, WEEK_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || 'C:/Users/nugga/Hara/plan/4412'
mkdirSync(DIR, { recursive: true })
const NU = new Date('2026-12-21T09:00:00+01:00')
const B_ID = '33333333-4412-4412-8412-00000000000b', C_ID = '33333333-4412-4412-8412-00000000000c'
const SMERTE = 'smerte 6/10'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed() {
  const s = buildSeed({ now: new Date('2026-12-14T09:00:00+01:00') })
  s.tables.athletes.push({ ...s.tables.athletes[0], id: B_ID, user_id: null, name: 'Prøveatlet B', email: 'b4412@e2e.test' },
    { ...s.tables.athletes[0], id: C_ID, user_id: null, name: 'Prøveatlet C', email: 'c4412@e2e.test' })
  s.tables.weeks.push({ ...s.tables.weeks[0], id: '44444444-4412-4412-8412-00000000000b', athlete_id: B_ID },
    { ...s.tables.weeks[0], id: '44444444-4412-4412-8412-00000000000c', athlete_id: C_ID })
  s.tables.exercises = [{ id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 }]
  let n = 0
  const log = (id, kg, reps, dag) => ({ id: `77777777-4412-4412-8412-${String(++n).padStart(12, '0')}`, exercise_id: EXERCISE_ID, athlete_id: id,
    set_number: 1, weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: `${dag}T16:00:00.000Z` })
  s.tables.exercise_logs = [log(ATHLETE_ID, 147.5, 3, '2026-12-09'), log(ATHLETE_ID, 150, 3, '2026-12-15'),
    log(B_ID, 130, 3, '2026-12-08'), log(B_ID, 125, 3, '2026-12-16'), log(C_ID, 100, 5, '2026-12-17')]
  const v = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-15', '2026-12-16']
  s.tables.weight_logs = [ATHLETE_ID, B_ID, C_ID].flatMap((id, a) => v.map((d, i) => ({ id: `vejning-4412-${a}-${i}`, athlete_id: id, weight: 82 + a * 4 - i * 0.2, logged_at: d, created_at: `${d}T07:00:00.000Z` })))
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-12-14', sleep_hours: 7.5, energy: 4, stress: 2, pain: 1, comment: 'God uge, squat føltes let', sent_at: '2026-12-20T18:00:00.000Z' },
    { athlete_id: B_ID, week_start: '2026-12-14', sleep_hours: 6, energy: 2, stress: 4, pain: 6, comment: 'Knæet gør ondt i bunden af squat', sent_at: '2026-12-20T19:00:00.000Z' },
  ]
  s.tables.meal_logs = []
  s.tables.coach_signal_actions = []
  if (!s.tables.sessions.some(x => x.week_id === WEEK_ID)) throw new Error('seed uden session')
  return s
}

async function login(page) {
  await page.clock.setFixedTime(NU)
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-coach-idag]').first().waitFor({ state: 'visible', timeout: 30000 })
}

async function nyKontekst(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  return ctx
}

// Hvor mange gange står smerten på forsiden: i "Kræver dig i dag" og i ugereviewet (listen eller skærmen).
const taelSmerte = page => page.evaluate(smerte => {
  const tael = el => el ? el.innerText.split(smerte).length - 1 : 0
  return { idag: tael(document.querySelector('[data-coach-idag]')), review: tael(document.querySelector('section[data-ugereview]')) }
}, SMERTE)

async function aabnListe(page) {
  const sek = page.locator('section[data-ugereview]')
  await sek.first().waitFor({ timeout: 20000 })
  const top = sek.locator('[data-ugereview-linje-top]')
  if (await top.getAttribute('aria-expanded') !== 'true') await top.click()
  await sek.locator('li[data-ugereview-raekke]').first().waitFor()
  return sek
}
const tegnFor = (sek, id) => sek.locator(`li[data-ugereview-raekke="${id}"]`).getAttribute('data-ugereview-tegn')

const vite = await startVite(); const browser = await launchBrowser()
try {
  // Del 1: smerten står én gang; "Markér som set" i reviewet fjerner den også fra "Kræver dig i dag".
  let mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  mock.setClock?.(NU.toISOString())
  try {
    const ctx = await nyKontekst(browser)
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    await login(page)
    await page.locator(`[data-coach-idag] [data-coach-checkin="${B_ID}"]`).waitFor({ timeout: 20000 })
    const sek = await aabnListe(page)
    await page.waitForTimeout(500)
    const foer = await taelSmerte(page)
    console.log('SMERTE', JSON.stringify(foer))
    kraev(foer.idag === 1, `smerten står i "Kræver dig i dag": ${foer.idag}`)
    kraev(foer.review === 0, `ugereviewet gentager ikke smerten: ${foer.review}`)
    kraev(await tegnFor(sek, B_ID) !== 'smerte', `rækken for atlet B har ikke smertetegnet: ${await tegnFor(sek, B_ID)}`)
    const henvisning = sek.locator('[data-ugereview-smerte-henvisning]')
    kraev(await henvisning.count() === 1 && /^1 smertemelding, se Kræver dig i dag$/.test(await henvisning.innerText()),
      `henvisningen "1 smertemelding, se Kræver dig i dag": ${await henvisning.count() ? await henvisning.innerText() : 'mangler'}`)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'ingen sidelæns rulning ved 390')
    await page.screenshot({ path: join(DIR, 'forside-390.png'), fullPage: true })
    await sek.locator(`li[data-ugereview-raekke="${B_ID}"] button`).click()
    const skaerm = sek.locator('[data-ugereview-skaerm]')
    await skaerm.waitFor()
    const skaermTekst = await skaerm.innerText()
    console.log('SKAERM B\n' + skaermTekst)
    kraev(!skaermTekst.includes(SMERTE) && /smerte, se Kræver dig i dag/.test(skaermTekst), 'skærmen for atlet B henviser i stedet for at gentage smerten')
    kraev(/Knæet gør ondt/.test(skaermTekst), 'atletens egne ord står stadig på skærmen')
    await page.screenshot({ path: join(DIR, 'skaerm-b-390.png') })
    await skaerm.locator('[data-ugereview-set]').click()
    await page.locator(`[data-coach-idag] [data-coach-checkin="${B_ID}"]`).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
    const efter = await taelSmerte(page)
    kraev(efter.idag === 0 && efter.review === 0, `efter Markér som set er smerten væk begge steder: ${JSON.stringify(efter)}`)
    const checkinSet = mock.table('coach_signal_actions').filter(r => r.detector === 'entropi2_checkin_set' && r.athlete_id === B_ID)
    kraev(checkinSet.length === 1, 'mocken har check-in set for atlet B')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    await ctx.close()
  } finally { await mock.close().catch(() => {}) }

  // Del 2: Fjern i "Kræver dig i dag" fjerner også henvisningen i ugereviewet, og smerten kommer ikke tilbage der.
  mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  mock.setClock?.(NU.toISOString())
  try {
    const ctx = await nyKontekst(browser)
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    await login(page)
    const fjern = page.locator(`[data-coach-idag] [data-coach-fjern="checkin-${B_ID}"]`)
    await fjern.waitFor({ timeout: 20000 })
    await fjern.click()
    await page.locator(`[data-coach-idag] [data-coach-checkin="${B_ID}"]`).waitFor({ state: 'detached', timeout: 10000 }).catch(() => {})
    const sek = await aabnListe(page)
    await page.waitForTimeout(500)
    const efter = await taelSmerte(page)
    kraev(efter.idag === 0 && efter.review === 0, `efter Fjern i Kræver dig er smerten væk begge steder: ${JSON.stringify(efter)}`)
    kraev(await sek.locator('[data-ugereview-smerte-henvisning]').count() === 0, 'ingen henvisning efter Fjern')
    kraev(await tegnFor(sek, B_ID) !== 'smerte', `rækken for atlet B har ikke smertetegnet efter Fjern: ${await tegnFor(sek, B_ID)}`)
    await page.screenshot({ path: join(DIR, 'efter-fjern-390.png'), fullPage: true })
    await ctx.close()
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: smerte-et-sted 4412')
