// ORDRE 4257 (Marc 15. dec.: "notifikationer fungere ikke som de skal"): coachens tal hentes på alle coachskærme.
// Coachen står i Kalender og derefter i en atlets profil; atleten skriver en ny note; appen får fokus;
// tallet på bjælken og ikonet stiger uden skærmskift. Mock, syntetisk atlet, 390x844.
// Koersel: E2E_VITE_PORT=5657 E2E_MOCK_PORT=8957 VITE_SUPABASE_URL=http://127.0.0.1:8957 node e2e/coachtal-alle-skaermer-4257.spec.mjs [billedmappe]
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const BILLEDER = process.argv[2] || null
const ago = min => new Date(Date.now() - min * 60000).toISOString()
const data = buildSeed()
let nr = 0
const note = min => ({ id: `e4257000-0000-4000-8000-00000000000${++nr}`, athlete_id: ATHLETE_ID, sender_role: 'athlete',
  content: `Syntetisk note ${nr}`, category: 'besked', created_at: ago(min), read_at: null, read_by_coach: false })
// Ingen ulæste noter fra start: tallet tæller rækker pr. atlet, så en ny note skal give 0 -> 1 på bjælken.
// Coachens push er slået til, så ikonets tal sættes og ikke kun ryddes (som 4250).
data.tables.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 6, stille_fra: '22:00:00', stille_til: '07:00:00' }]
data.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase({ users: data.users, tables: structuredClone(data.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }

const kald = page => page.evaluate(() => JSON.parse(localStorage.getItem('__ikon') || '[]'))
const ikon = async page => { const k = (await kald(page)).filter(x => Number.isInteger(x) || x === 'clear'); return k.length ? (k.at(-1) === 'clear' ? 0 : k.at(-1)) : null }
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
const vent = async (test, ms = 15000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await test()) return true; await new Promise(r => setTimeout(r, 250)) } return false }
const titel = page => page.evaluate(() => document.body.innerText)

// Atleten skriver en ny note (direkte i mockens tabel), og appen får fokus igen. Ingen skærmskift.
async function nyNoteOgFokus(page, skaerm) {
  const foerTal = await navTal(page), foerIkon = await ikon(page)
  mock.table('messages').push(note(0))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const ok = await vent(async () => await navTal(page) > foerTal && (await ikon(page) ?? 0) > (foerIkon ?? 0))
  const efterTal = await navTal(page), efterIkon = await ikon(page)
  if (process.env.DEBUG4257) console.log('DEBUG kald', JSON.stringify(await kald(page)))
  console.log(`${skaerm}: bjælke ${foerTal} -> ${efterTal}, ikon ${foerIkon} -> ${efterIkon}`)
  return { ok, foerTal, efterTal, foerIkon, efterIkon }
}

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage()
  await page.addInitScript(() => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {}
    const skriv = kald => { try { localStorage.setItem('__ikon', JSON.stringify([...JSON.parse(localStorage.getItem('__ikon') || '[]'), kald])) } catch {} }
    Object.defineProperty(navigator, 'setAppBadge', { configurable: true, value: async n => skriv(n) })
    Object.defineProperty(navigator, 'clearAppBadge', { configurable: true, value: async () => skriv('clear') })
  })
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 25000 })
  await page.waitForTimeout(2000)
  assert.equal(await navTal(page), 0, 'coach: intet tal på bjælken efter login')
  await billede(page, 'coach-0-forside')

  // 1. Kalender
  await page.getByRole('button', { name: /^menu$/i }).last().click()
  await page.getByRole('button', { name: /^(Kalender|Programoverblik)$/ }).last().click()
  assert.ok(await vent(async () => /Kalender|Programoverblik/.test(await page.locator('body').innerText())), 'coach: Kalender åben')
  await page.waitForTimeout(1500)
  await billede(page, 'coach-1-kalender-foer-note')
  const kal = await nyNoteOgFokus(page, 'Kalender')
  await billede(page, 'coach-2-kalender-tal-steget')
  const fejl = []
  if (!kal.ok) fejl.push(`Kalender: tallet steg ikke uden skærmskift (bjælke ${kal.foerTal} -> ${kal.efterTal}, ikon ${kal.foerIkon} -> ${kal.efterIkon})`)

  // 2. Profil: atletens profil fra forsidens atletliste, fanen Oversigt
  await page.locator('nav').getByRole('button', { name: /^Forside/ }).last().click()
  await page.getByText('Testatlet').first().waitFor({ timeout: 15000 })
  const raekke = page.getByRole('button', { name: /Testatlet/ }).first()
  if (await raekke.isVisible().catch(() => false)) await raekke.click(); else await page.getByText('Testatlet').first().click()
  const profilAaben = await vent(async () => (await page.evaluate(() => [...document.querySelectorAll('button')].some(b => b.offsetParent && /^(Oversigt|Program|Beskeder)$/.test(b.textContent.trim())))))
  if (!profilAaben) { await billede(page, 'fejl-profil'); console.log((await titel(page)).slice(0, 800)) }
  assert.ok(profilAaben, 'coach: atletens profil åben')
  // Profilen åbner på samtalen, hvor Kalender-noten læses med det samme. Coachen står på Oversigt, så den nye note skal tælle.
  await page.getByRole('button', { name: /^Oversigt$/ }).first().click()
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.scrollTo(0, 0))
  await billede(page, 'coach-3-profil-foer-note')
  const pro = await nyNoteOgFokus(page, 'Profil')
  await billede(page, 'coach-4-profil-tal-steget')
  if (!pro.ok) fejl.push(`Profil: tallet steg ikke uden skærmskift (bjælke ${pro.foerTal} -> ${pro.efterTal}, ikon ${pro.foerIkon} -> ${pro.efterIkon})`)
  assert.deepEqual(fejl, [], 'tallet stiger på alle skærme')
  await ctx.close()
  console.log('coachtal-alle-skaermer-4257: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
