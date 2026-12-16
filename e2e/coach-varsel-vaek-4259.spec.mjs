// ORDRE 4259 (Marc 15. dec.: "kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"): når coachen har svaret
// eller markeret læst, er tallet i bjælken, prikken på fanen Beskeder og banneret "Atleten har svaret" væk alle tre steder,
// også efter genindlæsning og efter appens 60 sekunders hentning. To gange: svar fra Indbakken, og Fjern (markér læst) uden svar.
// Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5659 E2E_MOCK_PORT=8959 VITE_SUPABASE_URL=http://127.0.0.1:8959 node e2e/coach-varsel-vaek-4259.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const VENT_HENTNING = Number(process.env.E2E_4259_VENT_MS || 61000)
const data = buildSeed()
let nr = 0
const note = () => ({ id: `e4259000-0000-4000-8000-0000000000${String(++nr).padStart(2, '0')}`, athlete_id: ATHLETE_ID, sender_role: 'athlete',
  content: `Syntetisk pasnote ${nr}`, category: 'besked', created_at: new Date().toISOString(), read_at: null, read_by_coach: false })
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const vent = async (test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await new Promise(r => setTimeout(r, 250)) } return test() }

// De tre varsler, som coachen ser: tal i bjælken, prik/tal på fanen Beskeder og banneret om atletens svar.
const tre = page => page.evaluate(() => {
  const synlig = el => el.offsetParent !== null
  const tal = b => [...b.querySelectorAll('span')].map(s => s.textContent.trim()).filter(t => /^\d+$/.test(t)).map(Number)
  const nav = [...document.querySelectorAll('nav button')].filter(b => synlig(b) && /indbakke|briefing/i.test(b.textContent)).flatMap(tal)
  const beskeder = [...document.querySelectorAll('button')].filter(b => synlig(b) && /Beskeder/.test(b.textContent) && !b.closest('nav')).flatMap(tal)
  return { bjaelke: nav.length ? Math.max(...nav) : 0, prik: beskeder.length ? Math.max(...beskeder) : 0,
    banner: /Atleten har (svaret|skrevet)/.test(document.body.innerText) }
})
const vaek = t => t.bjaelke === 0 && t.prik === 0 && !t.banner
const fokus = page => page.evaluate(() => window.dispatchEvent(new Event('focus')))
const profilAaben = page => page.evaluate(() => [...document.querySelectorAll('button')].some(b => b.offsetParent && /^(Oversigt|Program|Beskeder)$/.test(b.textContent.trim())))

async function login(page) {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
  await page.waitForTimeout(2000)
}
async function forside(page) {
  await page.locator('nav').getByRole('button', { name: /^Forside/ }).last().click()
  await page.getByText('Testatlet').first().waitFor({ timeout: 15000 })
}
// Atletens række på forsiden: med en ulæst note åbnes opgaven (Beskeder og banneret), ellers profilen.
async function aabnAtlet(page) {
  const raekke = page.getByRole('button', { name: /Testatlet/ }).first()
  if (await raekke.isVisible().catch(() => false)) await raekke.click(); else await page.getByText('Testatlet').first().click()
  assert.ok(await vent(() => profilAaben(page)), 'coach: atletens profil åben')
}
async function indbakke(page) {
  await page.locator('nav').getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  const sektion = page.locator('section[aria-label="Ulæste beskeder og indsendelser"]')
  await sektion.waitFor({ timeout: 25000 }); await page.waitForTimeout(1000)
  return sektion
}

