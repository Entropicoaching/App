// ORDRE 4316 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 28. nov.: gør Entropi Coaching bedre): en coachmorgen ende til ende
// på main efter 4248p ved 390 x 844. Forside med Kræver dig, Dine atleter med "Video venter", atletkortet med kostdage, vægt, fremgang
// og video hver én gang, Indbakken hvor coachen svarer på en pasnote uden sideskift, og coachtallet der falder til 0 og passer på alle
// coachskærme. Opdigtede data: Testatlet (som 4310: vejninger, kostdage, top sets, én ubesvaret video) og Atlet Note med en pasnote.
// Mock, Chromium, fast tid tirsdag 2026-12-15 kl. 9. Hvert trin PASS/FAIL.
// Kørsel: E2E_VITE_PORT=5316 E2E_MOCK_PORT=8316 VITE_SUPABASE_URL=http://127.0.0.1:8316 node e2e/coachdag-main-4316.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5316'
process.env.E2E_MOCK_PORT ||= '8316'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed, kostPakkeTilAtlet } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const NU = new Date('2026-12-15T09:00:00+01:00')
const BASE = new Date('2026-12-09T09:00:00+01:00')
const NOTE_ID = '43161111-1111-4111-8111-000000000002'
const NOTE = 'Note til Dag 1 · Squat (3 af 5): Ryggen var stram i sidste sæt'
const SVAR = 'Tak for noten, vi tager let på squat næste gang.'
const BAENK = '66666666-0000-4000-8000-000000004316'
const DOED = '66666666-0000-4000-8000-000000014316'

// Samme opdigtede tal som atletkort-samlet-4310 (den fil kører sin prøve ved import, så seed står her igen).
const UGEN_FOER = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'].map(d => [d, 82.4])
const VEJNINGER = [['2026-12-09', 82.0], ['2026-12-10', 81.8], ['2026-12-11', 81.6], ['2026-12-13', 81.4], ['2026-12-14', 81.2], ['2026-12-15', 81.0]]
const MAALTIDER = [['2026-12-09', 2000], ['2026-12-10', 1500], ['2026-12-10', 1000], ['2026-12-11', 2400], ['2026-12-13', 2500], ['2026-12-15', 2350]]
const KOSTLINJE = 'Kost: 5 af 7 dage logget, snit 2.350 kcal'
const UGER = [2, 1]
const SQUAT = [[147.5, 3], [150, 3]], BAENKP = [[100, 2], [100, 3]], DOEDL = [[177.5, 2], [180, 2]]

function dato(ugerSiden, dage = 0) {
  const d = new Date('2026-12-15T17:00:00Z')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * ugerSiden + dage)
  return d.toISOString()
}

