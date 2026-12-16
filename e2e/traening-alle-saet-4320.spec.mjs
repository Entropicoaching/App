// ORDRE 4320: "Alle sæt ✓" på sættenes linje ved 4 og 5 sæt, fri af "Pas lavet", og top set-linjen (4300) også i Program-fanen
// i enkel visning (mock, opdigtet løfter med 3 ugers sætlog, 390 × 844).
// Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt ... klikke en helt øvelse af på en gang".
// Bygger på 4296 (enkel-loefter-4296) og 4307 (traeningsdag-samlet-4307).
// Kør: E2E_VITE_PORT=5320 E2E_MOCK_PORT=8320 VITE_SUPABASE_URL=http://127.0.0.1:8320 node e2e/traening-alle-saet-4320.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, EXERCISE_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })

// Toppen før første øvelse målt på traeningsdag-samlet-4307 (eb8f6687): første kort starter her (px fra sidens top).
const TOP_FOER = Number(process.env.E2E_TOP_FOER || 0)

let fejl = 0
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function dato(ugerSiden, dage = 0) {
  const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const d = new Date(`${idag}T17:00:00Z`)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * ugerSiden + dage)
  return d.toISOString()
}

const id = n => `66666666-0000-4000-8000-0000000043${String(n).padStart(2, '0')}`
// Dagens pas: top sets med 1 og 4 sæt, back-off med 4 og 5 sæt.
const OEV = [
  { id: EXERCISE_ID, name: 'Squat top set', sets: 1, reps: '3', kg: 152.5 },
  { id: id(1), name: 'Squat back-off', sets: 4, reps: '5', kg: 130 },
  { id: id(2), name: 'Bænkpres top set', sets: 4, reps: '3', kg: 102.5 },
  { id: id(3), name: 'Bænkpres back-off', sets: 5, reps: '6', kg: 85 },
  { id: id(4), name: 'Roning', sets: 4, reps: '10', kg: 60 },
]
const FLERE = OEV.filter(o => o.sets > 1)

function seed() {
  const s = buildSeed()
  s.tables.sessions[0].title = 'Dag 1 — Tunge løft'
  s.tables.exercises = OEV.map((o, i) => ({ id: o.id, session_id: SESSION_ID, name: o.name, sets: o.sets, reps: o.reps, intensity: 'RPE 8', note: null, exercise_order: i + 1, recommended_weight: o.kg }))
  const logs = []
  let n = 0
  const tidligere = (navn, ugerSiden, kg, reps) => {
    const eid = `66666666-4320-4320-8320-${String(++n).padStart(12, '0')}`
    s.tables.exercises.push({ id: eid, session_id: `55555555-4320-4320-8320-${String(ugerSiden).padStart(12, '0')}`, name: navn, sets: 1, reps: String(reps), intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: kg })
    logs.push({ id: `77777777-4320-4320-8320-${String(n).padStart(12, '0')}`, exercise_id: eid, athlete_id: ATHLETE_ID, set_number: 1, weight: kg, reps_completed: reps,
      note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: dato(ugerSiden, 1) })
  }
  ;[[3, 145], [2, 147.5], [1, 150]].forEach(([u, kg]) => tidligere('Squat top set', u, kg, 3))
  ;[[3, 97.5], [2, 100], [1, 100]].forEach(([u, kg]) => tidligere('Bænkpres top set', u, kg, 3))
  s.tables.exercise_logs = logs
  return s
}

