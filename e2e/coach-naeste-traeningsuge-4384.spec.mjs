// 4384 (Marc 12. dec.: coach- og feedbacksiden udvikles; 4382 gav kosten samme vej): coachen laver næste træningsuge
// med ét tryk fra "Mangler ny uge" ved 390 x 844 med dansk tid mod mocken. Syntetisk "Atlet T" med uge 1 (7. dec.),
// uge 2 (14. dec.) med et pas og en øvelse; uge 3 mangler.
//   Torsdag 17. dec. 10:00: forsiden viser ikke træning før fredag (Marcs regel fra 2007), så atletens række i Dine
//   atleter åbner Program. Fredag 18. dec. 10:00: forsiden viser at programmet slutter (Kræver dig i dag); ét tryk åbner
//   Program med "Næste træningsuge" for mandag 21. dec. Knappen laver uge 3 som kopi af uge 2 med den eksisterende
//   kopi (Kopiér seneste uge), med start mandag 21. dec., og åbner den. Uge 1 og 2 er uændrede.
// Kør: E2E_VITE_PORT=5384 E2E_MOCK_PORT=8384 VITE_SUPABASE_URL=http://127.0.0.1:8384 node e2e/coach-naeste-traeningsuge-4384.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5384'
process.env.E2E_MOCK_PORT ||= '8384'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync, writeFileSync } = await import('node:fs')
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || join(OUT_DIR, '4384')
mkdirSync(DIR, { recursive: true })

