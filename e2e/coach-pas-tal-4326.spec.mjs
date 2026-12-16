// ORDRE 4326 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 28. nov.: gør Entropi Coaching bedre): coachen ser atletens pas
// med de samme tal som atleten. Atleten logger et pas ved 390 x 844: squat med eget sæt 1 og "Alle sæt klaret" på resten, bænkpres
// med eget kg og RPE i hvert sæt. Bagefter åbner coachen atletkortet og Log: samme sæt, kg, reps, RPE og top set, hvert tal ét sted.
// Opdigtede data (Testatlet fra fixtures). Mock, Chromium. Hvert trin OK/FEJL.
// Kør: E2E_VITE_PORT=5326 E2E_MOCK_PORT=8326 VITE_SUPABASE_URL=http://127.0.0.1:8326 node e2e/coach-pas-tal-4326.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5326'
process.env.E2E_MOCK_PORT ||= '8326'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER, COACH_USER, SESSION_ID, EXERCISE_ID, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || OUT_DIR
mkdirSync(DIR, { recursive: true })

const BAENK = '66666666-0000-4000-8000-000000004326'
const HIST = '66666666-4326-4326-8326-000000000001'
// Bænkpres: atletens egne tal pr. sæt (kg, reps, RPE).
const BAENK_SAET = [[62.5, 5, 7], [62.5, 5, 8], [65, 4, 9]]

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const dageSiden = d => new Date(Date.now() - d * 86400000).toISOString()

function seed() {
  const s = buildSeed(); s.tables.exercise_logs = []
  s.tables.exercises = [
    { ...s.tables.exercises[0], exercise_order: 1 },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 2, recommended_weight: 60 },
  ]
  // Sidste uges squat på en øvelse i et gammelt pas, så top set har noget at sammenligne med.
  s.tables.exercises.push({ id: HIST, session_id: '55555555-4326-4326-8326-000000000001', name: 'Squat', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 80 })
  s.tables.exercise_logs.push({ id: '77777777-4326-4326-8326-000000000001', exercise_id: HIST, athlete_id: ATHLETE_ID, set_number: 1, weight: 80, reps_completed: 5,
    note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dageSiden(8) })
  return s
}

async function logSaet(page, kg, reps, rpe) {
  const form = page.locator('form[aria-label="Registrer sæt"]')
  await form.locator('[data-field="weight"]').fill(String(kg).replace('.', ','))
  await form.locator('[data-field="reps"]').fill(String(reps))
  const knap = page.locator(`[data-step="rpe-${rpe}"]`)
  if (!(await knap.isVisible())) await page.locator('details[data-detail="rpe"] > summary').first().tap()
  await knap.tap()
  await form.locator('button.approve').tap()
}

