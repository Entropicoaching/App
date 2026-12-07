// ORDRE 3176: atletens skærme ved 390 px. Lister knapper under 44 x 44 px og tekst, der klippes eller flyder ud over kanten.
// Skærme: Hjem, pas, Kost (og Uge og indkøb), check-in, video (videocoachens ramme). Mock, Chromium, kun syntetiske data.
// Kør: E2E_VITE_PORT=5176 E2E_MOCK_PORT=8176 VITE_SUPABASE_URL=http://127.0.0.1:8176 node e2e/atlet-trykflader-390-3176.skaerm.mjs [udfil.json]
import { writeFileSync } from 'node:fs'
import { ATHLETE_USER, ATHLETE_ID, WEEK_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.argv[2] || 'outputs/_seneste/3176-fund.json'
const MIN = 44
const fund = []

// Kører i siden eller en ramme: returnerer små trykflader og klippet/udflydende tekst.
function revider(skaerm) {
  const vw = document.documentElement.clientWidth
  const synlig = el => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0 && !el.closest('[hidden],[aria-hidden="true"],[inert]')
  }
  const navn = el => (el.getAttribute('aria-label') || el.innerText || el.value || el.id || el.getAttribute('data-testid') || '').trim().replace(/\s+/g, ' ').slice(0, 50)
  const vej = el => {
    const dele = []
    for (let n = el; n && n.nodeType === 1 && dele.length < 3; n = n.parentElement) {
      const a = [...n.attributes].find(x => x.name.startsWith('data-'))
      dele.unshift(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (a ? `[${a.name}]` : ''))
    }
    return dele.join(' > ')
  }
  const ud = []
  const trykbare = 'button, a[href], summary, input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=checkbox], [role=switch]'
  for (const el of document.querySelectorAll(trykbare)) {
    if (!synlig(el)) continue
    if (el.matches('input[type=checkbox],input[type=radio]') && el.closest('label') && synlig(el.closest('label'))) {
      const l = el.closest('label').getBoundingClientRect()
      if (l.width >= 44 && l.height >= 44) continue
    }
    const r = el.getBoundingClientRect()
    if ((r.width < 44 || r.height < 44) && !(r.width <= 2 && r.height <= 2)) ud.push({ type: 'lille', skaerm, navn: navn(el), vej: vej(el), b: Math.round(r.width), h: Math.round(r.height) })
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!synlig(el) || el.closest('svg')) continue
    const r = el.getBoundingClientRect()
    if (r.right > vw + 1 || r.left < -1) {
      // ignorér ting inde i en vandret scroll-beholder
      let skjult = false
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') { skjult = true; break }
      }
      if (!skjult && el.children.length === 0 && (el.innerText || '').trim()) ud.push({ type: 'udenfor-kant', skaerm, navn: navn(el), vej: vej(el), venstre: Math.round(r.left), hoejre: Math.round(r.right), vw })
    }
    const cs = getComputedStyle(el)
    if ((el.innerText || '').trim() && el.children.length === 0) {
      const klipX = el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(cs.overflowX) && cs.textOverflow !== 'ellipsis' ? 'klippet-bredde' : null
      const klipY = el.scrollHeight > el.clientHeight + 2 && ['hidden', 'clip'].includes(cs.overflowY) ? 'klippet-hoejde' : null
      const ell = cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1 ? 'afkortet-med-prik' : null
      const t = (el.clientWidth <= 2 || el.clientHeight <= 2) ? null : (klipX || klipY || ell)
      if (t) ud.push({ type: t, skaerm, navn: navn(el), vej: vej(el), scroll: [el.scrollWidth, el.scrollHeight], boks: [el.clientWidth, el.clientHeight] })
    }
  }
  if (document.documentElement.scrollWidth > vw + 1) ud.push({ type: 'vandret-scroll', skaerm, navn: '', vej: 'html', scroll: [document.documentElement.scrollWidth], vw })
  return ud
}

async function tag(page, skaerm) {
  await page.waitForTimeout(500)
  const dele = [page, ...page.frames().filter(f => f !== page.mainFrame())]
  let n = 0
  for (const f of dele) {
    try {
      const r = await f.evaluate(revider, f === page ? skaerm : `${skaerm} (ramme)`)
      fund.push(...r); n += r.length
    } catch (e) { console.error('ramme sprunget over', e.message.slice(0, 80)) }
  }
  console.log(`${skaerm}: ${n} fund`)
}

