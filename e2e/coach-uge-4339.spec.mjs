// ORDRE 4339 (Marc 12. dec.: "coach- og feedbacksiden udvikles", først skal coachen kunne fjerne notifikationer; Marc 28. nov.: gør Entropi Coaching bedre):
// coachens side af samme uge som 4334, ende til ende ved 390 × 844. Opdigtet løfter (Testatlet), syntetisk program, falsk dato (uge 7. til 13. dec. 2026).
// Atleten logger tre pas (mandag, onsdag, fredag) og skriver to beskeder og sender en video. Søndag: coachen ser beskederne og videoen
// i Indbakke, fjerner dem med × (én række pr. atlet), og efter genindlæsning er de væk (også tallet i menuen). Coachens Log viser de tre pas med samme
// top set-linje som atleten så; coachen giver feedback på fredagens pas, og atleten ser den på Hjem med passets dato.
// Kør: E2E_VITE_PORT=5339 E2E_MOCK_PORT=8339 VITE_SUPABASE_URL=http://127.0.0.1:8339 node e2e/coach-uge-4339.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5339'
process.env.E2E_MOCK_PORT ||= '8339'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, WEEK_ID, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || OUT_DIR
mkdirSync(DIR, { recursive: true })

let fejl = 0
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 250)) } return false }
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()

// Ugen starter mandag 7. dec. 2026; kl. 8 dansk tid hver dag.
const DAGE = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const kl8 = i => new Date(Date.UTC(2026, 11, 7 + i, 7, 0, 0))
const id = n => `e4339000-0000-4000-8000-0000000000${n}`
const P1 = id('a1'), P2 = id('a2'), P3 = id('a3')
const SQ1 = id('11'), BP1 = id('12'), DL2 = id('21'), SQ3 = id('31'), BP3 = id('32')
const PAS = {
  0: { id: P1, titel: 'Dag 1 · Squat og bænk', loeft: [[SQ1, 4, 80, '4'], [BP1, 3, 60, '5']] },
  2: { id: P2, titel: 'Dag 2 · Dødløft', loeft: [[DL2, 3, 100, '5']] },
  4: { id: P3, titel: 'Dag 3 · Tung squat', loeft: [[SQ3, 3, 85, '3'], [BP3, 3, 62.5, '5']] },
}
const FEEDBACK = 'Fin fart i den tunge squat. Samme kg næste fredag.'
const BESKED = ['Syntetisk: knæet føltes fint i dag.', 'Syntetisk: skal jeg holde pausen i bænk?']
const VIDEO = id('v1')

function seed() {
  const s = buildSeed({ now: kl8(0) }); s.tables.exercise_logs = []
  s.tables.sessions = []; s.tables.exercises = []
  const navn = { [SQ1]: 'Squat', [SQ3]: 'Squat', [BP1]: 'Bænkpres', [BP3]: 'Bænkpres', [DL2]: 'Dødløft' }
  for (const [dag, p] of Object.entries(PAS)) {
    s.tables.sessions.push({ id: p.id, week_id: WEEK_ID, title: p.titel, session_order: s.tables.sessions.length + 1, weekday: Number(dag), athlete_rating: null, athlete_comment: null })
    p.loeft.forEach(([ex, saet, kg, reps], i) => s.tables.exercises.push({ id: ex, session_id: p.id, name: navn[ex], sets: saet, reps, intensity: 'RPE 8', note: null, exercise_order: i + 1, recommended_weight: kg }))
  }
  // Sidste uges hovedløft på et gammelt pas, så top set har noget at sammenligne med.
  const GL = id('b0'), GSQ = id('b1'), GDL = id('b2')
  s.tables.exercises.push({ id: GSQ, session_id: GL, name: 'Squat', sets: 1, reps: '4', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 77.5 })
  s.tables.exercises.push({ id: GDL, session_id: GL, name: 'Dødløft', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 95 })
  const hist = (n, ex, kg, reps, dag) => ({ id: `e4339000-0000-4000-8000-0000000007${n}`, exercise_id: ex, athlete_id: ATHLETE_ID, set_number: 1,
    weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: kl8(dag - 7).toISOString() })
  s.tables.exercise_logs.push(hist(11, GSQ, 77.5, 4, 0), hist(12, GDL, 95, 5, 2))
  return s
}

