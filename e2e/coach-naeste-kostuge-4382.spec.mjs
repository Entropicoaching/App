// 4382 (overdragelsen 14. til 15. dec., prioritet 1; fund i 4370: ingen "Generér uge" efter en sendt uge): coachen laver
// næste kostuge med ét tryk fra "Mangler ny kostuge" ved 390 x 844 med dansk tid mod mocken. Syntetisk "Atlet N" med
// program, kostpakke og besvarede kostønsker, mål 2.400 kcal (990 kcal kan regnemodellen ikke ramme inden for 5 %).
//   Torsdag 17. dec. 10:00: coachen ser "Mangler ny kostuge", trykker, og Kost & mål viser "Generér næste uge" for
//   mandag 21. dec. (naesteMandag.mjs) med "Start fra sidste uge" som andet valg. Ét tryk laver 21. til 27. dec. som
//   udkast med samme kcal-mål som atletens nuværende; Send uge er klar, og den sendte uge 14. til 20. dec. er uændret.
// Kør: E2E_VITE_PORT=5382 E2E_MOCK_PORT=8382 VITE_SUPABASE_URL=http://127.0.0.1:8382 node e2e/coach-naeste-kostuge-4382.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5382'
process.env.E2E_MOCK_PORT ||= '8382'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync, writeFileSync } = await import('node:fs')
const { ATHLETE_ID, COACH_USER } = await import('./fixtures.mjs')
const { seed: kostSeed } = await import('./kost-testuge-4229.seed.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || join(OUT_DIR, '4382')
mkdirSync(DIR, { recursive: true })

const log = []
let fejl = 0
const noter = t => { log.push(t); console.log(t) }
const kraev = (ok, tekst) => { noter((ok ? 'OK   ' : 'FEJL ') + tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const NAVN = 'Atlet N', KCAL = 2400, PROTEIN = 150
// Dansk vintertid er UTC+1.
const TORSDAG = new Date('2026-12-17T09:00:00Z')
const id = n => `e4382000-0000-4000-8000-${String(n).padStart(12, '0')}`

function seed() {
  const s = kostSeed('2026-12-14', new Date('2026-12-13T18:00:00Z')), t = s.tables
  for (const a of t.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { name: NAVN, kcal_target: KCAL, protein_target: PROTEIN })
  t.athletes = t.athletes.filter(a => a.id === ATHLETE_ID)
  // Træning til begge uger, så kun kostugen mangler.
  t.weeks = []; t.sessions = []; t.exercises = []
  let n = 0
  for (const [start, nr] of [['2026-12-14', 1], ['2026-12-21', 2]]) {
    const w = id(++n), sess = id(++n)
    t.weeks.push({ id: w, athlete_id: ATHLETE_ID, week_number: nr, block_name: 'Syntetisk', start_date: start })
    t.sessions.push({ id: sess, week_id: w, title: 'Dag 1 · Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
    t.exercises.push({ id: id(++n), session_id: sess, name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 80 })
  }
  // Besvarede kostønsker (syntetiske), så regnemodellen kan lave ugen.
  t.kost_praeferencer_v1 = [{ athlete_id: ATHLETE_ID, kan_lide: ['kylling', 'ris'], ikke_lide: [], allergier: [], allergi_ord: [],
    budget_uge: 800, tid_pr_dag: 45, maaltider: 4, opdateret: '2026-12-13T18:00:00Z' }]
  return s
}

// Den sendte uge 14. til 20. dec. som planer, seneste versioner og godkendelser; skal være ens før og efter.
function sendtUge(mock) {
  const planer = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ATHLETE_ID && p.valid_from >= '2026-12-14' && p.valid_from <= '2026-12-20')
  const ids = new Set(planer.map(p => p.id))
  const versioner = mock.table('kostplan_v1_versions').filter(v => ids.has(v.plan_id)).map(v => [v.id, v.plan_id, v.version_no, JSON.stringify(v.meals)])
  const godk = mock.table('kostplan_v1_approvals').filter(a => ids.has(a.plan_id)).map(a => [a.version_id, a.approved_at])
  return JSON.stringify({ planer: planer.map(p => [p.id, p.valid_from, p.status]).sort(), versioner: versioner.sort(), godk: godk.sort() })
}

const mock = createMockSupabase(seed())
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const page = await ctx.newPage(); page.setDefaultTimeout(20000)
  const sidefejl = []
  page.on('pageerror', e => sidefejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') noter('konsol: ' + m.text().slice(0, 200)) })
  await page.clock.install({ time: TORSDAG })
  mock.setClock(TORSDAG.toISOString())
  try {
    const foer = sendtUge(mock)
    kraev(JSON.parse(foer).godk.length >= 7, 'seed: ugen 14. til 20. dec. er sendt (7 godkendelser)')
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    // Forsiden: Ugen · Mangler ny uge (som 4357 og 4370).
    const fold = page.locator('details[data-coach-fold="ugen"]').first()
    await fold.waitFor({ state: 'attached', timeout: 60000 })
    await page.waitForTimeout(2500)
    if (!(await fold.evaluate(d => d.open))) await fold.locator('summary').first().click()
    const sektion = fold.locator('section[data-coach-uge="ny-uge"]')
    const knap = sektion.locator(`[data-coach-action="kostuge-${ATHLETE_ID}"]`)
    kraev(/Atlet N · Mangler ny kostuge/.test(flad(await knap.textContent({ timeout: 15000 }).catch(() => ''))), 'torsdag: coachen ser "Mangler ny kostuge" for Atlet N')
    // Ét tryk: linjen åbner Kost & mål.
    await knap.click()
    const naeste = page.locator('section[data-naeste-uge]').first()
    const fundet = await naeste.waitFor({ timeout: 30000 }).then(() => true, () => false)
    kraev(fundet, 'torsdag: ét tryk fører til "Næste kostuge" i Kost & mål')
    const generer = naeste.getByRole('button', { name: 'Generér næste uge', exact: true })
    kraev(fundet && await naeste.getAttribute('data-naeste-uge') === '2026-12-21', 'torsdag: næste uge starter mandag 21. dec. (naesteMandag)')
    kraev(fundet && await generer.isEnabled().catch(() => false), 'torsdag: "Generér næste uge" kan trykkes')
    kraev(await page.getByRole('button', { name: 'Start fra sidste uge' }).count() === 1, 'torsdag: "Start fra sidste uge" står som andet valg')
    if (fundet) {
      noter('næste kostuge: ' + flad(await naeste.innerText()))
      await naeste.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 80))
      await page.waitForTimeout(300)
    }
    await page.screenshot({ path: join(DIR, '1-coach-torsdag-generer-naeste-uge-390.png') })
    if (!fundet) throw Error('ingen knap "Generér næste uge"')
    await generer.click()
    const uge = page.locator('section[data-claude-week="udkast"]').first()
    const lavet = await uge.locator('li[data-day="2026-12-21"]').waitFor({ timeout: 60000 }).then(() => true, () => false)
    if (!lavet) {
      await page.screenshot({ path: join(DIR, 'fejl-efter-generer-390.png') })
      const planer = mock.table('kostplan_v1_plans').filter(p => p.valid_from >= '2026-12-21').length
      throw Error(`ugen blev ikke lavet (planer fra 21. dec.: ${planer}; knap: ${flad(await naeste.innerText().catch(() => 'væk'))}): `
        + flad(await page.locator('[role="alert"]').allInnerTexts().catch(() => [])) + ' ' + sidefejl.join(' | '))
    }
    const dage = await uge.locator('li[data-day]').evaluateAll(l => l.map(x => x.getAttribute('data-day')))
    kraev(dage[0] === '2026-12-21' && dage[6] === '2026-12-27', `ny uge: udkastet er 21. til 27. dec. (${dage.join(', ')})`)
    const maal = flad(await uge.getByText(/^Mål .* kcal/).first().innerText())
    noter('ny uge: ' + maal)
    kraev(Number((/Mål ([\d.]+) kcal/.exec(maal)?.[1] || '').replace(/\./g, '')) === KCAL, `ny uge: samme kcal-mål som atletens nuværende (${KCAL})`)
    const nye = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ATHLETE_ID && p.valid_from >= '2026-12-21' && p.valid_from <= '2026-12-27' && p.status !== 'arkiveret')
    const nyeIds = new Set(nye.map(p => p.id))
    const versioner = mock.table('kostplan_v1_versions').filter(v => nyeIds.has(v.plan_id))
    kraev(nye.length === 7 && versioner.every(v => v.basis_as_of === '2026-12-17' && v.calculation_basis?.targets?.kcal === KCAL),
      `ny uge: 7 planer med regnemodellens grundlag og mål ${KCAL} kcal (${nye.length})`)
    kraev(versioner.every(v => String(v.rationale).startsWith('Næste uge ud fra kostønskerne')), 'ny uge: begrundelsen er Næste uge ud fra kostønskerne')
    kraev(!mock.table('kostplan_v1_approvals').some(a => nyeIds.has(a.plan_id)), 'ny uge: intet sendt til atleten endnu')
    const send = page.getByRole('button', { name: 'Send uge til atleten' })
    const lock = flad(await uge.locator('[data-lock]').innerText().catch(() => ''))
    kraev(await send.isEnabled() && !lock, `ny uge: klar til send (${lock || 'ingen lås'})`)
    kraev(sendtUge(mock) === foer, 'den sendte uge 14. til 20. dec. er uændret')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen vandret rulning')
    // Hele udkastet med Send uge til atleten nederst.
    await uge.screenshot({ path: join(DIR, '2-coach-ny-uge-klar-til-send-390.png') })
    kraev(sidefejl.length === 0, 'ingen sidefejl ' + sidefejl.join(' | '))
  } finally { await ctx.close() }
} catch (error) {
  noter('STOP: ' + String(error?.message ?? error).split('\n').slice(0, 3).join(' ')); fejl++
} finally {
  writeFileSync(join(DIR, 'coach-naeste-kostuge-4382.txt'), log.join('\n') + '\n')
  await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.()
}
if (fejl) { console.error(`coach-naeste-kostuge-4382: FAIL (${fejl})`); process.exit(1) }
console.log('coach-naeste-kostuge-4382: PASS')
