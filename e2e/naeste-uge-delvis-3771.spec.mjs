// ORDRE 3771 (bygger paa 3750): coachen ser "kun delvist sendt" i Naeste uge, naar kopien fejler midtvejs.
// Mocken (via page.route) lader det andet pas i kopien fejle. Tre syntetiske atleter, 390 px:
//  1 (moerk): oprydningen fejler ogsaa -> delvis-linje, ingen "sendt", ingen Proev igen
//  2 (lys): kopien fejler, oprydningen lykkes -> "ikke sendt", Proev igen uden fejl -> sendt
//  3 (lys): som 1, i lys tilstand
// Koersel: node -r ./lav.cjs e2e/naeste-uge-delvis-3771.spec.mjs
import { join } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'

process.env.E2E_VITE_PORT ||= '5371'
process.env.E2E_MOCK_PORT ||= '8971'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BREDDE = 390
const UD = process.env.E2E_UD || join(process.cwd(), 'e2e', 'ud-3771')
mkdirSync(UD, { recursive: true })
const NU = new Date('2026-12-06T10:00:00+01:00') // soendag
const UGE = '2026-11-30'
const uuid = n => `3771aaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
const ATLETER = [
  { n: 1, navn: 'Alfa Syntetisk', tema: 'dark', scenarie: 'delvis' },
  { n: 2, navn: 'Beta Syntetisk', tema: 'light', scenarie: 'proev-igen' },
  { n: 3, navn: 'Gamma Syntetisk', tema: 'light', scenarie: 'delvis' },
]
const fejl = [], brud = [], log = []
const noter = (hvem, tekst) => { log.push(`[${hvem}] ${tekst}`); console.log(`[${hvem}] ${tekst}`) }
const tjek = (hvem, ok, tekst) => { if (!ok) { brud.push(`${hvem}: ${tekst}`); noter(hvem, `BRUD ${tekst}`) } }
const lin = async l => (await l.innerText()).replace(/\s+/g, ' ')
let foto = 0
const billede = async (p, navn) => { foto++; await p.screenshot({ path: join(UD, `${String(foto).padStart(2, '0')}-${navn}-${BREDDE}.png`) }) }

function seed() {
  const s = buildSeed({ now: NU }); const t = s.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  t.messages = []; t.video_analyses = []; t.weekly_checkin_v1 = []; t.coach_signal_actions = []
  for (const a of ATLETER) {
    const id = uuid(a.n), uid = uuid(100 + a.n)
    a.id = id
    t.athletes.push({ id, user_id: null, name: a.navn, coach_id: COACH_USER.id, email: `atlet${a.n}-3771@e2e.test`, status: 'active', hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: '2026-10-01T10:00:00Z' })
    t.weeks.push({ id: uid, athlete_id: id, week_number: 1, block_name: 'Base', start_date: UGE })
    ;['Squat', 'Bænk', 'Dødløft'].forEach((titel, i) => {
      const sid = uuid(200 + a.n * 10 + i), eid = uuid(400 + a.n * 10 + i)
      t.sessions.push({ id: sid, week_id: uid, title: `Dag ${i + 1} ${titel}`, session_order: i + 1, weekday: [0, 2, 4][i], athlete_rating: 4, athlete_comment: null })
      t.exercises.push({ id: eid, session_id: sid, name: titel, sets: 3, reps: 5, intensity: '8', note: null, exercise_order: 1, recommended_weight: 100 })
      for (let sn = 1; sn <= 3; sn++) t.exercise_logs.push({ id: uuid(1000 + a.n * 100 + i * 10 + sn), exercise_id: eid, athlete_id: id, set_number: sn, weight: 100, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: `2026-12-0${1 + i * 2}T17:00:00Z` })
    })
    t.readiness_logs.push({ id: uuid(3000 + a.n), athlete_id: id, logged_date: '2026-12-05', sleep_hours: 7, energy: 4, motivation: 4, stress: 2, soreness_level: 2, sore_zones: [], readiness_score: 75 })
    t.weekly_checkin_v1.push({ athlete_id: id, week_start: UGE, sleep_hours: 7, energy: 4, stress: 2, pain: 1, comment: '', sent_at: `2026-12-05T1${a.n}:00:00Z` })
  }
  return s
}

async function aabnIndbakke(p) {
  const knap = p.getByRole('button', { name: /COACH BRIEFING/i })
  if (await knap.count()) await knap.last().click(); else await p.getByText(/COACH BRIEFING/i).first().click()
  await p.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible', timeout: 20000 })
}

const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
console.log('PID vite', vite.child?.pid, 'node', process.pid)
try {
  for (const a of ATLETER) {
    const ctx = await browser.newContext({ viewport: { width: BREDDE, height: 844 }, colorScheme: a.tema })
    const c = await ctx.newPage(); c.setDefaultTimeout(12000)
    c.on('pageerror', e => fejl.push(e.message))
    // Fejlstyring: andet pas-insert i kopien afvises; sletning af uger afvises, hvis oprydningen skal fejle.
    const st = { sessionPosts: 0, fejlPaa: true, oprydningFejler: a.scenarie === 'delvis' }
    await c.route(/\/rest\/v1\/(sessions|weeks)(\?|$)/, route => {
      const req = route.request(), url = req.url(), m = req.method()
      if (m === 'POST' && /\/sessions/.test(url) && st.fejlPaa) {
        st.sessionPosts++
        if (st.sessionPosts === 2) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic e2e-fejl', code: 'E2E_FAULT' }) })
      }
      if (m === 'DELETE' && /\/weeks/.test(url) && st.oprydningFejler) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic e2e-fejl', code: 'E2E_FAULT' }) })
      return route.continue()
    })
    await c.clock.setFixedTime(NU)
    await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await c.goto(APP_URL)
    await c.locator('#athlete-auth-email').fill(COACH_USER.email)
    await c.locator('#athlete-auth-password').fill(COACH_USER.password)
    await c.getByRole('button', { name: 'Log ind' }).click()
    await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
    await c.waitForTimeout(1500)
    await aabnIndbakke(c)
    await c.locator(`[data-coach-checkin="${a.id}"]`).first().click()
    const linje = c.locator('[data-naeste-uge="mangler"]'); await linje.waitFor({ timeout: 15000 })
    await linje.getByRole('button', { name: 'Send næste uge som sidste' }).click()
    const hvem = `atlet ${a.n} (${a.tema})`
    const antalUger = () => mock.table('weeks').filter(w => w.athlete_id === a.id && w.week_number === 2).length
    if (a.scenarie === 'delvis') {
      const d = c.locator('[data-naeste-uge="delvis"]'); await d.waitFor({ timeout: 15000 })
      const t = await lin(d)
      noter(hvem, `delvis-linje: ${t}`)
      tjek(hvem, /kun delvist sendt/.test(t), 'delvis-linjen mangler den danske tekst')
      tjek(hvem, await d.getByRole('button', { name: 'Ret i Program' }).count() === 1, 'Ret i Program mangler')
      tjek(hvem, await c.locator('[data-naeste-uge="sendt-nu"], [data-naeste-uge="sendt"]').count() === 0, 'linjen staar som sendt')
      tjek(hvem, !/Uge 2 sendt|Næste uge er sendt/.test(await c.locator('body').innerText()), 'tekst om sendt vises')
      tjek(hvem, antalUger() === 1, `forventede den halve uge 2 i mocken, fandt ${antalUger()}`)
      tjek(hvem, await c.evaluate(() => document.documentElement.scrollWidth) <= BREDDE + 1, 'vandret scroll')
      await d.scrollIntoViewIfNeeded()
      if (a.n === 1 || a.n === 3) await billede(c, `delvis-${a.tema}`)
    } else {
      const mangler = c.locator('[data-naeste-uge="mangler"]')
      await mangler.getByRole('button', { name: 'Prøv igen' }).waitFor({ timeout: 15000 })
      const t = await lin(mangler)
      noter(hvem, `foerste forsoeg: ${t}`)
      tjek(hvem, /Ugen blev ikke sendt/.test(t), 'mangler "Ugen blev ikke sendt"')
      tjek(hvem, await c.locator('[data-naeste-uge="delvis"], [data-naeste-uge="sendt-nu"]').count() === 0, 'forkert tilstand efter ryddet fejl')
      tjek(hvem, antalUger() === 0, `kopien er ikke ryddet (${antalUger()} uger)`)
      st.fejlPaa = false
      await mangler.getByRole('button', { name: 'Prøv igen' }).click()
      const sendt = c.locator('[data-naeste-uge="sendt-nu"]'); await sendt.waitFor({ timeout: 15000 })
      const s = await lin(sendt)
      noter(hvem, `efter proev igen: ${s}`)
      tjek(hvem, /Uge 2 sendt/.test(s), `forkert sendt-linje: ${s}`)
      const nye = mock.table('weeks').filter(w => w.athlete_id === a.id && w.week_number === 2)
      tjek(hvem, nye.length === 1 && mock.table('sessions').filter(x => x.week_id === nye[0].id).length === 3, 'uge 2 mangler tre pas efter prøv igen')
      await sendt.scrollIntoViewIfNeeded()
      await billede(c, `sendt-efter-proev-igen-${a.tema}`)
    }
    await ctx.close()
  }
  writeFileSync(join(UD, 'resultat-3771.json'), JSON.stringify({ brud, fejl, log }, null, 1))
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
}
console.log('FEJL:', fejl.length ? fejl.join(' | ').slice(0, 400) : 'ingen')
console.log(brud.length ? `RESULTAT ROED: ${brud.join(' ; ')}` : 'RESULTAT GROEN: 3/3 scenarier')
if (brud.length || fejl.length) process.exitCode = 1
