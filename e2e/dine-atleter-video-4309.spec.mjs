// ORDRE 4309 (Marc 12. dec.: coach- og feedbacksiden udvikles; Marc 15. dec.: "forvent ikke altid brugeren sætter sig og læser alt"):
// atletens række i Dine atleter viser et lille mærke "Video venter" uden at coachen åbner ⋯, og ét tryk åbner samme svarvej
// som Kræver dig. Kræver dig og atletkortet bruger samme ord ("Video venter på feedback"). Uden ubesvaret video står intet.
// Kun opdigtede data i mocken (samme som 4303): Testatlet har to ubesvarede videoer (11. og 14. dec.) og én besvaret (15. dec.).
// Atlet Rolig har kun en besvaret video. Mock, Chromium, 390 x 844, fast tid onsdag 2026-12-16 kl. 9. Hvert trin PASS/FAIL.
// Kørsel: E2E_VITE_PORT=5709 E2E_MOCK_PORT=8709 VITE_SUPABASE_URL=http://127.0.0.1:8709 node e2e/dine-atleter-video-4309.spec.mjs [billedmappe]
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const FAST = Date.parse('2026-12-16T08:00:00Z')
const ROLIG_ID = '43031111-1111-4111-8111-000000000002'
const video = (n, athlete_id, status, created_at) => ({ id: `43032222-2222-4222-8222-00000000000${n}`, athlete_id, lift: 'squat',
  variation: 'competition_squat', load_kg: 100 + n, reps_count: 3, status, source_mode: 'athlete_submission', analysis_state: null, created_at })

// Samme opdigtede data som atletkort-video-4303 (den fil kører sin prøve ved import, så seed står her igen).
function seed() {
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
    await forside()

    const raekke = page.locator(`section[aria-label="Dine atleter"] li:has([data-u11-atlet="${ATHLETE_ID}"])`)
    const maerke = raekke.locator('[data-coach-dine-atleter-video]')
    const antal = await maerke.count()
    const synlig = antal === 1 && await maerke.first().isVisible()
    const aabneFolde = await page.locator('section[aria-label="Dine atleter"] details[open]').count()
    tjek('1 Testatlet: rækken i Dine atleter viser ét mærke om ubesvaret video, uden at ⋯ er åbnet', synlig && aabneFolde === 0,
      `antal ${antal}, åbne folde ${aabneFolde}`)
    const tekst = antal ? flad(await maerke.first().innerText()) : ''
    tjek('2 mærket siger "Video venter på feedback" med datoen for den seneste ubesvarede (14. dec.) (ordre 4317)', /^Video venter på feedback · 14\. dec$/.test(tekst), tekst)
    const boks = antal ? await maerke.first().boundingBox() : null
    tjek('3 mærket kan trykkes (mindst 44 px højt) og der er ingen vandret rulning', boks && boks.height >= 44 &&
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), boks ? `højde ${Math.round(boks.height)}` : 'intet mærke')
    // Ordre 4315: mærket står inde i selve rækken (rækkeknappens kant), ikke i et løsrevet felt under den.
    const raekkeBoks = await page.locator(`[data-u11-kort="${ATHLETE_ID}"]`).boundingBox()
    const inde = !!(boks && raekkeBoks && boks.x >= raekkeBoks.x && boks.y >= raekkeBoks.y &&
      boks.x + boks.width <= raekkeBoks.x + raekkeBoks.width + 0.5 && boks.y + boks.height <= raekkeBoks.y + raekkeBoks.height + 0.5)
    tjek('3b mærket ligger inden for atletkortets (rækkens) boundingBox ved 390 px', inde, boks && raekkeBoks ? `mærke ${JSON.stringify(boks)}, række ${JSON.stringify(raekkeBoks)}` : 'mangler')
    const rolig = page.locator(`section[aria-label="Dine atleter"] li:has([data-u11-atlet="${ROLIG_ID}"]) [data-coach-dine-atleter-video]`)
    tjek('4 Atlet Rolig (kun besvaret video): intet mærke i rækken', await rolig.count() === 0, `antal ${await rolig.count()}`)

    // Samme ordvalg: Kræver dig og atletkortet siger begge "Video venter på feedback".
    const idag = flad(await page.locator('[data-coach-idag]').innerText())
    await page.locator(`[data-u11-flere="${ATHLETE_ID}"] > summary[aria-label="Flere tal for Testatlet"]`).click()
    await page.locator(`[data-u11-flere="${ATHLETE_ID}"] [data-coach-athlete-workspace="${ATHLETE_ID}"]`).waitFor({ timeout: 20000 })
    await page.waitForTimeout(1000)
    // Ordre 4317: mærket over folden er atletkortets videolinje; inde i kortet gentages den ikke.
    const iKort = await page.locator(`[data-coach-athlete-workspace="${ATHLETE_ID}"]`).getByText(/Video venter/).count()
    tjek('5 samme ordvalg i Kræver dig og mærket ("Video venter på feedback"), og kortet gentager det ikke', /Video venter på feedback/.test(idag) &&
      /^Video venter på feedback · 14\. dec$/.test(tekst) && iKort === 0, `Kræver dig: ${/Video venter på feedback/.test(idag)}, i kortet: ${iKort}`)

    await forside()
    if (BILLEDER) {
      await page.locator(`[data-u11-atlet="${ATHLETE_ID}"]`).scrollIntoViewIfNeeded()
      await page.screenshot({ path: `${BILLEDER}/efter-dine-atleter-video-390.png` })
    }
    if (antal) {
      await page.locator(`section[aria-label="Dine atleter"] li:has([data-u11-atlet="${ATHLETE_ID}"]) [data-coach-dine-atleter-video]`).first().click()
      await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(2500)
      const efter = flad(await page.evaluate(() => document.body.innerText))
      console.log('EFTER TRYK', efter.slice(0, 400))
      const forsideVæk = await page.getByRole('heading', { name: 'Kræver dig i dag' }).count() === 0
      tjek('6 ét tryk på mærket åbner svarvejen for den seneste ubesvarede video (102 kg)', forsideVæk && /102 kg/.test(efter) && /Testatlet/.test(efter), efter.slice(0, 160))
    } else tjek('6 ét tryk på mærket åbner svarvejen for den seneste ubesvarede video (102 kg)', false, 'intet mærke at trykke på')
    tjek('7 ingen sidefejl', fejl.length === 0, fejl.join('; '))
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
  const fejlede = trin.filter(t => !t.ok)
  console.log(`${trin.length - fejlede.length} af ${trin.length} PASS`)
  process.exit(fejlede.length ? 1 : 0)
}

main().catch(err => { console.error(err); process.exit(1) })
