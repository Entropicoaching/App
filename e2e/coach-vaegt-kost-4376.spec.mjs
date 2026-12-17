// 4376 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"; "sørg for kost delen af appen bliver fuldt gennemarbejdet").
// Coachen ser på atletkortet (Flere tal) ved 390 px vægtens snit og ændring mod ugen før og kcal og protein i snit mod målet,
// med samme tal som Kost & mål (kostugen fra 4345 og ugegennemsnittet for vægt). Under 3 loggede dage: "for få dage" i stedet for tal.
// Mock med syntetisk "Atlet W" og 4229's sendte uge; vejninger og måltider lægges direkte i mocken; uret styres i prøven.
// Kør: E2E_VITE_PORT=5376 E2E_MOCK_PORT=8376 VITE_SUPABASE_URL=http://127.0.0.1:8376 node e2e/coach-vaegt-kost-4376.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5376'; process.env.E2E_MOCK_PORT ||= '8376'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { mkdirSync, writeFileSync } = await import('node:fs')
const { join } = await import('node:path')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { ATHLETE_ID, COACH_USER } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const { seed, plus } = await import('./kost-testuge-4229.seed.mjs')

const MANDAG = '2026-12-14', TIRSDAG = plus(MANDAG, 1), TORSDAG = plus(MANDAG, 3)
const SKAERM = process.argv[2] || join(OUT_DIR, '4376')
mkdirSync(SKAERM, { recursive: true })

const s = seed(MANDAG, new Date(plus(MANDAG, -1) + 'T18:00:00Z'))
for (const a of s.tables.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { kcal_target: 990, protein_target: 72 })
// Opdigtede vejninger: ugen før (4.-10. dec.) 82,4 kg hver dag; denne uge 82,3, 82,2 og 82,1 (snit 82,2, 0,2 kg lavere).
const VEJNINGER = [...Array.from({ length: 7 }, (_, i) => [plus(MANDAG, -10 + i), 82.4]), [MANDAG, 82.3], [TIRSDAG, 82.2], [plus(MANDAG, 2), 82.1]]
s.tables.weight_logs = VEJNINGER.map(([dag, kg], i) => ({ id: `vejning-4376-${i}`, athlete_id: ATHLETE_ID, weight: kg, logged_at: dag,
  created_at: `${dag}T07:00:00.000Z` }))
// Tre loggede dage med planens måltidsnavne: 990 + 600 + 840 = 2.430 kcal (snit 810), 72 + 42 + 60 = 174 g protein (snit 58).
const DAGE = [[MANDAG, [['Morgenmad', 330, 24], ['Frokost', 330, 24], ['Mellemmåltid', 330, 24]]],
  [TIRSDAG, [['Morgenmad', 600, 42]]], [plus(MANDAG, 2), [['Morgenmad', 420, 30], ['Frokost', 420, 30]]]]
s.tables.meal_logs = DAGE.flatMap(([dag, maaltider], d) => maaltider.map(([meal, kcal, protein], i) => ({
  id: `43760000-0000-4000-8000-0000000000${d}${i}`, athlete_id: ATHLETE_ID, date: dag, meal, kcal, protein, carb: 80, fat: 20,
  created_at: `${dag}T12:0${i}:00.000Z` })))

const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('OK: ' + tekst) }
const tal = t => Number(String(t).replace(/\./g, '').replace(',', '.'))
const flad = t => String(t ?? '').replace(/\s+/g, ' ').trim()

async function coach(dag, billede) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }), c = await ctx.newPage()
  c.setDefaultTimeout(20000); c.on('pageerror', e => fejl.push('coach: ' + e.message))
  await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  await c.clock.install({ time: new Date(dag + 'T08:00:00Z') }); mock.setClock(dag + 'T08:00:00Z')
  await c.goto(APP_URL, { timeout: 90000 })
  await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click(); await c.locator('[data-coach-idag]').first().waitFor({ timeout: 30000 })
  await c.waitForTimeout(1000)
  await c.locator('summary[aria-label="Flere tal for Atlet W"]').first().click()
  const fold = c.locator('[data-u11-flere]').first()
  await fold.locator('[data-coach-athlete-workspace]').first().waitFor({ timeout: 20000 })
  await c.locator('[data-coach-kost-uge]').first().waitFor({ timeout: 15000 }).catch(() => {})
  await c.waitForTimeout(800)
  const tekst = flad(await fold.innerText())
  await fold.scrollIntoViewIfNeeded()
  if (billede) await c.screenshot({ path: join(SKAERM, billede) })
  return { ctx, c, tekst }
}

