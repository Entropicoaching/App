// ORDRE 4334: atletens træningsuge syv dage i træk ved 390 × 844 (mock, opdigtet løfter, syntetisk program, falsk dato).
// Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt" og "klikke en helt øvelse af på en gang".
// 4323 gik én dag igennem; her går hele ugen mandag til søndag med fremgang:
// mandag squat 80 × 4 og bænkpres, onsdag dødløft 100 × 5, fredag squat 85 × 3 og bænkpres; tirsdag, torsdag, lørdag og søndag er hviledage.
// Hver træningsdag: godkend ses uden scroll, sæt 1 godkendes, resten af øvelsen krydses af med ét tryk ("Alle sæt klaret"),
// top set gemmes, og Hjem og Program (enkel visning) viser samme top set-linje. Søndag: fremgangen viser ugens top set,
// og coachens Log viser samme top set-linjer som atleten så i passet (4326).
// Kør: E2E_VITE_PORT=5334 E2E_MOCK_PORT=8334 VITE_SUPABASE_URL=http://127.0.0.1:8334 node e2e/traeningsuge-4334.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5334'
process.env.E2E_MOCK_PORT ||= '8334'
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
// Foldens pil (▾) står i summary-teksten; tallene står før den.
const linjeTekst = t => flad(t).replace(/\s*▾$/, '')

// Ugen starter mandag 7. dec. 2026; kl. 8 dansk tid hver dag.
const DAGE = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const kl8 = i => new Date(Date.UTC(2026, 11, 7 + i, 7, 0, 0))
const id = n => `e4334000-0000-4000-8000-0000000000${n}`
const P1 = id('a1'), P2 = id('a2'), P3 = id('a3')
const SQ1 = id('11'), BP1 = id('12'), DL2 = id('21'), SQ3 = id('31'), BP3 = id('32')
const PAS = {
  0: { id: P1, titel: 'Dag 1 · Squat og bænk', loeft: [[SQ1, 4, 80, '4'], [BP1, 3, 60, '5']], top: [80, 4] },
  2: { id: P2, titel: 'Dag 2 · Dødløft', loeft: [[DL2, 3, 100, '5']], top: [100, 5] },
  4: { id: P3, titel: 'Dag 3 · Tung squat', loeft: [[SQ3, 3, 85, '3'], [BP3, 3, 62.5, '5']], top: [85, 3] },
}
const HOVED = { 0: SQ1, 2: DL2, 4: SQ3 }

function seed() {
  const s = buildSeed({ now: kl8(0) }); s.tables.exercise_logs = []
  s.tables.sessions = []; s.tables.exercises = []
  const navn = { [SQ1]: 'Squat', [SQ3]: 'Squat', [BP1]: 'Bænkpres', [BP3]: 'Bænkpres', [DL2]: 'Dødløft' }
  for (const [dag, p] of Object.entries(PAS)) {
    s.tables.sessions.push({ id: p.id, week_id: WEEK_ID, title: p.titel, session_order: s.tables.sessions.length + 1, weekday: Number(dag), athlete_rating: null, athlete_comment: null })
    p.loeft.forEach(([ex, saet, kg, reps], i) => s.tables.exercises.push({ id: ex, session_id: p.id, name: navn[ex], sets: saet, reps, intensity: 'RPE 8', note: null, exercise_order: i + 1, recommended_weight: kg }))
  }
  // Sidste uges hovedløft på et gammelt pas (andet id), som i produktionen: squat 77,5 × 4, dødløft 95 × 5.
  const GL = id('b0'), GSQ = id('b1'), GDL = id('b2')
  s.tables.exercises.push({ id: GSQ, session_id: GL, name: 'Squat', sets: 1, reps: '4', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 77.5 })
  s.tables.exercises.push({ id: GDL, session_id: GL, name: 'Dødløft', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 95 })
  const hist = (n, ex, kg, reps, dag) => ({ id: `e4334000-0000-4000-8000-0000000007${n}`, exercise_id: ex, athlete_id: ATHLETE_ID, set_number: 1,
    weight: kg, reps_completed: reps, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: kl8(dag - 7).toISOString() })
  s.tables.exercise_logs.push(hist(11, GSQ, 77.5, 4, 0), hist(12, GDL, 95, 5, 2))
  return s
}

async function aabn(browser, mock, dag, bruger = ATHLETE_USER) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, timezoneId: 'Europe/Copenhagen' })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.clock.install({ time: kl8(dag) })
  await page.goto(APP_URL, { timeout: 90000 })
  mock.setClock(await page.evaluate(() => new Date().toISOString()))
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}

// Synlig uden scroll og ikke dækket af noget andet.
const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })
const logs = (mock, ex) => mock.table('exercise_logs').filter(r => r.exercise_id === ex)
const ugeTal = async page => ((await page.locator('[data-week-sessions]').first().textContent().catch(() => '')) || '').match(/Ugen: (\d+) af (\d+) pas/)
const kgTekst = kg => String(kg).replace('.', ',')