// Én runde: note A åbner opgaven, coachen står på Oversigt, note B kommer. Så fjernes varslet på den valgte måde.
async function runde(vej) {
  const fejl = []
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await login(page)
  assert.deepEqual(await tre(page), { bjaelke: 0, prik: 0, banner: false }, `${vej}: rolig start`)
  mock.table('messages').push(note()); await fokus(page)
  assert.ok(await vent(async () => (await tre(page)).bjaelke > 0), `${vej}: note A giver tal`)
  await forside(page); await aabnAtlet(page)
  await page.getByRole('button', { name: /^Oversigt$/ }).first().click(); await page.waitForTimeout(1500)
  mock.table('messages').push(note()); await fokus(page)
  const synlige = await vent(async () => { const t = await tre(page); return t.bjaelke > 0 && t.prik > 0 && t.banner })
  const foer = await tre(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  await billede(page, `${vej}-1-varsler`)
  console.log(`${vej} før: ${JSON.stringify(foer)}`)
  if (!synlige) fejl.push(`${vej}: ikke alle tre varsler vist før (${JSON.stringify(foer)})`)

  // Indbakken: svar i rækken, eller Fjern (markér læst) uden svar.
  const sektion = await indbakke(page)
  const raekke = sektion.locator('li').filter({ hasText: 'Testatlet' }).first()
  if (vej === 'svar') {
    await raekke.locator('button').first().click()
    const fold = sektion.locator('[data-coach-indbakke-svar]').first()
    await fold.waitFor({ state: 'visible', timeout: 5000 })
    await fold.locator('textarea').fill('Syntetisk svar fra coachen.')
    await fold.locator('[data-coach-indbakke-send]').click()
  } else {
    await raekke.locator('[data-coach-fjern]').first().click()
  }
  const iIndbakken = await vent(async () => (await tre(page)).bjaelke === 0, 8000)
  console.log(`${vej} i Indbakken efter: ${JSON.stringify(await tre(page))}`)
  if (!iIndbakken) fejl.push(`${vej}: tallet i bjælken står stadig i Indbakken`)
  assert.ok(mock.table('messages').filter(m => m.sender_role === 'athlete').every(m => m.read_by_coach === true), `${vej}: noterne er læst i databasen`)

  // Tilbage til atletens profil fra forsiden: tal, prik og banner skal være væk.
  await forside(page); await aabnAtlet(page)
  if (await page.getByRole('button', { name: /^Oversigt$/ }).first().isVisible().catch(() => false)) await page.getByRole('button', { name: /^Oversigt$/ }).first().click()
  await page.waitForTimeout(1500)
  const profil = await tre(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  await billede(page, `${vej}-2-profil-efter`)
  console.log(`${vej} profil efter: ${JSON.stringify(profil)}`)
  if (!vaek(profil)) fejl.push(`${vej}: profil efter ${JSON.stringify(profil)}`)

  // Genindlæsning: forsiden og profilen.
  await page.reload(); await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 }); await page.waitForTimeout(2500)
  const genForside = await tre(page)
  await forside(page); await aabnAtlet(page); await page.waitForTimeout(1500)
  const genProfil = await tre(page)
  console.log(`${vej} genindlæst: forside ${JSON.stringify(genForside)}, profil ${JSON.stringify(genProfil)}`)
  if (!vaek(genForside) || !vaek(genProfil)) fejl.push(`${vej}: efter genindlæsning forside ${JSON.stringify(genForside)} profil ${JSON.stringify(genProfil)}`)

  // Appens egen 60 sekunders hentning, coachen står stille i profilen.
  await page.getByRole('button', { name: /^Oversigt$/ }).first().click().catch(() => {})
  await page.waitForTimeout(VENT_HENTNING)
  const hentet = await tre(page)
  await page.evaluate(() => window.scrollTo(0, 0))
  await billede(page, `${vej}-3-efter-60s`)
  console.log(`${vej} efter ${Math.round(VENT_HENTNING / 1000)} s: ${JSON.stringify(hentet)}`)
  if (!vaek(hentet)) fejl.push(`${vej}: efter 60 s ${JSON.stringify(hentet)}`)
  await ctx.close()
  return fejl
}

try {
  const fejl = [...await runde('svar'), ...await runde('laest')]
  assert.deepEqual(fejl, [], 'tal, prik og banner er væk efter svar og efter markér læst')
  console.log('coach-varsel-vaek-4259: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