// Synlig og ikke dækket: midten må ikke ligge under fanebjælken eller den faste "Pas lavet"-række.
const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })
const midtY = b => b.y + b.height / 2

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    try {
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
      await pas.waitFor({ state: 'visible', timeout: 30000 })
      await pas.locator(`[data-enkel-alle-saet="${FLERE[0].id}"]`).first().waitFor({ state: 'visible', timeout: 20000 })
      await pas.locator(`[data-enkel-fremgang-top="${EXERCISE_ID}"]`).first().waitFor({ state: 'attached', timeout: 20000 }).catch(() => {})
      await page.waitForTimeout(1200)

      // 1. Toppen før første øvelse er ikke blevet højere.
      const top = await pas.locator('[data-enkel-kort]').first().evaluate(el => Math.round(el.getBoundingClientRect().top + window.scrollY))
      console.log('MAAL første øvelse starter ved y =', top, TOP_FOER ? `(før ${TOP_FOER})` : '')
      kraev(!TOP_FOER || top <= TOP_FOER, `toppen før første øvelse er ikke højere end før (${top} px${TOP_FOER ? `, før ${TOP_FOER}` : ''})`)

      // 2. Ved åbning: "Alle sæt ✓" står på sættenes linje og er fri af "Pas lavet", når sættene er.
      const maal = []
      for (const o of FLERE) {
        const raekke = pas.locator(`[data-enkel-saet-bokse="${o.id}"]`)
        const alle = raekke.locator(`[data-enkel-alle-saet="${o.id}"]`)
        const b1 = await raekke.locator('[data-enkel-saet="1"]').boundingBox(), bn = await raekke.locator(`[data-enkel-saet="${o.sets}"]`).boundingBox()
        const ba = await alle.boundingBox()
        maal.push({ oevelse: o.name, saet: o.sets, saet1Y: Math.round(midtY(b1)), alleY: ba && Math.round(midtY(ba)), alleX: ba && Math.round(ba.x), alleH: ba && Math.round(ba.height), alleB: ba && Math.round(ba.width) })
        kraev(ba != null && Math.abs(midtY(ba) - midtY(b1)) < 4 && Math.abs(midtY(bn) - midtY(b1)) < 4, `${o.name} (${o.sets} sæt): "Alle sæt ✓" på samme linje som sættene`)
        kraev(ba != null && ba.x >= bn.x + bn.width && ba.x + ba.width <= 390 && ba.height >= 44 && ba.width >= 44, `${o.name}: "Alle sæt ✓" efter sidste sæt, inden for skærmen og mindst 44 × 44`)
        if (await iSyne(raekke.locator('[data-enkel-saet="1"]'))) kraev(await iSyne(alle), `${o.name}: sættene ses ved åbning, og "Alle sæt ✓" er ikke dækket af "Pas lavet"`)
      }
      console.log('MAAL:', JSON.stringify(maal))
      await page.screenshot({ path: join(DIR, 'aaben-alle-saet-390.png'), fullPage: false })

      // 3. Ruller løfteren, så sætrækken står lige over "Pas lavet", ses knappen stadig helt.
      const fast = pas.locator('[data-enkel-fast-bund]')
      for (const o of FLERE) {
        const raekke = pas.locator(`[data-enkel-saet-bokse="${o.id}"]`)
        const fastTop = await fast.evaluate(el => el.getBoundingClientRect().top)
        await raekke.locator('[data-enkel-saet="1"]').evaluate((el, t) => window.scrollBy(0, el.getBoundingClientRect().bottom - (t - 4)), fastTop)
        await page.waitForTimeout(250)
        kraev(await iSyne(raekke.locator('[data-enkel-saet="1"]')) && await iSyne(raekke.locator(`[data-enkel-alle-saet="${o.id}"]`)),
          `${o.name}: med sætrækken lige over "Pas lavet" ses både sæt 1 og "Alle sæt ✓"`)
      }

      // 4. Ét tryk på "Alle sæt ✓" ved 4 sæt krydser alle fire af og gemmer dem.
      const fire = FLERE[0]
      const raekke = pas.locator(`[data-enkel-saet-bokse="${fire.id}"]`)
      await raekke.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 200))
      await page.waitForTimeout(250)
      await raekke.locator(`[data-enkel-alle-saet="${fire.id}"]`).click({ noWaitAfter: true })
      kraev(await vent(async () => (await raekke.locator('[data-tilstand="venter"], [data-tilstand="lavet"]').count()) === 4, 5000), `${fire.name}: ét tryk krydser alle 4 sæt af`)
      await page.screenshot({ path: join(DIR, 'efter-alle-saet-390.png'), fullPage: false })
      kraev(await vent(() => mock.table('exercise_logs').filter(r => r.exercise_id === fire.id).length === 4, 20000), `${fire.name}: 4 sæt gemt`)
      kraev(mock.table('exercise_logs').filter(r => r.exercise_id === fire.id).every(r => Number(r.weight) === fire.kg), `${fire.name}: gemt med planens kg`)
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Hjem: ingen sidelæns rulning')

      // 5. Program-fanen i enkel visning viser top set-linjen med samme opslag af seneste sæt som Hjem.
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.getByRole('button', { name: /^Program$/ }).first().click({ timeout: 25000 })
      const prog = page.locator('[data-enkel-visning]').filter({ has: page.locator('h2', { hasText: 'Ugens program' }) }).first()
      await prog.waitFor({ state: 'visible', timeout: 20000 })
      const linje = prog.locator(`[data-enkel-fremgang-top="${EXERCISE_ID}"] summary`).first()
      const kom = await linje.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false)
      kraev(kom, 'Program: top set-linjen står ved Squat top set')
      kraev(kom && /Sidst 150 kg × 3/.test(await linje.textContent()), `Program: linjen viser seneste top set (${kom ? await linje.textContent() : 'ingen'})`)
      const baenk = prog.locator(`[data-enkel-fremgang-top="${id(2)}"] summary`).first()
      kraev(await baenk.count() === 1 && /Sidst 100 kg × 3/.test(await baenk.textContent()), 'Program: linjen står også ved Bænkpres top set')
      kraev(await prog.locator(`[data-enkel-fremgang-top="${id(4)}"]`).count() === 0, 'Program: Roning uden data har ingen linje')
      if (kom) {
        await linje.click()
        kraev(await vent(async () => (await prog.locator(`[data-enkel-fremgang-top="${EXERCISE_ID}"] [data-enkel-fremgang-uge]`).count()) >= 3, 5000), 'Program: ét tryk folder ugerne ud')
        await linje.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 200))
        await page.waitForTimeout(300)
      }
      await page.screenshot({ path: join(DIR, 'program-top-set-390.png'), fullPage: false })
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'Program: ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: alle sæt og Program top set 4320')