async function aabn(browser, mock, dag, bruger = ATHLETE_USER, ctx = null) {
  if (!ctx) {
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Copenhagen' })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
  }
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.clock.install({ time: kl8(dag) })
  await page.goto(APP_URL, { timeout: 90000 })
  mock.setClock(await page.evaluate(() => new Date().toISOString()))
  if (await page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
    await page.locator('#athlete-auth-email').fill(bruger.email)
    await page.locator('#athlete-auth-password').fill(bruger.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
  }
  return { ctx, page, sidefejl }
}

const logs = (mock, ex) => mock.table('exercise_logs').filter(r => r.exercise_id === ex)
const atletBeskeder = mock => mock.table('messages').filter(m => m.sender_role === 'athlete' && BESKED.includes(m.content))
const feedback = mock => mock.table('messages').filter(m => m.sender_role === 'coach' && String(m.content).includes(FEEDBACK))
// Tallet på bundmenuens indbakkeknap (coach), som i 4242. 0, når der ikke står et tal.
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
async function tilIndbakke(page) {
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(2000)
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
}
const indbakkeRaekker = page => page.locator('section[aria-label="Ulæste beskeder og indsendelser"] [data-coach-fjern]').filter({ visible: true })
async function coachLog(page) {
  const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
  // Atletkortets videoknap ligger over midten af rækken; coachen trykker på navnet (venstre side).
  await raekke.waitFor({ state: 'visible', timeout: 30000 }); await raekke.click({ position: { x: 24, y: 20 } })
  await page.waitForTimeout(2000)
  await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
  await page.getByRole('button', { name: /Log$/ }).click()
  await page.locator('div:text-is("Squat")').first().waitFor({ state: 'visible', timeout: 15000 })
  await page.waitForTimeout(800)
}

const vite = await startVite(); const browser = await launchBrowser()
const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
const atletLinjer = {}
try {
  // 1. Atleten logger de tre pas (mandag, onsdag, fredag) som i 4334 og ser top set-linjen i passet.
  for (const dag of [0, 2, 4]) {
    const p = PAS[dag]
    const { ctx, page, sidefejl } = await aabn(browser, mock, dag)
    try {
      await page.locator('section[data-u9-pas]').first().waitFor({ state: 'visible', timeout: 30000 })
      await page.locator('button[data-pas-start]').first().click()
      for (const [i, [ex, saet]] of p.loeft.entries()) {
        await page.getByText(`Sæt 1 af ${saet}`, { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
        if (i === 0) {
          await page.locator('form[aria-label="Registrer sæt"] button.approve').tap()
          await page.getByText(`Sæt 2 af ${saet}`, { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
          const linje = page.locator('[data-top-set-aendring]')
          atletLinjer[dag] = await linje.waitFor({ state: 'visible', timeout: 8000 }).then(async () => flad(await linje.textContent()), () => '')
        }
        await page.locator(`[data-alle-saet-klaret="${ex}"]`).tap()
        await vent(() => logs(mock, ex).length === saet, 25000)
      }
      const opsum = page.getByText('Opsummering af passet')
      if (!(await opsum.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false))) {
        await page.getByRole('button', { name: /^Afslut pas$/ }).tap({ timeout: 5000 }).catch(() => {})
      }
      kraev(p.loeft.every(([ex, saet]) => logs(mock, ex).length === saet) && /^Top set /.test(atletLinjer[dag] || ''),
        `atlet ${DAGE[dag]}: ${p.titel} logget, top set-linjen "${atletLinjer[dag]}"`)
      kraev(sidefejl.length === 0, `atlet ${DAGE[dag]}: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }

  // Atlettens notifikationer til coachen: to beskeder lørdag og en video til gennemsyn (syntetisk, ingen rigtige navne).
  const msg = (n, category, t) => ({ id: id(`m${n}`), athlete_id: ATHLETE_ID, sender_role: 'athlete', content: BESKED[n - 1], category,
    created_at: t, read_at: null, read_by_coach: false })
  mock.table('messages').push(msg(1, 'besked', new Date(Date.UTC(2026, 11, 12, 9, 0)).toISOString()), msg(2, 'teknik', new Date(Date.UTC(2026, 11, 12, 9, 30)).toISOString()))
  mock.table('video_analyses').push({ id: VIDEO, athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'athlete_submission', status: 'draft',
    schema_version: 3, schema_v: 3, lift: 'squat', created_at: new Date(Date.UTC(2026, 11, 12, 10, 0)).toISOString() })

  // 2. Søndag: coachen ser notifikationerne fra atleten i Indbakke og fjerner dem én ad gangen; efter genindlæsning er de væk.
  const { ctx: coachCtx, page, sidefejl } = await aabn(browser, mock, 6, COACH_USER)
  try {
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(2500)
    const talFoer = await navTal(page)
    kraev(talFoer > 0, `coach: menuen viser et tal for indbakken (${talFoer})`)
    await tilIndbakke(page)
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    const tekstFoer = flad(await indbakke.innerText())
    console.log('MAAL indbakke før:', tekstFoer.slice(0, 400))
    const antalFoer = await indbakkeRaekker(page).count()
    // Indbakken samler atletens notifikationer i én række (navn · hvad der venter) med ét ×.
    kraev(antalFoer >= 1 && /3 opgaver i alt/.test(tekstFoer) && /Testatlet · 1 ulæst besked · 1 ulæst teknikbesked · video venter på feedback/.test(tekstFoer),
      `coach: Indbakke viser atletens tre notifikationer (besked, teknikbesked, video) i ${antalFoer} række med ×`)
    kraev(BESKED.some(b => tekstFoer.includes(b)), 'coach: Indbakke viser uddrag af atletens nyeste besked')
    let fjernede = 0
    while (fjernede < 10 && await indbakkeRaekker(page).count() > 0) {
      const knap = indbakkeRaekker(page).first()
      console.log('MAAL fjerner:', await knap.getAttribute('aria-label'))
      await knap.click(); fjernede++
      await page.waitForTimeout(800)
    }
    kraev(fjernede >= 1 && await indbakkeRaekker(page).count() === 0 && /Intet venter på dig lige nu/.test(flad(await indbakke.innerText())),
      `coach: notifikationerne er fjernet med × (${fjernede} tryk), Indbakke siger "Intet venter på dig lige nu."`)
    kraev(await vent(() => atletBeskeder(mock).length === 2 && atletBeskeder(mock).every(m => m.read_by_coach === true), 8000),
      'coach: atletens to beskeder er markeret set af coachen (read_by_coach)')
    await page.waitForTimeout(1500)
    kraev(await navTal(page) === 0, `coach: tallet i menuen er væk (${await navTal(page)})`)

    await page.reload()
    await tilIndbakke(page)
    const tekstEfter = flad(await indbakke.innerText())
    kraev(await indbakkeRaekker(page).count() === 0 && !BESKED.some(b => tekstEfter.includes(b)), `coach: efter genindlæsning er notifikationerne væk (${tekstEfter.slice(0, 120)})`)
    kraev(await navTal(page) === 0, 'coach: tallet i menuen kommer ikke igen efter genindlæsning')
    await page.screenshot({ path: join(DIR, '1-coach-indbakke-tom-efter-genindlaes-390.png'), fullPage: false })
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach Indbakke: ingen sidelæns rulning')

    // 3. Coachens Log: tre pas med samme top set-linje som atleten; feedback på fredagens pas.
    await page.goto(APP_URL, { timeout: 90000 })
    await coachLog(page)
    const coachLinjer = (await page.getByText(/^Top set .* mod sidst$/).allTextContents()).map(flad)
    console.log('MAAL coach top set:', JSON.stringify(coachLinjer))
    for (const dag of [0, 2, 4]) {
      const atlet = flad(atletLinjer[dag]).replace(/ \([^)]*\)$/, '')
      kraev(atlet !== '' && coachLinjer.includes(atlet), `coach Log ${DAGE[dag]}: samme top set-linje som atleten ("${atlet}")`)
    }
    kraev(coachLinjer.length === 3, `coach Log: tre pas, én top set-linje pr. pas (${coachLinjer.length})`)
    const datoer = await page.locator('[data-coach-pas-feedback]').evaluateAll(l => l.map(e => e.getAttribute('data-coach-pas-feedback')))
    console.log('MAAL feedbackfelter:', JSON.stringify(datoer))
    const fredag = page.locator('[data-coach-pas-feedback*="2026-12-11"]').first()
    const findes = await fredag.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
    kraev(findes, 'coach Log: fredagens pas har "Feedback på passet"')
    if (findes) {
      await fredag.locator('[data-coach-pas-feedback-aabn]').click()
      await fredag.locator('textarea').fill(FEEDBACK)
      await fredag.locator('[data-coach-pas-feedback-send]').click()
      await vent(() => feedback(mock).length > 0, 10000)
      await page.waitForTimeout(1000)
    }
    kraev(feedback(mock).length === 1 && feedback(mock)[0].athlete_id === ATHLETE_ID && /11\. dec/.test(feedback(mock)[0].content),
      `coach: feedbacken er gemt som én coachbesked med fredagens dato (${flad(feedback(mock)[0]?.content).slice(0, 90)})`)
    const linje = page.getByText(/^Top set 85 kg × 3/).first()
    if (await linje.count()) await linje.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 260))
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(DIR, '2-coach-uge-log-feedback-390.png'), fullPage: false })
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach Log: ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join(' | ')}`)
  } finally { await coachCtx.close() }

  // 4. Atleten ser coachens feedback på Hjem med fredagens dato, ét sted.
  {
    const { ctx, page, sidefejl } = await aabn(browser, mock, 6)
    try {
      await page.locator('[data-entropi2-home-session]').first().waitFor({ timeout: 30000 })
      const kort = page.locator('button[data-pas-feedback]').filter({ visible: true }).first()
      const ses = await kort.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      await page.waitForTimeout(800)
      const tekst = ses ? flad(await kort.innerText()) : ''
      kraev(ses && tekst.includes(FEEDBACK) && tekst.includes('11. dec 2026'), `atlet: Hjem viser coachens feedback på fredagens pas (${tekst})`)
      const hjem = flad(await page.locator('[data-entropi2-home]').first().innerText().catch(() => ''))
      kraev(hjem.split(FEEDBACK).length - 1 === 1, 'atlet: feedbacken står ét sted på Hjem')
      if (ses) await kort.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 200))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, '3-atlet-hjem-feedback-390.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'atlet Hjem: ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
} catch (error) {
  console.error(error); fejl++
} finally { await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: coachens uge ende til ende 4339')
