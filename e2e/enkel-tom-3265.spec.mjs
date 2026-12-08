// ORDRE 3265: får atleten i Enkel visning ét klart budskab uden program og på ferie (samme som Hjem uden Enkel visning)?
// Mock, syntetisk atlet 390 px, Enkel visning til. (a) ingen uger, (b) ferie med slutdato.
// Egen kørsel: E2E_VITE_PORT=5265 E2E_MOCK_PORT=8265 VITE_SUPABASE_URL=http://127.0.0.1:8265 node e2e/enkel-tom-3265.spec.mjs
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
const udenProgram = s => { s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = [] }
const paaFerie = s => Object.assign(s.tables.athletes.find(x => x.id === ATHLETE_ID), { status: 'ferie', vacation_until: '2026-12-08' })

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const r = []
  try {
    for (const [navn, seed] of [['uden-program', udenProgram], ['ferie', paaFerie]])
      for (const enkel of [false, true]) r.push(await maal(browser, navn, seed, enkel))
  } finally { await browser.close(); await vite.stop() }
  for (const x of r) console.log(`MAAL ${x.navn} enkel=${x.enkel}: ${x.tekst.slice(0, 400)}`)
  const hent = (navn, enkel) => r.find(x => x.navn === navn && x.enkel === enkel).tekst
  assert.match(hent('uden-program', false), /Din coach er ved at lægge dit program/, 'Hjem uden Enkel visning: budskab uden program')
  assert.match(hent('ferie', false), /Du er på ferie til 8\. dec\./, 'Hjem uden Enkel visning: ferie')
  assert.match(hent('uden-program', true), /Din coach er ved at lægge dit program/, 'Enkel visning uden program siger det samme som Hjem')
  assert.match(hent('ferie', true), /Du er på ferie til 8\. dec\./, 'Enkel visning på ferie siger det samme som Hjem')
  assert.match(hent('ferie', true), /Din træning venter fra 9\. dec\./, 'Enkel visning på ferie siger, hvornår træningen venter')
  for (const x of r) assert.deepEqual(x.fejl, [], `ingen browserfejl (${x.navn})`)
  console.log('enkel-tom-3265: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
