// ORDRE 2566m · coachens forside er rolig: Kræver dig (højst 5), søg + én kompakt linje pr. atlet, alt andet foldet.
// 15 syntetiske atleter, Chromium, fast tid lørdag 2026-11-28. E2E_MAAL=1 skriver kun tal (trin 0), ellers kræves rækkefølge, søgning og ét tryk ind.
// Koersel: E2E_VITE_PORT=5566 E2E_MOCK_PORT=8966 VITE_SUPABASE_URL=http://127.0.0.1:8966 [E2E_BREDDE=1280] [E2E_TEMA=lys] [E2E_MAAL=1] node e2e/coach-forside-overblik-2566m.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const DESKTOP = process.env.E2E_BREDDE === '1280'
const LYS = process.env.E2E_TEMA === 'lys'
const MAAL = process.env.E2E_MAAL === '1'
const LABEL = `${DESKTOP ? 1280 : 390}${LYS ? '-lys' : '-moerk'}`
const FAST = Date.parse('2026-11-28T08:00:00Z')
const ago = min => new Date(FAST - min * 60000).toISOString()
const dag = n => ago(n * 1440)
const MANDAG = '2026-11-23'
// 15 atleter: smerte 2, ingen log i 4 dage 1, kost 3, video der venter 2, ferie 1, stævne om 10 dage 1, rolig 5
const TYPER = ['smerte', 'smerte', 'ingenlog', 'kost', 'kost', 'kost', 'video', 'video', 'ferie', 'staevne', 'rolig', 'rolig', 'rolig', 'rolig', 'rolig']
const FORNAVNE = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima', 'Mike', 'November', 'Oscar']

