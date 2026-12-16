// Ordre 4230: coachens forside samler det, der venter (ulæste beskeder, video til feedback, check-in med smerte,
// kostatlet uden kost eller vægt i 4 dage). Kun syntetiske data i den lokale mock. I den ubuildede app (npm run dev)
// logger coachen ind ved 390x844 og:
//   1. ser blokken øverst i Kræver dig i dag med tre kategorier (beskeden står som egen række, ordre 4276) og intet vandret overløb;
//   2. trykker på hvert punkt og lander ét tryk fra handlingen (Kost, Oversigt, video, samtale).
// Kørsel: node e2e/coach-venter-overblik-4230.spec.mjs (E2E_VITE_PORT og E2E_MOCK_PORT kan sættes til egne porte).

import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844, label: 'mobil-390' }
const agoIso = ms => new Date(Date.now() - ms).toISOString()
const MINUTE = 60 * 1000
const dagFoer = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)

function seed4230() {
  const seed = buildSeed({ withCheckin: true })
  seed.tables.weekly_checkin_v1[0].pain = 6
  // Kostatlet (sendt kostuge) uden kost og vægt de seneste 4 dage; vægten fra check-in-seeden flyttes 6 dage tilbage.
  seed.tables.weight_logs = seed.tables.weight_logs.map(row => ({ ...row, logged_at: dagFoer(6) }))
  seed.tables.meal_logs = [{ id: 'dddddddd-4230-4230-8230-dddddddddd01', athlete_id: ATHLETE_ID, date: dagFoer(5), meal: 'Syntetisk måltid', created_at: agoIso(5 * 1440 * MINUTE) }]
  seed.tables.kostplan_v1_plans = [{ id: 'dddddddd-4230-4230-8230-dddddddddd02', athlete_id: ATHLETE_ID, status: 'godkendt', valid_from: dagFoer(3) }]
  seed.tables.messages = [
    { id: 'cccccccc-4230-4230-8230-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk besked 4230', category: 'besked', read_by_coach: false, created_at: agoIso(90 * MINUTE) },
  ]
  seed.tables.video_analyses = [
    { id: 'bbbbbbbb-4230-4230-8230-bbbbbbbbbbb1', athlete_id: ATHLETE_ID, lift: 'squat', variation: 'competition_squat', load_kg: 100, reps_count: 3, status: 'draft', source_mode: 'athlete_submission', analysis_state: null, created_at: agoIso(30 * MINUTE) },
  ]
  return seed
}

async function login(page) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'visible', timeout: 20000 })
}
const overblik = page => page.locator('[data-coach-venter-overblik]')
async function tilForsiden(page) {
  await page.goto(APP_URL)
  await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'visible', timeout: 20000 })
  await overblik(page).waitFor({ state: 'visible', timeout: 15000 })
}

async function run(page, mock) {
  const shot = name => page.screenshot({ path: join(OUT_DIR, `coach-venter-overblik-4230-${MOBILE.label}-${name}.png`), fullPage: true })
  await login(page)
  // Kost og vægt læses efter kostugerne; kategorien kommer, når begge svar er der.
  await page.locator('[data-coach-venter="kost"]').waitFor({ state: 'visible', timeout: 15000 })
  const kategorier = await page.locator('[data-coach-venter]').evaluateAll(els => els.map(e => e.getAttribute('data-coach-venter')))
  // Ordre 4276 (Marc 15. dec.: hver oplysning ét sted): beskeden har sin egen synlige række i listen og gentages ikke i overblikket.
  assert.deepEqual(kategorier, ['videoer', 'smerte', 'kost'])
  assert.equal(await page.locator('[data-coach-idag] [data-coach-action]').filter({ hasText: '1 ulæst besked' }).count(), 1, 'beskeden står som egen række')
  const tekst = await overblik(page).innerText()
  for (const t of ['1 video til feedback', '1 check-in med smerte', '1 uden kost eller vægt i 4 dage', '6/10']) assert.ok(tekst.includes(t), `mangler "${t}" i ${tekst}`)
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  assert.ok(bredde <= MOBILE.width, `vandret overløb: ${bredde}`)
  for (const b of await page.locator('[data-coach-venter-punkt]').all()) {
    const box = await b.boundingBox()
    assert.ok(box.height >= 44, `knap under 44 px: ${box.height}`)
  }
  await shot('01-forside')

  // Kost: ét tryk åbner atletens Kost.
  await page.locator('[data-coach-venter="kost"] [data-coach-venter-punkt]').click()
  await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'hidden', timeout: 15000 })
  await page.getByText(/kost/i).first().waitFor({ state: 'visible', timeout: 15000 })
  await shot('02-kost')

  // Check-in med smerte: ét tryk åbner Oversigt; check-in'en markeres set (coachens egen markør) og står ikke igen.
  await tilForsiden(page)
  await page.locator('[data-coach-venter="smerte"] [data-coach-venter-punkt]').click()
  await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'hidden', timeout: 15000 })
  await shot('03-oversigt')
  for (let i = 0; i < 50 && !mock.table('coach_signal_actions').length; i++) await new Promise(r => setTimeout(r, 100))
  assert.ok(mock.table('coach_signal_actions').some(r => r.athlete_id === ATHLETE_ID), 'check-in skal være markeret set')

  // Video: ét tryk åbner videoen til feedback.
  await tilForsiden(page)
  assert.equal(await page.locator('[data-coach-venter="smerte"]').count(), 0, 'set check-in står ikke igen')
  await page.locator('[data-coach-venter="videoer"] [data-coach-venter-punkt]').click()
  await page.getByRole('heading', { name: 'Kræver dig i dag' }).waitFor({ state: 'hidden', timeout: 15000 })
  await shot('04-video')

  // Besked: ét tryk på beskedens række åbner samtalen.
  await tilForsiden(page)
  await page.locator('[data-coach-idag] [data-coach-action]').filter({ hasText: '1 ulæst besked' }).first().click()
  await page.getByText('Syntetisk besked 4230').first().waitFor({ state: 'visible', timeout: 15000 })
  await shot('05-samtale')
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase(seed4230())
  await mock.listen(MOCK_PORT)
  const page = await browser.newPage({ viewport: { width: MOBILE.width, height: MOBILE.height } })
  const fejl = []
  page.on('pageerror', err => fejl.push(`pageerror: ${err.message}`))
  try {
    await run(page, mock)
    assert.deepEqual(fejl, [], `Ingen browserfejl forventet, fandt: ${JSON.stringify(fejl)}`)
    console.log('\nGRØN 4230: forsidens overblik viser tre kategorier og beskedens række ved 390 px, og hvert punkt åbner handlingen med ét tryk.')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await page.close().catch(() => {})
    await mock.close().catch(() => {})
    await browser.close().catch(() => {})
    await vite.stop().catch(() => {})
  }
}

if (process.argv[1] && process.argv[1].endsWith('coach-venter-overblik-4230.spec.mjs')) main()
