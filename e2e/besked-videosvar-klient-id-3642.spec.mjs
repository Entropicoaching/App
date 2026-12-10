// ORDRE 3642 · Klient-id mod dubletter (3593 coachbesked, 3594 videosvar), prøvet ende til ende.
// Mocken udfører skrivningen, men svaret når aldrig klienten (fejlinjektion 'drop-after-write'); der sendes igen.
// Coachens besked fra Indbakken og atletens svar på en videomarkering giver hver én række; atleten ser coachens besked én gang.
// Syntetiske data, mock (RLS og pkey-afvisning 23505 simuleres af mocken), Chromium, 390 px.
// Kørsel: E2E_VITE_PORT=5642 E2E_MOCK_PORT=8642 VITE_SUPABASE_URL=http://127.0.0.1:8642 [E2E_TEMA=lys] node e2e/besked-videosvar-klient-id-3642.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const LYS = process.env.E2E_TEMA === 'lys'
const FAST = new Date('2026-12-06T09:00:00Z')
const BESKED = 'Syntetisk coachbesked 3642: hold vægten torsdag.'
const SVAR = 'Syntetisk atletsvar 3642: dybden var bedre i sæt to.'
const ANALYSE_ID = 'ana3642'
const UD = process.env.E2E_3642_OUT || OUT_DIR
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-3642-4642-8642-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: 'Syntetisk spørgsmål 3642',
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = [{
    id: ANALYSE_ID, client_analysis_id: 'klient3642', athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'athlete_submission',
    status: 'shared', analysis_state: 'analyzed', schema_version: 3, schema_v: 3, lift: 'squat', variation: 'high-bar', load_kg: 80, rpe: 8,
    reps_count: 3, analyzed_at: '2026-12-05T10:00:00Z', shared_at: '2026-12-05T11:00:00Z', athlete_seen_at: null,
    athlete_feedback: { reply: [{ text: 'Syntetisk feedback 3642' }] }, findings: [],
  }]
  return s
}

const markeringer = () => JSON.stringify({
  schema: 'vc-epik2-playback/v1', status: 'ready', athleteId: ATHLETE_ID, analysisId: ANALYSE_ID,
  clip: { name: 'klip.mp4', size: 1000, type: 'video/mp4', sha256: 'a'.repeat(64), duration: 10, width: 360, height: 640 },
  markers: [{ id: 'm1', start: 1, end: 3, text: 'Syntetisk markering', strokes: [] }],
})

