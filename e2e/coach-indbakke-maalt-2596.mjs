// ORDRE 2596 · maaling af coachens Indbakke med 15 syntetiske atleter (beskeder, videosvar, kostspoergsmaal, ulaest og laest). Kun syntetiske data, Chromium, fast tid loerdag 2026-11-28.
// Koersel: E2E_VITE_PORT=5596 E2E_MOCK_PORT=8596 VITE_SUPABASE_URL=http://127.0.0.1:8596 [E2E_TEMA=lys] node e2e/coach-indbakke-maalt-2596.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { seed as seed2491 } from './coach-fuldt-hold-2491.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const LYS = process.env.E2E_TEMA === 'lys'
const LABEL = `390${LYS ? '-lys' : '-moerk'}`
const FAST = Date.parse('2026-11-28T08:00:00Z')
const ago = min => new Date(FAST - min * 60000).toISOString()
const taet = s => s.replace(/\s+/g, ' ').trim()

export function seed() {
  const data = seed2491(), t = data.tables
  t.messages = []; t.video_analyses = []
  const aid = i => `24911111-1111-4111-8111-${String(i + 1).padStart(12, '0')}`
  let k = 0
  const msg = (i, sender, content, min, extra = {}) => t.messages.push({ id: `24967777-7777-4777-8777-${String(++k).padStart(12, '0')}`, athlete_id: aid(i),
    sender_role: sender, content, category: 'besked', read_by_coach: sender === 'coach', read_at: null, created_at: ago(min), ...extra })
  // 0-4: en ulaest besked hver. 5: tre ulaeste. 6: teknik og besked ulaest. 7: kostspoergsmaal ulaest. 8-9: laest. 10-11: coach svarede sidst. 12-14: ingen beskeder.
  for (let i = 0; i < 5; i++) msg(i, 'athlete', `Syntetisk besked ${i + 1}`, 20 + i * 90)
  msg(5, 'athlete', 'Syntetisk besked a', 300); msg(5, 'athlete', 'Syntetisk besked b', 200); msg(5, 'athlete', 'Syntetisk besked c', 100)
  msg(6, 'athlete', 'Syntetisk teknikspoergsmaal', 400, { category: 'teknik' }); msg(6, 'athlete', 'Syntetisk besked d', 350)
  msg(7, 'athlete', 'Syntetisk kostspoergsmaal: maa jeg spise mere kulhydrat foer traening?', 500)
  msg(8, 'athlete', 'Syntetisk laest besked', 600, { read_by_coach: true }); msg(9, 'athlete', 'Syntetisk laest besked 2', 700, { read_by_coach: true })
  msg(10, 'athlete', 'Syntetisk spoergsmaal', 900, { read_by_coach: true }); msg(10, 'coach', 'Syntetisk svar', 800)
  msg(11, 'athlete', 'Syntetisk spoergsmaal 2', 1000, { read_by_coach: true }); msg(11, 'coach', 'Syntetisk svar 2', 950)
  // Videosvar: atlet 12, 13 og 6 har sendt video, der venter paa coachen
  ;[12, 13, 6].forEach((i, n) => t.video_analyses.push({ id: `24966666-6666-4666-8666-${String(n + 1).padStart(12, '0')}`, athlete_id: aid(i), lift: 'squat',
    variation: 'competition_squat', load_kg: 100, reps_count: null, status: 'draft', source_mode: 'athlete_submission', analysis_state: null, created_at: ago(120 + n * 30) }))
  return data
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const maal = { label: LABEL }
  const ud = n => join(process.env.E2E_2596_OUT || OUT_DIR, `coach-indbakke-maalt-2596-${n}-${LABEL}.png`)
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: LYS ? 'light' : 'dark' })
    const fejl = []
    page.on('pageerror', err => fejl.push(err.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL)
    if (LYS) { await page.evaluate(() => localStorage.setItem('entropi:tema', 'lys')); await page.reload() }
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-coach-idag] [data-coach-action]').first().waitFor({ state: 'visible', timeout: 30000 })
    await page.waitForTimeout(2500)
    maal.forsideRaekker = (await page.locator('[data-coach-action]').allInnerTexts()).map(taet)
    const briefing = page.getByRole('button', { name: /COACH BRIEFING/i }).last()
    maal.briefingKnap = taet(await briefing.innerText())
    maal.facit = { ulaesteBeskeder: 5 + 3 + 2 + 1, atleterMedUlaest: 8, atleterMedVideoDerVenter: 3, atleterIAltDerVenter: 10 }
    const hoejde = () => page.evaluate(() => ({ scrollHoejde: document.documentElement.scrollHeight, vindue: window.innerHeight, bred: document.documentElement.scrollWidth - window.innerWidth }))
    let tryk = 0
    await briefing.click(); tryk++
    await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
    await page.locator('[data-coach-inbox-count]').waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(800)
    const ind = maal.indbakke = { ...(await hoejde()) }
    ind.taeller = taet(await page.locator('[data-coach-inbox-count]').innerText().catch(() => ''))
    ind.opgaverIAlt = taet(await page.locator('[aria-label="Ulæste beskeder og indsendelser"] p').first().innerText().catch(() => ''))
    ind.raekkeTekster = (await page.locator('[data-coach-action]').allInnerTexts()).map(taet)
    ind.synligeUdenRul = await page.evaluate(() => [...document.querySelectorAll('[data-coach-action]')].filter(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }).length)
    ind.alleSamtaler = taet(await page.locator('[data-coach-fold="samtaler"] summary').innerText().catch(() => ''))
    ind.raekkehoejde = await page.evaluate(() => Math.round(document.querySelector('[data-coach-action]')?.getBoundingClientRect().height ?? 0))
    await page.screenshot({ path: ud('indbakke') })
    const navne = ind.raekkeTekster.map(r => (r.match(/Atlet \w+/) || [''])[0])
    ind.atletToGange = navne.filter((n, i) => navne.indexOf(n) !== i)
    const flere = page.getByRole('button', { name: /Vis \d+ flere/ })
    if (await flere.count()) { await flere.click(); tryk++; await page.waitForTimeout(500); ind.efterVisFlere = (await page.locator('[data-coach-action]').allInnerTexts()).map(taet); ind.taellerEfter = taet(await page.locator('[data-coach-inbox-count]').innerText({ timeout: 3000 }).catch(() => '')) }
    const foer = tryk
    // Ordre 4254 og 4262: et tryk paa en raekke folder svarfeltet ud i raekken (intet sideskift); Send svarer, og raekken forsvinder fra Indbakken.
    const foersteNavn = ind.raekkeTekster[0].replace(/^[A-Z]{2} /, '').split(' · ')[0]
    await page.locator('[data-coach-action]').first().click(); tryk++
    const svarFold = page.locator('[data-coach-indbakke-svar]').first()
    await svarFold.waitFor({ state: 'visible', timeout: 10000 })
    await page.waitForTimeout(600)
    const profil = maal.profil = { ...(await hoejde()) }
    profil.tekst = taet(await page.evaluate(() => document.body.innerText)).slice(0, 800)
    profil.knapper = await page.evaluate(() => [...document.querySelectorAll('button,textarea,input,[role=tab]')].map(e => `${e.tagName}:${(e.innerText || e.placeholder || e.ariaLabel || '').replace(/\s+/g, ' ').trim()}`.slice(0, 50)))
    await page.screenshot({ path: ud('efter-tryk-paa-raekke') })
    maal.trykIndbakkeTilProfil = tryk - foer
    maal.blevPaaIndbakken = await page.getByRole('heading', { name: 'Indbakke' }).isVisible()
    await svarFold.locator('textarea').fill('Syntetisk svar fra coach'); tryk++
    await svarFold.locator('[data-coach-indbakke-send]').click(); tryk++
    await page.waitForTimeout(1500)
    maal.efterSend = { tekst: taet(await page.evaluate(() => document.body.innerText)).slice(0, 500), briefingKnap: taet(await briefing.innerText({ timeout: 3000 }).catch(() => '')) }
    await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(1500)
    maal.trykIAltFraForsideTilSvaretSendtOgTilbage = tryk
    maal.efterSvar = { besvaretAtlet: foersteNavn, taeller: taet(await page.locator('[data-coach-inbox-count]').innerText().catch(() => '')),
      opgaverIAlt: taet(await page.locator('[aria-label="Ulæste beskeder og indsendelser"] p').first().innerText().catch(() => '')),
      briefingKnap: taet(await briefing.innerText({ timeout: 3000 }).catch(() => '')),
      raekkeTekster: (await page.locator('[data-coach-action]').allInnerTexts()).map(taet), ...(await hoejde()) }
    await page.screenshot({ path: ud('efter-svar') })
    maal.fejl = fejl
    if (!maal.blevPaaIndbakken || maal.indbakke.opgaverIAlt === maal.efterSvar.opgaverIAlt || fejl.length) throw new Error('Svar i Indbakkens raekke skal blive paa Indbakken og faa antallet til at falde')
    console.log(JSON.stringify(maal, null, 1))
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1; console.log(JSON.stringify(maal, null, 1)) }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-indbakke-maalt-2596.mjs')) main()
