// ORDRE 4296: enkel visning overskuelig for løfteren ved 390 × 844 (mock, opdigtet løfter).
// Marc 15. dec.: "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt".
// Et pas på 4 øvelser, hver med 3 opvarmningssæt og 4 arbejdssæt. Opvarmningen er foldet bag ét tryk, hver øvelse er sit
// eget kort, arbejdssættets kg står i mindst 20 px, og når sættene i én øvelse er krydset, kan næste øvelses første sæt
// krydses uden at scrolle.
// Kør: E2E_VITE_PORT=5296 E2E_MOCK_PORT=8296 VITE_SUPABASE_URL=http://127.0.0.1:8296 node e2e/enkel-loefter-4296.spec.mjs
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const vent = async (f, ms = 20000) => { const slut = Date.now() + ms; while (Date.now() < slut) { if (await f()) return true; await new Promise(r => setTimeout(r, 200)) } return false }

const LOEFT = [
  { navn: 'Squat', kg: 150, reps: '3', rpe: 'RPE 8' },
  { navn: 'Bænkpres', kg: 100, reps: '5', rpe: 'RPE 7' },
  { navn: 'Rumænsk dødløft', kg: 120, reps: '6', rpe: 'RPE 7' },
  { navn: 'Roning med stang', kg: 80, reps: '8', rpe: 'RPE 7' },
]
const id = (n, k) => `66666666-0000-4000-8000-0000000042${k}${n}`
const ARBEJD = LOEFT.map((_, i) => id(i, 1))

function seed() {
  const s = buildSeed()
  s.tables.sessions[0].title = 'Dag 1 — Tung dag'
  s.tables.exercises = LOEFT.flatMap((l, i) => [
    { id: id(i, 0), session_id: SESSION_ID, name: `Opvarmning: ${l.navn}`, sets: 3, reps: '5', intensity: null, note: null, exercise_order: i * 2 + 1, recommended_weight: null },
    { id: ARBEJD[i], session_id: SESSION_ID, name: l.navn, sets: 4, reps: l.reps, intensity: l.rpe, note: null, exercise_order: i * 2 + 2, recommended_weight: l.kg },
  ])
  s.tables.exercise_logs = []
  return s
}

