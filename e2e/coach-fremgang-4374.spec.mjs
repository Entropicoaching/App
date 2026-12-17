// ORDRE 4374 (Marc 12. dec.: coach- og feedbacksiden udvikles; 4366 gav atleten "Fremgang"): coachen ser det samme på atletkortet.
// Ved 390 x 844: én knap "Fremgang" under rækken "Åbn programmet"; ét tryk viser pr. hovedløft seneste top set og e1RM
// og ændringen mod ugen før. Samme beregning som 4366 (hovedloeftUger). Kun opdigtede data. Fast tid onsdag 2026-12-16 kl. 9.
// Kørsel: E2E_VITE_PORT=5374 E2E_MOCK_PORT=8374 VITE_SUPABASE_URL=http://127.0.0.1:8374 node e2e/coach-fremgang-4374.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5374'
process.env.E2E_MOCK_PORT ||= '8374'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { buildSeed, COACH_USER, ATHLETE_ID } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const FAST = Date.parse('2026-12-16T08:00:00Z')

// Uge 49 (tirsdag 1. dec.) og uge 50 (tirsdag 8. dec.); dødløft kun uge 50. Backoff-sættet tæller ikke som top set.
function seed() {
  const data = buildSeed({ now: new Date(FAST) })
  data.tables.messages = []
  data.tables.video_analyses = []
  let n = 0
  const logs = []
  const loeft = (navn, dag, kg, reps, rpe) => {
    const id = `e4374000-1111-4000-8000-${String(++n).padStart(12, '0')}`
    data.tables.exercises.push({ id, session_id: `e4374000-2222-4000-8000-${String(n).padStart(12, '0')}`, name: navn, sets: 2, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    const row = (set, weight, r, rpeActual) => ({ id: `e4374000-3333-4000-8000-${String(n * 10 + set).padStart(12, '0')}`, exercise_id: id, athlete_id: ATHLETE_ID, set_number: set,
      weight, reps_completed: r, note: null, rpe_actual: rpeActual, rpe_planned: 8, skipped: false, logged_at: `${dag}T17:00:00.000Z` })
    logs.push(row(1, kg, reps, rpe), row(2, Math.round(kg * 0.85 / 2.5) * 2.5, reps + 2, 7))
  }
  loeft('Squat', '2026-12-01', 145, 3, 8)
  loeft('Bænkpres', '2026-12-01', 97.5, 3, 8)
  loeft('Squat', '2026-12-08', 150, 3, 8)
  loeft('Bænkpres', '2026-12-08', 100, 3, 8.5)
  loeft('Dødløft', '2026-12-08', 180, 2, 8)
  data.tables.exercise_logs = logs
  return data
}
const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }
const flad = s => String(s || '').replace(/\s+/g, ' ').trim()
const skaer = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL)
    if (await page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
      await page.locator('#athlete-auth-email').fill(COACH_USER.email)
      await page.locator('#athlete-auth-password').fill(COACH_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
    }
    await page.locator('[data-coach-idag]').waitFor({ state: 'visible', timeout: 30000 })
    await page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).waitFor({ timeout: 20000 })
    await page.waitForTimeout(1500)
    const raekke = page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`)
    const knap = page.locator(`section[aria-label="Dine atleter"] [data-coach-fremgang-knap="${ATHLETE_ID}"]`)
    await raekke.scrollIntoViewIfNeeded()
    const r = await raekke.boundingBox(), k = await knap.first().boundingBox().catch(() => null)
    tjek('1 knappen "Fremgang" findes på atletkortet og er mindst 44 px høj', !!k && k.height >= 44 && flad(await knap.first().innerText()) === 'Fremgang', k ? `højde ${Math.round(k.height)}` : 'mangler')
    tjek('2 knappen står under rækken "Åbn programmet" uden at dække den', !!(r && k) && k.y >= r.y + r.height - 1 && !skaer(r, k), `række ${JSON.stringify(r)}, knap ${JSON.stringify(k)}`)
    tjek('3 før tryk vises ingen tal', !(await page.locator(`[data-coach-fremgang-panel="${ATHLETE_ID}"]`).count()))
    if (k) {
      await knap.first().click()
      const panel = page.locator(`[data-coach-fremgang-panel="${ATHLETE_ID}"]`)
      await panel.locator('[data-coach-fremgang-loeft]').first().waitFor({ timeout: 15000 }).catch(() => {})
      const tekst = flad(await panel.innerText().catch(() => ''))
      const loeft = async key => flad(await panel.locator(`[data-coach-fremgang-loeft="${key}"]`).innerText().catch(() => ''))
      const sq = await loeft('squat'), bp = await loeft('baenk'), dl = await loeft('doedloeft')
      tjek('4 squat: seneste top set og e1RM', /Uge 50/.test(sq) && /150 kg × 3 @ RPE 8 · e1RM 165 kg/.test(sq), sq)
      tjek('5 squat: ændring mod uge 49 (+5 kg, e1RM +5 kg)', /uge 49/i.test(sq) && /\+5 kg/.test(sq) && /e1RM \+5 kg/.test(sq), sq)
      tjek('6 bænkpres: 100 kg × 3 @ RPE 8,5 og +2,5 kg, e1RM +3 kg', /100 kg × 3 @ RPE 8,5 · e1RM 110 kg/.test(bp) && /\+2,5 kg/.test(bp) && /e1RM \+3 kg/.test(bp), bp)
      tjek('7 dødløft uden ugen før siger det i stedet for et tal', /180 kg × 2/.test(dl) && /ingen uge før/i.test(dl), dl)
      tjek('8 knappen viser at panelet er åbent', (await knap.first().getAttribute('aria-expanded')) === 'true', tekst.slice(0, 80))
      tjek('9 ingen vandret rulning ved 390 px med panelet åbent', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      if (BILLEDER) { await knap.first().scrollIntoViewIfNeeded(); await page.screenshot({ path: `${BILLEDER}/efter-coach-fremgang-390.png` }) }
      await knap.first().click()
      await page.waitForTimeout(300)
      tjek('10 et tryk mere lukker panelet', !(await panel.count()))
    } else for (const n of [4, 5, 6, 7, 8, 9, 10]) tjek(`${n} (ingen knap)`, false)
    const ramt = r ? await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-u11-atlet]')?.getAttribute('data-u11-atlet') || 'andet',
      { x: r.x + r.width / 2, y: r.y + r.height / 2 }) : null
    tjek('11 midt på rækken rammer stadig "Åbn programmet"', ramt === ATHLETE_ID, String(ramt))
    tjek('12 ingen sidefejl', fejl.length === 0, fejl.join('; '))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exit(fejlede.length ? 1 : 0)
}
main().catch(err => { console.error(err); process.exit(1) })
