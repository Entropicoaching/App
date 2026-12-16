// ORDRE 4269: løfterens dag ende til ende i enkel visning ved 390 px (mock, syntetiske data).
// Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt ... klikke en helt øvelse af på en gang".
// Atleten åbner dagens pas på Hjem: "Pas lavet" ses uden at scrolle. Top set logges med egne kg via Ret, back-off krydses af
// som hel øvelse med ét tryk, ét kryds i bænkpres fortrydes, og "Pas lavet" afslutter passet. Coachen ser passet som lavet.
// Kør: E2E_VITE_PORT=5269 E2E_MOCK_PORT=8269 VITE_SUPABASE_URL=http://127.0.0.1:8269 node e2e/traeningsdag-4269.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const BACKOFF = '66666666-0000-4000-8000-000000004269'
const BAENK = '66666666-0000-4000-8000-000000004270'
const RO = '66666666-0000-4000-8000-000000004271'

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }

// Et almindeligt pas: top set, back-off, bænkpres og roning, med ugenote og blokbeskrivelse øverst som hos en rigtig coach.
function seed() {
  const s = buildSeed()
  s.tables.weeks[0].coach_note = 'Hold teknikken ren i squat, og stop sættet hvis farten falder meget.'
  s.tables.weeks[0].block_description = 'Fire uger med tunge singler og triples før næste test.'
  s.tables.sessions[0].title = 'Dag 1 — Squat og bænk'
  s.tables.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 140 },
    { id: BACKOFF, session_id: SESSION_ID, name: 'Squat back-off', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 2, recommended_weight: 120 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 4, reps: '6', intensity: 'RPE 7', note: null, exercise_order: 3, recommended_weight: 80 },
    { id: RO, session_id: SESSION_ID, name: 'Roning med stang', sets: 3, reps: '10', intensity: null, note: null, exercise_order: 4, recommended_weight: 50 },
  ]
  s.tables.exercise_logs = []
  return s
}

async function logInd(browser, user, enkel) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}