async function enkelTop(page, ex) {
  await page.evaluate(id => localStorage.setItem(`entropi_enkel_visning:${id}`, '1'), ATHLETE_ID)
  await page.reload()
  const hjem = page.locator(`[data-enkel-visning] [data-enkel-fremgang-top="${ex}"] summary`)
  const kom = await hjem.first().waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false)
  const hjemTekst = kom ? linjeTekst(await hjem.first().textContent()) : ''
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 25000 })
  const prog = page.locator('[data-enkel-visning]').filter({ has: page.locator('h2', { hasText: 'Ugens program' }) }).first()
  await prog.waitFor({ state: 'visible', timeout: 20000 })
  const pl = prog.locator(`[data-enkel-fremgang-top="${ex}"] summary`)
  const progKom = await pl.first().waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false)
  const progTekst = progKom ? linjeTekst(await pl.first().textContent()) : ''
  return { hjemTekst, progTekst, prog }
}

const vite = await startVite(); const browser = await launchBrowser()
const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
const atletLinjer = {}
const forventEnkel = { 0: /^Sidst 80 kg × 4 · \+2,5 kg fra sidste uge$/, 2: /^Sidst 100 kg × 5 · \+5 kg fra sidste uge$/, 4: /^Sidst 85 kg × 3 · \+7,5 kg fra sidste uge$/ }
const forventPas = { 0: /^Top set 80 kg × 4: \+2,5 kg/, 2: /^Top set 100 kg × 5: \+5 kg/, 4: /^Top set 85 kg × 3: \+5 kg/ }
try {
  for (let dag = 0; dag < 7; dag++) {
    const p = PAS[dag]
    const { ctx, page, sidefejl } = await aabn(browser, mock, dag)
    try {
      const kort = page.locator('section[data-u9-pas]').first()
      await kort.waitFor({ state: 'visible', timeout: 30000 })
      await page.waitForTimeout(800)
      const kortTekst = flad(await kort.textContent())
      if (!p) {
        // Hviledag: ingen "Start dagens pas"; næste pas står, hvis der er et.
        const naeste = Object.entries(PAS).find(([d]) => Number(d) > dag)
        kraev(!/Start dagens pas/.test(kortTekst), `${DAGE[dag]}: hviledag uden "Start dagens pas" (${kortTekst.slice(0, 90)})`)
        if (naeste) kraev(kortTekst.includes(naeste[1].titel), `${DAGE[dag]}: Hjem viser næste pas ${naeste[1].titel}`)
        kraev(sidefejl.length === 0, `${DAGE[dag]}: ingen sidefejl ${sidefejl.join(' | ')}`)
        continue
      }
      kraev(/Dagens pas/.test(kortTekst) && kortTekst.includes(p.titel), `${DAGE[dag]}: Hjem viser dagens pas ${p.titel}`)
      await page.locator('button[data-pas-start]').first().click()
      const dialog = page.locator('dialog[aria-label="Dagens pas"]')
      for (const [i, [ex, saet, kg, reps]] of p.loeft.entries()) {
        await page.getByText(`Sæt 1 af ${saet}`, { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
        await dialog.evaluate(d => { d.scrollTop = 0 })
        await page.waitForTimeout(300)
        const godkend = page.locator('form[aria-label="Registrer sæt"] button.approve')
        kraev(await iSyne(godkend), `${DAGE[dag]} øvelse ${i + 1}: godkend ses uden scroll`)
        if (dag === 0 && i === 0) await page.screenshot({ path: join(DIR, '1-mandag-godkend-uden-scroll-390.png'), fullPage: false })
        if (i === 0) {
          // Hovedløftet: sæt 1 med planens tal godkendes med ét tryk; det er ugens top set for dagen.
          const kgF = await page.locator('[data-field="weight"]').first().inputValue().catch(() => null)
          const repsF = await page.locator('[data-field="reps"]').first().inputValue().catch(() => null)
          kraev(kgF === kgTekst(kg) && repsF === reps, `${DAGE[dag]}: sæt 1 har planens ${kgTekst(kg)} kg × ${reps} udfyldt (${kgF} × ${repsF})`)
          await godkend.tap()
          await page.getByText(`Sæt 2 af ${saet}`, { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
          kraev(await vent(() => logs(mock, ex).length === 1, 10000), `${DAGE[dag]}: top set gemt`)
          const linje = page.locator('[data-top-set-aendring]')
          atletLinjer[dag] = await linje.waitFor({ state: 'visible', timeout: 8000 }).then(async () => flad(await linje.textContent()), () => '')
          kraev(forventPas[dag].test(atletLinjer[dag]), `${DAGE[dag]}: passets top set-linje (${atletLinjer[dag]})`)
        }
        // Resten af øvelsen krydses af med ét tryk.
        const alle = page.locator(`[data-alle-saet-klaret="${ex}"]`)
        kraev(await alle.isVisible().catch(() => false), `${DAGE[dag]} øvelse ${i + 1}: "Alle sæt klaret" står ved øvelsen`)
        await alle.tap()
        kraev(await vent(() => logs(mock, ex).length === saet, 25000), `${DAGE[dag]} øvelse ${i + 1}: alle ${saet} sæt gemt med ét tryk (${logs(mock, ex).length})`)
        kraev(logs(mock, ex).every(r => Number(r.weight) === kg), `${DAGE[dag]} øvelse ${i + 1}: alle sæt med planens ${kgTekst(kg)} kg`)
      }
      const opsum = page.getByText('Opsummering af passet')
      if (!(await opsum.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false))) {
        await page.getByRole('button', { name: /^Afslut pas$/ }).tap({ timeout: 5000 }).catch(() => {})
      }
      kraev(await opsum.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false), `${DAGE[dag]}: passet afsluttes med opsummering`)
      await page.reload()
      const antalPas = Object.keys(PAS).filter(d => Number(d) <= dag).length
      kraev(await vent(async () => { const m = await ugeTal(page); return !!m && Number(m[1]) === antalPas && m[2] === '3' }, 20000),
        `${DAGE[dag]}: Hjem Ugen ${antalPas} af 3 pas (${(await ugeTal(page))?.[0]})`)
      // Enkel visning: Hjem og Program viser samme top set-linje for dagens hovedløft.
      const { hjemTekst, progTekst } = await enkelTop(page, HOVED[dag])
      kraev(forventEnkel[dag].test(hjemTekst), `${DAGE[dag]}: Hjem top set "${hjemTekst}"`)
      kraev(progTekst !== '' && progTekst === hjemTekst, `${DAGE[dag]}: Program samme top set som Hjem (Program "${progTekst}")`)
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${DAGE[dag]}: ingen sidelæns rulning`)
      kraev(sidefejl.length === 0, `${DAGE[dag]}: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }

  // Søndag efter ugen: fremgangen viser ugens top set (85 kg × 3, det tungeste i ugen) mod sidste uges 77,5 kg × 4.
  {
    const { ctx, page, sidefejl } = await aabn(browser, mock, 6)
    try {
      await page.locator('section[data-u9-pas]').first().waitFor({ state: 'visible', timeout: 30000 })
      const { progTekst, prog } = await enkelTop(page, SQ3)
      kraev(forventEnkel[4].test(progTekst), `søndag: fremgangen viser ugens top set (${progTekst})`)
      const foerste = linjeTekst(await prog.locator(`[data-enkel-fremgang-top="${SQ1}"] summary`).first().textContent().catch(() => ''))
      kraev(foerste === progTekst, `søndag: mandagens squat viser samme ugens top set ("${foerste}")`)
      const fold = prog.locator(`details[data-enkel-fremgang-top="${SQ3}"]`).first()
      await fold.locator('summary').tap()
      const uger = await fold.locator('li[data-enkel-fremgang-uge]').allTextContents().then(l => l.map(flad))
      console.log('MAAL ugerne:', JSON.stringify(uger))
      kraev(uger.some(t => /^Uge \d+: 85 kg × 3/.test(t)) && uger.some(t => /^Uge \d+: 77,5 kg × 4/.test(t)) && !uger.some(t => /: 80 kg × 4/.test(t)),
        'søndag: ugerne viser 85 kg × 3 for denne uge og 77,5 kg × 4 for sidste uge, ikke mandagens 80 kg')
      await fold.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 160))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, '2-soendag-fremgang-uge-390.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'søndag: ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `søndag fremgang: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }

  // Søndag: coachens Log viser de samme top set-linjer, som atleten så i passet.
  {
    const { ctx, page, sidefejl } = await aabn(browser, mock, 6, COACH_USER)
    try {
      const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
      await raekke.waitFor({ state: 'visible', timeout: 30000 })
      await raekke.click()
      await page.waitForTimeout(2000)
      await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
      await page.getByRole('button', { name: /Log$/ }).click()
      await page.locator('div:text-is("Squat")').first().waitFor({ state: 'visible', timeout: 15000 })
      await page.waitForTimeout(800)
      const coachLinjer = (await page.getByText(/^Top set .* mod sidst$/).allTextContents()).map(flad)
      console.log('MAAL coach top set:', JSON.stringify(coachLinjer))
      for (const dag of [0, 2, 4]) {
        const atlet = flad(atletLinjer[dag]).replace(/ \([^)]*\)$/, '')
        kraev(atlet !== '' && coachLinjer.includes(atlet), `coach Log ${DAGE[dag]}: samme top set-linje som atleten ("${atlet}")`)
      }
      kraev(coachLinjer.length === 3, `coach Log: tre top set-linjer, én pr. hovedløft og dag (${coachLinjer.length})`)
      const linje = page.getByText(/^Top set 85 kg × 3/).first()
      if (await linje.count()) await linje.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 300))
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, '3-coach-log-uge-390.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'coach Log: ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
} finally { await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: træningsugen syv dage som atlet 4334')
