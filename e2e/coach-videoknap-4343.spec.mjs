// ORDRE 4343 (Marc 12. dec.: coach- og feedbacksiden udvikles; 4339 fandt, at atletkortets videoknap dækker midten af rækken "Åbn programmet"):
// ved 390 x 844 skal et tryk midt på rækken åbne programmet, videoknappen skal stadig åbne videoen, og knappen skal have egen plads uden at ligge over rækkeknappen.
// Kun opdigtede data (Testatlet har to ubesvarede videoer). Fast tid onsdag 2026-12-16 kl. 9.
// Kørsel: E2E_VITE_PORT=5343 E2E_MOCK_PORT=8343 VITE_SUPABASE_URL=http://127.0.0.1:8343 node e2e/coach-videoknap-4343.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5343'
process.env.E2E_MOCK_PORT ||= '8343'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { buildSeed, COACH_USER, ATHLETE_ID } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const FAST = Date.parse('2026-12-16T08:00:00Z')
const video = (n, status, created_at) => ({ id: `43432222-2222-4222-8222-00000000000${n}`, athlete_id: ATHLETE_ID, lift: 'squat',
  variation: 'competition_squat', load_kg: 100 + n, reps_count: 3, status, source_mode: 'athlete_submission', analysis_state: null, created_at })
function seed() {
  const data = buildSeed({ now: new Date(FAST) })
  data.tables.messages = []
  data.tables.video_analyses = [video(1, 'draft', '2026-12-11T10:00:00.000Z'), video(2, 'draft', '2026-12-14T17:30:00.000Z')]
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
    const forside = async () => {
      await page.goto(APP_URL)
      if (await page.locator('#athlete-auth-email').waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
        await page.locator('#athlete-auth-email').fill(COACH_USER.email)
        await page.locator('#athlete-auth-password').fill(COACH_USER.password)
        await page.getByRole('button', { name: 'Log ind' }).click()
      }
      await page.locator('[data-coach-idag]').waitFor({ state: 'visible', timeout: 30000 })
      await page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).waitFor({ timeout: 20000 })
      await page.waitForTimeout(1500)
    }
    await forside()
    const raekkeKnap = page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`)
    const maerke = page.locator(`section[aria-label="Dine atleter"] [data-coach-dine-atleter-video="${ATHLETE_ID}"]`)
    await raekkeKnap.scrollIntoViewIfNeeded()
    const r = await raekkeKnap.boundingBox(), m = await maerke.first().boundingBox()
    tjek('1 videoknappen findes og er mindst 44 px høj', !!m && m.height >= 44, m ? `højde ${Math.round(m.height)}` : 'mangler')
    tjek('2 videoknappen ligger ikke ovenpå rækkeknappen (egen plads)', !!(r && m) && !skaer(r, m), `række ${JSON.stringify(r)}, knap ${JSON.stringify(m)}`)
    // Midt på hele atletkortet (række og videoknap) skal et tryk ramme rækkeknappen, og ingen del af rækken må dækkes af videoknappen.
    const ramt = r ? await page.evaluate(({ x, y }) => { const e = document.elementFromPoint(x, y); return e?.closest('[data-u11-atlet]')?.getAttribute('data-u11-atlet') || (e?.closest('[data-coach-dine-atleter-video]') ? 'videoknap' : 'andet') },
      { x: r.x + r.width / 2, y: r.y + r.height / 2 }) : null
    tjek('3 midt på rækken rammer rækkeknappen "Åbn programmet"', ramt === ATHLETE_ID, String(ramt))
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/efter-coach-atletkort-390.png` })
    if (r) {
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2)
      await page.waitForTimeout(2500)
      const efter = flad(await page.evaluate(() => document.body.innerText))
      const aaben = await page.getByRole('heading', { name: 'Kræver dig i dag' }).count() === 0
      tjek('4 tryk midt på rækken åbner programmet', aaben && /Testatlet/.test(efter) && !/102 kg/.test(efter), efter.slice(0, 120))
    } else tjek('4 tryk midt på rækken åbner programmet', false, 'ingen række')
    await forside()
    await maerke.first().click()
    await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(2500)
    const v = flad(await page.evaluate(() => document.body.innerText))
    tjek('5 videoknappen åbner stadig videoen (102 kg)', /102 kg/.test(v) && /Testatlet/.test(v), v.slice(0, 120))
    await forside()
    tjek('6 ingen vandret rulning ved 390 px', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    tjek('7 ingen sidefejl', fejl.length === 0, fejl.join('; '))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exit(fejlede.length ? 1 : 0)
}
main().catch(err => { console.error(err); process.exit(1) })