const vite = await startVite(); const browser = await launchBrowser()
const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
const atletSaa = {}
try {
  // Del 1: atleten logger passet.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    try {
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
      await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
      await logSaet(page, 85, 5, 9)
      await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
      const top = page.locator('[data-top-set-aendring]')
      atletSaa.topSet = await top.waitFor({ state: 'visible', timeout: 8000 }).then(() => top.textContent(), () => '')
      await page.locator(`[data-alle-saet-klaret]`).first().tap()
      const besked = page.locator('[data-alle-saet-besked]')
      await besked.waitFor({ state: 'visible', timeout: 5000 })
      atletSaa.alleSaet = flad(await besked.textContent())
      await page.getByText('Sæt 1 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
      for (const [i, [kg, reps, rpe]] of BAENK_SAET.entries()) {
        await logSaet(page, kg, reps, rpe)
        if (i < BAENK_SAET.length - 1) await page.getByText(`Sæt ${i + 2} af 3`, { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
      }
      kraev(await (async () => { for (let i = 0; i < 40; i++) { if (mock.table('exercise_logs').filter(r => r.exercise_id === BAENK).length === 3) return true; await page.waitForTimeout(500) } return false })(), 'bænkpres: 3 sæt gemt')
      await page.screenshot({ path: join(DIR, 'atlet-pas-390.png'), fullPage: false })
      kraev(sidefejl.length === 0, `atlet: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
  const rows = mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID && r.exercise_id !== HIST)
  console.log('ATLET SAA', JSON.stringify(atletSaa))
  console.log('RAEKKER', JSON.stringify(rows.map(r => [r.exercise_id === BAENK ? 'baenk' : 'squat', r.set_number, r.weight, r.reps_completed, r.rpe_actual, r.rpe_planned, r.note])))
  kraev(rows.filter(r => r.exercise_id === EXERCISE_ID).length === 4, 'squat: 4 sæt gemt (1 eget, 3 med Alle sæt klaret)')

  // Del 2: coachen åbner atletkortet og Log.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    try {
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const raekke = page.getByRole('button', { name: /Åbn programmet for Testatlet/ })
      await raekke.waitFor({ state: 'visible', timeout: 30000 })
      await raekke.click()
      await page.waitForTimeout(2000)
      // Atletkortet: passet står som logget med begge øvelser og planens tal; sættene ligger i Log.
      const kort = flad(await page.locator('main').first().innerText().catch(() => ''))
      kraev(/Dag 1 — Squat .*✓ LOGGET/i.test(kort) && /Sidste log: \d+\. \w+/.test(kort), 'atletkortet: passet står som logget')
      await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
      await page.getByRole('button', { name: /Log$/ }).click()
      await page.locator('div:text-is("Squat")').first().waitFor({ state: 'visible', timeout: 15000 })
      await page.waitForTimeout(800)
      const log = flad(await page.locator('main').first().innerText().catch(() => ''))
      console.log('LOG', log.slice(log.indexOf('TRÆNINGSLOG'), log.indexOf('TRÆNINGSLOG') + 900))
      const antal = (tekst, re) => (tekst.match(re) || []).length
      // Bænkpres: atletens egne kg, reps og RPE i hvert sæt.
      for (const [i, [kg, reps, rpe]] of BAENK_SAET.entries()) {
        const chip = `S${i + 1} ${String(kg).replace('.', ',')}kg × ${reps}RPE ${rpe}/8`
        kraev(log.includes(chip), `Log: bænkpres ${chip.replace('RPE', ' RPE')}, som atleten loggede`)
      }
      // Squat: sæt 1 med atletens egne tal, sæt 2-4 som "Alle sæt klaret" viste (80 kg × 4).
      kraev(log.includes('S1 85kg × 5RPE 9/8'), 'Log: squat sæt 1 85 kg × 5 RPE 9, som atleten loggede')
      kraev([2, 3, 4].every(n => log.includes(`S${n} 80kg × 4`)), 'Log: squat sæt 2-4 80 kg × 4, som "Alle sæt klaret" viste')
      // Top set: samme linje som atleten så i passet, ét sted på siden.
      const atletTop = flad(atletSaa.topSet).replace(/ \([^)]*\)$/, '')
      kraev(/^Top set 85 kg × 5: \+5 kg og e1RM \+6 kg mod sidst/.test(atletTop), `atleten så top set-linjen: "${atletSaa.topSet}"`)
      const coachTop = flad(await page.getByText(/^Top set .* mod sidst$/).first().textContent().catch(() => ''))
      kraev(coachTop === atletTop, `Log: coachens top set-linje er atletens: "${coachTop}"`)
      kraev(antal(log, /Top set /g) === 1, `Log: top set står ét sted (${antal(log, /Top set /g)})`)
      kraev(!/siden sidst/.test(log), 'Log: intet snit-baseret "siden sidst" ved siden af top set')
      kraev(!/maks 85kg/.test(log), 'Log: 85 kg står ikke igen som "maks"')
      kraev(!/\d\.\d\s?kg/i.test(log), 'Log: kg med komma overalt, som hos atleten')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Log: ingen sidelæns rulning')
      const linje = page.getByText(/^Top set .* mod sidst$/).first()
      if (await linje.count()) await linje.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 300))
      const helt = await linje.evaluate(el => { const r = el.getBoundingClientRect(); let p = el
        for (; p; p = p.parentElement) { const q = p.getBoundingClientRect(); if (getComputedStyle(p).overflowX !== 'visible' && (r.right > q.right + 1 || r.left < q.left - 1)) return false }
        return r.right <= window.innerWidth && r.left >= 0 && el.scrollWidth <= el.clientWidth + 1 }).catch(() => false)
      kraev(helt, 'Log: top set-linjen står helt inden for skærmen ved 390 px')
      await page.waitForTimeout(300)
      await page.screenshot({ path: join(DIR, 'coach-log-390.png'), fullPage: false })
      kraev(sidefejl.length === 0, `coach: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  }
} finally { await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: coach ser atletens pas med samme tal 4326')
