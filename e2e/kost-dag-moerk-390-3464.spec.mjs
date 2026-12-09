// 3464: en hel kostdag i mørk tilstand ved 390 px (Entropi 2, Kost i dag): kopiér i går, fortryd, log et planmåltid (Frokost; planen har ikke morgenmad),
// ret mængde, fjern og fortryd, vand. Efter hvert trin: alle knapper kan ses (kontrast mod baggrund) og trykkes (ingen overlap).
// Kun syntetisk "Atlet W". Kør: E2E_VITE_PORT=5464 E2E_MOCK_PORT=8964 VITE_SUPABASE_URL=http://127.0.0.1:8964 node e2e/kost-dag-moerk-390-3464.spec.mjs
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, APP_URL } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'

const MOBILE = { width: 390, height: 844 }
const UD = process.env.UD_MAPPE || join(import.meta.dirname, '..', 'plan', '3464')
mkdirSync(UD, { recursive: true })
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uuid = n => `34640000-0000-4000-8000-${String(n).padStart(12, '0')}`

function seed() {
  const s = ugeSeed()
  const gaar = plus(s.today, -1)
  s.tables.meal_logs = (s.tables.meal_logs ?? []).filter(r => r.athlete_id !== ATHLETE_ID)
  s.tables.meal_logs.push(
    { id: uuid(1), athlete_id: ATHLETE_ID, date: gaar, meal: 'Syntetisk morgenmad', kcal: 520, protein: 32, carb: 70, fat: 12, created_at: `${gaar}T07:00:00Z` },
    { id: uuid(2), athlete_id: ATHLETE_ID, date: gaar, meal: 'Syntetisk frokost', kcal: 710, protein: 48, carb: 80, fat: 18, created_at: `${gaar}T12:00:00Z` })
  return s
}

// Kører i siden: alle synlige knapper og felter i regionen. Kontrast = tekst mod nærmeste dækkende baggrund (WCAG), mindst 3:1 (4.5 for lille tekst).
function maalKnapper(regionSelector) {
  const region = document.querySelector(regionSelector)
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 } }
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 })
  const baggrund = el => {
    const lag = []
    for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { lag.push(c); if (c.a >= 1) break } }
    let b = { r: 0, g: 0, b: 0, a: 1 }
    if (!(lag.length && lag.at(-1).a >= 1)) { const sideBg = parse(getComputedStyle(document.body).backgroundColor); if (sideBg && sideBg.a > 0) b = over(sideBg, b) }
    for (const c of lag.reverse()) b = over(c, b)
    return b
  }
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b) }
  const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const out = []
  for (const el of region.querySelectorAll('button, input, select')) {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect()
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) continue
    const navn = el.getAttribute('aria-label') || el.innerText?.trim() || el.placeholder || el.tagName
    const bg = baggrund(el)
    const fg = parse(cs.color)
    const tekst = el.tagName === 'BUTTON' ? el.innerText.trim() : (el.value || el.placeholder || '')
    const fgOver = fg ? over(fg, bg) : null
    out.push({ navn, disabled: el.disabled === true, x: r.x, y: r.y, w: r.width, h: r.height,
      kontrast: tekst && fgOver ? Math.round(kontrast(fgOver, bg) * 100) / 100 : null,
      stor: parseFloat(cs.fontSize) >= 18.66 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700) })
  }
  return out
}

async function tjek(page, navn, hvor) {
  const liste = await page.evaluate(maalKnapper, '[data-kost-i-dag]')
  krav(liste.length > 0, `${hvor}: ingen knapper fundet`)
  const fejl = []
  for (const k of liste) {
    if (k.x < -0.5 || k.x + k.w > MOBILE.width + 0.5) fejl.push(`${k.navn}: uden for 390 px (x=${k.x.toFixed(0)}, b=${k.w.toFixed(0)})`)
    if (!k.disabled && k.kontrast != null && k.kontrast < (k.stor ? 3 : 4.5)) fejl.push(`${k.navn}: kontrast ${k.kontrast}:1`)
    if (k.disabled && k.kontrast != null && k.kontrast < 2) fejl.push(`${k.navn} (slået fra): kontrast ${k.kontrast}:1`)
  }
  for (let i = 0; i < liste.length; i++) for (let j = i + 1; j < liste.length; j++) {
    const a = liste[i], b = liste[j]
    const dx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), dy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
    if (dx > 1 && dy > 1) fejl.push(`overlap: ${a.navn} og ${b.navn}`)
  }
  // Trykbar: midten af hver knap, der ikke er slået fra, rammer knappen selv (intet ligger oven på), når den er rullet frem.
  for (const k of liste.filter(x => !x.disabled)) {
    const loc = page.locator('[data-kost-i-dag]').locator(`[aria-label="${k.navn}"], button:text-is("${k.navn}")`).first()
    if (await loc.count() === 0) continue
    const ok = await loc.evaluate(el => { el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!top && (el === top || el.contains(top) || top.contains(el)) })
    if (!ok) fejl.push(`${k.navn}: dækket, kan ikke trykkes`)
  }
  await page.screenshot({ path: join(UD, `3464-${navn}.png`) })
  krav(fejl.length === 0, `${hvor} (${navn}): ${fejl.join('; ')}`)
  krav(await page.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, `${hvor}: vandret scroll på 390 px`)
  return { knapper: liste.length, minKontrast: Math.min(...liste.filter(k => !k.disabled && k.kontrast != null).map(k => k.kontrast)), maalt: liste.filter(k => k.kontrast != null).length }
}

