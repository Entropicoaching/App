// ORDRE 4234 (Marc 15. dec.): i atletens pas står det aktuelle sæt og godkend synligt uden at scrolle, og
// "Alle sæt klaret" logger resten af øvelsen med planens tal, kan fortrydes i 10 sekunder, virker uden net
// og virker bagudrettet på et tidligere pas i Program. 390 x 844, mock, syntetiske data.
// Kør: E2E_VITE_PORT=5234 E2E_MOCK_PORT=8934 VITE_SUPABASE_URL=http://127.0.0.1:8934 node e2e/godkend-oeverst-4234.spec.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_USER, SESSION_ID, WEEK_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const OPVARMNING = [['Cat-cow', 1, '10'], ['Goblet squat', 2, '8'], ['Glute bridge', 2, '12']]
const BAENK = 'e4234000-0000-4000-8000-000000000010', DOED = 'e4234000-0000-4000-8000-000000000020'
const PAS2 = 'e4234000-0000-4000-8000-0000000000a2'
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const maal = {}

function seed({ tidligerePas = false } = {}) {
  const s = buildSeed(); s.tables.exercise_logs = []
  const squat = s.tables.exercises[0]
  s.tables.exercises = [
    ...OPVARMNING.map(([name, sets, reps], i) => ({ id: `e4234000-0000-4000-8000-00000000000${i + 1}`, session_id: SESSION_ID,
      name: `Opvarmning: ${name}`, sets, reps, intensity: null, note: null, exercise_order: i + 1, recommended_weight: null })),
    { ...squat, exercise_order: 4, note: 'Hold brystet oppe i bunden, og pres knæene ud over tæerne.' },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 5, recommended_weight: 60 },
  ]
  if (tidligerePas) {
    const i = s.tables.sessions[0].weekday
    s.tables.sessions.push({ id: PAS2, week_id: WEEK_ID, title: 'Dag 0 · Dødløft', session_order: 0, weekday: Math.max(0, i - 1),
      athlete_rating: null, athlete_comment: null })
    s.tables.exercises.push({ id: DOED, session_id: PAS2, name: 'Dødløft', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 100 })
  }
  return s
}

