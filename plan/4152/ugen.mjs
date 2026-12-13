// Ordre 4152: atletens uge ende til ende i mock på 390 px. Tæller tryk og tager skærmbilleder.
// Kørsel (fra klonens rod): node plan/4152/ugen.mjs [foer|efter] [scenarie]
// Egne porte, headless Chromium, syntetisk atlet og syntetisk kostuge. Ingen skrivning i src.
import { createMockSupabase } from '../../e2e/mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID } from '../../e2e/fixtures.mjs'
import { createPlanSnapshot } from '../../src/entropi2/kostplan/planSnapshot.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

const FASE = process.argv[2] || 'foer'
const KUN = process.argv[3] || null
process.env.E2E_VITE_PORT = process.env.E2E_VITE_PORT || '5482'
process.env.E2E_MOCK_PORT = process.env.E2E_MOCK_PORT || '8752'
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { startVite, launchBrowser, MOCK_PORT, APP_URL } = await import('../../e2e/harness.mjs')

const ROD = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const OUT = `${ROD}skaermbilleder/${FASE}`
mkdirSync(OUT, { recursive: true })

const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const cphDag = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(date)
const uuid = (p, n) => `4152000${p}-0000-4000-8000-${String(n).padStart(12, '0')}`
const food = (id, name) => ({ id, name, preparation: 'syntetisk', basisGrams: 100, nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const AFTEN = ['hh-bolognese', 'hh-thai-karry-kylling', 'hh-hakkeboef', 'hh-shawarma-bowl', 'hh-fajitas-okse', 'hh-ovnlaks', 'hh-chili-con-carne']

// Seed: ét træningspas på dagen (buildSeed) plus en godkendt kostuge mandag til søndag omkring "now".
function seed(now) {
  const s = buildSeed({ now })
  const t = s.tables
  for (const n of ['meal_logs', 'weight_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen', 'nutrition_targets_v1']) t[n] = t[n] ?? []
  for (const a of t.athletes ?? []) if (a.id === ATHLETE_ID) Object.assign(a, { name: 'Atlet W', kcal_target: 2600, protein_target: 160, age: 30, bodyweight: 80, goal: 'maintain' })
  const today = cphDag(now), dow = new Date(today + 'T00:00:00Z').getUTCDay(), monday = plus(today, -((dow + 6) % 7))
  for (let i = 0; i < 7; i++) {
    const d = plus(monday, i), planId = uuid(1, i + 1), verId = uuid(2, i + 1)
    const snap = createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
      { name: 'Kl. 08:00 · Morgenmad', portions: [{ grams: 250, food: food('syn:m' + i, 'Havregrød ' + (i + 1)) }] },
      { name: 'Kl. 12:00 · Frokost', portions: [{ grams: 300, food: food('syn:f' + i, 'Rugbrød frokost ' + (i + 1)) }] },
      { name: 'Kl. 18:30 · Aftensmad', portions: [{ grams: 400, food: food('syn:a' + i, 'Aftensret ' + (i + 1)) }] },
      { name: 'Kl. 15:30 · Mellemmåltid', portions: [{ grams: 150, food: food('syn:s' + i, 'Skyr ' + (i + 1)) }] }] })
    t.kostplan_v1_plans.push({ id: planId, athlete_id: ATHLETE_ID, valid_from: d, status: 'godkendt' })
    t.kostplan_v1_versions.push({ id: verId, plan_id: planId, version_no: 1, effective_from: d, portion_guidance: null, basis_as_of: plus(d, -3), rationale: 'syntetisk 4152',
      calculation_basis: { opskrift_ids: [null, null, i === 6 ? null : AFTEN[i], null] }, ...structuredClone(snap) })
    t.kostplan_v1_approvals.push({ version_id: verId, plan_id: planId, athlete_id: ATHLETE_ID, approved_at: plus(monday, -1) + 'T10:00:00.000001Z', approval_kind: 'coach' })
  }
  return { users: s.users, tables: structuredClone(t), today, monday }
}

const rapport = { fase: FASE, scenarier: {} }
let aktuelt = null
const log = (...a) => { const linje = a.join(' '); console.log(linje); aktuelt?.linjer.push(linje) }