export function seed() {
  const s = buildSeed({ now: BASE }), t = s.tables
  t.sessions[0].title = 'Dag 1 — Tunge løft'
  t.exercises = [
    { id: EXERCISE_ID, session_id: SESSION_ID, name: 'Squat top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 152.5 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres top set', sets: 1, reps: '3', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 102.5 },
    { id: DOED, session_id: SESSION_ID, name: 'Dødløft top set', sets: 1, reps: '2', intensity: 'RPE 8', note: null, exercise_order: 3, recommended_weight: 182.5 },
  ]
  const logs = []
  let n = 0
  const tidligere = (navn, ugerSiden, kg, reps) => {
    const id = `66666666-4316-4316-8316-${String(++n).padStart(12, '0')}`
    t.exercises.push({ id, session_id: `55555555-4316-4316-8316-${String(ugerSiden).padStart(12, '0')}`, name: navn, sets: 1, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    logs.push({ id: `77777777-4316-4316-8316-${String(n).padStart(12, '0')}`, exercise_id: id, athlete_id: ATHLETE_ID, set_number: 1, weight: kg, reps_completed: reps,
      note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dato(ugerSiden, 1) })
  }
  UGER.forEach((u, i) => { tidligere('Squat top set', u, ...SQUAT[i]); tidligere('Bænkpres top set', u, ...BAENKP[i]); tidligere('Dødløft top set', u, ...DOEDL[i]) })
  t.exercise_logs = logs
  t.weight_logs = [...UGEN_FOER, ...VEJNINGER].map(([dag, kg], i) => ({ id: `vejning-4316-${i}`, athlete_id: ATHLETE_ID, weight: kg, logged_at: dag, created_at: `${dag}T07:00:00.000Z` }))
  kostPakkeTilAtlet(t, { now: BASE })
  t.meal_logs = [...(t.meal_logs ?? []), ...MAALTIDER.map(([dag, kcal], i) => ({ id: `00000000-0000-4000-8000-00000004316${i}`,
    athlete_id: ATHLETE_ID, date: dag, meal: 'Opdigtet måltid', kcal, protein: 40, carb: 200, fat: 60, created_at: `${dag}T12:00:00.000Z` }))]
  t.video_analyses = [{ id: '43162222-2222-4222-8222-000000000001', athlete_id: ATHLETE_ID, lift: 'squat', variation: 'competition_squat',
    load_kg: 101, reps_count: 3, status: 'draft', source_mode: 'athlete_submission', analysis_state: null, created_at: '2026-12-14T17:30:00.000Z' }]
  // Atlet Note: én uge med et pas logget i dag og en ulæst pasnote.
  const userId = '43160000-0000-4000-8000-000000000002'
  t.profiles.push({ id: userId, role: 'athlete', email: 'note4316@e2e.test', last_seen: null })
  t.athletes.push({ id: NOTE_ID, user_id: userId, name: 'Atlet Note', coach_id: COACH_USER.id, email: 'note4316@e2e.test', status: 'active',
    vacation_until: null, hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: '2026-09-01T08:00:00Z' })
  t.weeks.push({ id: '43162222-2222-4222-8222-000000000011', athlete_id: NOTE_ID, week_number: 1, block_name: 'Base', start_date: '2026-12-14' })
  t.sessions.push({ id: '43163333-3333-4333-8333-000000000011', week_id: '43162222-2222-4222-8222-000000000011', title: 'Dag 1 · Squat', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '43164444-4444-4444-8444-000000000011', session_id: '43163333-3333-4333-8333-000000000011', name: 'Squat', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 100 })
  t.exercise_logs.push({ id: '43165555-5555-4555-8555-000000000011', exercise_id: '43164444-4444-4444-8444-000000000011', athlete_id: NOTE_ID, set_number: 1, weight: 100,
    reps_completed: 5, note: null, rpe_actual: 7, rpe_planned: null, skipped: false, logged_at: new Date(NU.getTime() - 7200000).toISOString() })
  t.messages = [{ id: '43166666-6666-4666-8666-000000000002', athlete_id: NOTE_ID, sender_role: 'athlete', category: 'besked', content: NOTE,
    read_by_coach: false, read_by_athlete: true, created_at: new Date(NU.getTime() - 3600000).toISOString() }]
  // Coachens push er slået til, så ikonets tal sættes og ikke kun ryddes (som 4257).
  t.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }]
  t.coach_push_enheder_v1 = []
  return s
}

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const taelSynlige = (rod, kilde) => rod.evaluate((root, src) => {
  const re = new RegExp(src, 'i')
  return [...root.querySelectorAll('*')].filter(el => el.offsetParent !== null &&
    [...el.childNodes].some(n => n.nodeType === 3 && re.test(n.textContent || ''))).length
}, kilde)

