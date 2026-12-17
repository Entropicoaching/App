// 4379 (overdragelsen 14. til 15. dec., prioritet 1: "Kost testugen: vejning, kcal, Ugen, indkøb skal virke hver dag"; Marc 19. nov.:
// "prøv den rigtige vej ende til ende"): hele kostugen 21. til 27. dec. gås igennem dag for dag ved 390 x 844 med dansk tid mod mocken.
// Syntetisk "Atlet N" med program og kostpakke, mål 990 kcal (under gramloftet).
//   Torsdag 17. dec.: coachen laver uge 21. til 27. dec. (Start fra sidste uge) og sender den.
//   Mandag til søndag kl. 07:00, 13:00 og 21:00:
//     07:00 atleten vejer sig; 13:00 atleten markerer ét måltid Spist (kcal stiger med måltidets kcal);
//     21:00 vejning og kcal står efter genindlæsning, og coachen ser samme vægt og samme kcal i Kost & mål.
//     Hver gang: Ugen fremhæver dagen, og Indkøb viser uge 21. til 27. dec. fra i dag til søndag.
// Brud tælles pr. dag.
// Kør: E2E_VITE_PORT=5379 E2E_MOCK_PORT=8379 VITE_SUPABASE_URL=http://127.0.0.1:8379 node e2e/kost-hver-dag-4379.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5379'
process.env.E2E_MOCK_PORT ||= '8379'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { join } = await import('node:path')
const { mkdirSync, writeFileSync } = await import('node:fs')
const { ATHLETE_ID, ATHLETE_USER, COACH_USER } = await import('./fixtures.mjs')
const { seed: kostSeed, plus } = await import('./kost-testuge-4229.seed.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.argv[2] || join(OUT_DIR, '4379')
mkdirSync(DIR, { recursive: true })

const log = []
const brud = new Map()
let fejl = 0, dagNu = 'torsdag'
const noter = t => { log.push(t); console.log(t) }
const kraev = (ok, tekst) => { noter((ok ? 'OK   ' : 'FEJL ') + tekst); if (!ok) { fejl++; brud.set(dagNu, (brud.get(dagNu) || 0) + 1) } }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()
const tal = t => Number(String(t).replace(/\./g, '').replace(',', '.'))
const kcalAf = t => { const m = /(\d[\d.]*) af ([\d.]+) kcal/.exec(t ?? ''); return m ? { spist: tal(m[1]), maal: tal(m[2]) } : null }
const NAVN = 'Atlet N', KCAL = 990, MANDAG = '2026-12-21'
const DAGNAVN = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const MAALTIDER = ['Morgenmad', 'Frokost', 'Mellemmåltid']
const kg = d => (78.4 - d * 0.1).toFixed(1), kgDansk = d => Number(kg(d)).toLocaleString('da-DK', { maximumFractionDigits: 1 })
// Dansk vintertid er UTC+1: 07:00 = 06:00Z.
const tid = (d, kl) => new Date(`${plus(MANDAG, d)}T${String(kl - 1).padStart(2, '0')}:00:00Z`)
const TORSDAG = new Date('2026-12-17T09:00:00Z')
const id = n => `e4379000-0000-4000-8000-${String(n).padStart(12, '0')}`

function seed() {
  const s = kostSeed('2026-12-14', new Date('2026-12-13T18:00:00Z')), t = s.tables
  for (const a of t.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { name: NAVN, kcal_target: KCAL, protein_target: 72 })
  t.athletes = t.athletes.filter(a => a.id === ATHLETE_ID)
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

async function side(browser, mock, now, user, colorScheme = 'dark') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme, timezoneId: 'Europe/Copenhagen', locale: 'da-DK' })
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
async function flyt(page, mock, now) {
  mock.setClock(now.toISOString())
  await page.clock.setSystemTime(now)
  await page.reload({ timeout: 90000 })
}