// Tryk: ét tryk pr. klik. Tastning tælles ikke som tryk, men noteres.
async function tryk(page, locator, navn) {
  await locator.first().click({ timeout: 20000 })
  aktuelt.tryk++
  log(`  tryk ${aktuelt.tryk}: ${navn}`)
  await page.waitForTimeout(400)
}
const nyHandling = navn => { aktuelt.handlinger.push({ navn, fra: aktuelt.tryk }); log(`- ${navn}`) }
const slutHandling = (note = '') => { const hnd = aktuelt.handlinger.at(-1); hnd.tryk = aktuelt.tryk - hnd.fra; hnd.note = note; log(`  => ${hnd.tryk} tryk ${note}`) }

async function billede(page, navn, full = true) {
  const sti = `${OUT}/${aktuelt.navn}-${navn}.png`
  await page.screenshot({ path: sti, fullPage: full })
  log(`  billede: ${sti.slice(ROD.length)}`)
}

// Synlige knapper, links, folder og felter: navn og om de er i første skærm (y < 844).
async function synlige(page, hvad = '') {
  const liste = await page.evaluate(() => [...document.querySelectorAll('button, summary, a, input, select, [role=tab]')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' })
    .map(el => { const r = el.getBoundingClientRect(); const navn = (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 60)
      return `${Math.round(r.top + window.scrollY)}:${el.tagName.toLowerCase()}${el.disabled ? '(x)' : ''} ${navn}` }))
  log(`  synlige ${hvad}: ${liste.length}`); for (const l of liste) log('    ' + l)
  return liste
}

async function login(page) {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator('[data-entropi2-home]').waitFor({ timeout: 60000 })
  const spring = page.getByRole('button', { name: /Spring guiden over/ })
  if (await spring.count()) await spring.first().click()
  await page.waitForTimeout(2500)
}

async function hjem(page) { await tryk(page, page.getByRole('button', { name: 'Hjem', exact: true }), 'Hjem (bundmenu)') }

// Scenarier: now er den faste klokke i browseren. Mock-serveren bruger samme uge.
const SCENARIER = {
  async 'mandag-morgen'(page) {
    await billede(page, '01-hjem'); await synlige(page, 'Hjem')
    log('  kosttal på Hjem: ' + (await page.locator('[data-hjem-kost-tal]').first().innerText().catch(() => '(ingen)')))
    log('  vægtfelt top: ' + await page.evaluate(() => Math.round(document.querySelector('[data-u5-weight] input')?.getBoundingClientRect().top ?? -1)) + ' px, Udfyld dagsform top: ' + await page.evaluate(() => Math.round([...document.querySelectorAll('button')].find(b => b.textContent === 'Udfyld dagsform')?.getBoundingClientRect().top ?? -1)) + ' px')
    nyHandling('Vejning fra Hjem')
    const vaegt = page.locator('[data-entropi2-home] input[aria-label*="Vægt" i], [data-entropi2-home] input[inputmode="decimal"]').first()
    if (await vaegt.count() && await vaegt.isVisible()) {
      await tryk(page, vaegt, 'vægtfelt'); await vaegt.fill('80,4'); log('  tastning: 80,4')
      const gem = page.locator('[data-entropi2-home] button').filter({ hasText: /^Gem( vægt| [\d,]+ kg)?$/ }).first()
      if (await gem.count()) await tryk(page, gem, await gem.innerText()); else log('  ingen Gem-knap fundet; synlige:'), await synlige(page)
      await page.waitForTimeout(1500); await billede(page, '02-vejet', false)
      slutHandling()
    } else { log('  intet vægtfelt synligt på Hjem'); await synlige(page); slutHandling('(ikke muligt)') }
    nyHandling('Dagsform fra Hjem')
    await tryk(page, page.getByRole('button', { name: 'Udfyld dagsform' }), 'Udfyld dagsform')
    await billede(page, '03-dagsform-aaben', false)
    for (const felt of ['Energi', 'Motivation', 'Stress', 'Ømhed']) await tryk(page, page.locator(`[data-home-quick-logs] button[aria-label="${felt} 4"]`), `${felt} 4`)
    await tryk(page, page.locator('[data-home-quick-logs] button[type="submit"]'), 'Gem dagsform')
    await page.waitForTimeout(1500); await billede(page, '04-dagsform-gemt', false)
    slutHandling()
    nyHandling('Se dagens måltider')
    await synlige(page, 'Hjem efter logning')
    await tryk(page, page.getByRole('button', { name: 'Kost', exact: true }), 'Kost (bundmenu)')
    await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 60000 }); await page.waitForTimeout(1500)
    await billede(page, '05-kost-i-dag'); await synlige(page, 'Kost')
    slutHandling('(dagens måltider står i Kost i dag)')
    nyHandling('Ugens måltider fra Kost i dag')
    const kse = page.locator('[data-kost-se-ugen]')
    if (await kse.count()) { await tryk(page, kse, 'Ugens måltider'); await page.waitForTimeout(900)
      log('  Ugen øverst i vinduet: ' + await page.evaluate(() => Math.round(document.querySelector('[data-uge-overblik]')?.getBoundingClientRect().top ?? -1)) + ' px')
      await billede(page, '05b-ugen-rullet-frem', false); slutHandling() }
    else { log('  ingen knap Ugens måltider i Kost i dag; Ugen ligger ' + await page.evaluate(() => Math.round(document.querySelector('[data-uge-overblik]')?.getBoundingClientRect().top ?? -1)) + ' px nede'); slutHandling('(kun ved lang rulning)') }
    nyHandling('Se opskrift på aftensmaden')
    const op = page.getByRole('button', { name: /Aftensmad: Se opskrift/ }).or(page.locator('summary[aria-label*="Aftensmad"]'))
    if (await op.count()) { await op.first().scrollIntoViewIfNeeded(); await tryk(page, op, 'Se opskrift (aftensmad)'); await billede(page, '06-opskrift'); slutHandling() }
    else { log('  ingen Se opskrift for aftensmad'); slutHandling('(ikke fundet)') }
    nyHandling('Indkøb')
    const uge = page.getByRole('button', { name: /Uge og indkøb/ })
    if (await uge.count()) { await tryk(page, uge, 'Uge og indkøb'); await page.waitForTimeout(1200); await billede(page, '07-uge-og-indkoeb'); await synlige(page, 'Uge og indkøb') }
    const ind = page.getByRole('button', { name: /^Indkøb/ }).or(page.locator('summary').filter({ hasText: /Indkøb/ }))
    if (await ind.count()) { await ind.first().scrollIntoViewIfNeeded(); await tryk(page, ind, 'Indkøb'); await page.waitForTimeout(1000); await billede(page, '08-indkoeb') }
    slutHandling()
  },
  async 'traeningsdag'(page) {
    nyHandling('Se dagens træning')
    await billede(page, '01-hjem', false)
    const ov = page.locator('[data-home-session-details] summary')
    if (await ov.count()) { await tryk(page, ov, 'Se øvelser og coachnoter'); await billede(page, '02-oevelser', false); slutHandling() } else { slutHandling('(ingen fold)') }
    nyHandling('Start pas og log første sæt')
    await tryk(page, page.getByRole('button', { name: 'Start dagens pas' }), 'Start dagens pas')
    await page.waitForTimeout(2000); await billede(page, '03-pas-aabent', false); await synlige(page, 'passet')
    await page.locator('[data-field="weight"]').first().click(); aktuelt.tryk++; log(`  tryk ${aktuelt.tryk}: vægtfelt`)
    await page.locator('[data-field="weight"]').first().fill('80'); log('  tastning: 80')
    await page.locator('[data-field="reps"]').first().click(); aktuelt.tryk++; log(`  tryk ${aktuelt.tryk}: reps-felt`)
    await page.locator('[data-field="reps"]').first().fill('5'); log('  tastning: 5')
    await tryk(page, page.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }), 'Gem sæt')
    await page.waitForTimeout(1200); await billede(page, '04-saet-logget', false)
    slutHandling()
    nyHandling('Film sættet')
    await synlige(page, 'efter sæt')
    const film = page.getByRole('button', { name: /Film/ })
    if (await film.count()) { await tryk(page, film, await film.first().innerText()); await page.waitForTimeout(1500); await billede(page, '05-film', false); await synlige(page, 'film') ; slutHandling() }
    else slutHandling('(ingen filmknap i passet)')
    const luk = page.getByRole('button', { name: /^(Luk|Luk pas|Tilbage)$/ })
    if (await luk.count()) await tryk(page, luk, 'Luk')
  },
  async 'aften'(page) {
    nyHandling('Alt som planlagt')
    await billede(page, '01-hjem'); await synlige(page, 'Hjem aften')
    await tryk(page, page.getByRole('button', { name: 'Kost', exact: true }), 'Kost (bundmenu)')
    await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ timeout: 60000 }); await page.waitForTimeout(1500)
    await billede(page, '02-kost-aften'); await synlige(page, 'Kost aften')
    const alt = page.getByRole('button', { name: /^Alt som planlagt/ })
    if (await alt.count()) { await tryk(page, alt, await alt.first().innerText()); await page.waitForTimeout(2500); await billede(page, '03-alt-planlagt'); slutHandling() }
    else slutHandling('(ingen Alt som planlagt)')
    nyHandling('Anden mængde på et måltid')
    await synlige(page, 'efter Alt som planlagt')
    const ret = page.getByRole('button', { name: /^Ret mængde:/ })
    if (await ret.count()) {
      await ret.first().scrollIntoViewIfNeeded(); await tryk(page, ret, await ret.first().getAttribute('aria-label'))
      const felt = page.getByRole('textbox', { name: /^Ny mængde/ }); await felt.first().click(); aktuelt.tryk++; log(`  tryk ${aktuelt.tryk}: Ny mængde-felt`); await felt.first().fill('300'); log('  tastning: 300')
      await tryk(page, page.getByRole('button', { name: /^Gem / }), 'Gem mængde'); await page.waitForTimeout(2000); await billede(page, '04-anden-maengde'); slutHandling()
    } else slutHandling('(ingen Ret mængde)')
    nyHandling('Hjem efter aftenens kost: hvad ses')
    await hjem(page); await page.waitForTimeout(2500); await billede(page, '05-hjem-efter'); await synlige(page, 'Hjem efter kost')
    log('  kosttal på Hjem: ' + (await page.locator('[data-hjem-kost-tal]').first().innerText().catch(() => '(ingen)')))
    log('  I dag-kortets tekst: ' + (await page.locator('[data-u5-today]').first().innerText().catch(() => '(intet kort)')).replace(/\s+/g, ' ').slice(0, 200))
    slutHandling()
    nyHandling('Se ugens måltider fra Hjem')
    const seUgen = page.locator('[data-hjem-se-ugen]')
    if (await seUgen.count()) { await seUgen.first().scrollIntoViewIfNeeded(); await tryk(page, seUgen, 'Se ugens måltider'); await page.locator('[data-uge-overblik]').waitFor({ timeout: 30000 }); await page.waitForTimeout(3500)
      log('  Ugen øverst i vinduet: ' + await page.evaluate(() => Math.round(document.querySelector('[data-uge-overblik]')?.getBoundingClientRect().top ?? -1)) + ' px')
      await billede(page, '06-ugen-fra-hjem', false); slutHandling() }
    else { log('  ingen Se ugens måltider på Hjem'); await tryk(page, page.getByRole('button', { name: 'Kost', exact: true }), 'Kost (bundmenu)'); await page.locator('[data-uge-overblik]').waitFor({ timeout: 30000 })
      log('  Ugen ligger ' + await page.evaluate(() => Math.round(document.querySelector('[data-uge-overblik]')?.getBoundingClientRect().top ?? -1)) + ' px nede'); slutHandling('(plus lang rulning)') }
  },
  async 'soendag'(page) {
    nyHandling('Ugens check-in')
    await billede(page, '01-hjem'); await synlige(page, 'Hjem søndag')
    const aabner = page.locator('[data-home-checkin-aabner], [data-checkin-aabner]')
    const mere = page.locator('[data-home-mere] > summary')
    if (!(await page.getByRole('button', { name: /check-in/i }).count())) await tryk(page, mere, 'Mere i dag')
    await synlige(page, 'Mere i dag')
    const ci = page.getByRole('button', { name: /check-in|Ugens check/i })
    if (await ci.count()) { await ci.first().scrollIntoViewIfNeeded(); await tryk(page, ci, await ci.first().innerText()) } else log('  ingen check-in-knap; åbner: ' + await aabner.count())
    await page.waitForTimeout(1200); await billede(page, '02-checkin-aaben'); await synlige(page, 'check-in')
    for (const felt of ['Energi', 'Stress', 'Smerte']) { const k = page.locator(`button[aria-label="${felt} 3"], button[aria-label="${felt}: 3"]`); if (await k.count()) await tryk(page, k, `${felt} 3`) }
    const send = page.getByRole('button', { name: /Send til coach|^Send$/ })
    if (await send.count()) { await send.first().scrollIntoViewIfNeeded(); await tryk(page, send, await send.first().innerText()); await page.waitForTimeout(1500); await billede(page, '03-checkin-sendt') }
    slutHandling()
    nyHandling('Ugens kost (Ugen)')
    await tryk(page, page.getByRole('button', { name: 'Kost', exact: true }), 'Kost (bundmenu)')
    await page.locator('[data-uge-overblik]').waitFor({ timeout: 60000 }).catch(() => log('  intet [data-uge-overblik]'))
    await page.waitForTimeout(1500); await billede(page, '04-kost-ugen')
    const sec = page.locator('[data-uge-overblik]')
    if (await sec.count()) { await sec.scrollIntoViewIfNeeded(); await sec.screenshot({ path: `${OUT}/${aktuelt.navn}-05-ugen-udsnit.png` }); log('  billede: ugen-udsnit') }
    slutHandling()
  },
}
// Fast klokke pr. scenarie (Europe/Copenhagen). Søndag er i dag (13. dec. 2026), mandag er ugens mandag.
const idag = cphDag(new Date()), dowI = new Date(idag + 'T00:00:00Z').getUTCDay(), mandag = plus(idag, -((dowI + 6) % 7))
const KLOKKE = { 'mandag-morgen': `${mandag}T07:30:00+01:00`, traeningsdag: `${plus(mandag, 2)}T17:00:00+01:00`, aften: `${mandag}T19:30:00+01:00`, soendag: `${plus(mandag, 6)}T18:00:00+01:00` }

