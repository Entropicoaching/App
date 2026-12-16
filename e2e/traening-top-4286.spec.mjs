// ORDRE 4286: kortere top på Hjem før passet, og kg direkte på top set (mock, syntetiske data).
// Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt".
// Atleten åbner Hjem i enkel visning ved 390 × 844 med lang ugenote og blokbeskrivelse: top settets kg-felt og sæt 1
// ses uden at scrolle. Atleten skriver 142,5 kg i feltet og godkender sættet uden scroll. "Ret kg og gentagelser" og
// "Tilbage til enkel visning" ender på Hjem. Coachen ser 142,5 kg i Log.
// Kør: E2E_VITE_PORT=5286 E2E_MOCK_PORT=8286 VITE_SUPABASE_URL=http://127.0.0.1:8286 node e2e/traening-top-4286.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const BACKOFF = '66666666-0000-4000-8000-000000004286'

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }

// Ugenote og blokbeskrivelse er lange, som hos en coach der skriver meget.
function seed() {
  const s = buildSeed()
  s.tables.weeks[0].coach_note = 'Hold teknikken ren i squat, og stop sættet hvis farten falder meget. Husk at sove godt før det tunge pas, og spis ordentligt dagen før. Skriv til mig, hvis knæet driller.'
  s.tables.weeks[0].block_description = 'Fire uger med tunge singler og triples før næste test. Vi bygger volumen ned og intensitet op, så du står frisk til testdagen.'
  s.tables.sessions[0].title = 'Dag 1 — Squat'
  s.tables.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 140 },
    { id: BACKOFF, session_id: SESSION_ID, name: 'Squat back-off', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 2, recommended_weight: 120 },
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

// Synlig og ikke dækket: midten må ikke ligge under fanebjælken eller den faste "Pas lavet"-række.
const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })
const top = loc => loc.evaluate(el => Math.round(el.getBoundingClientRect().top))

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const raekker = (ex, n) => mock.table('exercise_logs').filter(r => r.exercise_id === ex && (n == null || r.set_number === n))
  try {
    const { ctx, page, sidefejl } = await logInd(browser, ATHLETE_USER, true)
    try {
      // 1. Hjem ved 390 × 844: top settets godkend-boks og kg-felt ses uden scroll.
      const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pas.waitFor({ state: 'visible', timeout: 30000 })
      const boks = pas.locator(`[data-enkel-saet-bokse="${EXERCISE_ID}"] [data-enkel-saet="1"]`).first()
      await boks.waitFor({ state: 'visible', timeout: 20000 })
      await page.waitForTimeout(800)
      kraev(await page.evaluate(() => window.scrollY) === 0, 'siden står øverst ved åbning')
      const maal = { pas: await top(pas), forsteKort: await top(pas.locator('[data-enkel-kort]').first()), boks: await top(boks) }
      console.log('MAAL px fra skærmens top:', JSON.stringify(maal))
      kraev(await iSyne(boks), `top settets sæt 1 (godkend) ses og kan trykkes uden scroll ved 390 × 844 (top ${maal.boks} px)`)
      kraev(await iSyne(pas.locator('[data-enkel-pas-lavet]')), '"Pas lavet" ses uden scroll')
      const kg = pas.locator(`[data-enkel-top-kg="${EXERCISE_ID}"]`)
      kraev(await kg.count() === 1, 'top set har et kg-felt i enkel visning')
      await page.screenshot({ path: join(DIR, 'hjem-390.png'), fullPage: false })

      // 2. Kg direkte på top set: 142,5 kg og tryk på sæt 1, uden scroll.
      if (await kg.count() === 1) {
        kraev(await iSyne(kg), 'kg-feltet ses uden scroll')
        await kg.fill('142,5')
        await boks.click()
        kraev(await page.evaluate(() => window.scrollY) === 0, 'godkendt uden at scrolle')
        kraev(await vent(() => raekker(EXERCISE_ID, 1).some(r => Number(r.weight) === 142.5 && r.reps_completed === 3)), 'top set gemt som 142,5 kg × 3')
        kraev(await vent(async () => await boks.getAttribute('data-tilstand') === 'lavet'), 'top set står krydset af')
        await page.screenshot({ path: join(DIR, 'hjem-390-kg.png'), fullPage: false })
      }

      // 3. "Ret kg og gentagelser" og "Tilbage til enkel visning" ender på Hjem.
      await pas.locator('[data-enkel-ret]').click()
      await page.locator('[data-enkel-tilbage]').waitFor({ state: 'visible', timeout: 20000 })
      await page.locator('[data-enkel-tilbage]').click()
      kraev(await page.locator('[data-enkel-visning] [data-enkel-se-ugen]').waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false),
        'efter "Tilbage til enkel visning" står atleten på Hjem')
      kraev(raekker(EXERCISE_ID, 1).length === 1 && Number(raekker(EXERCISE_ID, 1)[0].weight) === 142.5, 'top set beholder 142,5 kg')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl hos atleten ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }

    // 4. Coachen ser kg: Log-fanen viser 142,5 kg på top set.
    const c = await logInd(browser, COACH_USER, false)
    try {
      await c.page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
      await c.page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
      await c.page.getByRole('button', { name: /Log$/ }).first().click()
      const linje = c.page.getByText(/142[,.]5/).first()
      kraev(await linje.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false), 'coachen ser 142,5 kg i Log')
      await c.page.screenshot({ path: join(DIR, 'coach-ser-kg.png'), fullPage: false })
      kraev(c.sidefejl.length === 0, `ingen sidefejl hos coachen ${c.sidefejl.join(' | ')}`)
    } finally { await c.ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: kort top og kg på top set 4286')