export function seed() {
  const data = buildSeed({ now: new Date(FAST) }), t = data.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.messages = []; t.video_analyses = []
  TYPER.forEach((type, i) => {
    const n = String(i + 1).padStart(12, '0'), m = String(i + 1).padStart(3, '0')
    const userId = `25660000-0000-4000-8000-${n}`, athleteId = `25661111-1111-4111-8111-${n}`
    t.profiles.push({ id: userId, role: 'athlete', email: `o${i + 1}@e2e.test`, last_seen: null })
    t.athletes.push({ id: athleteId, user_id: userId, name: `Atlet ${FORNAVNE[i]}`, coach_id: COACH_USER.id, email: `o${i + 1}@e2e.test`,
      status: type === 'ferie' ? 'ferie' : 'active', vacation_until: type === 'ferie' ? '2026-12-06' : null, hidden: false, snooze_until: null,
      competition_date: type === 'staevne' ? '2026-12-08' : null, onboarding_completed_at: '2026-09-01T08:00:00Z' })
    if (type !== 'kost') [MANDAG, '2026-11-30'].forEach((start, w) => {
      const wk = `${m}${w + 1}`
      t.weeks.push({ id: `25662222-2222-4222-8222-000000000${wk}`, athlete_id: athleteId, week_number: w + 1, block_name: 'Base', start_date: start })
      t.sessions.push({ id: `25663333-3333-4333-8333-000000000${wk}`, week_id: `25662222-2222-4222-8222-000000000${wk}`, title: 'Dag 1 · Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
      t.exercises.push({ id: `25664444-4444-4444-8444-000000000${wk}`, session_id: `25663333-3333-4333-8333-000000000${wk}`, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
    })
    const exId = `25664444-4444-4444-8444-000000000${m}1`
    const log = (dageSiden, note) => t.exercise_logs.push({ id: `25665555-5555-4555-8555-${n}`, exercise_id: exId, athlete_id: athleteId, set_number: 1, weight: 100, reps_completed: 5,
      note, rpe_actual: 7, rpe_planned: null, skipped: false, logged_at: dag(dageSiden) })
    if (type === 'smerte') log(1, 'Syntetisk note: knæet gør ondt')
    else if (type === 'ingenlog') log(4, null)
    else if (type === 'kost') kostPakkeTilAtlet(t, { athleteId, now: new Date(FAST) })
    else log(0, null)
    if (type === 'video') t.video_analyses.push({ id: `25666666-6666-4666-8666-${n}`, athlete_id: athleteId, lift: 'squat', variation: 'competition_squat', load_kg: 100, reps_count: 3,
      status: 'draft', source_mode: 'athlete_submission', analysis_state: null, created_at: ago(60) })
  })
  const planer = t.kostplan_v1_plans ?? []
  planer.forEach((p, i) => { p.id = `25668888-8888-4888-8888-${String(i + 1).padStart(12, '0')}` })
  return data
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: DESKTOP ? { width: 1280, height: 800 } : { width: 390, height: 844 }, colorScheme: LYS ? 'light' : 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL)
    if (LYS) { await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys')); await page.reload() }
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const idag = page.locator('[data-coach-idag]')
    await idag.locator('[data-coach-action]').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.locator('[data-u11-atlet]').first().waitFor({ state: 'attached', timeout: 30000 })
    await page.waitForTimeout(2500)
    // Måling: hvor langt skal man rulle, før atlet nr. 10 (alfabetisk) er helt synlig, og hvad står over listen.
    const maal = await page.evaluate(() => {
      const raekker = [...document.querySelectorAll('[data-u11-atlet]')]
      const tiende = raekker[9], foerste = raekker[0], vh = window.innerHeight
      const bund = tiende ? tiende.getBoundingClientRect().bottom + window.scrollY : null
      const main = document.querySelector('[data-entropi2-coach]')
      const fokus = [...main.querySelectorAll('button,summary,input,a,[role=button]')]
      const foerListen = fokus.filter(el => foerste && (el.compareDocumentPosition(foerste) & Node.DOCUMENT_POSITION_FOLLOWING) && !el.closest('[data-u11-atlet]'))
      const overskrifter = [...main.querySelectorAll('h1,h2')].filter(el => foerste && (el.compareDocumentPosition(foerste) & Node.DOCUMENT_POSITION_FOLLOWING))
      return { vh, atleterIListen: raekker.length, scrollTilAtlet10: bund == null ? null : Math.max(0, Math.round(bund - vh)),
        toppenAfListenY: foerste ? Math.round(foerste.getBoundingClientRect().top + window.scrollY) : null,
        elementerOverListen: foerListen.length, overskrifterOverListen: overskrifter.map(e => e.innerText.replace(/\s+/g, ' ').trim()),
        sidehoejde: document.documentElement.scrollHeight, bred: document.documentElement.scrollWidth - window.innerWidth }
    })
    maal.label = LABEL
    if (MAAL) {
      console.log(JSON.stringify(maal))
      await page.screenshot({ path: join(process.env.E2E_2566_OUT || OUT_DIR, `coach-forside-2566m-foer-${LABEL}.png`), fullPage: false })
      console.log('FEJL:', JSON.stringify(fejl))
      return
    }
    console.log(JSON.stringify(maal))
    await page.screenshot({ path: join(process.env.E2E_2566_OUT || OUT_DIR, `coach-forside-2566m-efter-${LABEL}.png`), fullPage: false })
    // a, b, c: Kræver dig øverst, så søgefelt og atletliste, så de foldede afsnit (Ugen, Mere). Intet andet over listen.
    const raekkefoelge = await page.evaluate(() => {
      const y = el => el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null
      return { idag: y(document.querySelector('[data-coach-idag]')), soeg: y(document.querySelector('input[type="search"]')),
        liste: y(document.querySelector('[data-u11-atlet]')), ugen: y(document.querySelector('[data-coach-fold="ugen"]')),
        mere: y(document.querySelector('[data-coach-fold="mere"]')), ugenAaben: document.querySelector('[data-coach-fold="ugen"]')?.open,
        mereAaben: document.querySelector('[data-coach-fold="mere"]')?.open }
    })
    assert.ok(raekkefoelge.idag < raekkefoelge.soeg && raekkefoelge.soeg < raekkefoelge.liste && raekkefoelge.liste < raekkefoelge.ugen && raekkefoelge.ugen < raekkefoelge.mere, JSON.stringify(raekkefoelge))
    assert.equal(raekkefoelge.ugenAaben, false); assert.equal(raekkefoelge.mereAaben, false)
    assert.deepEqual(maal.overskrifterOverListen, ['Kræver dig i dag', 'Dine atleter (15)'], 'kun Kræver dig står over listen')
    const kraever = await idag.locator('[data-coach-action]').allInnerTexts()
    assert.ok(kraever.length >= 1 && kraever.length <= 5, `højst 5 linjer i Kræver dig, fik ${kraever.length}`)
    assert.ok(kraever.some(t => /Smerte/.test(t)) && kraever.some(t => /Ingen log i 4 dage/.test(t)) && kraever.some(t => /Video venter/.test(t)), kraever.join(' | '))
    // Atletlisten: 15 linjer, alfabetisk, hver med navn, prik og højst én note; stævne og ferie står som note.
    const linjer = await page.locator('[data-u11-atlet]').evaluateAll(els => els.map(el => ({ id: el.dataset.u11Atlet, navn: el.querySelector('strong').innerText, note: el.querySelector('[data-u11-note]')?.innerText ?? null,
      prik: el.querySelector('[data-u11-prik]')?.dataset.u11Prik, hoejde: Math.round(el.getBoundingClientRect().height) })))
    assert.equal(linjer.length, 15)
    assert.deepEqual(linjer.map(l => l.navn), [...linjer.map(l => l.navn)].sort((a, b) => a.localeCompare(b, 'da')))
    assert.ok(linjer.every(l => l.hoejde <= 60 && l.prik), JSON.stringify(linjer.filter(l => l.hoejde > 60 || !l.prik)))
    assert.equal(linjer.find(l => l.navn === 'Atlet India').note, 'Ferie til 6/12')
    assert.equal(linjer.find(l => l.navn === 'Atlet Juliet').note, 'Stævne om 10 dage')
    assert.equal(linjer.find(l => l.navn === 'Atlet Alfa').prik, 'kraever')
    // Intet forsvinder: mærker og program for en atlet ligger bag "⋯" i hendes egen linje.
    await page.locator('[data-u11-flere] summary[aria-label="Flere tal for Atlet India"]').click()
    const flere = await page.locator('[data-u11-flere]').filter({ has: page.locator('summary[aria-label="Flere tal for Atlet India"]') }).innerText()
    assert.match(flere, /Ferie til 6\/12/); assert.match(flere, /Uge 1|uge 1/)
    await page.locator('[data-u11-flere] summary[aria-label="Flere tal for Atlet India"]').click()
    // Søgning: altid synlig, filtrerer, nulstilles.
    const soeg = page.locator('[data-entropi2-coach] input[type="search"]')
    await soeg.fill('juliet')
    assert.equal(await page.locator('[data-u11-atlet]').count(), 1)
    await page.getByRole('button', { name: 'Nulstil søgning' }).click()
    assert.equal(await page.locator('[data-u11-atlet]').count(), 15)
    // Ét tryk ind til en bestemt atlets program.
    await page.getByRole('button', { name: 'Åbn programmet for Atlet Foxtrot' }).click()
    await page.getByText('Atlet Foxtrot').first().waitFor({ state: 'visible', timeout: 20000 })
    assert.equal(await page.locator('[data-u11-atlet]').count(), 0, 'listen er forladt, atletens egen side er åben')
    assert.ok(maal.bred <= 0, `ingen vandret scroll, fandt ${maal.bred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${LABEL}`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-forside-overblik-2566m.spec.mjs')) main()
