// ORDRE 4303 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 15. dec.: "det skal være iniativt"):
// coachens atletkort viser seneste ubesvarede video som én linje (ordre 4317: over ⋯-folden i atletens række i Dine atleter, uden tryk)
// "Video venter på feedback" (ordre 4309: samme ord som Kræver dig) med dato, og ét tryk åbner den eksisterende svarvej. Uden ubesvarede videoer står intet.
// Kun opdigtede data i mocken: Testatlet har to ubesvarede videoer (11. og 14. dec.) og én besvaret (15. dec.).
// Atlet Rolig har kun en besvaret video. Mock, Chromium, 390 x 844, fast tid onsdag 2026-12-16 kl. 9. Hvert trin PASS/FAIL.
// Kørsel: E2E_VITE_PORT=5703 E2E_MOCK_PORT=8703 VITE_SUPABASE_URL=http://127.0.0.1:8703 node e2e/atletkort-video-4303.spec.mjs [billedmappe]
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const FAST = Date.parse('2026-12-16T08:00:00Z')
const ROLIG_ID = '43031111-1111-4111-8111-000000000002'
const video = (n, athlete_id, status, created_at) => ({ id: `43032222-2222-4222-8222-00000000000${n}`, athlete_id, lift: 'squat',
  variation: 'competition_squat', load_kg: 100 + n, reps_count: 3, status, source_mode: 'athlete_submission', analysis_state: null, created_at })

export function seed() {
  const data = buildSeed({ now: new Date(FAST) }), t = data.tables
  const userId = '43030000-0000-4000-8000-000000000002'
  t.profiles.push({ id: userId, role: 'athlete', email: 'rolig4303@e2e.test', last_seen: null })
  t.athletes.push({ id: ROLIG_ID, user_id: userId, name: 'Atlet Rolig', coach_id: COACH_USER.id, email: 'rolig4303@e2e.test', status: 'active',
    vacation_until: null, hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: '2026-09-01T08:00:00Z' })
  t.messages = []
  t.video_analyses = [
    video(1, ATHLETE_ID, 'draft', '2026-12-11T10:00:00.000Z'),
    video(2, ATHLETE_ID, 'draft', '2026-12-14T17:30:00.000Z'),
    video(3, ATHLETE_ID, 'coach_approved', '2026-12-15T09:00:00.000Z'),
    video(4, ROLIG_ID, 'coach_approved', '2026-12-15T09:00:00.000Z'),
  ]
  return data
}

const trin = []
const tjek = (navn, ok, detalje = '') => { trin.push({ navn, ok: !!ok, detalje }); console.log(`${ok ? 'PASS' : 'FAIL'} ${navn}${detalje ? ' | ' + detalje : ''}`) }
const flad = s => String(s || '').replace(/\s+/g, ' ').trim()

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag]').waitFor({ state: 'visible', timeout: 30000 })

    const forside = async () => {
      await page.goto(APP_URL); await page.locator('[data-coach-idag]').waitFor({ state: 'visible', timeout: 30000 })
      await page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).waitFor({ timeout: 20000 })
      await page.waitForTimeout(1500)
    }
    const aabnKort = async (navn, id) => {
      await page.locator(`[data-u11-flere="${id}"] > summary[aria-label="Flere tal for ${navn}"]`).click()
      await page.locator(`[data-u11-flere="${id}"] [data-coach-athlete-workspace="${id}"]`).waitFor({ timeout: 20000 })
      await page.waitForTimeout(1000)
    }
    const raekke = id => page.locator(`section[aria-label="Dine atleter"] li:has([data-u11-atlet="${id}"])`)

    // Ordre 4317: linjen står over ⋯-folden i atletens række, så coachen ser den uden at åbne noget.
    await page.waitForTimeout(1500)
    const linje = raekke(ATHLETE_ID).locator('[data-coach-atletkort-video]')
    const antal = await linje.count()
    const tekst = antal ? flad(await linje.first().innerText()) : ''
    const aabneFolde = await page.locator('section[aria-label="Dine atleter"] details[open]').count()
    const iFold = antal ? await linje.first().evaluate(el => Boolean(el.closest('details'))) : true
    tjek('1 Testatlet: én linje om ubesvaret video står synlig uden tryk på ⋯ (ikke inde i folden)',
      antal === 1 && aabneFolde === 0 && !iFold && await linje.first().isVisible(), `antal ${antal}, åbne folde ${aabneFolde}, i fold ${iFold}`)
    tjek('2 linjen siger "Video venter på feedback" med datoen for den seneste ubesvarede (14. dec.)',
      /^Video venter på feedback · 14\. dec$/.test(tekst), tekst)
    tjek('3 linjen kan trykkes (mindst 44 px høj, ingen vandret rulning)', antal === 1 &&
      (await linje.first().boundingBox()).height >= 44 && await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    const idag = page.locator('[data-coach-idag]')
    const idagTekst = flad(await idag.innerText())
    tjek('4 Kræver dig viser samme ord ("Video venter på feedback")', /Video venter på feedback/.test(idagTekst) && !/Video venter på svar/.test(idagTekst),
      idagTekst.slice(0, 200))
    if (antal) await linje.first().scrollIntoViewIfNeeded()
    if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/efter-atletkort-video-390.png` })
    await aabnKort('Testatlet', ATHLETE_ID)
    const efterFold = await raekke(ATHLETE_ID).getByText(/Video venter/).count()
    tjek('5 med ⋯ åbnet står videolinjen stadig kun én gang i atletens række', efterFold === 1, `antal ${efterFold}`)

    const rolig = raekke(ROLIG_ID).getByText(/Video venter/)
    tjek('6 Atlet Rolig (kun besvaret video): intet om video, heller ikke med ⋯ åbnet', await rolig.count() === 0 &&
      await (async () => { await aabnKort('Atlet Rolig', ROLIG_ID); return await rolig.count() === 0 })(), `antal ${await rolig.count()}`)

    if (antal) {
      await forside()
      await raekke(ATHLETE_ID).locator('[data-coach-atletkort-video]').first().click()
      await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(2500)
      const efter = flad(await page.evaluate(() => document.body.innerText))
      console.log('EFTER TRYK', efter.slice(0, 400))
      const forsideVæk = await page.getByRole('heading', { name: 'Kræver dig i dag' }).count() === 0
      tjek('7 ét tryk åbner svarvejen for den seneste ubesvarede video (102 kg)', forsideVæk && /102 kg/.test(efter) && /Testatlet/.test(efter), efter.slice(0, 160))
    } else tjek('7 ét tryk åbner svarvejen for den seneste ubesvarede video (102 kg)', false, 'ingen linje at trykke på')
    tjek('8 ingen sidefejl', fejl.length === 0, fejl.join('; '))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exit(fejlede.length ? 1 : 0)
}

main().catch(err => { console.error(err); process.exit(1) })