async function main() {
  const mock = createMockSupabase(seed())
  mock.setClock?.(NU.toISOString())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true })
    await ctx.addInitScript(() => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {}
      const skriv = kald => { try { localStorage.setItem('__ikon', JSON.stringify([...JSON.parse(localStorage.getItem('__ikon') || '[]'), kald])) } catch {} }
      Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: async n => skriv(n) })
      Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => skriv('clear') })
    })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []
    page.on('pageerror', err => sidefejl.push(err.message))
    await page.clock.setFixedTime(NU)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const idag = page.locator('[data-coach-idag]')
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    const navTal = () => page.evaluate(() => {
      const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
      const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
      return tal.length ? Math.max(...tal) : 0
    })
    const ikon = async () => {
      const k = (await page.evaluate(() => JSON.parse(localStorage.getItem('__ikon') || '[]'))).filter(x => Number.isInteger(x) || x === 'clear')
      return k.length ? (k.at(-1) === 'clear' ? 0 : k.at(-1)) : 0
    }
    const iSkaermen = loc => loc.evaluate(el => {
      window.scrollTo(0, 0)
      const r = el.getBoundingClientRect(), navTop = Math.min(window.innerHeight, ...[...document.querySelectorAll('nav')].map(n => n.getBoundingClientRect().top).filter(t => t > window.innerHeight / 2))
      return { top: Math.round(r.top), bund: Math.round(r.bottom), navTop: Math.round(navTop), synlig: r.height > 0 && r.top >= 0 && r.bottom <= navTop }
    })
    const tilForside = async () => {
      await nav.getByRole('button', { name: /Forside/i }).first().click()
      await idag.waitFor({ state: 'visible', timeout: 30000 })
      await page.waitForTimeout(1500)
    }

    // 1 Forside: Kræver dig viser både Testatlet (video) og Atlet Note (pasnote) uden rulning.
    await idag.locator('[data-coach-action]').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).waitFor({ timeout: 20000 })
    await page.waitForTimeout(2000)
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/1-forside-390.png` })
    console.log('KRAEVER DIG', JSON.stringify(await idag.locator('[data-coach-action]').allInnerTexts().then(a => a.map(flad))))
    for (const navn of ['Testatlet', 'Atlet Note']) {
      const r = idag.locator('[data-coach-action]').filter({ hasText: navn }).first()
      const m = (await r.count()) ? await iSkaermen(r) : null
      tjek(`1 Forside: ${navn} står i Kræver dig i dag uden rulning`, m?.synlig, m ? `${flad(await r.innerText()).slice(0, 120)} | ${JSON.stringify(m)}` : 'ingen række')
    }

    // 2 Dine atleter: Testatlets række viser ét mærke "Video venter", Atlet Note intet.
    const raekke = id => page.locator(`section[aria-label="Dine atleter"] li:has([data-u11-atlet="${id}"])`)
    const maerke = raekke(ATHLETE_ID).locator('[data-coach-dine-atleter-video]')
    const mTekst = (await maerke.count()) ? flad(await maerke.first().innerText()) : ''
    // 4381: 4317 og 4330 gav mærket Kræver dig's ord (VIDEO_VENTER), så teksten er "Video venter på feedback · 14. dec".
    tjek('2 Dine atleter: Testatlet har ét mærke "Video venter på feedback · 14. dec"', (await maerke.count()) === 1 && /^Video venter på feedback · 14\. dec$/.test(mTekst), mTekst || 'intet mærke')
    tjek('2 Dine atleter: Atlet Note har intet videomærke', (await raekke(NOTE_ID).locator('[data-coach-dine-atleter-video]').count()) === 0)

    // 3 Atletkortet: kostdage, vægt, fremgang og video hver præcis én gang.
    await page.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary[aria-label="Flere tal for Testatlet"]`).click()
    const fold = page.locator(`[data-u11-flere="${ATHLETE_ID}"]`)
    await fold.locator('[data-coach-athlete-workspace]').first().waitFor({ state: 'attached', timeout: 20000 })
    for (const sel of ['[data-coach-kost-uge]', '[data-coach-fremgang]', '[data-coach-atletkort-video]']) await fold.locator(sel).first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(800)
    const foldTekst = flad(await fold.innerText())
    const antal = {
      kostdage: await taelSynlige(fold, '\\d ?(af|/) ?7 (dage|kostdage)|kostdage'),
      vaegt: await taelSynlige(fold, 'kg lavere end ugen før|Vægttrend'),
      // 4381: siden 4317 og 4330 står videolinjen i rækken over folden og gentages ikke i folden; én gang for hele atletens kort.
      video: await taelSynlige(raekke(ATHLETE_ID), 'Video venter på (svar|feedback)'),
      videoIkkeIFold: 1 - await taelSynlige(fold, 'Video venter på (svar|feedback)'),
      squat: foldTekst.split('Squat: Sidst').length - 1, baenk: foldTekst.split('Bænkpres: Sidst').length - 1, doed: foldTekst.split('Dødløft: Sidst').length - 1,
    }
    tjek('3 Atletkort: kostdage, vægt, fremgang og video står hver én gang', Object.values(antal).every(n => n === 1) && foldTekst.includes(KOSTLINJE) &&
      foldTekst.includes('Vægttrend: 0,9 kg lavere end ugen før'), JSON.stringify(antal))
    if (BILLEDER) { await fold.locator('[data-coach-fremgang]').first().scrollIntoViewIfNeeded().catch(() => {}); await page.screenshot({ path: `${BILLEDER}/2-atletkort-390.png` }) }
    await page.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary`).first().click()

    // 4 Indbakke: tallet på fanen passer med rækkerne; svar på pasnoten uden sideskift.
    const tal0 = await navTal()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    await indbakke.waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(2000)
    const raekker0 = await indbakke.locator('[data-coach-action]').count()
    console.log('INDBAKKE', JSON.stringify(await indbakke.locator('[data-coach-action]').allInnerTexts().then(a => a.map(flad))))
    const ikon0 = await ikon()
    tjek('4 Indbakke: tallet på fanen og ikonet passer med rækkerne', tal0 === raekker0 && ikon0 === raekker0 && tal0 === 2, `fane ${tal0}, ikon ${ikon0}, rækker ${raekker0}`)
    const noteRaekke = indbakke.locator('[data-coach-action]').filter({ hasText: 'Atlet Note' }).first()
    const felt = indbakke.locator('[data-coach-indbakke-svar] textarea').first()
    if (!(await felt.isVisible().catch(() => false))) await noteRaekke.click().catch(() => {})
    await felt.waitFor({ state: 'visible' }).catch(() => {})
    const url0 = page.url()
    if (await felt.count()) {
      await felt.fill(SVAR)
      await indbakke.locator('[data-coach-indbakke-send]').first().click()
      await page.waitForTimeout(2500)
    }
    const svaret = mock.table('messages').some(m => m.sender_role === 'coach' && m.athlete_id === NOTE_ID && m.content === SVAR)
    const stadig = await indbakke.isVisible() && page.url() === url0 && (await page.getByRole('heading', { name: 'Kræver dig i dag' }).count()) === 0
    tjek('4 Indbakke: svaret på pasnoten er sendt uden sideskift', svaret && stadig, `sendt ${svaret}, samme side ${stadig}`)
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/3-indbakke-svar-390.png` })

    // 5 Resten af Indbakken læses (video og andet): hver række åbnes og vejen tilbage er Indbakke-fanen.
    let runder = 0
    while ((await indbakke.locator('[data-coach-action]').count()) && runder++ < 5) {
      const r = indbakke.locator('[data-coach-action]').first()
      console.log('RESTEN', flad(await r.innerText()).slice(0, 120))
      // Coachen har set videoen i rækken og fjerner den med krydset (ordre 3914).
      const fjern = indbakke.locator('[data-coach-fjern]').first()
      if (await fjern.count()) await fjern.click(); else await r.click()
      await page.waitForTimeout(2000)
      if (!(await indbakke.isVisible().catch(() => false))) {
        console.log('EFTER TRYK', flad(await page.evaluate(() => document.body.innerText)).slice(0, 300))
        await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
        await indbakke.waitFor({ state: 'visible', timeout: 30000 }).catch(() => {})
        await page.waitForTimeout(1500)
      }
    }
    const tal1 = await navTal()
    tjek('5 Indbakke: når alt er læst, er listen tom og tallet 0', tal1 === 0 && (await indbakke.locator('[data-coach-action]').count()) === 0, `fane ${tal1}`)

    // 6 Tallet passer på alle coachskærme: Forside, Kalender og atletens profil viser 0, ikonet er ryddet.
    const skaerme = {}
    await tilForside(); skaerme.forside = await navTal()
    const ulaest = (await idag.locator('li').allInnerTexts()).map(flad).filter(t => /ulæst|Ryggen var stram|Video venter/i.test(t))
    await page.getByRole('button', { name: /^menu$/i }).last().click()
    await page.getByRole('button', { name: /^(Kalender|Programoverblik)$/ }).last().click()
    await page.waitForTimeout(2000); skaerme.kalender = await navTal()
    await tilForside()
    await page.getByRole('button', { name: /Atlet Note/ }).first().click()
    await page.getByRole('button', { name: /^Oversigt$/ }).first().waitFor({ timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(2000); skaerme.profil = await navTal()
    await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(1500)
    skaerme.ikon = await ikon()
    tjek('6 coachtallet er 0 på Forside, Kalender, profil og ikon', Object.values(skaerme).every(n => n === 0), JSON.stringify(skaerme))
    tjek('6 Forsiden viser intet ulæst eller ventende bagefter', ulaest.length === 0, JSON.stringify(ulaest))
    tjek('7 ingen sidefejl og ingen sidelæns rulning', sidefejl.length === 0 && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), sidefejl.join('; '))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exitCode = fejlede.length ? 1 : 0
}

if (process.argv[1] && process.argv[1].endsWith('coachdag-main-4316.spec.mjs')) await main()
