// ORDRE 4292: atletens Hjem ved 390 × 844, hver oplysning ét sted (mock, syntetiske data).
// Marc 15. dec.: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge".
// 1. Enkel visning med en ulæst besked: beskeden står ét sted i første skærm (ikke både "Ny besked" og "Seneste besked"),
//    med linjens ord og beskedens tekst, og ét tryk åbner samtalen.
// 2. Fuld Hjem med ét ulæst videosvar: svaret står ét sted i første skærm (ikke både linjen og kortet), og "Se svaret" virker.
// 3. Fuld Hjem med en ulæst besked uden video: linjen "Ny besked fra din coach" står stadig, én gang.
// Kør: E2E_VITE_PORT=5292 E2E_MOCK_PORT=8292 VITE_SUPABASE_URL=http://127.0.0.1:8292 node e2e/hjem-et-sted-4292.spec.mjs [foer|efter]
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const fase = process.argv[2] === 'foer' ? 'foer' : 'efter'
const BESKED = 'Flot uge. Husk at sove nok før fredag.'
const FOKUS = 'Hold brystet oppe i bunden'

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed({ besked = false, video = false } = {}) {
  const s = buildSeed({ withLogs: false, withAnalyzedVideo: video })
  s.tables.weeks[0].coach_note = 'Hold teknikken ren i squat. Skriv til mig, hvis knæet driller.'
  if (besked) s.tables.messages = [{ id: '42920000-0000-4000-8000-000000000004', athlete_id: ATHLETE_ID, sender_role: 'coach',
    content: BESKED, category: 'besked', read_at: null, read_by_coach: true, created_at: new Date(Date.now() - 36e5).toISOString() }]
  if (video) Object.assign(s.tables.video_analyses[0], { status: 'shared', athlete_seen_at: null, shared_at: new Date().toISOString(),
    athlete_feedback: { works: [{ text: 'Stangen holder sig tæt på kroppen' }], focus: [{ text: FOKUS }], next_set: [{ text: 'Pause et sekund i bunden' }] } })
  return s
}

async function logInd(browser, enkel) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(({ id, enkel }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    if (enkel) localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, { id: ATHLETE_ID, enkel })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  return { ctx, page, sidefejl }
}

// Synlige elementer, hvis top ligger i første skærm (over bundmenuen ved 844 px).
const iFoersteSkaerm = loc => loc.evaluateAll(els => els.filter(el => { const r = el.getBoundingClientRect()
  return r.height > 0 && r.top >= 0 && r.top < window.innerHeight - 60 }).length)

const vite = await startVite(); const browser = await launchBrowser()
try {
  // 1. Enkel visning, én ulæst besked.
  {
    const mock = createMockSupabase(seed({ besked: true })); await mock.listen(MOCK_PORT)
    const { ctx, page, sidefejl } = await logInd(browser, true)
    try {
      await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 30000 })
      await page.locator('[data-ny-besked]').first().waitFor({ state: 'visible', timeout: 20000 })
      await page.waitForTimeout(1500)
      const steder = page.locator('[data-ny-besked], [data-enkel-seneste="besked"]')
      const antal = await steder.count(), foerste = await iFoersteSkaerm(steder)
      console.log('MAAL enkel besked: steder', antal, 'i første skærm', foerste)
      kraev(antal === 1, `enkel: coachens besked står ét sted på Hjem (${antal})`)
      kraev(foerste === 1, 'enkel: beskeden står i første skærm')
      const tekst = (await steder.first().innerText()).replace(/\s+/g, ' ')
      kraev(/Ny besked fra din coach/.test(tekst) && tekst.includes(BESKED), `enkel: stedet siger "Ny besked" og viser teksten (${tekst})`)
      await page.screenshot({ path: join(DIR, `hjem-390-${fase}.png`), fullPage: false })
      await steder.first().click()
      kraev(await page.locator('[placeholder="Skriv en besked"]').waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false),
        'enkel: ét tryk åbner samtalen')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'enkel: ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `enkel: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }

  // 2. Fuld Hjem, ét ulæst videosvar og ingen ulæste beskeder.
  {
    const mock = createMockSupabase(seed({ video: true })); await mock.listen(MOCK_PORT)
    const { ctx, page, sidefejl } = await logInd(browser, false)
    try {
      await page.getByText('Coachen har svaret på din video').first().waitFor({ state: 'visible', timeout: 30000 })
      await page.waitForTimeout(1500)
      const steder = page.locator('[data-ny-besked], [data-video-svar]')
      const antal = await steder.count(), foerste = await iFoersteSkaerm(steder)
      console.log('MAAL fuld video: steder', antal, 'i første skærm', foerste)
      kraev(antal === 1, `fuld: videosvaret står ét sted på Hjem (${antal})`)
      kraev(foerste === 1, 'fuld: videosvaret står i første skærm')
      const kort = page.locator('[data-video-svar]')
      const tekst = (await kort.innerText().catch(() => '')).replace(/\s+/g, ' ')
      kraev(/Coachen har svaret på din video/i.test(tekst) && tekst.includes(FOKUS), `fuld: kortet siger at coachen har svaret og viser fokus (${tekst.slice(0, 120)})`)
      await page.screenshot({ path: join(DIR, `hjem-390-video-${fase}.png`), fullPage: false })
      await kort.getByRole('button', { name: 'Se svaret' }).click()
      await page.waitForTimeout(1500)
      kraev(/Fokus:\s*Hold brystet oppe/.test(await page.locator('body').innerText()), 'fuld: Se svaret åbner videofeedbacken')
      kraev(sidefejl.length === 0, `fuld: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }

  // 3. Fuld Hjem, ulæst besked uden video: linjen står uændret, én gang.
  {
    const mock = createMockSupabase(seed({ besked: true })); await mock.listen(MOCK_PORT)
    const { ctx, page, sidefejl } = await logInd(browser, false)
    try {
      const linje = page.locator('[data-ny-besked]')
      await linje.first().waitFor({ state: 'visible', timeout: 30000 })
      await page.waitForTimeout(1000)
      kraev(await linje.count() === 1 && /Ny besked fra din coach/.test(await linje.innerText()), 'fuld: "Ny besked fra din coach" står én gang')
      kraev(await iFoersteSkaerm(linje) === 1, 'fuld: linjen står i første skærm')
      kraev(sidefejl.length === 0, `fuld besked: ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close(); await mock.close().catch(() => {}) }
  }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: hjem et sted 4292')
