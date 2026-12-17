// ORDRE 4366 (overdragelsen 14. dec., prioritet 5: "Træning: fremgang og top set"): fra øvelsen i dagens pas ét tryk
// til løftets fremgang (top set kg × reps @ RPE og e1RM pr. uge, nyeste øverst) og ét tryk tilbage til sættet.
// 390 x 844 som atlet, mock, opdigtet løfter med 6 ugers top sets i squat, bænkpres og dødløft. Pas åbnes fra Hjem.
// Kør: E2E_VITE_PORT=5366 E2E_MOCK_PORT=8366 VITE_SUPABASE_URL=http://127.0.0.1:8366 node e2e/traening-fremgang-4366.spec.mjs [foer|efter]
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const BAENK = 'e4366000-0000-4000-8000-000000000010', DOED = 'e4366000-0000-4000-8000-000000000020'
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const maal = {}

// Mandag i ugen for n uger siden (dansk kalender), kl. 17 UTC, plus dage.
function dato(ugerSiden, dage = 0) {
  const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const d = new Date(`${idag}T17:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * ugerSiden + dage)
  return d.toISOString()
}

// Seks tidligere uger, ældste først: [kg, reps, RPE] for top sættet; et backoff-sæt pr. uge tæller ikke som top set.
const UGER = [6, 5, 4, 3, 2, 1]
const SQUAT = [[140, 3, 7.5], [142.5, 3, 8], [142.5, 4, 8], [145, 3, 8], [147.5, 3, 8.5], [150, 3, 8]]
const BAENKP = [[95, 3, 8], [95, 4, 8], [97.5, 3, 8], [97.5, 3, 7.5], [100, 2, 8], [100, 3, 8.5]]
const DOEDL = [[170, 2, 8], [172.5, 2, 8], [175, 2, 8.5], [175, 3, 8], [177.5, 2, 8], [180, 2, 8]]

function seed() {
  const s = buildSeed()
  s.tables.sessions[0].title = 'Dag 1 — Tunge løft'
  s.tables.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat', sets: 4, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 150 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 3, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 100 },
    { id: DOED, session_id: SESSION_ID, name: 'Dødløft', sets: 2, reps: '2', intensity: 'RPE 8', note: null, exercise_order: 3, recommended_weight: 180 },
  ]
  const logs = []
  let n = 0
  const tidligere = (navn, ugerSiden, [kg, reps, rpe]) => {
    const id = `e4366000-1111-4000-8000-${String(++n).padStart(12, '0')}`
    s.tables.exercises.push({ id, session_id: `e4366000-2222-4000-8000-${String(ugerSiden).padStart(12, '0')}`, name: navn, sets: 2, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    const row = (set, weight, r, rpeActual) => ({ id: `e4366000-3333-4000-8000-${String(n * 10 + set).padStart(12, '0')}`, exercise_id: id, athlete_id: ATHLETE_ID, set_number: set,
      weight, reps_completed: r, note: null, rpe_actual: rpeActual, rpe_planned: 8, skipped: false, logged_at: dato(ugerSiden, 1) })
    logs.push(row(1, kg, reps, rpe), row(2, Math.round(kg * 0.85 / 2.5) * 2.5, reps + 2, 7))
  }
  UGER.forEach((u, i) => { tidligere('Squat', u, SQUAT[i]); tidligere('Bænkpres', u, BAENKP[i]); tidligere('Dødløft', u, DOEDL[i]) })
  s.tables.exercise_logs = logs
  return s
}

async function logInd(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

const iSkaermen = async (page, loc) => {
  if (!(await loc.count())) return false
  const b = await loc.first().boundingBox(), vh = await page.evaluate(() => window.innerHeight)
  return !!b && b.height > 0 && b.y >= 0 && b.y + b.height <= vh
}

// Før: hvor står folden "Fremgang i hovedløft", og hvad står der i en uge? Tryk tælles fra øvelsens sæt.
async function maalFoer(page, navn) {
  const dialog = page.locator('dialog[aria-label="Dagens pas"]')
  await dialog.evaluate(d => { d.scrollTop = 0 })
  const knap = page.locator('[data-loeft-fremgang-knap]')
  const fold = page.locator('details[data-detail="fremgang"] > summary')
  const res = { knapISkaermen: await iSkaermen(page, knap), foldFindes: (await fold.count()) > 0, foldISkaermen: await iSkaermen(page, fold) }
  if (res.foldFindes) {
    const fb = await fold.boundingBox(); res.foldY = Math.round(fb.y)
    await fold.tap()
    const sek = page.locator('section[data-fremgang-loeft]')
    await sek.first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
    res.loeftIFolden = await sek.evaluateAll(n => n.map(x => x.getAttribute('data-fremgang-loeft')))
    res.uge = (await page.locator('section[data-fremgang-loeft] li').first().textContent().catch(() => '')) || ''
    res.rpeVist = /@ RPE/.test(res.uge)
    await page.screenshot({ path: join(DIR, `4366-foer-${navn}-390.png`), fullPage: false })
    await fold.tap()
  }
  res.tryk = res.knapISkaermen ? 1 : res.foldFindes ? `${res.foldISkaermen ? '' : 'rul ned forbi registreringen, '}1 tryk på folden, find løftet blandt ${res.loeftIFolden?.length ?? 0}` : 'ingen vej i passet'
  maal[navn] = res
  console.log(`MAAL ${navn}: ${JSON.stringify(res)}`)
  return res
}

// Efter: ét tryk på knappen ved øvelsen, løftets uger står i skærmen, ét tryk tilbage til sættet.
async function maalEfter(page, navn, key, label, top) {
  const dialog = page.locator('dialog[aria-label="Dagens pas"]')
  await dialog.evaluate(d => { d.scrollTop = 0 })
  const knap = page.locator('[data-loeft-fremgang-knap]')
  const godkend = page.locator('form[aria-label="Registrer sæt"] button.approve')
  kraev(await iSkaermen(page, knap), `${navn}: knappen til fremgangen står ved øvelsen uden scroll`)
  kraev(await iSkaermen(page, godkend), `${navn}: Godkend står stadig inden for 844 uden scroll`)
  kraev(((await knap.getAttribute('aria-label')) || '').includes(label), `${navn}: knappen nævner ${label}`)
  await knap.tap()
  const panel = page.locator(`[data-loeft-fremgang="${key}"]`)
  const vist = await panel.locator('li').first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
  kraev(vist, `${navn}: ét tryk viser ${label}s fremgang`)
  const uger = vist ? await panel.locator('li').allTextContents() : []
  kraev(uger.length >= 4, `${navn}: mindst 4 uger (${uger.length}): ${JSON.stringify(uger)}`)
  kraev(uger[0]?.includes(top), `${navn}: nyeste uge øverst med top set og RPE "${top}" (${uger[0]})`)
  kraev(uger.every(u => /kg × \d+( @ RPE [\d,]+)? · e1RM \d+ kg/.test(u)), `${navn}: hver uge har kg × reps @ RPE og e1RM`)
  kraev(await page.locator('[data-loeft-fremgang]').count() === 1, `${navn}: kun det aktuelle løft vises`)
  kraev(await iSkaermen(page, panel.locator('li').first()), `${navn}: nyeste uge står i skærmen uden scroll`)
  kraev(await page.getByRole('dialog', { name: 'Dagens pas' }).isVisible(), `${navn}: passet er stadig åbent`)
  await page.screenshot({ path: join(DIR, `4366-efter-${navn}-390.png`), fullPage: false })
  // Knappen hedder nu "Tilbage" samme sted; nederst i fremgangen står "Tilbage til sættet" også.
  kraev(await panel.locator('[data-loeft-fremgang-tilbage]').count() === 1, `${navn}: "Tilbage til sættet" står nederst i fremgangen`)
  kraev(await iSkaermen(page, knap) && (await knap.textContent()) === 'Tilbage', `${navn}: Tilbage står i skærmen samme sted som knappen`)
  await knap.tap()
  const vaek = await panel.waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false)
  kraev(vaek, `${navn}: ét tryk tilbage lukker fremgangen`)
  kraev(await iSkaermen(page, godkend), `${navn}: tilbage ved sættet, Godkend i skærmen`)
  maal[navn] = { tryk: 1, tilbage: 1, uger }
  console.log(`MAAL ${navn}: ${JSON.stringify(maal[navn])}`)
}

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  const page = await ctx.newPage()
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  try {
    await logInd(page)
    await page.getByRole('button', { name: /Start dagens pas|Åbn dagens pas/ }).first().click({ timeout: 25000 })
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
    if (mode === 'foer') {
      const r = await maalFoer(page, 'squat')
      kraev(r.tryk === 1, `fra squat-sættet ét tryk til fremgangen (${r.tryk})`)
      kraev(r.rpeVist === true, `top set viser RPE (${r.uge})`)
    } else {
      await maalEfter(page, 'squat', 'squat', 'Squat', '150 kg × 3 @ RPE 8 · e1RM 165 kg')
      // Squat klares med ét tryk; bænkpres står nu, og knappen følger øvelsen.
      await page.locator('[data-alle-saet-klaret]').first().tap()
      await page.locator('dialog[aria-label="Dagens pas"] h1').filter({ hasText: /Bænkpres/ }).waitFor({ state: 'visible', timeout: 25000 })
      await maalEfter(page, 'baenk', 'baenk', 'Bænkpres', '100 kg × 3 @ RPE 8,5 · e1RM 110 kg')
    }
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
console.log('MAAL-JSON', JSON.stringify(maal))
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: fremgang ét tryk fra øvelsen og ét tryk tilbage 4366 (${mode})`)
