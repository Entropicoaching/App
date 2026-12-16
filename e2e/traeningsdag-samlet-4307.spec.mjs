// ORDRE 4307: træningsdagen samlet (4299 dagen ét sted + 4300 fremgangslinje) ved 390 × 844 uden scroll (mock, opdigtet løfter med 3 ugers sætlog).
// Marc 15. dec.: træning "for meget i toppen så man skal scrolle ned for at trykke godkendt".
// Kør: E2E_VITE_PORT=5307 E2E_MOCK_PORT=8307 VITE_SUPABASE_URL=http://127.0.0.1:8307 node e2e/traeningsdag-samlet-4307.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const BAENK = '66666666-0000-4000-8000-000000004300'
const DOED = '66666666-0000-4000-8000-000000014300'
const ROW = '66666666-0000-4000-8000-000000024300'

let fejl = 0
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

// Mandag i ugen for n uger siden (dansk kalender), kl. 17 UTC, plus dage.
function dato(ugerSiden, dage = 0) {
  const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const d = new Date(`${idag}T17:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * ugerSiden + dage)
  return d.toISOString()
}

// Tre tidligere uger: squat 145 til 150, bænkpres 97,5 til 100, dødløft 175 til 180 (ældste først).
const UGER = [3, 2, 1]
const SQUAT = [[145, 3], [147.5, 3], [150, 3]]
const BAENKP = [[97.5, 3], [100, 2], [100, 3]]
const DOEDL = [[175, 3], [177.5, 2], [180, 2]]

function seed() {
  const s = buildSeed()
  s.tables.sessions[0].title = 'Dag 1 — Tunge løft'
  s.tables.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 102.5 },
    { id: DOED, session_id: SESSION_ID, name: 'Dødløft top set', sets: 1, reps: '2', intensity: 'RPE 8', note: null, exercise_order: 3, recommended_weight: 182.5 },
    { id: ROW, session_id: SESSION_ID, name: 'Roning', sets: 3, reps: '10', intensity: 'RPE 7', note: null, exercise_order: 4, recommended_weight: 60 },
  ]
  // Tidligere ugers øvelser har egne id'er (andre uger har andre id'er) og samme navne.
  const logs = []
  let n = 0
  const tidligere = (navn, ugerSiden, kg, reps, ekstra = {}) => {
    const id = `66666666-4300-4300-8300-${String(++n).padStart(12, '0')}`
    s.tables.exercises.push({ id, session_id: `55555555-4300-4300-8300-${String(ugerSiden).padStart(12, '0')}`, name: navn, sets: 1, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    logs.push({ id: `77777777-4300-4300-8300-${String(n).padStart(12, '0')}`, exercise_id: id, athlete_id: ATHLETE_ID, set_number: 1, weight: kg, reps_completed: reps,
      note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dato(ugerSiden, 1), ...ekstra })
  }
  UGER.forEach((u, i) => {
    // Uge 3 i squat er krydset af i enkel visning (planens tal med "Pas lavet"-mærket).
    tidligere('Squat top set', u, ...SQUAT[i], u === 3 ? { note: 'Pas lavet' } : {})
    tidligere('Bænkpres top set', u, ...BAENKP[i])
    tidligere('Dødløft top set', u, ...DOEDL[i])
  })
  // Roning har kun én uges log: ingen fremgangslinje.
  tidligere('Roning', 1, 60, 10)
  s.tables.exercise_logs = logs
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

const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })

// Tekststeder i første skærm (over bundmenuen), der nævner dagen: "I dag", dagens ugedag (lang eller kort) eller datoen.
const dagSteder = page => page.evaluate(() => {
  const nu = new Date()
  const lang = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'][nu.getDay()]
  const md = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][nu.getMonth()]
  const re = new RegExp(`(^|[^a-zæøå])(i dag|${lang}|${lang.slice(0, 3)}\\.|${nu.getDate()}\\.\\s*${md})`, 'i')
  const fund = []
  const gaa = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = gaa.nextNode(); n; n = gaa.nextNode()) {
    const el = n.parentElement
    if (!el || !re.test(n.textContent)) continue
    const st = getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden') continue
    const r = el.getBoundingClientRect()
    if (r.height > 0 && r.width > 0 && r.top >= 0 && r.top < window.innerHeight - 60) fund.push(n.textContent.trim())
  }
  return fund
})


const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  try {
    const { ctx, page, sidefejl } = await logInd(browser, ATHLETE_USER, true)
    try {
      const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pas.waitFor({ state: 'visible', timeout: 30000 })
      await pas.locator('[data-enkel-pas-lavet]').waitFor({ state: 'visible', timeout: 20000 })
      const kom = await pas.locator(`[data-enkel-fremgang-top="${EXERCISE_ID}"]`).first().waitFor({ state: 'attached', timeout: 20000 }).then(() => true, () => false)
      await page.waitForTimeout(1500)
      kraev(kom, 'fremgangslinjen (4300) ses sammen med dagen')
      const steder = await dagSteder(page)
      console.log('MAAL dagen i første skærm:', steder.length, JSON.stringify(steder))
      kraev(steder.length === 1, `dagen står ét sted i første skærm (${steder.length}: ${steder.join(' | ')})`)
      const linjer = pas.locator('[data-enkel-fremgang-top]')
      const antal = await linjer.count()
      kraev(antal === 3, `tre fremgangslinjer er tændt (${antal})`)
      kraev(await linjer.first().locator('summary').evaluate(el => /Sidst 150 kg × 3/.test(el.textContent)), 'fremgangslinjen viser seneste top set')
      const knap = pas.locator('[data-enkel-pas-lavet]')
      const r = await knap.boundingBox()
      console.log('MAAL Pas lavet: y =', r && Math.round(r.y), 'bund =', r && Math.round(r.y + r.height), 'af 844')
      kraev(r != null && r.y >= 0 && r.y + r.height <= 844, '"Pas lavet" ses helt uden at scrolle')
      kraev(await iSyne(knap), '"Pas lavet" er ikke dækket af bundmenuen')
      kraev(await page.evaluate(() => window.scrollY === 0), 'siden er ikke rullet')
      await page.screenshot({ path: join(DIR, 'efter-traeningsdag-390.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: træningsdagen samlet 4307')
