// 4345 (Marc 28. nov.: gør Entropi Coaching bedre; Marc 15. dec. 21:10: hver oplysning ét sted). Coachen ser atletens kostuge
// med samme tal som atleten, ved 390 x 844 mod mocken med syntetisk "Atlet W" og en sendt uge (4229's seed, mål lig planen).
// Atleten logger tre dage med falsk dato: mandag fuld (tre måltider), tirsdag halv (kun Morgenmad), onsdag rettet (Morgenmad med
// rettede gram og Frokost). Hver dag vejer atleten sig og noterer Kost i dags "spist af mål". Torsdag noterer atleten Ugens tal for
// de tre dage. Coachen åbner så atletens Kost & mål og skal se samme spist af mål pr. dag (kcal og protein) og samme vægt.
// 4349: tirsdag har fri procent 10 (calculation_basis.fri_pct). Dagens kcal-mål er base + pulje (ordre 2137), altså hele
// dagens kcal, i Kost i dag, i Ugen og hos coachen; før viste Ugen kun basen.
// Kør: E2E_VITE_PORT=5345 E2E_MOCK_PORT=8345 VITE_SUPABASE_URL=http://127.0.0.1:8345 node e2e/coach-kost-tal-4345.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5345'; process.env.E2E_MOCK_PORT ||= '8345'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { mkdirSync, writeFileSync } = await import('node:fs')
const { join } = await import('node:path')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { ATHLETE_USER, ATHLETE_ID, COACH_USER } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const { seed, plus } = await import('./kost-testuge-4229.seed.mjs')

const MANDAG = '2026-12-14', TORSDAG = plus(MANDAG, 3)
const DAGE = [
  { navn: 'mandag', maaltider: ['Morgenmad', 'Frokost', 'Mellemmåltid'] },
  { navn: 'tirsdag', maaltider: ['Morgenmad'], friPct: 10 },
  { navn: 'onsdag', maaltider: ['Morgenmad', 'Frokost'], rettet: 'Morgenmad' },
]
const SKAERM = process.argv[2] || join(OUT_DIR, '4345')
mkdirSync(SKAERM, { recursive: true })