async function login(page) {
  await page.goto(APP_URL)
  await page.evaluate(() => { try { localStorage.clear() } catch {} })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function ny(browser, seed, tilfoej) {
  const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' })
  const page = await ctx.newPage(); page.setDefaultTimeout(60000)
  page.on('pageerror', e => console.error('[pageerror]', e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  try { await tilfoej(page) } catch (e) { console.error('FEJL i forløb:', e.message.slice(0, 200)); fund.push({ type: 'forloeb-fejl', skaerm: '', navn: e.message.slice(0, 120) }) }
  finally { await ctx.close(); await mock.close().catch(() => {}) }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  try {
    // Hjem, pas, Kost, video
    const s1 = buildSeed({ withAnalyzedVideo: true }); kostPakkeTilAtlet(s1.tables)
    await ny(browser, s1, async page => {
      await login(page)
      await page.getByRole('button', { name: /Start dagens pas|Start næste pas/ }).first().waitFor({ state: 'visible', timeout: 25000 })
      const skip = page.getByRole('button', { name: /Spring over/ })
      if (await skip.count()) { await skip.first().click(); await page.waitForTimeout(400) }
      await tag(page, 'Hjem')
      const mere = page.locator('summary', { hasText: 'Mere i dag' }).first()
      if (await mere.count()) { await mere.click(); await tag(page, 'Hjem, Mere i dag åben') }
      const film = page.locator('[data-film-set]').first()
      if (await film.count()) {
        if (!(await film.isVisible())) await mere.click().catch(() => {})
        await film.click(); await page.locator('iframe').first().waitFor({ state: 'attached', timeout: 15000 })
        await page.frameLocator('iframe').first().locator('#athleteOpenVideoBtn').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
        await tag(page, 'Video')
        await page.reload(); await page.getByRole('button', { name: /Start dagens pas|Start næste pas/ }).first().waitFor({ state: 'visible', timeout: 25000 })
      }
      await page.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click()
      await page.getByText(/Sæt \d+ af \d+/).filter({ visible: true }).first().waitFor({ state: 'visible', timeout: 15000 })
      await tag(page, 'Pas')
      const klik = async (navn, tekst, exact = false) => {
        const k = page.getByRole('button', { name: navn, exact }).filter({ visible: true }).first()
        if (!(await k.count())) { console.log('ingen knap:', tekst); return false }
        await k.click().catch(() => {}); await tag(page, tekst); return true
      }
      for (const d of await page.locator('details > summary').filter({ visible: true }).all().catch(() => [])) { await d.click().catch(() => {}) }
      await tag(page, 'Pas, åbne detaljer')
      if (await klik(/Film sættet/, 'Pas, Film sættet')) await page.keyboard.press('Escape')
      await klik(/Tilføj oplevet anstrengelse/, 'Pas, RPE')
      const luk = page.getByRole('button', { name: 'Luk pas', exact: true })
      if (await luk.count()) await luk.first().click().catch(() => {})
      await page.waitForTimeout(600)
      await page.reload(); await page.getByRole('button', { name: 'Kost', exact: true }).first().waitFor({ state: 'visible', timeout: 30000 })
      await page.getByRole('button', { name: 'Hjem', exact: true }).first().click({ timeout: 5000 }).catch(() => {})
      await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ force: true })
      await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 20000 })
      await tag(page, 'Kost')
      await klik(/^Sæt mål$/, 'Kost, Sæt mål')
      await page.keyboard.press('Escape')
      await klik(/^Log mad$/, 'Kost, Log mad', true)
      await page.keyboard.press('Escape')
      if (await klik('Uge og indkøb', 'Kost, Uge og indkøb', true)) await page.locator('[data-din-uge]').waitFor({ timeout: 8000 }).catch(() => {})
      await tag(page, 'Kost, Uge og indkøb, Din uge')
      for (const d of await page.locator('details > summary').filter({ visible: true }).all().catch(() => [])) { await d.click().catch(() => {}) }
      await tag(page, 'Kost, Uge og indkøb, detaljer åbne')
      for (const navn of ['Program', 'Fremgang', 'Beskeder']) {
        await page.getByRole('button', { name: navn, exact: true }).first().click().catch(() => {}); await tag(page, navn)
      }
      await page.locator('[data-entropi2-bundnav] summary').first().click().catch(() => {}); await tag(page, 'Mere åben')
      for (const n of ['Volumen', 'Mobilitet']) {
        await page.getByRole('button', { name: n, exact: true }).filter({ visible: true }).first().click().catch(() => {}); await tag(page, n)
        await page.locator('[data-entropi2-bundnav] summary').first().click().catch(() => {})
      }
    })
    // Check-in: ét pas, springes over, så åbner formen selv
    const s2 = buildSeed({ now: new Date('2026-12-06T09:00:00Z') })
    const weekday = s2.tables.sessions[0].weekday
    s2.tables.sessions = [{ id: '55555555-3176-4176-8176-555555555501', week_id: WEEK_ID, title: 'Dag 1', session_order: 1, weekday, athlete_rating: null, athlete_comment: null }]
    s2.tables.exercises = [{ id: '66666666-3176-4176-8176-666666666601', session_id: '55555555-3176-4176-8176-555555555501', name: 'Øvelse 1', sets: 1, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 80 }]
    s2.tables.weekly_checkin_v1 = []
    await ny(browser, s2, async page => {
      await page.addInitScript(({ id }) => { localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1') }, { id: ATHLETE_ID })
      await page.clock.setFixedTime(new Date('2026-12-06T09:00:00Z'))
      await login(page)
      await page.getByRole('button', { name: /Start (dagens|næste) pas/ }).first().click()
      await page.getByText('Sæt 1 af 1', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
      await page.getByRole('button', { name: 'Spring sættet over' }).first().click()
      const bekr = page.getByRole('button', { name: /Spring over|Ja|Bekræft/ })
      await page.waitForTimeout(800)
      if (await bekr.count()) await bekr.last().click().catch(() => {})
      const luk = page.getByRole('button', { name: 'Luk pas', exact: true })
      await page.waitForTimeout(800)
      if (await luk.count()) await luk.first().click().catch(() => {})
      await page.locator('[data-checkin-aabner-selv]').waitFor({ state: 'visible', timeout: 15000 })
      await tag(page, 'Check-in')
    })
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
  writeFileSync(UD, JSON.stringify(fund, null, 1))
  const pr = {}; for (const f of fund) pr[f.type] = (pr[f.type] || 0) + 1
  console.log('I ALT', fund.length, JSON.stringify(pr), '->', UD)
}
main().catch(e => { console.error(e); process.exit(1) })
