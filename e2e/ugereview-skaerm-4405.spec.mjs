// ORDRE 4405 KONTROL: coachens review-skærm, én atlet på én skærm, ved 390 x 844 og 1280 x 800. Tre opdigtede atleter
// (fuld uge, smerte, ingen check-in), mock, uret styres (mandag 21. dec. 2026, ugen 14.-20. dec. er slut).
// Kør: E2E_VITE_PORT=5195 E2E_MOCK_PORT=8995 VITE_SUPABASE_URL=http://127.0.0.1:8995 node -r C:/Users/nugga/Hara/ordrer/koe/4405-lav.cjs e2e/ugereview-skaerm-4405.spec.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, WEEK_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || 'C:/Users/nugga/Hara/plan/4405'
mkdirSync(DIR, { recursive: true })
const NU = new Date('2026-12-21T09:00:00+01:00')
const B_ID = '33333333-4405-4405-8405-00000000000b', C_ID = '33333333-4405-4405-8405-00000000000c'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed() {
  const s = buildSeed({ now: new Date('2026-12-14T09:00:00+01:00') })
  s.tables.athletes.push({ ...s.tables.athletes[0], id: B_ID, user_id: null, name: 'Prøveatlet B', email: 'b4405@e2e.test' },
    { ...s.tables.athletes[0], id: C_ID, user_id: null, name: 'Prøveatlet C', email: 'c4405@e2e.test' })
  s.tables.weeks.push({ ...s.tables.weeks[0], id: '44444444-4405-4405-8405-00000000000b', athlete_id: B_ID },
    { ...s.tables.weeks[0], id: '44444444-4405-4405-8405-00000000000c', athlete_id: C_ID })
  s.tables.exercises = [{ id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 }]
  let n = 0
  const log = (id, kg, reps, dag) => ({ id: `77777777-4405-4405-8405-${String(++n).padStart(12, '0')}`, exercise_id: EXERCISE_ID, athlete_id: id,
    set_number: 1, weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: `${dag}T16:00:00.000Z` })
  s.tables.exercise_logs = [log(ATHLETE_ID, 147.5, 3, '2026-12-09'), log(ATHLETE_ID, 150, 3, '2026-12-15'),
    log(B_ID, 130, 3, '2026-12-08'), log(B_ID, 125, 3, '2026-12-16'), log(C_ID, 100, 5, '2026-12-17')]
  const v = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-14', '2026-12-15', '2026-12-16']
  s.tables.weight_logs = [ATHLETE_ID, B_ID, C_ID].flatMap((id, a) => v.map((d, i) => ({ id: `vejning-4405-${a}-${i}`, athlete_id: id, weight: 82 + a * 4 - i * 0.2, logged_at: d, created_at: `${d}T07:00:00.000Z` })))
  s.tables.weekly_checkin_v1 = [
    { athlete_id: ATHLETE_ID, week_start: '2026-12-14', sleep_hours: 7.5, energy: 4, stress: 2, pain: 1, comment: 'God uge, squat føltes let', sent_at: '2026-12-20T18:00:00.000Z' },
    { athlete_id: B_ID, week_start: '2026-12-14', sleep_hours: 6, energy: 2, stress: 4, pain: 6, comment: 'Knæet gør ondt i bunden af squat', sent_at: '2026-12-20T19:00:00.000Z' },
  ]
  s.tables.meal_logs = ['2026-12-15', '2026-12-16', '2026-12-17'].map((d, i) => ({ id: `maal-4405-${i}`, athlete_id: ATHLETE_ID, date: d, meal: 'frokost', kcal: 2800, protein: 180 }))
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

async function nyKontekst(browser, viewport) {
  const ctx = await browser.newContext({ viewport, hasTouch: true })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  return ctx
}

async function visSkaerm(page, skaerm, fil) {
  await skaerm.evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 8))
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(DIR, fil) })
  // Knapperne nederst skal kunne trykkes uden at ligge under menulinjen.
  return skaerm.locator('[data-ugereview-set]').evaluate(el => {
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
    return y < window.innerHeight && el.contains(document.elementFromPoint(x, y))
  })
}

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  mock.setClock?.(NU.toISOString())
  try {
    const ctx = await nyKontekst(browser, { width: 390, height: 844 })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    await login(page)
    const sek = page.locator('section[data-ugereview]')
    const synlig = await sek.first().waitFor({ timeout: 20000 }).then(() => true, () => false)
    kraev(synlig, 'linjen "Klar til review" vises')
    if (synlig) {
      const top = sek.locator('[data-ugereview-linje-top]')
      kraev(await top.innerText() === '▸Klar til review (3)' || /Klar til review \(3\)/.test(await top.innerText()), `én linje "Klar til review (3)": ${await top.innerText()}`)
      kraev(await page.evaluate(() => {
        const a = document.querySelector('section[data-ugereview]').getBoundingClientRect().top
        const b = document.querySelector('[data-coach-idag]').getBoundingClientRect().top
        return a < b
      }), 'linjen står over "Kræver dig i dag"')
      await page.screenshot({ path: join(DIR, 'forside-linje-390.png') })
      await top.click()
      const raekker = sek.locator('li[data-ugereview-raekke]')
      await raekker.first().waitFor()
      kraev(await raekker.count() === 3, 'listen har 3 rækker')
      const tegn = await raekker.evaluateAll(els => els.map(e => e.getAttribute('data-ugereview-tegn')))
      console.log('TEGN', JSON.stringify(tegn))
      // Ordre 4412: smerten står i "Kræver dig i dag"; rækken henviser dertil (smerte-ovenfor).
      kraev(tegn.includes('smerte-ovenfor') && tegn.includes('ingen-checkin'), 'rækkerne viser smertehenvisning og ingen check-in')
      await page.screenshot({ path: join(DIR, 'liste-390.png') })
      await raekker.first().locator('button').click()
      const skaerm = sek.locator('[data-ugereview-skaerm]')
      await skaerm.waitFor()
      const raekkefoelge = await skaerm.locator('[data-ugereview-sektion]').evaluateAll(els => els.map(e => e.getAttribute('data-ugereview-sektion')))
      console.log('SEKTIONER', JSON.stringify(raekkefoelge))
      const tekst = await skaerm.innerText()
      console.log('SKAERM 1\n' + tekst)
      kraev(!/NaN|undefined|null/.test(tekst), 'ingen NaN/undefined/null')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'ingen sidelæns rulning ved 390')
      kraev(await visSkaerm(page, skaerm, 'skaerm-1-390.png'), 'Markér som set kan trykkes uden at ligge under menulinjen')
      const set = new Set([await skaerm.getAttribute('data-ugereview-atlet')])
      const forste = await skaerm.getAttribute('data-ugereview-skaerm')
      await skaerm.locator('[data-ugereview-naeste]').click()
      set.add(await skaerm.getAttribute('data-ugereview-atlet'))
      await visSkaerm(page, skaerm, 'skaerm-2-390.png')
      console.log('SKAERM 2\n' + await skaerm.innerText())
      // Swipe til venstre er det samme som "Næste atlet".
      await skaerm.evaluate(el => {
        const t = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y })
        el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(300, 400)], changedTouches: [t(300, 400)] }))
        el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(120, 405)] }))
      })
      await page.waitForTimeout(300)
      set.add(await skaerm.getAttribute('data-ugereview-atlet'))
      kraev(set.size === 3, `næste atlet (knap og swipe) viser alle tre i træk: ${set.size}`)
      await visSkaerm(page, skaerm, 'skaerm-3-390.png')
      console.log('SKAERM 3\n' + await skaerm.innerText())
      const fjernet = await skaerm.getAttribute('data-ugereview-atlet')
      await skaerm.locator('[data-ugereview-set]').click()
      await page.waitForTimeout(1500)
      kraev(/Klar til review \(2\)/.test(await top.innerText()), `tallet falder til 2 efter Markér som set: ${await top.innerText()}`)
      kraev(await skaerm.getAttribute('data-ugereview-skaerm') === forste, 'efter Markér som set står næste atlet (rundt til den første)')
      const gemt = mock.table('coach_signal_actions').filter(r => r.detector === 'entropi2_ugereview_set')
      kraev(gemt.length === 1 && gemt[0].athlete_id === fjernet && /2026-12-14/.test(gemt[0].signal_fingerprint), 'mocken har set-rækken for ugen 14. dec.')
      await visSkaerm(page, skaerm, 'efter-set-390.png')
    }
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    await ctx.close()

    const dctx = await nyKontekst(browser, { width: 1280, height: 800 })
    const dpage = await dctx.newPage(); dpage.setDefaultTimeout(15000)
    await login(dpage)
    const dsek = dpage.locator('section[data-ugereview]')
    await dsek.waitFor({ timeout: 20000 })
    await dsek.locator('[data-ugereview-linje-top]').click()
    await dsek.locator('li[data-ugereview-raekke] button').first().click()
    await dsek.locator('[data-ugereview-skaerm]').waitFor()
    kraev(await dpage.evaluate(() => document.documentElement.scrollWidth <= 1280), 'ingen sidelæns rulning ved 1280')
    kraev(await visSkaerm(dpage, dsek.locator('[data-ugereview-skaerm]'), 'skaerm-desktop.png'), 'desktop: Markér som set kan trykkes')
    await dctx.close()
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: ugereview-skaerm 4405')
