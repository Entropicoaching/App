// ORDRE 3054 (bygget paa 3041s maaling): coachens soendag i mocken. 5 syntetiske atleter har sendt check-in
// (en med smerte, en uden logs). Coachen gennemgaar alle fem fra Indbakken, svarer og sender naeste uge fra Oversigt
// med "Send naeste uge som sidste" uden at aabne Program. Taeller tryk og skaermskift pr. atlet.
// Koersel: E2E_BREDDE=390|1280 node e2e/naeste-uge-3054.spec.mjs
import { join } from 'node:path'
import { writeFileSync, mkdirSync } from 'node:fs'

process.env.E2E_VITE_PORT ||= '5354'
process.env.E2E_MOCK_PORT ||= '8954'
process.env.VITE_SUPABASE_URL ||= `http://127.0.0.1:${process.env.E2E_MOCK_PORT}`
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { COACH_USER, buildSeed } = await import('./fixtures.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')

const BREDDE = Number(process.env.E2E_BREDDE || 390)
const UD = process.env.E2E_UD || join(process.cwd(), 'e2e', 'ud-3054', `raa-${BREDDE}`)
mkdirSync(UD, { recursive: true })
const NU = new Date('2026-12-06T10:00:00+01:00') // soendag
const UGE = '2026-11-30'
const uuid = n => `3041aaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
const ATLETER = [
  { n: 1, navn: 'Alfa Syntetisk', pain: 1, logs: true, comment: 'God uge, bænk føltes let.' },
  { n: 2, navn: 'Beta Syntetisk', pain: 6, logs: true, comment: 'Ondt i venstre knæ efter squat torsdag.' },
  { n: 3, navn: 'Gamma Syntetisk', pain: 0, logs: false, comment: 'Travl uge på arbejdet.' },
  { n: 4, navn: 'Delta Syntetisk', pain: 2, logs: true, comment: '' },
  { n: 5, navn: 'Epsilon Syntetisk', pain: 1, logs: true, comment: 'Sov dårligt, men alle pas lavet.' },
]
const log = [], fejl = [], pr = {}
const noter = (hvem, tekst) => { log.push(`[${hvem}] ${tekst}`); console.log(`[${hvem}] ${tekst}`) }
const tekst = async p => (await p.locator('body').innerText()).replace(/\s+/g, ' ')
const knapper = p => p.getByRole('button').evaluateAll(els => els.filter(e => e.offsetParent).map(e => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ')).filter(Boolean))
const tomme = t => [...new Set((t.match(/.{0,40}(NaN|undefined|null|\[object|Invalid Date).{0,30}/g) || []))]
const dump = async (p, navn) => {
  const t = await tekst(p); writeFileSync(join(UD, `${navn}.txt`), t + '\n\nKNAPPER: ' + JSON.stringify(await knapper(p)))
  const bredde = await p.evaluate(() => document.documentElement.scrollWidth)
  if (bredde > BREDDE + 1) noter(navn, `vandret scroll ${bredde}px`)
  const tm = tomme(t); if (tm.length) noter(navn, `tomme felter: ${JSON.stringify(tm)}`)
  return t
}
const skrolHoejde = p => p.evaluate(() => document.documentElement.scrollHeight)
let foto = 0
const billede = async (p, navn) => { foto++; await p.screenshot({ path: join(UD, `${String(foto).padStart(2, '0')}-${navn}-${BREDDE}.png`) }) }

function seed() {
  const s = buildSeed({ now: NU }); const t = s.tables
  t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
  t.messages = []; t.video_analyses = []; t.weekly_checkin_v1 = []; t.coach_signal_actions = []
  for (const a of ATLETER) {
    const id = uuid(a.n), uid = uuid(100 + a.n)
    a.id = id
    t.athletes.push({ id, user_id: null, name: a.navn, coach_id: COACH_USER.id, email: `atlet${a.n}-3041@e2e.test`, status: 'active', hidden: false, snooze_until: null, competition_date: null, onboarding_completed_at: '2026-10-01T10:00:00Z' })
    t.weeks.push({ id: uid, athlete_id: id, week_number: 1, block_name: 'Base', start_date: UGE })
    ;['Squat', 'Bænk', 'Dødløft'].forEach((titel, i) => {
      const sid = uuid(200 + a.n * 10 + i), eid = uuid(400 + a.n * 10 + i)
      t.sessions.push({ id: sid, week_id: uid, title: `Dag ${i + 1} ${titel}`, session_order: i + 1, weekday: [0, 2, 4][i], athlete_rating: a.logs ? 4 : null, athlete_comment: null })
      t.exercises.push({ id: eid, session_id: sid, name: titel, sets: 3, reps: 5, intensity: '8', note: null, exercise_order: 1, recommended_weight: 100 })
      if (a.logs) for (let sn = 1; sn <= 3; sn++) t.exercise_logs.push({ id: uuid(1000 + a.n * 100 + i * 10 + sn), exercise_id: eid, athlete_id: id, set_number: sn, weight: 100, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: `2026-12-0${1 + i * 2}T17:00:00Z` })
    })
    if (a.logs) t.readiness_logs.push({ id: uuid(3000 + a.n), athlete_id: id, logged_date: '2026-12-05', sleep_hours: 7, energy: 4, motivation: 4, stress: 2, soreness_level: a.pain >= 5 ? 7 : 2, sore_zones: a.pain >= 5 ? ['knæ'] : [], readiness_score: a.pain >= 5 ? 45 : 75 })
    t.weekly_checkin_v1.push({ athlete_id: id, week_start: UGE, sleep_hours: 7, energy: a.pain >= 5 ? 2 : 4, stress: 2, pain: a.pain, comment: a.comment, sent_at: `2026-12-05T1${a.n}:00:00Z` })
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
  const ctx = await browser.newContext({ viewport: { width: BREDDE, height: 844 }, colorScheme: 'dark' })
  const c = await ctx.newPage(); c.setDefaultTimeout(12000)
  c.on('pageerror', e => fejl.push(e.message))
  await c.clock.setFixedTime(NU)
  await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  await c.goto(APP_URL)
  await c.locator('#athlete-auth-email').fill(COACH_USER.email)
  await c.locator('#athlete-auth-password').fill(COACH_USER.password)
  await c.getByRole('button', { name: 'Log ind' }).click()
  await c.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
  await c.waitForTimeout(1500)
  const forside = await dump(c, '0-forside')
  noter('forside', `Kræver dig i dag: ${(forside.match(/Kræver dig i dag.{0,400}/) || [''])[0]}`)
  await billede(c, 'coach-forside')
  // Tryk 1 samlet: Indbakken.
  let samletTryk = 1, samletSkift = 1
  await aabnIndbakke(c); await c.waitForTimeout(800)
  const indbakke = await dump(c, '1-indbakke')
  noter('indbakke', `check-in-linjer: ${await c.locator('[data-coach-checkin]').count()}; tekst: ${indbakke.slice(0, 500)}`)
  await billede(c, 'indbakke')
  for (const a of ATLETER) {
    const r = { tryk: 0, skift: 0, indtast: 0, skrol: [], noter: [] }; pr[a.navn] = r
    const stop = e => { r.noter.push(`STOP: ${String(e.message).split('\n')[0].slice(0, 200)}`); noter(a.navn, `STOP ${e.message.split('\n')[0]}`) }
    try {
      const linje = c.locator(`[data-coach-checkin="${a.id}"]`)
      if (!(await linje.count())) { r.noter.push('ingen check-in-linje i Indbakken'); await aabnIndbakke(c); r.tryk++; r.skift++ }
      await linje.first().click(); r.tryk++; r.skift++
      const kort = c.locator('[data-coach-weekly-checkin]'); await kort.waitFor({ timeout: 15000 })
      const ov = await dump(c, `2-${a.n}-oversigt`)
      r.skrol.push(['oversigt', await skrolHoejde(c)])
      const kortTekst = (await kort.innerText()).replace(/\s+/g, ' ')
      r.noter.push(`kort: ${kortTekst.slice(0, 200)}`)
      // Hvad ser coachen om ugens traening og smerte uden at lede?
      const kortBox = await kort.boundingBox()
      r.noter.push(`check-in-kort y=${Math.round(kortBox?.y ?? -1)} (skaerm 844)`)
      r.noter.push(`traening synlig paa Oversigt: ${/\d+\s*\/\s*\d+\s*pas|pas logget|gennemført|compliance|Squat|kg/i.test(ov) ? 'ja' : 'nej'}`)
      r.noter.push(`smerte fremhaevet: ${/smerte [5-9]\/10|smerte 10\/10/i.test(ov) ? 'tal i linjen' : 'nej'}; ondt-ord: ${/knæ/i.test(ov) ? 'ja' : 'nej'}`)
      r.noter.push(`uden logs vist: ${/ingen (pas|træning|log)/i.test(ov) ? 'ja' : 'nej'}`)
      if (a.comment) { const k = kort.getByText('Læs kommentar'); if (await k.count()) { await k.first().click(); r.tryk++; r.noter.push('kommentar foldet: 1 tryk') } }
      if (a.n === 1) await billede(c, 'oversigt-checkin')
      const felt = kort.getByLabel('Feedback på check-in'); await felt.scrollIntoViewIfNeeded()
      await felt.fill(`Syntetisk svar til atlet ${a.n}.`); r.indtast++
      await kort.getByRole('button', { name: 'Send svar', exact: true }).click(); r.tryk++
      await kort.locator('[data-checkin-svar-sendt]').waitFor({ timeout: 10000 })
      // Naeste uge: linjen under check-in-kortet paa Oversigt, ét tryk, ingen faneskift.
      const linjeUge = c.locator('[data-naeste-uge="mangler"]'); await linjeUge.waitFor({ timeout: 10000 })
      r.noter.push(`naeste-uge-linje: ${(await linjeUge.innerText()).replace(/\s+/g, ' ')}`)
      const sendKnap = linjeUge.getByRole('button', { name: 'Send næste uge som sidste' })
      await sendKnap.scrollIntoViewIfNeeded()
      r.noter.push(`Send naeste uge y=${Math.round((await sendKnap.boundingBox())?.y ?? -1)}`)
      await sendKnap.click(); r.tryk++
      await c.locator('[data-naeste-uge="sendt-nu"]').waitFor({ timeout: 15000 })
      const sendtLinje = (await c.locator('[data-naeste-uge="sendt-nu"]').innerText()).replace(/\s+/g, ' ')
      r.noter.push(`efter tryk: ${sendtLinje}`)
      if (!/Uge 2 sendt \(7\. dec\. til 13\. dec\.\)/.test(sendtLinje)) throw Error(`forkert sendt-linje: ${sendtLinje}`)
      const nye = mock.table('weeks').filter(x => x.athlete_id === a.id && x.week_number === 2)
      r.uge2 = nye.length === 1 && nye[0].start_date === '2026-12-07'
      const pas = nye.length ? mock.table('sessions').filter(s => s.week_id === nye[0].id) : []
      r.pas2 = pas.length; r.oevelser2 = mock.table('exercises').filter(e => pas.some(s => s.id === e.session_id)).length
      if (a.n === 1) await billede(c, 'oversigt-uge-sendt')
      await dump(c, `4-${a.n}-efter-send`)
      if (a.n === 5) {
        // Kontrol, ikke talt med: "Ret i Program" skifter fane, og Program viser de to uger.
        await c.getByRole('button', { name: 'Ret i Program' }).click()
        await c.getByRole('heading', { name: /Program: 2 uger/ }).waitFor({ timeout: 15000 })
        r.retIProgram = 'Program viser 2 uger'
        await billede(c, 'ret-i-program')
      }
      // Tilbage til Indbakken.
      const tilbage = c.getByRole('button', { name: /Tilbage til indbakken/ })
      if (await tilbage.count()) { await tilbage.first().click() } else { await aabnIndbakke(c) }
      r.tryk++; r.skift++
      await c.getByRole('heading', { name: 'Indbakke' }).waitFor({ timeout: 15000 })
      await c.waitForTimeout(600)
      r.restLinjer = await c.locator('[data-coach-checkin]').count()
    } catch (e) { stop(e); await c.goto(APP_URL).catch(() => {}); await c.waitForTimeout(1500); await aabnIndbakke(c).catch(() => {}) }
    samletTryk += r.tryk; samletSkift += r.skift
    noter(a.navn, JSON.stringify(r))
  }
  const slut = await dump(c, '5-indbakke-slut')
  noter('slut', `Indbakke til sidst: ${slut.slice(0, 300)}`)
  const svar = mock.table('messages').filter(m => m.sender_role === 'coach').length
  const uge2 = mock.table('weeks').filter(w => w.week_number === 2).length
  noter('samlet', `tryk ${samletTryk}, skaermskift ${samletSkift}, svar ${svar}/5, uge 2 ${uge2}/5`)
  writeFileSync(join(UD, `resultat-3054-${BREDDE}.json`), JSON.stringify({ bredde: BREDDE, samletTryk, samletSkift, svar, uge2, pr, log, fejl }, null, 1))
} finally {
  await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
}
console.log('FEJL:', fejl.length ? fejl.join(' | ').slice(0, 400) : 'ingen')
const ok = Object.values(pr).filter(r => r.uge2 && r.pas2 === 3 && r.oevelser2 === 3 && !r.noter.some(n => n.startsWith('STOP'))).length
console.log(`RESULTAT ${ok}/5 fik uge 2 fra Oversigt`)
if (ok !== 5 || fejl.length) process.exitCode = 1
