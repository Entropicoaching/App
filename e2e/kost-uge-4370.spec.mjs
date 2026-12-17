// 4370 (overdragelsen 14. til 15. dec., prioritet 1; Marc 19. nov.: "prøv den rigtige vej ende til ende"): næste kostuge laves
// helt i appen ved 390 x 844 med dansk tid mod mocken. Syntetisk "Atlet N" med program og kostpakke, mål 990 kcal (under gramloftet).
//   Torsdag 17. dec. 10:00: coachen ser "Mangler ny kostuge" for N, laver uge 21. til 27. dec. (Start fra sidste uge) og sender den.
//   Søndag 20. dec. 20:00: N ser stadig søndagens dag i Kost i dag, og Indkøb viser næste uges dage.
//   Mandag 21. dec. 07:00: N ser mandagens første måltid og samme kcal-mål som coachen; coachen har ikke længere linjen.
// Kør: E2E_VITE_PORT=5370 E2E_MOCK_PORT=8370 VITE_SUPABASE_URL=http://127.0.0.1:8370 node e2e/kost-uge-4370.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5370'
process.env.E2E_MOCK_PORT ||= '8370'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync, writeFileSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER, COACH_USER } = await import('./fixtures.mjs')
const { seed: kostSeed } = await import('./kost-testuge-4229.seed.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || join(OUT_DIR, '4370')
mkdirSync(DIR, { recursive: true })

const log = []
let fejl = 0
const noter = t => { log.push(t); console.log(t) }
const kraev = (ok, tekst) => { noter((ok ? 'OK   ' : 'FEJL ') + tekst); if (!ok) fejl++ }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const kcalAf = t => { const m = /(\d[\d.]*) af ([\d.]+) kcal/.exec(t ?? ''); return m ? { spist: Number(m[1].replace(/\./g, '')), maal: Number(m[2].replace(/\./g, '')) } : null }
const NAVN = 'Atlet N', KCAL = 990
// Dansk vintertid er UTC+1.
const TORSDAG = new Date('2026-12-17T09:00:00Z'), SOENDAG = new Date('2026-12-20T19:00:00Z'), MANDAG = new Date('2026-12-21T06:00:00Z')
const id = n => `e4370000-0000-4000-8000-${String(n).padStart(12, '0')}`

function seed() {
  const s = kostSeed('2026-12-14', new Date('2026-12-13T18:00:00Z')), t = s.tables
  for (const a of t.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { name: NAVN, kcal_target: KCAL, protein_target: 72 })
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
  return s
}

async function side(browser, mock, now, user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: 'dark', timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const page = await ctx.newPage(); page.setDefaultTimeout(20000)
  const sidefejl = []
  page.on('pageerror', e => sidefejl.push(e.message))
  await page.clock.install({ time: now })
  mock.setClock(now.toISOString())
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}

// Coachens forside: Ugen · Mangler ny uge (som 4357).
async function manglerNyUge(page) {
  const fold = page.locator('details[data-coach-fold="ugen"]').first()
  await fold.waitFor({ state: 'attached', timeout: 60000 })
  await page.waitForTimeout(2500)
  if (!(await fold.evaluate(d => d.open))) await fold.locator('summary').first().click()
  const sektion = fold.locator('section[data-coach-uge="ny-uge"]')
  const raekker = await sektion.locator('[data-coach-action]').evaluateAll(l => l.map(b => [b.getAttribute('data-coach-action'), b.textContent.replace(/\s+/g, ' ').trim()]))
  const idag = flad(await page.locator('[data-coach-idag]').first().innerText().catch(() => ''))
  return { sektion, raekker, idag }
}
const kostLinje = raekker => raekker.find(([k]) => k === `kostuge-${ATHLETE_ID}` || k === `kost-${ATHLETE_ID}`)?.[1] || ''

async function atletKost(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)
  return kost
}
async function indkoebDage(page) {
  const lagKnap = page.locator('button[aria-controls^="kost-detaljer-"]')
  if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') !== 'true') await lagKnap.click()
  if (await page.locator('[data-indkoeb-knap] button').count()) await page.locator('[data-indkoeb-knap] button').first().click()
  const indkoeb = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
  const fuld = await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 15000 }).then(() => true, () => false)
  await page.waitForTimeout(500)
  const dage = fuld ? await indkoeb.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => n.getAttribute('aria-label').replace('Indkøb ', '') + (n.checked ? ' valgt' : ''))) : []
  return { dage, tekst: flad(await indkoeb.innerText().catch(() => '')).slice(0, 300) }
}

