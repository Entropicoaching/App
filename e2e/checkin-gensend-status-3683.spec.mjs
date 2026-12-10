// ORDRE 3683: gensend over en sendt uge gemmer sendestatus (3633 saveSendStatus). Atletens ugentlige check-in sendes, gensendes,
// et fejlet gensend lader ugen staa som sendt (med resend-maerke), genindlaesning sender igen, coachen ser én række og én linje.
// 390 px, lys og moerk, mock (ingen RLS), Chromium, kun syntetiske data. Højst to skaermbilleder.
// Egen koersel: E2E_VITE_PORT=5683 E2E_MOCK_PORT=8683 VITE_SUPABASE_URL=http://127.0.0.1:8683 node e2e/checkin-gensend-status-3683.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const MOCK = `http://127.0.0.1:${MOCK_PORT}`
const rows = mock => mock.table('weekly_checkin_v1').filter(r => r.athlete_id === ATHLETE_ID)
const SEND = 'Send til coach'

async function until(fn, timeout = 10000) {
  const end = Date.now() + timeout
  const hvor = new Error().stack.split('\n')[2]
  for (;;) {
    const value = await fn()
    if (value) return value
    if (Date.now() > end) throw new Error(`tiden løb ud ${hvor}`)
    await new Promise(r => setTimeout(r, 200))
  }
}
async function login(page, user) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
async function openCheckIn(page) {
  const mere = page.locator('summary', { hasText: 'Mere i dag' }).first()
  await mere.waitFor({ state: 'visible', timeout: 20000 })
  if (!(await page.locator('[data-home-mere][open]').count())) await mere.click()
  const card = page.locator('[data-home-checkin]')
  if (!(await page.locator('[data-home-checkin][open]').count())) await card.locator(':scope > summary').click()
  await card.getByRole('button', { name: SEND, exact: true }).waitFor({ state: 'visible' })
  return card
}
const summary = page => page.locator('[data-home-checkin] > summary').innerText()
const sendStatus = page => page.evaluate(() => {
  const k = Object.keys(localStorage).filter(x => x.startsWith('entropi2:checkin:send:v1:'))
  return k.length === 1 ? JSON.parse(localStorage.getItem(k[0])) : { antal: k.length }
})

