// ORDRE 2769: atleten kvitterer for coachens videosvar med eet tryk (mock, syntetisk, 390x844, moerkt).
// Atleten trykker "Forstået, jeg prøver det" under svaret, knappen viser Sendt og kommer ikke igen efter genindlaesning.
// Coachen ser kvitteringen som almindelig besked i Samtale og i ulaest-tallet paa Beskeder.
// Koersel: E2E_VITE_PORT=5769 E2E_MOCK_PORT=8969 VITE_SUPABASE_URL=http://127.0.0.1:8969 SKAERM=<sti-praefiks> node e2e/video-kvittering-2769.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FOKUS = 'Syntetisk: brystet op ud af hullet'
const s = buildSeed({ withAnalyzedVideo: true })
s.tables.messages = []
const analyse = s.tables.video_analyses[0]
Object.assign(analyse, { status: 'shared', athlete_seen_at: null, shared_at: new Date().toISOString(),
  athlete_feedback: { focus: [{ text: FOKUS }] } })
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const login = async (page, user) => {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email); await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const ingenVandretScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
const kvitteringer = () => mock.table('messages').filter(m => m.sender_role === 'athlete' && m.content.startsWith('Forstået, jeg prøver det'))
const aabnSvar = async page => {
  await page.getByRole('button', { name: /^Beskeder/ }).first().click({ timeout: 25000 })
  await page.waitForFunction(t => document.body.innerText.includes(t), 'Squat', { timeout: 25000 })
  // Samtalens videorække foldes ud; svaret og knappen står i den udfoldede tekst.
  const raekke = page.locator('button[aria-expanded]').filter({ hasText: /^Video/ }).first()
  await raekke.waitFor({ state: 'visible', timeout: 20000 })
  if (await raekke.getAttribute('aria-expanded') !== 'true') await raekke.click()
}
try {
  const actx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const apage = await actx.newPage()
  await apage.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await login(apage, ATHLETE_USER)
  await apage.waitForTimeout(2500)
  await aabnSvar(apage)
  const knap = apage.locator('[data-video-kvittering="klar"]')
  await knap.waitFor({ state: 'visible', timeout: 20000 })
  assert.equal(await knap.count(), 1, 'én kvitteringsknap under svaret')
  await knap.scrollIntoViewIfNeeded()
  if (process.env.SKAERM) await apage.screenshot({ path: process.env.SKAERM + '-atlet-foer.png' })
  await knap.click()
  await apage.locator('[data-video-kvittering="sendt"]').waitFor({ state: 'visible', timeout: 15000 })
  assert.equal(await apage.locator('[data-video-kvittering="klar"]').count(), 0, 'knappen er væk efter afsendelse')
  assert.equal(kvitteringer().length, 1, 'præcis én besked i messages')
  const besked = kvitteringer()[0]
  assert.equal(besked.content.split('\n')[0], `Forstået, jeg prøver det. Squat: ${FOKUS}`)
  assert.ok(besked.content.endsWith(`\nVideo-id: ${analyse.id}`))
  assert.ok(await ingenVandretScroll(apage), 'atlet: ingen vandret scroll')
  assert.equal(await apage.getByText('Video-id:').count(), 0, 'atleten ser ikke Video-id-linjen')
  await apage.locator('[data-video-kvittering="sendt"]').scrollIntoViewIfNeeded()
  if (process.env.SKAERM) await apage.screenshot({ path: process.env.SKAERM + '-atlet-sendt.png' })
  // Genindlæsning: stadig Sendt, ingen ny knap, ingen ny besked.
  await apage.reload(); await apage.waitForTimeout(2500)
  await aabnSvar(apage)
  await apage.locator('[data-video-kvittering="sendt"]').waitFor({ state: 'visible', timeout: 20000 })
  assert.equal(await apage.locator('[data-video-kvittering="klar"]').count(), 0, 'ingen ny knap efter genindlæsning')
  assert.equal(kvitteringer().length, 1)
  console.log('atlet: 1 tryk, Sendt, ingen ny knap efter genindlæsning'); await actx.close()

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' }); const page = await ctx.newPage()
  await login(page, COACH_USER)
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
  const badge = page.getByRole('button', { name: /Beskeder/ }).first().locator('span').last()
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => /Beskeder/.test(b.innerText) && /[1-9]/.test(b.innerText)), null, { timeout: 20000 })
  const tal = (await badge.textContent()).trim()
  console.log('coach: ulaest-tal paa Beskeder:', tal)
  assert.match(tal, /^[1-9]/, 'kvitteringen tæller som ulæst hos coachen')
  // Tallet tæller kun atletbeskeder uden read_by_coach; seedet har ingen andre beskeder, så 1 er kvitteringen.
  const ulaeste = mock.table('messages').filter(m => m.sender_role === 'athlete' && !m.read_by_coach)
  assert.equal(tal, '1'); assert.deepEqual(ulaeste.map(m => m.id), [kvitteringer()[0].id])
  await page.getByRole('button', { name: /^Beskeder/ }).first().click()
  await page.waitForFunction(t => document.body.innerText.includes(t), 'Forstået, jeg prøver det', { timeout: 20000 })
  assert.ok(await ingenVandretScroll(page), 'coach: ingen vandret scroll')
  assert.equal(await page.getByText('Video-id:').count(), 0, 'coach ser ikke Video-id-linjen')
  await page.evaluate(() => [...document.querySelectorAll('li')].find(li => li.innerText.includes('Forstået, jeg prøver det'))?.scrollIntoView({ block: 'center' }))
  if (process.env.SKAERM) await page.screenshot({ path: process.env.SKAERM + '-coach.png' })
  console.log('coach ser kvitteringen i Samtale'); await ctx.close()
  console.log('video-kvittering-2769: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