const browser = await launchBrowser()
const fejl = []
for (const navn of Object.keys(SCENARIER)) {
  if (KUN && KUN !== navn) continue
  const now = new Date(KLOKKE[navn])
  aktuelt = { navn, tryk: 0, handlinger: [], linjer: [], klokke: KLOKKE[navn] }
  rapport.scenarier[navn] = aktuelt
  log(`\n## ${navn} (${KLOKKE[navn]})`)
  const sd = seed(now)
  const mock = createMockSupabase({ users: sd.users, tables: sd.tables }); await mock.listen(MOCK_PORT)
  const vite = await startVite()
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(30000)
  page.on('pageerror', e => fejl.push(`${navn}: ${e.message}`))
  try {
    await page.clock.setFixedTime(now)
    await login(page)
    await SCENARIER[navn](page)
  } catch (e) { aktuelt.fejl = String(e?.stack || e); log('  FEJL: ' + String(e).slice(0, 400)); await page.screenshot({ path: `${OUT}/${navn}-FEJL.png`, fullPage: true }).catch(() => {}) }
  finally { await ctx.close(); await vite.stop(); await mock.close?.() }
}
await browser.close()
rapport.browserfejl = fejl
writeFileSync(`${ROD}ugen-${FASE}${KUN ? '-' + KUN : ''}.json`, JSON.stringify(rapport, null, 1))
console.log('\nFÆRDIG', FASE, Object.entries(rapport.scenarier).map(([n, s]) => `${n}: ${s.handlinger.map(h => `${h.navn}=${h.tryk ?? '?'}`).join(', ')}`).join('\n'))
process.exit(0)