const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight })

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const raekker = (ex, n) => mock.table('exercise_logs').filter(r => r.exercise_id === ex && (n == null || r.set_number === n))
  try {
    const { ctx, page, sidefejl } = await logInd(browser, ATHLETE_USER, true)
    try {
      // 1. Dagens pas på Hjem: "Pas lavet" (enkel visnings Godkendt) skal ses uden at scrolle.
      const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pas.waitFor({ state: 'visible', timeout: 30000 })
      await pas.locator('[data-enkel-pas-lavet]').waitFor({ state: 'attached', timeout: 20000 })
      await page.waitForTimeout(500)
      kraev(await page.evaluate(() => window.scrollY) === 0, 'siden står øverst ved åbning')
      kraev(await iSyne(pas.locator('[data-enkel-pas-lavet]')), '"Pas lavet" ses uden at scrolle ved 390 × 844')
      await page.screenshot({ path: join(DIR, '1-dagens-pas.png'), fullPage: false })

      // 2. Top set med egne kg: Ret, sæt 1 i top set får 142,5 kg × 3, tilbage til enkel visning.
      await pas.locator('[data-enkel-ret]').click()
      const vaegt = page.getByLabel(/Vægt.*sæt 1|Vægt · .*1$/).first()
      await vaegt.waitFor({ state: 'visible', timeout: 20000 })
      await vaegt.fill('142.5'); await page.getByLabel(/Reps.*sæt 1|Reps · .*1$/).first().fill('3')
      await page.getByRole('button', { name: /(Log sæt|Gemt ✓, opdatér sæt) · .*1$/ }).first().click()
      kraev(await vent(() => raekker(EXERCISE_ID, 1).some(r => Number(r.weight) === 142.5 && r.reps_completed === 3)), 'top set gemt som 142,5 kg × 3')
      await page.screenshot({ path: join(DIR, '2-top-set-kg.png'), fullPage: false })
      await page.locator('[data-enkel-tilbage]').click()
      const pasP = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pasP.waitFor({ state: 'visible', timeout: 20000 })
      const boks = (ex, n) => pasP.locator(`[data-enkel-saet-bokse="${ex}"] [data-enkel-saet="${n}"]`).first()
      kraev(await vent(async () => await boks(EXERCISE_ID, 1).getAttribute('data-tilstand') === 'lavet'), 'top set står krydset af i enkel visning')

      // 3. Hel øvelse på én gang: back-off krydses af med ét tryk.
      const alle = pasP.locator(`[data-enkel-alle-saet="${BACKOFF}"]`)
      kraev(await alle.count() === 1, 'back-off har en knap til at krydse hele øvelsen af')
      if (await alle.count() === 1) {
        await alle.click()
        const tilst = await Promise.all([1, 2, 3].map(n => boks(BACKOFF, n).getAttribute('data-tilstand')))
        kraev(tilst.every(t => t === 'venter' || t === 'lavet'), `alle tre back-off-sæt krydset med ét tryk (${tilst.join(',')})`)
        kraev(await vent(() => raekker(BACKOFF).length === 3), `back-off skrevet som 3 sæt (${raekker(BACKOFF).length})`)
        kraev(raekker(BACKOFF).every(r => Number(r.weight) === 120 && r.reps_completed === 5), 'back-off med planens 120 kg × 5')
      }
      await pasP.locator(`[data-enkel-kort="${BACKOFF}"]`).evaluate(el => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: join(DIR, '3-hel-oevelse.png'), fullPage: false })

      // 4. Fortryd ét kryds: bænkpres sæt 1 og 2 krydses, sæt 2 fortrydes med et nyt tryk inden for 3 sekunder.
      await boks(BAENK, 1).click(); await boks(BAENK, 2).click()
      await boks(BAENK, 2).click()
      kraev(await boks(BAENK, 2).getAttribute('data-tilstand') === 'tom', 'bænkpres sæt 2 er fortrudt (tom)')
      await page.waitForTimeout(4000)
      kraev(raekker(BAENK, 1).length === 1 && raekker(BAENK, 2).length === 0, 'kun bænkpres sæt 1 er skrevet efter fortryd')
      await pasP.locator(`[data-enkel-kort="${BAENK}"]`).evaluate(el => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: join(DIR, '4-fortryd.png'), fullPage: false })

      // 5. Afslut passet: "Pas lavet" gemmer resten med planens tal; top set beholder de loggede kg.
      await page.evaluate(() => window.scrollTo(0, 0))
      const knap = pasP.locator('[data-enkel-pas-lavet]')
      kraev(await iSyne(knap), '"Pas lavet" ses stadig uden at scrolle efter Ret og kryds')
      await knap.click()
      await pasP.locator('[data-enkel-lavet]').waitFor({ state: 'visible', timeout: 30000 })
      const alleRaekker = mock.table('exercise_logs')
      kraev(alleRaekker.length === 11, `passet har 11 sæt i loggen (${alleRaekker.length})`)
      kraev(raekker(EXERCISE_ID, 1).length === 1 && Number(raekker(EXERCISE_ID, 1)[0].weight) === 142.5, 'top set er ikke skrevet over af "Pas lavet"')
      kraev(new Set(alleRaekker.map(r => `${r.exercise_id}|${r.set_number}`)).size === alleRaekker.length, 'ingen dobbelte sæt')
      await pasP.locator('[data-enkel-lavet]').evaluate(el => el.scrollIntoView({ block: 'center' }))
      await page.screenshot({ path: join(DIR, '5-pas-lavet.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl hos atleten ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }

    // 6. Coachen ser passet som lavet: Log-fanen viser 11/11 sæt.
    const c = await logInd(browser, COACH_USER, false)
    try {
      await c.page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
      await c.page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
      await c.page.getByRole('button', { name: /Log$/ }).first().click()
      const linje = c.page.getByText('11/11 sæt').first()
      kraev(await linje.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false), 'coachen ser 11/11 sæt i Log')
      await c.page.screenshot({ path: join(DIR, '6-coach-ser-lavet.png'), fullPage: false })
      kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
    } finally { await c.ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: løfterens dag ende til ende 4269')