try {
  // 1. Torsdag: tre loggede dage og vejninger i begge uger.
  noter(`== coach torsdag ${TORSDAG}: atletkortet ==`)
  const { ctx, c, tekst } = await coach(TORSDAG, 'efter-atletkort-390.png')
  noter('FOLD: ' + tekst)
  const kost = /Kost: (\d) af 7 dage logget, snit ([\d.]+) kcal · ([\d.]+) g protein, mål ([\d.]+) kcal · ([\d.]+) g protein/.exec(tekst)
  tjek(kost !== null, `atletkortet viser kcal og protein i snit mod målet (${/Kost: [^·]*(· [^·]*)?/.exec(tekst)?.[0] ?? 'ingen kostlinje'})`)
  const vaegt = /Vægttrend: ([\d,]+) kg (lavere|højere) end ugen før, snit ([\d,]+) kg/.exec(tekst)
  tjek(vaegt !== null, `atletkortet viser vægtens ændring og snit (${/Vægttrend: [^.]*?kg[^K]*/.exec(tekst)?.[0] ?? 'ingen vægtlinje'})`)
  tjek(!/ugesnit|Vægttrend[: ]*[+−-]\d/.test(tekst), 'ingen fortegnstal og ikke ordet "ugesnit" (4273)')

  // 2. Samme tal som Kost & mål: kostugens spist pr. dag (4345) og ugegennemsnittet for vægt.
  await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click()
  await c.getByRole('button', { name: /Kost & mål/ }).first().click()
  await c.locator('[data-kostlog-mod-plan]').first().waitFor({ timeout: 20000 })
  const spist = []
  for (const [dag] of DAGE) {
    const sum = flad(await c.locator(`[data-kostlog-dag="${dag}"] [data-kostlog-spist]`).first().innerText().catch(() => ''))
    const k = /Spist ([\d.]+) af ([\d.]+) kcal · ([\d.]+) af ([\d.]+) g protein/.exec(sum)
    noter(`kostugen ${dag}: ${sum || 'intet'}`)
    spist.push(k ? { kcal: tal(k[1]), kcalMaal: tal(k[2]), protein: tal(k[3]), proteinMaal: tal(k[4]) } : null)
  }
  tjek(spist.every(Boolean), 'kostugen viser spist af mål for de tre dage')
  if (kost && spist.every(Boolean)) {
    const snit = key => Math.round(spist.reduce((n, d) => n + d[key], 0) / spist.length)
    tjek(Number(kost[1]) === 3, `atletkortet tæller 3 loggede dage (${kost[1]})`)
    tjek(tal(kost[2]) === snit('kcal'), `kcal-snit på kortet ${kost[2]} = kostugens snit ${snit('kcal')}`)
    tjek(tal(kost[3]) === snit('protein'), `protein-snit på kortet ${kost[3]} = kostugens snit ${snit('protein')}`)
    tjek(tal(kost[4]) === spist[0].kcalMaal && tal(kost[5]) === spist[0].proteinMaal,
      `målet på kortet ${kost[4]} kcal · ${kost[5]} g = kostugens mål ${spist[0].kcalMaal} kcal · ${spist[0].proteinMaal} g`)
  }
  const kostMaal = flad(await c.locator('[data-entropi2-kost-maal]').first().innerText().catch(() => ''))
  const uge = /Ugegennemsnit · seneste 7 dage ?([\d,]+) kg/.exec(kostMaal)
  noter(`Kost & mål vægt: ${uge?.[0] ?? 'intet'}`)
  tjek(vaegt !== null && uge !== null && vaegt[3] === uge[1], `vægtsnit på kortet ${vaegt?.[3]} kg = Kost & mål ${uge?.[1]} kg`)
  tjek(vaegt?.[1] === '0,2' && vaegt?.[2] === 'lavere', `ændringen er 0,2 kg lavere (${vaegt?.[1]} ${vaegt?.[2]})`)
  const bred = await c.evaluate(() => document.documentElement.scrollWidth)
  tjek(bred <= 390, `ingen vandret rulning (bredde ${bred})`)
  await ctx.close()

  // 3. Tirsdag: kun to loggede dage, så kortet siger "for få dage" og intet snit.
  noter(`\n== coach tirsdag ${TIRSDAG}: to loggede dage ==`)
  const to = await coach(TIRSDAG, 'efter-atletkort-faa-dage-390.png')
  noter('FOLD: ' + to.tekst)
  tjek(to.tekst.includes('Kost: 2 af 7 dage logget, for få dage'), 'under 3 loggede dage står "for få dage"')
  tjek(!/Kost: 2 af 7 dage logget, snit/.test(to.tekst), 'under 3 loggede dage intet kcal-snit')
  await to.ctx.close()
  tjek(!fejl.length, 'ingen browserfejl ' + fejl.join(' | ').slice(0, 300))
} catch (e) { ok = false; noter('STOP: ' + String(e?.message ?? e).split('\n').slice(0, 4).join(' ')) } finally {
  noter(`coach-vaegt-kost-4376: ${ok ? 'PASS' : 'FAIL'}`)
  writeFileSync(join(SKAERM, 'coach-vaegt-kost-4376.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