async function koer(scheme, { browser, mock, fejl, billeder }) {
  mock.table('weekly_checkin_v1').length = 0
  const init = ({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }
  const actx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme })
  await actx.addInitScript(init, { id: ATHLETE_ID })
  const atlet = await actx.newPage(); atlet.setDefaultTimeout(10000); atlet.on('pageerror', e => fejl.push(`${scheme} atlet: ${e.message}`))
  await login(atlet, ATHLETE_USER)

  // 1. Send: én række, status sent uden maerke.
  console.log(scheme, 'steg 1')
  let card = await openCheckIn(atlet)
  await card.getByLabel('Energi').selectOption('4'); await card.getByLabel('Stress').selectOption('2')
  await card.getByRole('button', { name: SEND, exact: true }).click()
  await until(() => rows(mock).length === 1)
  await until(async () => /Sendt til din coach/.test(await summary(atlet)))
  let s = await sendStatus(atlet)
  assert.equal(s.state, 'sent'); assert.ok(!s.resend, 'første Send har intet resend-maerke')

  // 2. Gensend over den sendte uge: stadig én række, ny værdi, status sent uden maerke.
  console.log(scheme, 'steg 2')
  card = await openCheckIn(atlet)
  await card.getByLabel('Energi').selectOption('3')
  await card.getByRole('button', { name: SEND, exact: true }).click()
  await until(() => rows(mock)[0]?.energy === 3)
  assert.equal(rows(mock).length, 1, `${scheme}: gensend laver ingen dublet`)
  await until(async () => (await sendStatus(atlet)).state === 'sent')
  assert.ok(!(await sendStatus(atlet)).resend, 'lykket gensend har intet resend-maerke')

  // 3. Fejlet gensend: serveren svarer 500. Ugen staar stadig som sendt (ikke "Ikke sendt endnu"), resend-maerket er sat, raekken uaendret.
  console.log(scheme, 'steg 3')
  await fetch(`${MOCK}/__e2e/fault`, { method: 'POST', body: JSON.stringify({ pathPrefix: '/rest/v1/weekly_checkin_v1', method: 'PATCH', mode: '500', times: 1 }) })
  card = await openCheckIn(atlet)
  await card.getByLabel('Stress').selectOption('3')
  await card.getByRole('button', { name: SEND, exact: true }).click()
  await until(async () => (await sendStatus(atlet)).resend === true)
  s = await sendStatus(atlet)
  assert.equal(s.state, 'sent', 'fejlet gensend efterlader sent, ikke pending')
  assert.equal(rows(mock)[0].stress, 2, 'fejlet gensend har ikke ændret rækken')
  assert.ok(!/Ikke sendt endnu/.test(await summary(atlet)), 'ugen staar ikke som ikke sendt')
  if (billeder) await atlet.screenshot({ path: join(OUT_DIR, `3683-${scheme}-fejlet-gensend.png`), fullPage: true })

  // 4. Genindlaes: nyt forsøg ved åbning sender den nyeste kladde, mærket forsvinder, stadig én række.
  console.log(scheme, 'steg 4')
  await atlet.reload()
  await atlet.locator('summary', { hasText: 'Mere i dag' }).first().waitFor({ state: 'visible', timeout: 20000 })
  await until(() => rows(mock)[0]?.stress === 3, 15000)
  if (!(await atlet.locator('[data-home-mere][open]').count())) await atlet.locator('summary', { hasText: 'Mere i dag' }).first().click()
  await until(async () => { const x = await sendStatus(atlet); return x.state === 'sent' && !x.resend })
  assert.equal(rows(mock).length, 1, `${scheme}: stadig én række efter genindlæsning`)
  await until(async () => /Sendt til din coach/.test(await summary(atlet)))
    .catch(async e => { throw new Error(`${e.message} | oversigt=${JSON.stringify(await summary(atlet))} status=${JSON.stringify(await sendStatus(atlet))}`) })
  assert.equal(await atlet.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, true, `${scheme}: vandret scroll`)
  if (billeder) await atlet.screenshot({ path: join(OUT_DIR, `3683-${scheme}-sendt-efter-genindlaesning.png`), fullPage: true })

  // 5. Coachen ser ugen én gang med de gensendte tal.
  console.log(scheme, 'steg 5')
  const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: scheme })
  await cctx.addInitScript(init, { id: ATHLETE_ID })
  const coach = await cctx.newPage(); coach.setDefaultTimeout(10000); coach.on('pageerror', e => fejl.push(`${scheme} coach: ${e.message}`))
  await login(coach, COACH_USER)
  await coach.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click({ timeout: 30000 })
  await coach.getByRole('button', { name: 'Oversigt', exact: true }).first().click()
  const linje = coach.locator('[data-coach-weekly-checkin]')
  await linje.first().waitFor({ state: 'visible', timeout: 15000 })
  assert.equal(await linje.count(), 1, 'coachen ser ugen én gang')
  assert.match(await linje.innerText(), /energi 3\/5, stress 3\/5/)
  await actx.close(); await cctx.close()
  console.log(`OK ${scheme}`)
}

async function main() {
  const mock = createMockSupabase(buildSeed()); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const fejl = []
  try {
    await koer('light', { browser, mock, fejl, billeder: true })
    await koer('dark', { browser, mock, fejl, billeder: false })
    assert.deepEqual(fejl, [], 'ingen sidefejl')
    console.log('GRØN: gensend over sendt uge gemmer status (sent, resend-maerke ved fejl, ryddet ved nyt forsøg), ingen dublet, lys og mørk.')
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close(); await vite.stop(); await mock.close() }
}
main()