const s = seed(MANDAG, new Date(plus(MANDAG, -1) + 'T18:00:00Z'))
for (const a of s.tables.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { kcal_target: 990, protein_target: 72 })
for (const [d, { friPct }] of DAGE.entries()) if (friPct) {
  const plan = s.tables.kostplan_v1_plans.find(p => p.valid_from === plus(MANDAG, d))
  const v = s.tables.kostplan_v1_versions.find(x => x.plan_id === plan.id)
  v.calculation_basis = { ...v.calculation_basis, fri_pct: friPct }
}
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('OK: ' + tekst) }
const tal = t => Number(String(t).replace(/\./g, '').replace(',', '.'))
// "I dag 630 af 990 kcal · 41 af 72 g protein" og coachens "Spist 630 af 990 kcal · 41 af 72 g protein".
const spistAf = t => {
  const k = /(\d[\d.]*) af ([\d.]+) kcal/.exec(t ?? ''), p = /(\d[\d.]*) af ([\d.]+) g protein/.exec(t ?? '')
  return k && p ? { kcal: tal(k[1]), kcalMaal: tal(k[2]), protein: tal(p[1]), proteinMaal: tal(p[2]) } : null
}
const kg = d => (82.4 - d * 0.1).toFixed(1), kgDansk = d => Number(kg(d)).toLocaleString('da-DK', { maximumFractionDigits: 1 })
const atletensTal = new Map(), atletensUge = new Map(), coachTal = new Map()

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  const top = () => kost.locator('[data-kost-i-dag-tal]').innerText()
  const ugen = page.locator('section[data-uge-overblik]')
  const tilKost = async () => {
    await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
    await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
    await page.waitForTimeout(1000)
  }

  // 1. Atleten logger mandag, tirsdag og onsdag.
  for (let d = 0; d < 4; d++) {
    const dag = plus(MANDAG, d), tid = dag + 'T07:00:00Z'
    mock.setClock(tid)
    if (d === 0) {
      await page.clock.install({ time: new Date(tid) })
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
    } else {
      await page.clock.setSystemTime(new Date(tid))
      await page.reload({ timeout: 90000 })
    }
    await tilKost()
    if (d === 3) break
    const { navn, maaltider, rettet } = DAGE[d]
    noter(`\n== atlet ${navn} ${dag} ==`)

    const lag = page.getByRole('button', { name: 'Log mad eller vægt i dag' })
    if (await lag.count()) await lag.click()
    await page.getByLabel('Vægt i kg').fill(kg(d))
    await kost.getByRole('button', { name: 'Gem vægt' }).click()
    await kost.getByText(/Vægt gemt/).first().waitFor({ timeout: 10000 }).catch(() => {})
    if (await page.getByRole('button', { name: 'Luk log for i dag' }).count()) await page.getByRole('button', { name: 'Luk log for i dag' }).click()
    const vaegtTop = await kost.locator('[data-kost-vaegt-top]').innerText().catch(() => '')
    tjek(vaegtTop === `${kgDansk(d)} kg i dag`, `${navn}: atleten ser "${kgDansk(d)} kg i dag" i toppen (fik "${vaegtTop}")`)

    await ugen.waitFor({ timeout: 15000 })
    const alle = ['Morgenmad', 'Frokost', 'Mellemmåltid']
    for (const maaltid of maaltider) {
      await ugen.locator('[data-maaltid-kort]').nth(alle.indexOf(maaltid)).click()
      await ugen.locator('[data-maaltid-dybde]').waitFor()
      let knap = `${maaltid}: Spist som planlagt`
      if (maaltid === rettet) {
        // Ret gram: første fødevare sættes til det halve, så dagen afviger fra planen.
        await ugen.getByText(`Ret gram: ${maaltid}`).click()
        const felt = ugen.locator(`input[aria-label^="${maaltid}: "]`).first()
        const gram = Number(await felt.inputValue())
        await felt.fill(String(Math.round(gram / 2)))
        noter(`${navn}: ${maaltid} rettet fra ${gram} g til ${Math.round(gram / 2)} g (${await felt.getAttribute('aria-label')})`)
        knap = `${maaltid}: Spist med rettede gram`
      }
      await ugen.getByRole('button', { name: knap }).click()
      await ugen.locator('[data-maaltid-dybde]').getByRole('status').filter({ hasText: 'Spist' }).waitFor({ timeout: 10000 }).catch(() => {})
      await ugen.locator('[data-tilbage]').click()
      await page.waitForTimeout(600)
    }
    const tekst = await top(), t = spistAf(tekst)
    const logs = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === dag)
    noter(`Kost i dag: ${tekst.replace(/\n/g, ' ')}; meal_logs ${logs.length}`)
    tjek(logs.length === maaltider.length, `${navn}: ${maaltider.length} måltider i meal_logs (fandt ${logs.length})`)
    tjek(t !== null, `${navn}: atleten ser spist af mål i Kost i dag`)
    atletensTal.set(dag, t)
  }

  // 2. Torsdag: atleten ser de tre dage i Ugen og noterer tallene.
  noter(`\n== atlet torsdag ${TORSDAG}: Ugen ==`)
  for (let d = 0; d < 3; d++) {
    const dag = plus(MANDAG, d)
    await ugen.locator(`[data-uge-dag="${dag}"]`).click()
    await page.waitForTimeout(500)
    const sum = ugen.locator('[data-dag-sum]')
    const art = await sum.getAttribute('data-dag-sum')
    const kcal = await sum.locator('[data-sum="kcal"]').innerText(), protein = await sum.locator('[data-sum="protein"]').innerText()
    const m = t => /^([\d.]+)\s*\/\s*([\d.]+)/.exec(t.replace(/\n/g, ' ').replace(/\s*kcal|\s*g protein/g, '').trim())
    const k = m(kcal), p = m(protein)
    const u = k && p ? { kcal: tal(k[1]), kcalMaal: tal(k[2]), protein: tal(p[1]), proteinMaal: tal(p[2]) } : null
    noter(`Ugen ${DAGE[d].navn}: ${art}; ${kcal.replace(/\n/g, ' ')} | ${protein.replace(/\n/g, ' ')}`)
    tjek(art === 'spist' && u !== null, `${DAGE[d].navn}: Ugen viser dagen som Spist med tal`)
    tjek(JSON.stringify(u) === JSON.stringify(atletensTal.get(dag)),
      `${DAGE[d].navn}: Ugen torsdag (${JSON.stringify(u)}) = Kost i dag samme dag (${JSON.stringify(atletensTal.get(dag))})`)
    atletensUge.set(dag, u)
  }
  await ugen.locator('[data-uge-dag][aria-current="date"]').click()
  tjek(!fejl.length, 'atlet: ingen browserfejl ' + fejl.join(' | ').slice(0, 300))
  await ctx.close()

  // 3. Coachen åbner atletens Kost & mål torsdag morgen.
  noter(`\n== coach torsdag ${TORSDAG} ==`)
  const cctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' }), c = await cctx.newPage()
  c.setDefaultTimeout(20000); c.on('pageerror', e => fejl.push('coach: ' + e.message))
  await c.clock.install({ time: new Date(TORSDAG + 'T08:00:00Z') }); mock.setClock(TORSDAG + 'T08:00:00Z')
  await c.goto(APP_URL, { timeout: 90000 })
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.locator('[data-kostlog-mod-plan]').first().waitFor({ timeout: 20000 })
  for (let d = 0; d < 3; d++) {
    const dag = plus(MANDAG, d)
    const linje = c.locator(`[data-kostlog-dag="${dag}"]`).first()
    const tekst = await linje.innerText().catch(() => '')
    const sum = await linje.locator('[data-kostlog-spist]').innerText().catch(() => '')
    const t = spistAf(sum)
    noter(`coach ${DAGE[d].navn}: ${tekst.replace(/\n/g, ' | ')}`)
    tjek(JSON.stringify(t) === JSON.stringify(atletensUge.get(dag)),
      `${DAGE[d].navn}: coachen ser spist af mål ${JSON.stringify(t)} som atleten ${JSON.stringify(atletensUge.get(dag))}`)
    coachTal.set(dag, t)
  }
  // 4349: dagen med fri procent har hele dagens kcal som mål (samme plan som mandag), hos coach og i atletens Ugen.
  for (const [d, { navn, friPct }] of DAGE.entries()) if (friPct) {
    const hel = coachTal.get(MANDAG)?.kcalMaal, fri = coachTal.get(plus(MANDAG, d))?.kcalMaal
    tjek(Number.isFinite(hel) && fri === hel && atletensUge.get(plus(MANDAG, d))?.kcalMaal === hel,
      `${navn}: kcal-mål med ${friPct} % fri er ${fri} hos coach og ${atletensUge.get(plus(MANDAG, d))?.kcalMaal} i atletens Ugen (hel dag ${hel})`)
  }
  const kostMaal = await c.locator('[data-entropi2-kost-maal]').first().innerText().catch(() => '')
  const vejning = /Seneste vejning\s*([\d,]+) kg · (\d{4}-\d\d-\d\d)/.exec(kostMaal)
  noter(`coach vægt: ${vejning?.[0]?.replace(/\n/g, ' ') ?? 'ingen'}`)
  tjek(vejning?.[1] === kgDansk(2) && vejning?.[2] === plus(MANDAG, 2), `coachen ser samme vægt som atleten onsdag: ${kgDansk(2)} kg`)
  const bred = await c.evaluate(() => document.documentElement.scrollWidth)
  tjek(bred <= 390, `coach: ingen vandret rulning (bredde ${bred})`)
  await c.locator('[data-kostlog-mod-plan]').first().scrollIntoViewIfNeeded()
  await c.screenshot({ path: join(SKAERM, 'coach-kost-uge-390.png') })
  tjek(!fejl.length, 'ingen browserfejl ' + fejl.join(' | ').slice(0, 300))
  await cctx.close()
} catch (e) { ok = false; noter('STOP: ' + String(e?.message ?? e).split('\n').slice(0, 4).join(' ')) } finally {
  noter(`coach-kost-tal-4345: ${ok ? 'PASS' : 'FAIL'}`)
  writeFileSync(join(SKAERM, 'coach-kost-tal-4345.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
