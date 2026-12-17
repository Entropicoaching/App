// ORDRE 4359 (Marc 15. dec.: "notifikationer fungere ikke som de skal og kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"):
// coachens × på en video gemmes i video_analyses.coach_dismissed_at, så videoen og tallet er væk på alle enheder.
// To enheder = to browserkontekster med hver sin localStorage, samme coach. × på enhed A, genindlæs enhed B: tallet er 0 og videoen væk.
// Mock, Chromium, 390x844. Hvert trin OK/FEJL.
// Kør: node e2e/coach-video-kryds-4359.spec.mjs [billedmappe]
process.env.E2E_VITE_PORT ||= '5459'
process.env.E2E_MOCK_PORT ||= '8459'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { ATHLETE_ID, COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BILLEDER = process.argv[2] || null
const VIDEO = 'dddddddd-4359-4359-8359-0000000000a1'
const seed = buildSeed({ withLogs: true })
seed.tables.video_analyses ||= []
seed.tables.video_analyses.push({ id: VIDEO, athlete_id: ATHLETE_ID, athlete_name: 'Testatlet', source_mode: 'athlete_submission', status: 'draft',
  schema_version: 3, schema_v: 3, lift: 'squat', created_at: new Date(Date.now() - 3600e3).toISOString() })
// Coachens push er slået til, så appikonets tal følger indbakken (4242).
seed.tables.coach_push_v1 = [{ coach_id: COACH_USER.id, aktiv: true, video: true, besked: true, checkin_smerte: true, smerte_graense: 5, stille_fra: null, stille_til: null }]
seed.tables.coach_push_enheder_v1 = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const billede = async (page, navn) => { if (BILLEDER) await page.screenshot({ path: `${BILLEDER}/${navn}.png` }) }
const flad = t => String(t || '').replace(/\s+/g, ' ').trim()

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

async function enhed() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    window.__ikontal = null
    navigator.setAppBadge = async n => { window.__ikontal = Number(n) || 0 }
    navigator.clearAppBadge = async () => { window.__ikontal = 0 }
  })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(2500)
  return { ctx, page, sidefejl }
}
const navTal = page => page.evaluate(() => {
  const knapper = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent && /indbakke|briefing/i.test(b.textContent))
  const tal = knapper.flatMap(b => [...b.querySelectorAll('span')].map(s => s.textContent.trim())).filter(t => /^\d+$/.test(t)).map(Number)
  return tal.length ? Math.max(...tal) : 0
})
const ikonTal = page => page.evaluate(() => window.__ikontal)
async function tilIndbakke(page) {
  const nav = page.locator('nav').filter({ hasText: /Indbakke|Briefing/i }).last()
  await nav.getByRole('button', { name: /Indbakke|Briefing/i }).first().click()
  await page.locator('h1', { hasText: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
  await page.waitForTimeout(1500)
}
const videoRaekke = page => page.locator(`main [data-coach-action="video-${VIDEO}"]`)
const tal = []

try {
  const A = await enhed(), B = await enhed()
  try {
    await tilIndbakke(A.page); await tilIndbakke(B.page)
    for (const [navn, e] of [['A', A], ['B', B]]) {
      const n = await navTal(e.page), ikon = await ikonTal(e.page), raekker = await videoRaekke(e.page).count()
      tal.push([`start ${navn}`, n, ikon, raekker])
      kraev(n === 1 && ikon === 1 && raekker > 0, `start enhed ${navn}: faneblad 1, appikon 1, videoen står (${n}, ${ikon}, ${raekker})`)
    }

    // × på enhed A.
    const kryds = A.page.locator(`main [data-coach-fjern="video-${VIDEO}"]`).first()
    const harKryds = await kryds.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)
    kraev(harKryds, 'enhed A: videorækken har ×')
    if (harKryds) await kryds.click()
    await A.page.waitForTimeout(9500) // Fortryd-vinduet (8 s) udløber
    const nA = await navTal(A.page), ikonA = await ikonTal(A.page)
    tal.push(['A efter ×', nA, ikonA])
    kraev(nA === 0 && ikonA === 0, `enhed A efter ×: faneblad 0 og appikon 0 (${nA}, ${ikonA})`)
    const raekke = mock.table('video_analyses').find(v => v.id === VIDEO)
    kraev(Boolean(raekke?.coach_dismissed_at), `databasen: video_analyses.coach_dismissed_at er sat (${raekke?.coach_dismissed_at ?? 'tom'})`)
    kraev(raekke?.status === 'draft', 'databasen: videoens status er uændret (draft)')

    // Enhed B genindlæses: tallet er 0 og videoen væk.
    await B.page.reload({ timeout: 90000 })
    await B.page.getByText(/Kræver dig i dag|Indbakke/).first().waitFor({ timeout: 30000 })
    await B.page.waitForTimeout(3000)
    await tilIndbakke(B.page)
    const nB = await navTal(B.page), ikonB = await ikonTal(B.page), raekkerB = await videoRaekke(B.page).count()
    tal.push(['B genindlæst', nB, ikonB, raekkerB])
    kraev(nB === 0, `enhed B genindlæst: fanebladets tal er 0 (${nB})`)
    kraev(ikonB === 0 || ikonB === null, `enhed B genindlæst: appikonet har intet tal (${ikonB})`)
    kraev(raekkerB === 0, `enhed B genindlæst: videoen er væk fra Indbakke (${raekkerB})`)
    kraev(/Intet venter på dig/.test(flad(await B.page.locator('main[data-entropi2-coach]').innerText())), 'enhed B: Indbakke siger "Intet venter på dig lige nu."')
    await billede(B.page, '1-enhed-b-genindlaest-390')
    kraev(await B.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning ved 390 px')
    kraev(A.sidefejl.length + B.sidefejl.length === 0, `ingen sidefejl ${[...A.sidefejl, ...B.sidefejl].join('; ')}`)
  } finally { await A.ctx.close(); await B.ctx.close() }
} catch (error) {
  console.error(error); fejl++
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.()
}
console.log('TAL', JSON.stringify(tal))
console.log(fejl ? `coach-video-kryds-4359: ${fejl} FEJL` : 'coach-video-kryds-4359: PASS')
process.exitCode = fejl ? 1 : 0