const mock = createMockSupabase(seed())
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
const ud = {}
try {
  // 1. Torsdag: coachen ser linjen, laver og sender uge 21. til 27. dec.
  {
    const { ctx, page, sidefejl } = await side(browser, mock, TORSDAG, COACH_USER)
    try {
      const { sektion, raekker, idag } = await manglerNyUge(page)
      noter('torsdag Mangler ny uge: ' + JSON.stringify(raekker) + ' | i dag: ' + idag.slice(0, 200))
      const linje = kostLinje(raekker)
      kraev(/Atlet N · Mangler ny kostuge/.test(linje), 'torsdag: coachen ser "Mangler ny kostuge" for Atlet N')
      kraev(!raekker.some(([k]) => k === `program-${ATHLETE_ID}`), 'torsdag: træningsugen mangler ikke')
      if (linje) {
        await sektion.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 120))
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(DIR, '1-coach-torsdag-mangler-ny-kostuge-390.png') })
        await sektion.locator(`[data-coach-action="kostuge-${ATHLETE_ID}"], [data-coach-action="kost-${ATHLETE_ID}"]`).first().click()
      } else {
        await page.screenshot({ path: join(DIR, '1-coach-torsdag-mangler-ny-kostuge-390.png') })
        await page.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).first().click()
        await page.getByRole('button', { name: /Kost & mål/ }).first().click()
      }
      const uge = page.locator('section[data-claude-week]').first()
      await uge.waitFor({ timeout: 30000 })
      await page.getByRole('button', { name: 'Start fra sidste uge' }).click({ timeout: 30000 })
      await page.locator('section[data-claude-week] li[data-day="2026-12-21"]').waitFor({ timeout: 20000 })
      const dage = await page.locator('section[data-claude-week] li[data-day]').evaluateAll(l => l.map(x => x.getAttribute('data-day')))
      kraev(dage[0] === '2026-12-21' && dage[6] === '2026-12-27', `torsdag: udkastet er 21. til 27. dec. (${dage.join(', ')})`)
      const maal = flad(await uge.getByText(/^Mål .* kcal/).first().innerText())
      ud.coachMaal = Number((/Mål ([\d.]+) kcal/.exec(maal)?.[1] || '').replace(/\./g, ''))
      noter('coach: ' + maal)
      await page.getByRole('button', { name: 'Send uge til atleten' }).click()
      await page.locator('section[data-claude-week="sendt"]').waitFor({ timeout: 20000 })
      const sendt = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ATHLETE_ID && p.valid_from >= '2026-12-21' && p.status === 'godkendt')
      kraev(new Set(sendt.map(p => p.valid_from)).size === 7, `torsdag: 7 godkendte dage fra 21. dec. (${sendt.length})`)
      ud.mandagMaaltid = flad(await page.locator('section[data-claude-week] li[data-day="2026-12-21"] details').evaluate(d => { d.open = true; return d.querySelector('ul li strong')?.textContent || '' }))
      noter('coachens første måltid mandag: ' + ud.mandagMaaltid)
      kraev(sidefejl.length === 0, 'torsdag: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }
  // 2. Søndag 20:00: atleten har stadig søndagen; Indkøb viser næste uge.
  {
    const { ctx, page, sidefejl } = await side(browser, mock, SOENDAG, ATHLETE_USER)
    try {
      const kost = await atletKost(page)
      const tal = await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => '')
      noter('søndag Kost i dag: ' + flad(tal))
      kraev(kcalAf(tal)?.maal === KCAL, `søndag: Kost i dag viser søndagens mål ${KCAL} kcal (${flad(tal)})`)
      const iDag = await page.locator('section[data-uge-overblik] [data-uge-dag][aria-current="date"]').innerText().catch(() => '')
      kraev(/\b20\b/.test(iDag), `søndag: Ugen markerer søndag 20. som i dag (${flad(iDag)})`)
      const ind = await indkoebDage(page)
      noter('søndag Indkøb: ' + (ind.dage.join(', ') || ind.tekst))
      kraev(ind.dage.some(d => /^mandag 21\. dec\./.test(d)) && ind.dage.some(d => /^søndag 27\. dec\./.test(d)), `søndag: Indkøb viser næste uge 21. til 27. dec. (${ind.dage.join(', ')})`)
      kraev(sidefejl.length === 0, 'søndag: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }
  // 3. Mandag 07:00: atleten ser mandagens første måltid og coachens mål; coachens linje er væk.
  {
    const { ctx, page, sidefejl } = await side(browser, mock, MANDAG, ATHLETE_USER)
    try {
      const kost = await atletKost(page)
      const tal = await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => '')
      const tekst = flad(await kost.innerText().catch(() => ''))
      noter('mandag Kost i dag: ' + flad(tal) + ' | ' + tekst.slice(0, 300))
      kraev(kcalAf(tal)?.maal === ud.coachMaal && kcalAf(tal)?.spist === 0, `mandag: kcal-målet er coachens ${ud.coachMaal} og 0 spist (${flad(tal)})`)
      // Mandagens første måltid i den sendte plan (coachens Morgenmad): Næste-knappen viser retten og måltidets kcal.
      const plan = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ATHLETE_ID && p.valid_from === '2026-12-21' && p.status === 'godkendt').at(-1)
      const version = mock.table('kostplan_v1_versions').filter(v => v.plan_id === plan?.id).at(-1)
      const m0 = version?.meals?.[0]
      const kcal0 = Math.round((m0?.portions ?? []).reduce((s, p) => s + p.grams * p.food.nutrientsPer100g.energyKcal / 100, 0))
      const naeste = /Næste: (.+?) › ([\d.]+) kcal/.exec(tekst)
      noter(`mandagens første måltid i planen: ${m0?.name} ${kcal0} kcal; atleten: ${naeste?.[0] || 'ingen Næste'}`)
      kraev(m0?.name === ud.mandagMaaltid && Number(naeste?.[2]?.replace(/\./g, '')) === kcal0,
        `mandag: Kost i dag viser mandagens første måltid (${ud.mandagMaaltid}, ${kcal0} kcal)`)
      kraev(!(await page.locator('section[data-ny-kostuge]').count()), 'mandag: ingen "Ny kostuge er på vej"')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mandag: ingen vandret rulning')
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(DIR, '2-atlet-mandag-kost-i-dag-390.png') })
      kraev(sidefejl.length === 0, 'mandag atlet: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }
  {
    const { ctx, page, sidefejl } = await side(browser, mock, MANDAG, COACH_USER)
    try {
      const { raekker } = await manglerNyUge(page)
      noter('mandag coach Mangler ny uge: ' + JSON.stringify(raekker))
      kraev(!kostLinje(raekker), 'mandag: "Mangler ny kostuge" er væk hos coachen')
      kraev(sidefejl.length === 0, 'mandag coach: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }
} catch (error) {
  noter('STOP: ' + String(error?.message ?? error).split('\n').slice(0, 3).join(' ')); fejl++
} finally {
  writeFileSync(join(DIR, 'kost-uge-4370.txt'), log.join('\n') + '\n')
  await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.()
}
if (fejl) { console.error(`kost-uge-4370: FAIL (${fejl})`); process.exit(1) }
console.log('kost-uge-4370: PASS')
