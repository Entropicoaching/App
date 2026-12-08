// ORDRE 3266: ser atleten i Enkel visning det samme som Hjem om stævne, blok slut og næste uge?
// Mock, syntetisk atlet 390 px, Enkel visning til. (a) stævne om 3 dage, (b) blokken er slut, (c) næste uges program er lagt.
// Egen kørsel: E2E_VITE_PORT=5266 E2E_MOCK_PORT=8266 VITE_SUPABASE_URL=http://127.0.0.1:8266 node e2e/enkel-kommer-3266.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const flad = t => t.replace(/\s+/g, ' ').trim()

async function maal(browser, navn, lavSeed, enkel) {
  const seed = buildSeed({ now: FAST }); lavSeed(seed)
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator(enkel ? '[data-enkel-visning]' : '[data-u9-pas]').waitFor({ state: 'visible', timeout: 25000 })
    await page.waitForTimeout(2500)
    const tekst = flad(await page.locator('body').innerText())
    return { navn, enkel, tekst, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}
const staevne = s => { s.tables.athletes.find(x => x.id === ATHLETE_ID).competition_date = '2026-12-05' }
const blokSlut = s => { s.tables.weeks[0].start_date = '2026-11-09'; s.tables.sessions.forEach(x => { x.weekday = 0 }) }
const naesteUge = s => {
  s.tables.weeks.push({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: '2026-12-07' })
  s.tables.sessions.push({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', week_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', title: 'Dag 1 - Bænk', session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  s.tables.exercises.push({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', session_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', name: 'Bænk', sets: 3, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 60 })
}
const TEKST = { staevne: /3 dage til stævne/, blokSlut: /Blokken er slut. Din coach lægger næste blok/, naesteUge: /Næste uges program er klar/ }

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const r = []
  try {
    for (const [navn, seed] of [['staevne', staevne], ['blokSlut', blokSlut], ['naesteUge', naesteUge]])
      for (const enkel of [false, true]) r.push(await maal(browser, navn, seed, enkel))
  } finally { await browser.close(); await vite.stop() }
  for (const x of r) console.log(`MAAL ${x.navn} enkel=${x.enkel}: ${x.tekst.slice(0, 500)}`)
  const hent = (navn, enkel) => r.find(x => x.navn === navn && x.enkel === enkel).tekst
  for (const navn of Object.keys(TEKST)) {
    assert.match(hent(navn, false), TEKST[navn], `Hjem uden Enkel visning: ${navn}`)
    assert.match(hent(navn, true), TEKST[navn], `Enkel visning siger det samme som Hjem: ${navn}`)
  }
  for (const x of r) assert.deepEqual(x.fejl, [], `ingen browserfejl (${x.navn})`)
  console.log('enkel-kommer-3266: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