async function atletKost(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(1200)
  return kost
}
async function indkoebDage(page) {
  const lagKnap = page.locator('button[aria-controls^="kost-detaljer-"]')
  if (await lagKnap.count() && await lagKnap.getAttribute('aria-expanded') !== 'true') await lagKnap.click()
  if (await page.locator('[data-indkoeb-knap] button').count()) await page.locator('[data-indkoeb-knap] button').first().click()
  const indkoeb = page.locator('section[aria-label="Indkøb fra kostplanen"]').first()
  const fuld = await indkoeb.locator('[data-shopping-complete="true"]').waitFor({ timeout: 15000 }).then(() => true, () => false)
  await page.waitForTimeout(400)
  const dage = fuld ? await indkoeb.locator('input[aria-label^="Indkøb "]').evaluateAll(ns => ns.map(n => n.getAttribute('aria-label').replace('Indkøb ', '') + (n.checked ? ' valgt' : ''))) : []
  return { dage, tekst: flad(await indkoeb.innerText().catch(() => '')).slice(0, 300) }
}
// Ugen og Indkøb: samme krav kl. 07, 13 og 21.
async function ugenOgIndkoeb(page, d, kl) {
  const navn = DAGNAVN[d], dato = Number(plus(MANDAG, d).slice(8))
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 15000 })
  const iDag = page.locator('section[data-uge-overblik] [data-uge-dag][aria-current="date"]')
  const n = await iDag.count()
  const dagAttr = n ? await iDag.first().getAttribute('data-uge-dag') : ''
  kraev(n === 1 && dagAttr === plus(MANDAG, d), `${navn} ${kl}: Ugen fremhæver ${navn} ${dato}. (${n} fremhævet, ${dagAttr} ${flad(n ? await iDag.first().innerText() : '')})`)
  const ind = await indkoebDage(page)
  // Indkøb viser ugens resterende dage fra i dag til søndag 27. dec., ingen dage fra en anden uge.
  const forventet = DAGNAVN.slice(d).map((x, k) => `${x} ${Number(plus(MANDAG, d + k).slice(8))}. dec.`)
  const vist = ind.dage.map(x => x.replace(/ valgt$/, ''))
  kraev(JSON.stringify(vist) === JSON.stringify(forventet), `${navn} ${kl}: Indkøb viser uge 21. til 27. dec. fra i dag (${ind.dage.join(', ') || ind.tekst})`)
}

// Måltidets kcal i den sendte plan for dagen (som 4370).
function maaltidKcal(mock, dag, i) {
  const plan = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ATHLETE_ID && p.valid_from === dag && p.status === 'godkendt').at(-1)
  const version = mock.table('kostplan_v1_versions').filter(v => v.plan_id === plan?.id).at(-1)
  const m = version?.meals?.[i]
  return { navn: m?.name, kcal: Math.round((m?.portions ?? []).reduce((s, p) => s + p.grams * p.food.nutrientsPer100g.energyKcal / 100, 0)) }
}