// Synlig og ikke dækket: midten må ikke ligge under fanebjælken eller den faste "Pas lavet"-række.
const iSyne = loc => loc.evaluate(el => { const r = el.getBoundingClientRect()
  if (!(r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight)) return false
  const ram = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!ram && (ram === el || el.contains(ram)) })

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
      await pas.locator(`[data-enkel-saet-bokse="${ARBEJD[0]}"] [data-enkel-saet="1"]`).first().waitFor({ state: 'visible', timeout: 20000 })
      await page.waitForTimeout(800)

      // 1. Opvarmningen er foldet bag ét tryk; ingen opvarmningsøvelse står som kort eller med sætbokse.
      const opv = pas.locator('[data-enkel-opvarmning]')
      kraev(await opv.count() === 1, 'én opvarmningsblok i passet')
      kraev(await opv.evaluate(el => el.open === false).catch(() => false), 'opvarmningen er foldet sammen ved åbning')
      for (let i = 0; i < LOEFT.length; i++) kraev(await pas.locator(`[data-enkel-kort="${id(i, 0)}"], [data-enkel-saet-bokse="${id(i, 0)}"]`).count() === 0, `opvarmning til ${LOEFT[i].navn} står ikke som eget kort`)
      await page.screenshot({ path: join(DIR, 'enkel-390-aaben.png'), fullPage: false })

      // 2. Én øvelse pr. kort, kg stort på arbejdssættet.
      kraev(await pas.locator('[data-enkel-kort]').count() === LOEFT.length, `${LOEFT.length} kort, ét pr. øvelse`)
      const maal = []
      for (let i = 0; i < LOEFT.length; i++) {
        const kort = pas.locator(`[data-enkel-kort="${ARBEJD[i]}"]`)
        const kg = await kort.locator('[data-enkel-kg]').evaluate(el => ({ px: parseFloat(getComputedStyle(el).fontSize), tekst: el.textContent }))
        maal.push({ oevelse: LOEFT[i].navn, kgPx: kg.px, kgTekst: kg.tekst })
        kraev(kg.px >= 20 && kg.tekst.includes(String(LOEFT[i].kg)), `${LOEFT[i].navn}: ${LOEFT[i].kg} kg står i ${kg.px} px (mindst 20)`)
        kraev(await kort.locator('[data-enkel-saet]').count() === 4, `${LOEFT[i].navn}: 4 sætbokse på kortet`)
      }

      // 3. Løfteren krydser sæt for sæt. Når en øvelses sæt står øverst på skærmen, kan alle fire og næste øvelses første
      // sæt trykkes uden at scrolle; der scrolles kun af testen, når en ny øvelse begynder.
      for (let i = 0; i < LOEFT.length; i++) {
        const bokse = pas.locator(`[data-enkel-saet-bokse="${ARBEJD[i]}"]`)
        await bokse.evaluate(el => window.scrollBy(0, el.getBoundingClientRect().top - 120))
        await page.waitForTimeout(300)
        const y = await page.evaluate(() => window.scrollY)
        for (let n = 1; n <= 4; n++) {
          const boks = bokse.locator(`[data-enkel-saet="${n}"]`)
          kraev(await iSyne(boks), `${LOEFT[i].navn} sæt ${n} ses og kan trykkes uden scroll`)
          await boks.click({ noWaitAfter: true })
          kraev(await vent(async () => ['venter', 'lavet'].includes(await boks.getAttribute('data-tilstand')), 5000), `${LOEFT[i].navn} sæt ${n} krydset`)
        }
        if (i + 1 < LOEFT.length) {
          const naeste = pas.locator(`[data-enkel-saet-bokse="${ARBEJD[i + 1]}"] [data-enkel-saet="1"]`)
          const afstand = await naeste.evaluate((el, a) => Math.round(el.getBoundingClientRect().bottom - document.querySelector(a).getBoundingClientRect().top), `[data-enkel-saet-bokse="${ARBEJD[i]}"]`)
          maal[i].tilNaesteSaetPx = afstand
          kraev(Math.abs(await page.evaluate(() => window.scrollY) - y) < 2, `${LOEFT[i].navn}: siden er ikke rullet under afkrydsningen`)
          kraev(await iSyne(naeste), `${LOEFT[i + 1].navn} sæt 1 ses og kan trykkes uden scroll fra ${LOEFT[i].navn} sæt 4 (${afstand} px fra sætrækken)`)
        }
        if (i === 1) await page.screenshot({ path: join(DIR, 'efter-enkel-390.png'), fullPage: false })
      }
      console.log('MAAL:', JSON.stringify(maal))
      kraev(await vent(() => mock.table('exercise_logs').filter(r => ARBEJD.includes(r.exercise_id)).length === 16, 20000), '16 arbejdssæt gemt')
      kraev(mock.table('exercise_logs').every(r => !ARBEJD.includes(r.exercise_id) || Number(r.weight) === LOEFT[ARBEJD.indexOf(r.exercise_id)].kg), 'sættene er gemt med planens kg')

      // 4. Ét tryk folder opvarmningen ud og viser alle fire.
      await page.evaluate(() => window.scrollTo(0, 0))
      await pas.locator('[data-enkel-opvarmning-linje]').click()
      kraev(await opv.evaluate(el => el.open), 'ét tryk folder opvarmningen ud')
      const opvTekst = await opv.textContent()
      kraev(LOEFT.every(l => opvTekst.includes(l.navn)) && (opvTekst.match(/3 sæt/g) || []).length === 4, 'opvarmningen viser alle fire øvelser med 3 sæt')
      kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
      kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
    } finally { await ctx.close() }
  } finally { await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: enkel visning overskuelig for løfteren 4296')