const log = []
let fejl = 0
const noter = t => { log.push(t); console.log(t) }
const kraev = (ok, tekst) => { noter((ok ? 'OK   ' : 'FEJL ') + tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const NAVN = 'Atlet T'
// Dansk vintertid er UTC+1.
const TORSDAG = new Date('2026-12-17T09:00:00Z'), FREDAG = new Date('2026-12-18T09:00:00Z')
const id = n => `e4384000-0000-4000-8000-${String(n).padStart(12, '0')}`

function seed(now) {
  const s = buildSeed({ now }), t = s.tables
  for (const a of t.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { name: NAVN })
  t.athletes = t.athletes.filter(a => a.id === ATHLETE_ID)
  t.weeks = []; t.sessions = []; t.exercises = []
  for (const name of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen', 'meal_logs', 'weight_logs', 'exercise_logs']) t[name] = []
  let n = 0
  for (const [start, nr, kg] of [['2026-12-07', 1, 80], ['2026-12-14', 2, 82.5]]) {
    const w = id(++n), sess = id(++n)
    t.weeks.push({ id: w, athlete_id: ATHLETE_ID, week_number: nr, block_name: 'Syntetisk', start_date: start })
    t.sessions.push({ id: sess, week_id: w, title: 'Dag 1 · Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
    t.exercises.push({ id: id(++n), session_id: sess, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: kg })
  }
  return s
}

// Uge 1 og 2 med pas og øvelser; skal være ens før og efter.
function gamleUger(mock) {
  const uger = mock.table('weeks').filter(w => w.athlete_id === ATHLETE_ID && w.start_date < '2026-12-21')
  const ids = new Set(uger.map(w => w.id))
  const pas = mock.table('sessions').filter(x => ids.has(x.week_id))
  const pasIds = new Set(pas.map(x => x.id))
  const oev = mock.table('exercises').filter(x => pasIds.has(x.session_id))
  return JSON.stringify({ uger: uger.map(w => [w.id, w.week_number, w.start_date]).sort(), pas: pas.map(x => [x.id, x.week_id, x.title]).sort(),
    oev: oev.map(x => [x.id, x.session_id, x.name, x.sets, x.reps, x.recommended_weight]).sort() })
}

async function coach(browser, mock, now) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const page = await ctx.newPage(); page.setDefaultTimeout(20000)
  const sidefejl = []
  page.on('pageerror', e => sidefejl.push(e.message))
  await page.clock.install({ time: now })
  mock.setClock(now.toISOString())
  await page.goto(APP_URL, { timeout: 90000 })
  if (await page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  return { ctx, page, sidefejl }
}

async function aabnUgen(page) {
  const fold = page.locator('details[data-coach-fold="ugen"]').first()
  await fold.waitFor({ state: 'attached', timeout: 60000 })
  await page.waitForFunction(() => /Ugen · ny uge \d+ · sendt \d+/.test(document.querySelector('details[data-coach-fold="ugen"] summary')?.textContent || ''), null, { timeout: 30000 })
  await page.waitForTimeout(1500)
  if (!(await fold.evaluate(d => d.open))) await fold.locator('summary').first().click()
  return fold.locator('section[data-coach-uge="ny-uge"]')
}

const mock = createMockSupabase(seed(TORSDAG))
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
try {
  const foer = gamleUger(mock)
  kraev(JSON.parse(foer).uger.length === 2 && JSON.parse(foer).oev.length === 2, 'seed: uge 1 og 2 med pas og øvelse, ingen uge 3')
  // 1. Torsdag: forsiden følger Marcs regel (fredag til søndag); atletens Program tilbyder næste uge.
  {
    const { ctx, page, sidefejl } = await coach(browser, mock, TORSDAG)
    try {
      const sektion = await aabnUgen(page)
      const raekker = await sektion.locator('[data-coach-action]').evaluateAll(l => l.map(b => b.getAttribute('data-coach-action')))
      noter('torsdag Mangler ny uge: ' + JSON.stringify(raekker))
      kraev(!raekker.includes(`program-${ATHLETE_ID}`), 'torsdag: forsiden viser ikke træning endnu (2007: fredag til søndag)')
      await page.getByRole('button', { name: new RegExp(NAVN) }).first().click()
      await page.waitForFunction(() => document.querySelector('button[aria-current="page"]'), null, { timeout: 20000 })
      const fane = page.getByRole('button', { name: /^Program/ }).first()
      if (!/^Program/.test(flad(await page.locator('button[aria-current="page"]').first().innerText().catch(() => '')))) await fane.click()
      const naeste = page.locator('[data-naeste-traeningsuge]').first()
      const fundet = await naeste.waitFor({ timeout: 30000 }).then(() => true, () => false)
      kraev(fundet && await naeste.getAttribute('data-naeste-traeningsuge') === '2026-12-21', 'torsdag: atletens Program viser Næste træningsuge for mandag 21. dec.')
      if (fundet) {
        noter('torsdag næste træningsuge: ' + flad(await naeste.innerText()))
        await naeste.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 120))
        await page.waitForTimeout(300)
      }
      await page.screenshot({ path: join(DIR, '1-coach-torsdag-naeste-traeningsuge-390.png') })
      kraev(sidefejl.length === 0, 'torsdag: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }
  // 2. Fredag: forsiden siger det; ét tryk åbner Program med knappen; knappen laver og åbner uge 3.
  {
    const { ctx, page, sidefejl } = await coach(browser, mock, FREDAG)
    try {
      await aabnUgen(page)
      // Står atleten i Kræver dig i dag, flyttes grunden dertil (2484: én atlet ét sted), som i 4357.
      const raekke = page.locator('[data-coach-action]', { hasText: /Atlet T · (Ingen uge sendt til næste mandag|Programmet slutter)/ }).first()
      const tekst = flad(await raekke.textContent({ timeout: 15000 }).catch(() => ''))
      noter('fredag række: ' + tekst + ' (' + await raekke.getAttribute('data-coach-action').catch(() => '') + ')')
      kraev(Boolean(tekst), 'fredag: coachen ser at Atlet T mangler næste træningsuge (Kræver dig i dag eller Mangler ny uge)')
      await raekke.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 120))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, '3-coach-fredag-mangler-ny-uge-390.png') })
      await raekke.click()
      const naeste = page.locator('[data-naeste-traeningsuge]').first()
      const fundet = await naeste.waitFor({ timeout: 30000 }).then(() => true, () => false)
      kraev(fundet, 'fredag: ét tryk fører til Næste træningsuge i Program')
      kraev(fundet && await naeste.getAttribute('data-naeste-traeningsuge') === '2026-12-21', 'fredag: næste uge starter mandag 21. dec.')
      const knap = naeste.getByRole('button', { name: 'Lav uge 3 som kopi af uge 2', exact: true })
      kraev(fundet && await knap.isEnabled().catch(() => false), 'fredag: "Lav uge 3 som kopi af uge 2" kan trykkes')
      if (!fundet) throw Error('ingen Næste træningsuge i Program')
      noter('fredag næste træningsuge: ' + flad(await naeste.innerText()))
      await knap.click()
      await page.waitForFunction(() => !document.querySelector('[data-naeste-traeningsuge]'), null, { timeout: 30000 }).catch(() => {})
      const nye = mock.table('weeks').filter(w => w.athlete_id === ATHLETE_ID && w.start_date >= '2026-12-21')
      kraev(nye.length === 1 && nye[0].week_number === 3 && nye[0].start_date === '2026-12-21', `ny uge: uge 3 med start 21. dec. (${JSON.stringify(nye.map(w => [w.week_number, w.start_date]))})`)
      const nyPas = mock.table('sessions').filter(x => x.week_id === nye[0]?.id)
      const nyOev = mock.table('exercises').filter(x => nyPas.some(p => p.id === x.session_id))
      kraev(nyPas.length === 1 && nyOev.length === 1 && nyOev[0].name === 'Squat' && Number(nyOev[0].recommended_weight) === 82.5,
        'ny uge: kopi af uge 2 (ét pas, Squat 82,5 kg)')
      kraev(gamleUger(mock) === foer, 'uge 1 og 2 er uændrede')
      const aaben = page.locator('[aria-expanded="true"]', { hasText: 'Uge 3' }).first()
      kraev(await aaben.count() === 1, 'ny uge: uge 3 står åben i Program')
      kraev(await page.locator('[data-naeste-traeningsuge]').count() === 0, 'ny uge: Næste træningsuge er væk')
      const status = flad(await page.locator('[data-atletside-ugestatus]').first().innerText().catch(() => ''))
      noter('status: ' + status)
      kraev(/27\. dec\./.test(status), 'ny uge: programmet dækker til og med 27. dec.')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen vandret rulning')
      await aaben.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 140))
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(DIR, '2-coach-naeste-uge-aaben-390.png') })
      kraev(sidefejl.length === 0, 'fredag: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }
} catch (error) {
  noter('STOP: ' + String(error?.message ?? error).split('\n').slice(0, 3).join(' ')); fejl++
} finally {
  writeFileSync(join(DIR, 'coach-naeste-traeningsuge-4384.txt'), log.join('\n') + '\n')
  await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.()
}
if (fejl) { console.error(`coach-naeste-traeningsuge-4384: FAIL (${fejl})`); process.exit(1) }
console.log('coach-naeste-traeningsuge-4384: PASS')