async function login(page, user) {
  await page.goto(APP_URL, { timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const faultEfterSkrivning = () => fetch(`${MOCK_URL}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ pathPrefix: '/rest/v1/messages', method: 'POST', mode: 'drop-after-write', times: 2 }) })
const raekker = (mock, sender, del) => mock.table('messages').filter(m => m.sender_role === sender && m.content.includes(del))
const lyt = (page, fejl, navn) => {
  page.on('pageerror', err => fejl.push(`${navn}: ${err.message}`))
}
async function ingenVandret(page, navn) {
  const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(bred <= 0, `ingen vandret scroll hos ${navn}, fandt ${bred}px`)
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const viewport = { width: 390, height: 844 }
    const colorScheme = LYS ? 'light' : 'dark'
    // 1. Coachen sender en besked fra Indbakken; svaret fra mocken udebliver efter skrivningen, coachen sender igen.
    const cctx = await browser.newContext({ viewport, colorScheme })
    await cctx.addInitScript(tema => { try { localStorage.setItem('entropi:tema', tema) } catch { /* ignoreret */ } }, LYS ? 'lys' : 'moerk')
    const coach = await cctx.newPage(); coach.setDefaultTimeout(60000)
    lyt(coach, fejl, 'coach')
    await coach.clock.setFixedTime(FAST)
    await login(coach, COACH_USER)
    await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 30000 })
    const knap = coach.getByRole('button', { name: /COACH BRIEFING/i })
    if (await knap.count()) await knap.last().click(); else await coach.getByText(/COACH BRIEFING/i).first().click()
    await coach.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
    await coach.locator('[data-coach-action]').first().click()
    const felt = coach.locator('textarea[placeholder="Skriv en besked"]')
    await felt.fill(BESKED)
    await faultEfterSkrivning()
    await coach.getByRole('button', { name: 'Send', exact: true }).click()
    await coach.waitForTimeout(2500)
    assert.equal(raekker(mock, 'coach', BESKED).length, 1, 'første forsøg landede i mocken, men coachen fik intet svar')
    // Browseren prøver selv igen over en afbrudt forbindelse, derfor tæller fejlen to gange (times: 2); kladden skal stå tilbage.
    // Er kladden bevaret, sender coachen igen (samme id, mocken svarer 23505); er den tømt, har appen selv genfundet rækken.
    if ((await felt.inputValue()) === BESKED) {
      await coach.getByRole('button', { name: 'Send', exact: true }).click()
      await coach.waitForTimeout(2500)
    }
    const coachRaekker = raekker(mock, 'coach', BESKED)
    assert.equal(coachRaekker.length, 1, `coachens besked er én række efter to afsendelser, fandt ${coachRaekker.length}: ${JSON.stringify(coachRaekker.map(r => r.id))}`)
    await fetch(`${MOCK_URL}/__e2e/fault`, { method: 'DELETE' }) // en ubrugt fejl må ikke ramme atletens afsendelse
    await ingenVandret(coach, 'coachen')
    await coach.screenshot({ path: join(UD, `coach-besked-3642-${LYS ? 'lys' : 'moerk'}.png`) })

    // 2. Atleten ser coachens besked én gang, og sender et svar på en videomarkering; svaret udebliver efter skrivningen.
    const actx = await browser.newContext({ viewport, colorScheme })
    await actx.addInitScript(({ id, tema }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem('vc-epik2-playback', '1'); localStorage.setItem('vc-svar1', '1'); localStorage.setItem('entropi:tema', tema)
    }, { id: ATHLETE_ID, tema: LYS ? 'lys' : 'moerk' })
    const atlet = await actx.newPage(); atlet.setDefaultTimeout(60000)
    lyt(atlet, fejl, 'atlet')
    await atlet.clock.setFixedTime(FAST)
    await login(atlet, ATHLETE_USER)
    await atlet.getByRole('button', { name: /^Beskeder/ }).first().click()
    await atlet.getByText(BESKED, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 20000 })
    assert.equal(await atlet.getByText(BESKED, { exact: false }).filter({ visible: true }).count(), 1, 'atleten ser coachens besked én gang')

    // Entropi 2: Åbn videofeedback i samtalen åbner feedbackkortet udfoldet under samtalen.
    await atlet.locator('ol > li').filter({ hasText: /^Video/ }).first().getByRole('button').first().click()
    await atlet.getByRole('button', { name: 'Åbn videofeedback' }).first().click()
    await atlet.locator('input[type=file][accept^="application/json"]').setInputFiles({ name: 'markeringer.json', mimeType: 'application/json', buffer: Buffer.from(markeringer()) })
    const svarFelt = atlet.getByLabel('Dit svar til markeringen')
    await svarFelt.fill(SVAR)
    await faultEfterSkrivning()
    const send = atlet.getByRole('button', { name: 'Send svar til markering' })
    await send.click()
    const status = atlet.locator('[role=status]').filter({ hasText: /Svar(et)? (blev ikke )?sendt/ })
    await status.first().waitFor({ state: 'visible' })
    assert.equal(raekker(mock, 'athlete', SVAR).length, 1, 'første forsøg landede i mocken')
    // Netfejl: teksten er bevaret og atleten sender igen (samme id, mocken svarer 23505). Ellers har appen selv genfundet rækken.
    if (/ikke sendt/.test(await status.first().innerText())) {
      assert.equal(await svarFelt.inputValue(), SVAR, 'teksten er bevaret efter netfejlen')
      await send.click()
    }
    await atlet.getByText('Svar sendt til din coach.').waitFor({ state: 'visible' })
    const svarRaekker = raekker(mock, 'athlete', SVAR)
    assert.equal(svarRaekker.length, 1, `videosvaret er én række efter to afsendelser, fandt ${svarRaekker.length}`)
    assert.equal(svarRaekker[0].category, 'teknik')
    await ingenVandret(atlet, 'atleten')
    await atlet.screenshot({ path: join(UD, `atlet-videosvar-3642-${LYS ? 'lys' : 'moerk'}.png`) })
    assert.deepEqual(fejl, [], `Ingen sidefejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: 390 px ${LYS ? 'lys' : 'mørk'} · coachbesked og videosvar er hver én række efter netfejl og nyt forsøg; atleten ser coachens besked én gang`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('besked-videosvar-klient-id-3642.spec.mjs')) main()