async function logInd(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

// Står godkend-knappen synligt i skærmen, uden at passet er rullet? Ellers: hvor langt skal der rulles.
async function godkendSynlig(page, navn) {
  const dialog = page.locator('dialog[aria-label="Dagens pas"]')
  await dialog.evaluate(d => { d.scrollTop = 0 })
  await page.waitForTimeout(250)
  const knap = page.locator('form[aria-label="Registrer sæt"] button.approve')
  const synlig = await knap.evaluate(b => {
    const r = b.getBoundingClientRect(), h = window.innerHeight
    if (!(r.height > 0) || r.top < 0 || r.bottom > h) return false
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit === b || b.contains(hit)
  })
  // Det aktuelle sæt ("Sæt N af M") skal også stå i skærmen uden scroll, ikke kun den faste knap.
  const saetSynlig = await page.locator('.set-row > p').first().evaluate(n => { const r = n.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight - 76 })
  await page.screenshot({ path: join(OUT_DIR, `4234-${mode}-${navn}.png`), fullPage: false })
  console.log('RECT', navn, JSON.stringify(await page.evaluate(() => {
    const f = document.querySelector('form[aria-label="Registrer sæt"]'), b = f?.querySelector('button.approve'), r = x => x && (({ top, bottom, height }) => ({ top: Math.round(top), bottom: Math.round(bottom), height: Math.round(height) }))(x.getBoundingClientRect())
    const hit = b && document.elementFromPoint(b.getBoundingClientRect().left + 10, b.getBoundingClientRect().top + 10)
    return { form: r(f), approve: r(b), vh: window.innerHeight, hit: hit?.outerHTML?.slice(0, 80), pos: b && getComputedStyle(b).position }
  })))
  await knap.scrollIntoViewIfNeeded()
  const rul = await dialog.evaluate(d => d.scrollTop)
  await dialog.evaluate(d => { d.scrollTop = 0 })
  const over = await page.evaluate(() => {
    const body = document.querySelector('dialog[aria-label="Dagens pas"] .frame > div:not(.handle)')
    const form = document.querySelector('form[aria-label="Registrer sæt"]')
    const out = []
    for (const n of body?.children || []) { if (n === form) break; const r = n.getBoundingClientRect(); if (r.height > 0) out.push(`${n.tagName.toLowerCase()}${n.getAttribute('aria-label') ? `[${n.getAttribute('aria-label')}]` : n.getAttribute('data-detail') ? `[${n.getAttribute('data-detail')}]` : ''} ${Math.round(r.height)} px: ${(n.textContent || '').trim().slice(0, 50)}`) }
    return out
  })
  maal[navn] = { synlig, saetSynlig, rul, over }
  console.log(`MAAL ${navn}: godkend synlig uden scroll=${synlig}, saet N af M synligt=${saetSynlig}, rul for at nå godkend=${rul} px`)
  for (const linje of over) console.log(`   over: ${linje}`)
  return synlig && saetSynlig
}

try {
  // Del 1: Hjem, dagens pas.
  {
    const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage()
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    try {
      await logInd(page)
      await page.getByRole('button', { name: /Start dagens pas/ }).click({ timeout: 25000 })
      await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
      kraev(await godkendSynlig(page, 'saet1'), 'sæt 1: godkend står synligt uden scroll')
      await page.locator('[data-step="rpe-9"]').tap()
      await page.locator('form[aria-label="Registrer sæt"] button.approve').tap()
      await page.getByText('Sæt 2 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
      kraev(await godkendSynlig(page, 'saet2'), 'sæt 2 (med forslag fra 4209): godkend står synligt uden scroll')
      const alle = page.locator('[data-alle-saet-klaret]')
      const harAlle = await alle.isVisible().catch(() => false)
      kraev(harAlle, 'knappen "Alle sæt klaret" står ved øvelsen')
      if (harAlle && mode === 'efter') {
        kraev((await alle.textContent()).trim() === 'Alle sæt klaret', 'knappen hedder "Alle sæt klaret"')
        await alle.tap()
        const besked = page.locator('[data-alle-saet-besked]')
        await besked.waitFor({ state: 'visible', timeout: 5000 })
        const t = (await besked.textContent()) || ''
        kraev(/3 sæt/.test(t) && /80 kg × 4/.test(t) && /RPE 8/.test(t), `viser hvad der logges: "${t}"`)
        await page.screenshot({ path: join(OUT_DIR, `4234-${mode}-alle-saet-venter.png`), fullPage: false })
        await page.locator('[data-alle-saet-fortryd]').tap()
        await page.waitForTimeout(11000)
        kraev(mock.table('exercise_logs').filter(r => r.exercise_id === EXERCISE_ID).length === 1, 'fortryd: intet nyt sæt efter 11 s')
        kraev(await page.getByText('Sæt 2 af 4', { exact: true }).isVisible(), 'fortryd: passet står stadig på sæt 2')
        await alle.tap()
        await page.locator('[data-alle-saet-besked]').waitFor({ state: 'visible', timeout: 5000 })
        await page.getByText('Sæt 1 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
        const rows = mock.table('exercise_logs').filter(r => r.exercise_id === EXERCISE_ID).sort((a, b) => a.set_number - b.set_number)
        kraev(rows.length === 4 && rows.slice(1).every(r => Number(r.weight) === 80 && Number(r.reps_completed) === 4 && Number(r.rpe_planned) === 8),
          `squat har 4 rækker, sæt 2-4 med 80 kg × 4 og planlagt RPE 8 (${JSON.stringify(rows.map(r => [r.set_number, r.weight, r.reps_completed, r.rpe_actual, r.rpe_planned]))})`)
        kraev(Number(rows[0]?.rpe_actual) === 9, 'det loggede sæt 1 er urørt (RPE 9)')
        const efter = (await page.locator('[data-alle-saet-besked]').textContent().catch(() => '')) || ''
        kraev(/logget/i.test(efter) && /Squat/.test(efter), `bagefter står hvad der blev logget: "${efter}"`)
        await page.screenshot({ path: join(OUT_DIR, `4234-${mode}-alle-saet-logget.png`), fullPage: false })
        // Uden net: bænkpres klares med ét tryk; sættene ligger i telefonens kø og sendes, når nettet kommer.
        await ctx.setOffline(true)
        await ctx.route(`http://127.0.0.1:${MOCK_PORT}/**`, r => r.abort('internetdisconnected'))
        await alle.tap()
        await page.waitForTimeout(11500)
        kraev(mock.table('exercise_logs').filter(r => r.exercise_id === BAENK).length === 0, 'uden net: intet nået serveren endnu')
        const venter = await page.locator('[data-venter-paa-net], [data-alle-saet-besked]').allTextContents()
        kraev(venter.some(t => /3 sæt venter på net/.test(t)), `uden net: "3 sæt venter på net" står synligt (${venter.join(' | ')})`)
        kraev(venter.some(t => /Logget i Bænkpres/.test(t)) && !venter.some(t => /ikke alle sæt/.test(t)), 'uden net: beskeden siger logget, ikke fejl')
        kraev(await page.getByText('Opsummering af passet').isVisible().catch(() => false) || !(await page.getByText('Sæt 1 af 3', { exact: true }).isVisible()), 'uden net: passet står ikke fast på bænkpres sæt 1')
        await page.screenshot({ path: join(OUT_DIR, `4234-${mode}-alle-saet-uden-net.png`), fullPage: false })
        await ctx.unroute(`http://127.0.0.1:${MOCK_PORT}/**`)
        await ctx.setOffline(false)
        await page.evaluate(() => window.dispatchEvent(new Event('online')))
        let sendt = 0
        for (let i = 0; i < 40 && sendt < 3; i++) { await page.waitForTimeout(1000); sendt = mock.table('exercise_logs').filter(r => r.exercise_id === BAENK).length }
        kraev(sendt === 3, `med net igen: bænkpres har præcis 3 rækker (${sendt})`)
      }
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
  // Del 2: bagudrettet, et tidligere pas i Program.
  {
    const mock = createMockSupabase(seed({ tidligerePas: true })); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    const page = await ctx.newPage()
    try {
      await logInd(page)
      await page.getByRole('button', { name: 'Program', exact: true }).first().waitFor({ state: 'visible', timeout: 25000 })
      await page.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
      const doed = page.locator('[data-exercise-heading]').filter({ hasText: /Dødløft/ }).first()
      for (let i = 0; i < 3 && !(await doed.isVisible().catch(() => false)); i++) {
        const lukket = page.locator('button[aria-expanded="false"][aria-label*="Dødløft"], button[aria-expanded="false"][aria-label*="Dag 0"]').first()
        if (await lukket.count()) await lukket.evaluate(el => el.click())
        else await page.getByText('Dag 0 · Dødløft').first().evaluate(el => el.click()).catch(() => {})
        await page.waitForTimeout(800)
      }
      await doed.waitFor({ state: 'visible', timeout: 15000 })
      const knap = page.locator(`[data-alle-saet-klaret="${DOED}"]`)
      const har = await knap.isVisible().catch(() => false)
      kraev(har, 'tidligere pas i Program: "Alle sæt klaret" står ved Dødløft')
      if (har) {
        await knap.evaluate(el => el.scrollIntoView({ block: 'center' }))
        await knap.tap()
        const besked = page.locator(`[data-alle-saet-besked="${DOED}"]`)
        await besked.waitFor({ state: 'visible', timeout: 5000 })
        const t = (await besked.textContent()) || ''
        kraev(/3 sæt/.test(t) && /100 kg × 5/.test(t) && /RPE 7/.test(t), `Program viser hvad der logges: "${t}"`)
        kraev(await page.locator(`[data-alle-saet-fortryd="${DOED}"]`).isVisible(), 'Program: Fortryd står synligt')
        await page.screenshot({ path: join(OUT_DIR, `4234-${mode}-program-tidligere-pas.png`), fullPage: false })
        let n = 0
        for (let i = 0; i < 30 && n < 3; i++) { await page.waitForTimeout(1000); n = mock.table('exercise_logs').filter(r => r.exercise_id === DOED).length }
        const rows = mock.table('exercise_logs').filter(r => r.exercise_id === DOED)
        kraev(n === 3 && rows.every(r => Number(r.weight) === 100 && Number(r.reps_completed) === 5), `Program: dødløft har 3 rækker med 100 kg × 5 (${n})`)
      }
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
console.log('MAAL-JSON', JSON.stringify(maal))
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: godkend øverst og hele øvelsen af på én gang 4234 (${mode})`)
