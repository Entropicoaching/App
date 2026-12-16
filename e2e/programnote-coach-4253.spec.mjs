// ORDRE 4253 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): atletens vurdering i programfanen
// ("Tilføj en kommentar..." og Gem feedback) sender kommentaren til coachen som besked, så den står med tekst i Indbakken.
// Før 4253 blev kommentaren kun gemt på passet (4252 sendte kun noten fra Hjem). Gemt uden net sendes noten, når køen
// tømmes. Samme kommentar sender ikke en besked mere, når appen åbnes igen. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5653 E2E_MOCK_PORT=8953 VITE_SUPABASE_URL=http://127.0.0.1:8953 node e2e/programnote-coach-4253.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, SESSION_ID, EXERCISE_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const NOTE = 'Hoften strammede i opvarmningen'
const data = kostSeed()
const pas = data.tables.sessions.find(s => s.id === SESSION_ID)
pas.title = 'Dag 1 · Squat'; pas.weekday = (new Date().getDay() + 6) % 7; pas.athlete_rating = null; pas.athlete_comment = null
// Passet er lavet (alle fire sæt logget), så programfanen viser Træningsfeedback.
data.tables.exercise_logs = [1, 2, 3, 4].map(n => ({ id: `cccccccc-cccc-4ccc-8ccc-cccccccccc0${n}`, exercise_id: EXERCISE_ID, athlete_id: ATHLETE_ID,
  set_number: n, weight: 80, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: new Date().toISOString() }))
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const noter = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(NOTE))

async function login(user) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}

try {
  // 1. Atleten: Program, passet, 4 af 5, kommentar, Gem feedback.
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER)
    const program = page.getByRole('button', { name: 'Program', exact: true }).first()
    await program.waitFor({ timeout: 25000 }).catch(async e => {
      console.log('fejl', fejl, (await page.locator('body').innerText()).slice(0, 600)); throw e })
    await page.waitForTimeout(1500); await program.click()
    const felt = page.getByPlaceholder('Tilføj en kommentar...').first()
    if (!await felt.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
      await page.getByText('Dag 1 · Squat').first().click(); await felt.waitFor({ state: 'visible' })
    }
    await page.getByRole('button', { name: /^Vurder træningen 4 af 5/ }).first().click()
    await felt.fill(NOTE)
    await billede(page, 'atlet-1-kommentar')
    // Gemt uden net: vurderingen ligger i køen, og noten sendes, når køen tømmes (ikke først ved næste gemning).
    await ctx.setOffline(true)
    await page.getByRole('button', { name: /^Gem feedback/ }).first().click()
    await page.waitForTimeout(2000)
    assert.equal(mock.table('sessions').find(s => s.id === SESSION_ID).athlete_rating, null, 'uden net: vurderingen er ikke nået frem')
    assert.equal(noter().length, 0, 'uden net: ingen besked endnu')
    await ctx.setOffline(false)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    const frist = Date.now() + 30000
    while (Date.now() < frist && !(mock.table('sessions').find(s => s.id === SESSION_ID).athlete_rating === 4 && noter().length)) await page.waitForTimeout(500)
    await page.waitForTimeout(1500)
    assert.equal(mock.table('sessions').find(s => s.id === SESSION_ID).athlete_comment, NOTE, 'atlet: kommentaren er gemt på passet')
    assert.deepEqual(fejl, [], 'atlet: sidefejl')
    // Appen åbnes igen (køen sendes ved åbning): samme kommentar giver ikke en besked mere.
    await page.reload(); await page.getByRole('button', { name: 'Program', exact: true }).first().waitFor({ timeout: 25000 })
    await page.waitForTimeout(3000)
    await ctx.close()
  }
  console.log('beskeder med kommentaren', noter().length, noter().map(m => m.content))
  assert.equal(noter().length, 1, 'kommentaren fra programfanen er sendt til coachen som én besked')

  // 2. Coachen: Indbakken viser kommentaren med tekst, ét tryk åbner samtalen.
  {
    const { ctx, page, fejl } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await page.waitForTimeout(2500)
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    await indbakke.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
    const raekke = indbakke.locator('li').filter({ hasText: NOTE }).first()
    await raekke.waitFor({ state: 'visible', timeout: 10000 })
    await billede(page, 'coach-1-indbakke')
    await raekke.locator('button').first().click()
    await page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first().waitFor({ timeout: 25000 })
    await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    assert.deepEqual(fejl, [], 'coach: sidefejl')
    await ctx.close()
  }
  console.log('programnote-coach-4253: PASS')
} catch (error) {
  console.error(error); process.exitCode = 1
} finally {
  await browser.close(); await vite.stop(); await mock.close?.()
}