const vite = await startVite(), browser = await launchBrowser(), errors = []
let fejl = null
const s = seed(), mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
try {
  await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), page = await ctx.newPage()
  page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(240000)
  page.on('pageerror', err => errors.push(err.message))
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  krav(await page.evaluate(() => document.documentElement.getAttribute('data-tema')) !== 'lys', 'siden skulle være i mørk tilstand')
  const idag = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === s.today)
  const vent = async (f, tekst) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < 15000) await page.waitForTimeout(250); krav(f(), tekst) }
  const trin = []
  const gennemfoer = async (navn, hvor) => { trin.push({ navn, ...await tjek(page, navn, hvor) }) }

  await kost.getByRole('button', { name: /^(Alt fra i går \(2\)|Spis som i går)/ }).waitFor({ timeout: 30000 }).catch(async e => { await page.screenshot({ path: join(UD, '3464-fejl-start.png') }); throw e })
  await gennemfoer('1-start', 'Start')

  // Kopiér i går, og fortryd.
  await kost.getByRole('button', { name: /^(Alt fra i går \(2\)|Spis som i går)/ }).click()
  await kost.getByText('2 måltider fra i går gemt.').waitFor({ timeout: 15000 })
  await vent(() => idag().length === 2, 'Alt fra i går skulle give to rækker')
  await gennemfoer('2-kopieret', 'Efter Alt fra i går')
  await kost.getByRole('button', { name: 'Fortryd', exact: true }).click()
  await kost.getByText('2 måltider fra i går er fortrudt.').waitFor({ timeout: 10000 })
  await vent(() => idag().length === 0, 'Fortryd skulle fjerne begge rækker')
  await gennemfoer('3-fortrudt', 'Efter Fortryd')

  // Frokost fra planen.
  const morgen = kost.getByRole('button', { name: 'Frokost: spist som planlagt' })
  await morgen.waitFor({ timeout: 15000 })
  await morgen.click()
  await vent(() => idag().some(r => r.meal === 'Frokost'), 'Frokost skulle gemmes')
  await kost.getByRole('button', { name: 'Ret mængde: Frokost' }).waitFor({ timeout: 15000 })
  await gennemfoer('4-frokost', 'Efter Frokost')

  // Ret mængden.
  await kost.getByRole('button', { name: 'Ret mængde: Frokost' }).click()
  const felt = kost.getByLabel('Ny mængde Frokost')
  await felt.waitFor({ timeout: 10000 })
  await felt.fill('150')
  await gennemfoer('5-ret-aaben', 'Ret mængde åben')
  await kost.getByRole('button', { name: 'Gem Frokost' }).click()
  await vent(() => idag().filter(r => r.meal.startsWith('Frokost')).length === 1, 'Ret skulle ikke lave en ny række')
  await page.waitForTimeout(800)
  await gennemfoer('6-rettet', 'Efter ret')

  // Fjern og fortryd.
  const fjern = kost.getByRole('button', { name: /^Fjern måltid: Frokost/ })
  await fjern.click()
  await kost.getByRole('button', { name: 'Fortryd', exact: true }).waitFor({ timeout: 10000 })
  await gennemfoer('7-fjernet', 'Efter Fjern')
  await kost.getByRole('button', { name: 'Fortryd', exact: true }).click()
  await vent(() => idag().some(r => r.meal.startsWith('Frokost')), 'Fortryd skulle lægge frokosten tilbage')
  await page.waitForTimeout(800)
  await gennemfoer('8-tilbage', 'Efter fortryd af Fjern')

  // Vand.
  await kost.locator('[aria-label="Drukket 250 ml vand"]').first().click()
  await page.getByText(/250( af [\d.]+)? ml/).first().waitFor({ timeout: 15000 })
  await gennemfoer('9-vand', 'Efter vand')

  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log(JSON.stringify({ ok: true, trin }))
  await ctx.close()
} catch (e) { fejl = e } finally { await browser.close(); await vite.stop(); await mock.close?.() }
if (fejl) { console.error(fejl); process.exitCode = 1 }
