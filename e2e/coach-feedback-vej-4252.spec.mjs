// ORDRE 4252 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): coachens feedbackvej ende til ende.
// Atleten laver passet i Enkel visning og skriver "Kort note til coachen"; coachen ser noten i Indbakken, åbner den og svarer;
// atleten ser svaret under Beskeder. Før 4252 nåede noten aldrig Indbakken. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5652 E2E_MOCK_PORT=8952 VITE_SUPABASE_URL=http://127.0.0.1:8952 node e2e/coach-feedback-vej-4252.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const NOTE = 'Knæet drillede i sidste sæt'
const SVAR = 'Godt du siger det. Hold 5 kg mindre næste gang.'
const data = kostSeed()
const pas = data.tables.sessions.find(s => s.id === SESSION_ID)
pas.title = 'Dag 1 · Squat'; pas.weekday = (new Date().getDay() + 6) % 7; pas.athlete_rating = null; pas.athlete_comment = null
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const tryk = { atlet: 0, coach: 0, atletSvar: 0 }

async function login(user, enkel = false) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, fejl }
}

try {
  // 1. Atleten: Pas lavet, note til coachen, 4 af 5.
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER, true)
    const kort = page.locator(`[data-enkel-pas="${SESSION_ID}"]`)
    await kort.waitFor({ state: 'visible', timeout: 25000 }).catch(async e => {
      console.log('fejl', fejl, (await page.locator('body').innerText()).slice(0, 600)); throw e })
    await kort.locator('[data-enkel-pas-lavet]').click(); tryk.atlet++
    const ja = kort.locator('[data-enkel-bekraeft-ja]')
    if (await ja.waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) { await ja.click(); tryk.atlet++ }
    await page.waitForTimeout(10500)
    const linje = kort.locator('[data-enkel-vurdering]')
    await linje.waitFor({ state: 'visible', timeout: 15000 })
    await linje.locator('[data-enkel-vurdering-note]').fill(NOTE); tryk.atlet++
    await linje.locator('[data-enkel-vurdering-tal="4"]').click(); tryk.atlet++
    await linje.locator('[data-enkel-vurdering-gemt]').waitFor({ state: 'visible' })
    await page.waitForTimeout(1500)
    await billede(page, 'atlet-1-note-gemt')
    assert.equal(mock.table('sessions').find(s => s.id === SESSION_ID).athlete_comment, NOTE, 'atlet: noten er gemt på passet')
    // Tallet igen med samme note sender ikke en ny besked.
    await linje.locator('[data-enkel-vurdering-tal="5"]').click()
    await linje.locator('[data-enkel-vurdering-gemt]').waitFor({ state: 'visible' }); await page.waitForTimeout(1500)
    assert.deepEqual(fejl, [], 'atlet: sidefejl')
    await ctx.close()
  }
  const noter = mock.table('messages').filter(m => m.sender_role === 'athlete' && String(m.content).includes(NOTE))
  console.log('beskeder med noten', noter.length, noter.map(m => m.content))
  if (!process.env.KORTLAEG) assert.equal(noter.length, 1, 'noten er sendt til coachen som én besked')

  // 2. Coachen: Indbakken viser noten, ét tryk åbner samtalen, svar sendes.
  {
    const { ctx, page, fejl } = await login(COACH_USER)
    await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
    await page.waitForTimeout(2500)
    const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
    await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click(); tryk.coach++
    const indbakke = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
    await indbakke.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
    await billede(page, 'coach-1-indbakke')
    const raekke = indbakke.locator('li').filter({ hasText: NOTE }).first()
    await raekke.waitFor({ state: 'visible', timeout: 10000 })
    await raekke.locator('button').first().click(); tryk.coach++
    // Ordre 4254: rækken folder nu et svarfelt ud i Indbakken; Åbn atlet fører stadig til samtalen (prøvet her).
    const aabn = raekke.locator('[data-coach-indbakke-aabn]')
    if (await aabn.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false)) { await aabn.click(); tryk.coach++ }
    const felt = page.locator('textarea[aria-label="Din besked"]').filter({ visible: true }).first()
    await felt.waitFor({ timeout: 25000 })
    await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    await felt.fill(SVAR); tryk.coach++
    await page.getByRole('button', { name: 'Send', exact: true }).click(); tryk.coach++
    await page.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    await billede(page, 'coach-2-svaret')
    assert.ok(mock.table('messages').some(m => m.sender_role === 'coach' && m.content === SVAR), 'coach: svaret er gemt')
    assert.deepEqual(fejl, [], 'coach: sidefejl')
    await ctx.close()
  }

  // 3. Atleten ser svaret under sin note.
  {
    const { ctx, page, fejl } = await login(ATHLETE_USER)
    const fane = page.getByRole('button', { name: /Beskeder/ }).last()
    await fane.waitFor({ timeout: 25000 }); await page.waitForTimeout(1500)
    await fane.click(); tryk.atletSvar++
    await page.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    await page.getByText(NOTE).filter({ visible: true }).first().waitFor({ timeout: 15000 })
    await billede(page, 'atlet-2-ser-svaret')
    assert.deepEqual(fejl, [], 'atlet: sidefejl')
    await ctx.close()
  }
  console.log('TRYK', JSON.stringify(tryk))
  console.log('coach-feedback-vej-4252: PASS')
} catch (error) {
  console.log('TRYK', JSON.stringify(tryk))
  console.error(error); process.exitCode = 1
} finally {
  await browser.close(); await vite.stop(); await mock.close?.()
}