const mock = createMockSupabase(seed())
await mock.listen(MOCK_PORT)
const vite = await startVite()
const browser = await launchBrowser()
try {
  // Torsdag 17. dec.: coachen sender uge 21. til 27. dec. ad samme vej som 4370.
  {
    const { ctx, page, sidefejl } = await side(browser, mock, TORSDAG, COACH_USER, 'light')
    try {
      await page.locator('[data-coach-idag]').waitFor({ timeout: 60000 })
      await page.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).first().click()
      await page.getByRole('button', { name: /Kost & mål/ }).first().click()
      await page.locator('section[data-claude-week]').first().waitFor({ timeout: 30000 })
      await page.getByRole('button', { name: 'Start fra sidste uge' }).click({ timeout: 30000 })
      await page.locator(`section[data-claude-week] li[data-day="${MANDAG}"]`).waitFor({ timeout: 20000 })
      await page.getByRole('button', { name: 'Send uge til atleten' }).click()
      await page.locator('section[data-claude-week="sendt"]').waitFor({ timeout: 20000 })
      const sendt = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === ATHLETE_ID && p.valid_from >= MANDAG && p.status === 'godkendt')
      kraev(new Set(sendt.map(p => p.valid_from)).size === 7, `torsdag 17. dec.: coachen sendte 7 godkendte dage fra 21. dec. (${sendt.length})`)
      kraev(sidefejl.length === 0, 'torsdag: ingen sidefejl ' + sidefejl.join(' | '))
    } finally { await ctx.close() }
  }

  const atlet = await side(browser, mock, tid(0, 7), ATHLETE_USER)
  const coach = await side(browser, mock, tid(0, 21), COACH_USER, 'light')
  mock.setClock(tid(0, 7).toISOString())
  try {
    for (let d = 0; d < 7; d++) {
      const dag = plus(MANDAG, d), navn = DAGNAVN[d]
      dagNu = navn
      brud.set(navn, 0)
      noter(`\n== ${navn} ${dag} ==`)
      const page = atlet.page

      // 07:00: vejning.
      if (d > 0) await flyt(page, mock, tid(d, 7))
      let kost = await atletKost(page)
      const kcal07 = kcalAf(await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => ''))
      kraev(kcal07?.spist === 0 && kcal07?.maal === KCAL, `${navn} 07: Kost i dag starter på 0 af ${KCAL} kcal (${JSON.stringify(kcal07)})`)
      const lag = page.getByRole('button', { name: 'Log mad eller vægt i dag' })
      if (await lag.count()) await lag.click()
      await page.getByLabel('Vægt i kg').fill(kg(d))
      await kost.getByRole('button', { name: 'Gem vægt' }).click()
      await kost.getByText(/Vægt gemt/).first().waitFor({ timeout: 10000 }).catch(() => {})
      if (await page.getByRole('button', { name: 'Luk log for i dag' }).count()) await page.getByRole('button', { name: 'Luk log for i dag' }).click()
      const top07 = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
      kraev(top07 === `${kgDansk(d)} kg i dag`, `${navn} 07: atleten ser "${kgDansk(d)} kg i dag" (${top07})`)
      const vejninger = mock.table('weight_logs').filter(r => r.athlete_id === ATHLETE_ID && String(r.logged_at).startsWith(dag))
      kraev(vejninger.length === 1 && Number(vejninger[0].weight) === Number(kg(d)), `${navn} 07: én vejning ${kg(d)} kg gemt for ${dag} (${vejninger.map(r => r.weight).join(', ')})`)
      await ugenOgIndkoeb(page, d, '07')

      // 13:00: ét måltid Spist.
      await flyt(page, mock, tid(d, 13))
      kost = await atletKost(page)
      const i = d % 3, maaltid = MAALTIDER[i], plan = maaltidKcal(mock, dag, i)
      const foer = kcalAf(await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => ''))
      const ugen = page.locator('section[data-uge-overblik]')
      await ugen.waitFor({ timeout: 15000 })
      await ugen.locator('[data-maaltid-kort]').nth(i).click()
      await ugen.locator('[data-maaltid-dybde]').waitFor()
      await ugen.getByRole('button', { name: `${maaltid}: Spist som planlagt` }).click()
      await ugen.locator('[data-maaltid-dybde]').getByRole('status').filter({ hasText: 'Spist' }).waitFor({ timeout: 10000 }).catch(() => {})
      await ugen.locator('[data-tilbage]').click()
      await page.waitForTimeout(600)
      const efter = kcalAf(await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => ''))
      noter(`${navn} 13: ${maaltid} i planen ${plan.navn} ${plan.kcal} kcal; før ${JSON.stringify(foer)} efter ${JSON.stringify(efter)}`)
      kraev(plan.navn === maaltid && efter && foer && efter.spist - foer.spist === plan.kcal, `${navn} 13: kcal stiger med ${maaltid}s ${plan.kcal} kcal (${foer?.spist} til ${efter?.spist})`)
      const logs = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === dag)
      kraev(logs.length === 1, `${navn} 13: ét måltid i meal_logs for ${dag} (${logs.length})`)
      await ugenOgIndkoeb(page, d, '13')

      // 21:00: står efter genindlæsning.
      await flyt(page, mock, tid(d, 21))
      kost = await atletKost(page)
      const top21 = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
      const kcal21 = kcalAf(await kost.locator('[data-kost-i-dag-tal]').innerText().catch(() => ''))
      kraev(top21 === `${kgDansk(d)} kg i dag`, `${navn} 21: vejningen står efter genindlæsning (${top21})`)
      kraev(kcal21?.spist === efter?.spist && kcal21?.maal === KCAL, `${navn} 21: ${efter?.spist} af ${KCAL} kcal står efter genindlæsning (${JSON.stringify(kcal21)})`)
      await ugenOgIndkoeb(page, d, '21')
      if (d === 2) {
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(DIR, '1-atlet-onsdag-kost-390.png') })
      }

      // 21:00: coachen ser samme vægt og samme kcal i Kost & mål.
      const c = coach.page
      await flyt(c, mock, tid(d, 21))
      await c.locator('[data-coach-idag]').waitFor({ timeout: 60000 })
      await c.getByRole('button', { name: `Åbn programmet for ${NAVN}` }).first().click()
      await c.getByRole('button', { name: /Kost & mål/ }).first().click()
      await c.locator('[data-kostlog-mod-plan]').first().waitFor({ timeout: 20000 })
      await c.waitForTimeout(800)
      const linje = c.locator(`[data-kostlog-dag="${dag}"]`).first()
      const sum = kcalAf(await linje.locator('[data-kostlog-spist]').innerText().catch(() => ''))
      noter(`${navn} 21 coach: ${flad(await linje.innerText().catch(() => 'ingen linje'))}`)
      kraev(sum?.spist === kcal21?.spist && sum?.maal === kcal21?.maal, `${navn} 21: coachen ser ${JSON.stringify(sum)} som atleten ${JSON.stringify(kcal21)}`)
      const kostMaal = await c.locator('[data-entropi2-kost-maal]').first().innerText().catch(() => '')
      const vejning = /Seneste vejning\s*([\d,]+) kg · (\d{4}-\d\d-\d\d)/.exec(kostMaal)
      kraev(vejning?.[1] === kgDansk(d) && vejning?.[2] === dag, `${navn} 21: coachen ser vejningen ${kgDansk(d)} kg · ${dag} (${flad(vejning?.[0]) || 'ingen'})`)
      if (d === 6) {
        await c.locator(`[data-kostlog-dag="${dag}"]`).first().scrollIntoViewIfNeeded().catch(() => {})
        await c.waitForTimeout(300)
        await c.screenshot({ path: join(DIR, '2-coach-soendag-kost-390.png') })
      }
      kraev(atlet.sidefejl.length === 0 && coach.sidefejl.length === 0, `${navn}: ingen sidefejl ${[...atlet.sidefejl, ...coach.sidefejl].join(' | ')}`)
      atlet.sidefejl.length = 0; coach.sidefejl.length = 0
    }
  } finally { await atlet.ctx.close(); await coach.ctx.close() }
} catch (error) {
  noter('STOP: ' + String(error?.message ?? error).split('\n').slice(0, 3).join(' ')); fejl++
  brud.set(dagNu, (brud.get(dagNu) || 0) + 1)
} finally {
  noter('\nBrud pr. dag: ' + [...brud].map(([k, v]) => `${k} ${v}`).join(', '))
  writeFileSync(join(DIR, 'kost-hver-dag-4379.txt'), log.join('\n') + '\n')
  await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop?.()
}
if (fejl) { console.error(`kost-hver-dag-4379: FAIL (${fejl})`); process.exit(1) }
console.log('kost-hver-dag-4379: PASS')
