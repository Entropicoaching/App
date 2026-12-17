// ORDRE 4357 (Marc 12. dec.: "coach- og feedbacksiden udvikles"): coachen ser selv, hvem der mangler næste uge, ved 390 × 844 med dansk tid.
// Tre syntetiske atleter: K har træning til næste uge, men kostugen 14. til 20. dec. er slut (4354: atleten ser "Ny kostuge er på vej fra Marc");
// T har ny kostuge, men ingen træningsuge efter 14. dec.; A har begge. Søndag 20. dec. kl. 20 og mandag 21. dec. kl. 7.
// Forsidens Ugen · Mangler ny uge viser én linje pr. manglende uge; tryk åbner atletens Kost eller Program. Intet for A.
// Kør: E2E_VITE_PORT=5357 E2E_MOCK_PORT=8357 VITE_SUPABASE_URL=http://127.0.0.1:8357 node e2e/coach-mangler-4357.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5357'
process.env.E2E_MOCK_PORT ||= '8357'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync } = await import('node:fs')
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { sendUge } = await import('./kost-testuge-4229.seed.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || OUT_DIR
mkdirSync(DIR, { recursive: true })

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()

const id = n => `e4357000-0000-4000-8000-${String(n).padStart(12, '0')}`
const K = ATHLETE_ID, T = id(2), A = id(3)
const NAVN = { [K]: 'Syntetisk K', [T]: 'Syntetisk T', [A]: 'Syntetisk A' }
const SOENDAG = new Date('2026-12-20T19:00:00Z'), MANDAG = new Date('2026-12-21T06:00:00Z')

function seed(now) {
  const s = buildSeed({ now }), t = s.tables
  const base = t.athletes.find(a => a.id === K)
  Object.assign(base, { name: NAVN[K] })
  for (const x of [T, A]) t.athletes.push({ ...base, id: x, user_id: null, email: null, name: NAVN[x] })
  t.weeks = []; t.sessions = []; t.exercises = []
  for (const name of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen', 'meal_logs', 'weight_logs', 'exercise_logs']) t[name] = []
  // Træningsuger: K og A har 14. og 21. dec., T kun 14. dec.
  let n = 100
  const traening = (athlete, start, nr) => {
    const w = id(++n), sess = id(++n)
    t.weeks.push({ id: w, athlete_id: athlete, week_number: nr, block_name: 'Syntetisk', start_date: start })
    t.sessions.push({ id: sess, week_id: w, title: 'Dag 1 · Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
    t.exercises.push({ id: id(++n), session_id: sess, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 80 })
  }
  traening(K, '2026-12-14', 1); traening(K, '2026-12-21', 2)
  traening(T, '2026-12-14', 1)
  traening(A, '2026-12-14', 1); traening(A, '2026-12-21', 2)
  // Kostuger: K kun 14. til 20. dec.; T og A også 21. til 27. dec. (sendt lørdag).
  const kost = (athlete, mandag, nr) => {
    const fra = Object.fromEntries(['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals'].map(k => [k, t[k].length]))
    sendUge(t, mandag, nr)
    for (const [k, i] of Object.entries(fra)) t[k].slice(i).forEach(r => { r.athlete_id &&= athlete })
  }
  kost(K, '2026-12-14', 1)
  kost(T, '2026-12-14', 2); kost(T, '2026-12-21', 3)
  kost(A, '2026-12-14', 4); kost(A, '2026-12-21', 5)
  return s
}

async function coach(browser, mock, now) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Copenhagen' })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.clock.install({ time: now })
  await page.goto(APP_URL, { timeout: 90000 })
  mock.setClock(await page.evaluate(() => new Date().toISOString()))
  if (await page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  return { ctx, page, sidefejl }
}

// Ugen er foldet ind på forsiden; den åbnes, og Mangler ny uge læses.
async function manglerNyUge(page) {
  const fold = page.locator('details[data-coach-fold="ugen"]').first()
  await fold.waitFor({ state: 'attached', timeout: 30000 })
  await page.waitForFunction(() => /Ugen · ny uge \d+ · sendt [1-9]/.test(document.querySelector('details[data-coach-fold="ugen"] summary')?.textContent || ''), null, { timeout: 30000 })
  await page.waitForTimeout(1500)
  if (!(await fold.evaluate(d => d.open))) await fold.locator('summary').first().click()
  const sektion = fold.locator('section[data-coach-uge="ny-uge"]')
  const raekker = await sektion.locator('[data-coach-action]').evaluateAll(l => l.map(b => [b.getAttribute('data-coach-action'), b.textContent.replace(/\s+/g, ' ').trim()]))
  const idag = flad(await page.locator('[data-coach-idag]').first().innerText().catch(() => ''))
  return { fold, sektion, raekker, idag }
}
const linje = (raekker, noegle) => raekker.find(([k]) => k === noegle)?.[1] || ''
const aktivFane = page => page.locator('button[aria-current="page"]').first().innerText().then(flad, () => '')

const mock = createMockSupabase(seed(SOENDAG))
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
try {
  // 1. Søndag kl. 20: K's kostuge slutter i dag (ikke slut endnu); T mangler træning til mandag.
  {
    const { ctx, page, sidefejl } = await coach(browser, mock, SOENDAG)
    try {
      const { raekker, idag } = await manglerNyUge(page)
      console.log('MAAL søndag:', JSON.stringify(raekker), '| i dag:', idag.slice(0, 200))
      // Står T allerede i Kræver dig i dag, flyttes grunden dertil (2484: én atlet ét sted).
      kraev(/Syntetisk T · Ingen uge sendt til næste mandag/.test(linje(raekker, `program-${T}`)) || /Syntetisk T · Programmet slutter i dag/.test(idag),
        'søndag: T står som manglende træningsuge (Mangler ny uge eller Kræver dig i dag)')
      kraev(!/kostuge/i.test(idag), 'søndag: ingen kostugelinje i Kræver dig i dag')
      // 4370: fra torsdag står K allerede med "Mangler ny kostuge", når intet er sendt til mandag.
      kraev(/Syntetisk K · Mangler ny kostuge/.test(linje(raekker, `kostuge-${K}`)), 'søndag: K står med "Mangler ny kostuge" (intet sendt til mandag, 4370)')
      kraev(!raekker.some(([k]) => k === `program-${K}`) && !raekker.some(([k]) => k.includes(A)), 'søndag: ingen træningslinje for K og intet for A')
      kraev(sidefejl.length === 0, `søndag: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
  // 2. Mandag kl. 7: K mangler kostuge, T mangler træningsuge, A har alt.
  {
    const { ctx, page, sidefejl } = await coach(browser, mock, MANDAG)
    try {
      const { sektion, raekker } = await manglerNyUge(page)
      console.log('MAAL mandag:', JSON.stringify(raekker))
      kraev(/Syntetisk K · Mangler ny kostuge/.test(linje(raekker, `kostuge-${K}`)), 'mandag: K står med "Mangler ny kostuge"')
      kraev(!raekker.some(([k]) => k === `program-${K}`), 'mandag: K mangler ikke træningsuge')
      kraev(/Syntetisk T · Programmet er udløbet/.test(linje(raekker, `program-${T}`)), 'mandag: T står med manglende træningsuge')
      kraev(!raekker.some(([k]) => k === `kostuge-${T}`), 'mandag: T mangler ikke kostuge')
      kraev(!raekker.some(([k]) => k.includes(A)), 'mandag: A står ikke i Mangler ny uge')
      kraev(raekker.length === 2, `mandag: præcis to linjer (${raekker.length})`)
      await sektion.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 120))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, '1-coach-mangler-ny-uge-mandag-390.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mandag: ingen sidelæns rulning')

      await sektion.locator(`[data-coach-action="kostuge-${K}"]`).click()
      await page.waitForFunction(() => document.querySelector('button[aria-current="page"]'), null, { timeout: 20000 })
      await page.waitForTimeout(1500)
      const kFane = await aktivFane(page), kSide = flad(await page.locator('main').first().innerText().catch(() => ''))
      console.log('MAAL K fane:', kFane, '|', kSide.slice(0, 160))
      kraev(/^Kost/.test(kFane) && kSide.includes(NAVN[K]), `tryk på K åbner K's Kost (${kFane})`)
      await page.screenshot({ path: join(DIR, '2-coach-tryk-k-aabner-kost-390.png'), fullPage: false })

      await page.goto(APP_URL, { timeout: 90000 })
      const igen = await manglerNyUge(page)
      await igen.sektion.locator(`[data-coach-action="program-${T}"]`).click()
      await page.waitForFunction(() => document.querySelector('button[aria-current="page"]'), null, { timeout: 20000 })
      await page.waitForTimeout(1500)
      const tFane = await aktivFane(page), tSide = flad(await page.locator('main').first().innerText().catch(() => ''))
      console.log('MAAL T fane:', tFane, '|', tSide.slice(0, 160))
      kraev(/^Program/.test(tFane) && tSide.includes(NAVN[T]), `tryk på T åbner T's Program (${tFane})`)
      await page.screenshot({ path: join(DIR, '3-coach-tryk-t-aabner-program-390.png'), fullPage: false })
      kraev(sidefejl.length === 0, `mandag: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally { await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: coachen ser hvem der mangler næste uge 4357')
