// ORDRE 2697: ny klient uden kostplan. Coachen laver første kostplan med tryk (kladde, aktivér), atleten ser den i Kost (mock, 390x844 lys, syntetisk data).
// Egen koersel: E2E_VITE_PORT=5270 E2E_MOCK_PORT=8970 VITE_SUPABASE_URL=http://127.0.0.1:8970 node e2e/kost-ny-klient-foerste-plan-2697.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { MOBILE, krav, coachLavPlan, atletTilKost } from './ny-klient-kost-hjaelp-2700.mjs'
const MAIL = 'klient@e2e.test'
const KODE = 'e2e-pass-klient-1'
const uuid = n => `69700000-0000-4000-8000-${String(n).padStart(12, '0')}`

const seed = buildSeed(); const t = seed.tables
t.athletes = []; t.weeks = []; t.sessions = []; t.exercises = []; t.exercise_logs = []; t.readiness_logs = []
for (const n of ['weight_logs', 'meal_logs', 'kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals', 'kostplan_v1_seen']) t[n] = []
const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const fejl = []
try {
  mock.table('athletes').push({ id: uuid(900), coach_id: COACH_USER.id, name: 'Testklient', email: MAIL, kcal_target: 2600, protein_target: 160, goal: 'maintain' })
  const klient = mock.table('athletes').find(a => a.email === MAIL)
  krav(!mock.table('kostplan_v1_plans').length, 'klienten skal starte uden kostplan')

  // Coachen laver første kostplan.
  const { tryk, cctx } = await coachLavPlan({ browser, mock, navn: 'Testklient', fejl, skaermbillede: join(OUT_DIR, '2697-coach-aktiveret.png') })
  console.log(`coach: ${tryk} tryk fra atletsiden`)
  const planer = mock.table('kostplan_v1_plans').filter(p => p.athlete_id === klient.id)
  krav(planer.length > 0, 'ingen kostplan_v1_plans for klienten efter aktivering')
  krav(mock.table('kostplan_v1_approvals').length > 0, 'ingen godkendelse efter aktivering')
  await cctx.close()

  // Atleten opretter login og ser planen i Kost.
  const { actx, a, kost } = await atletTilKost({ browser, mail: MAIL, kode: KODE, fejl })
  const tekst = await kost.innerText()
  console.log('ATLET-KOST:', tekst.replace(/\s+/g, ' ').slice(0, 500))
  await a.screenshot({ path: join(OUT_DIR, '2697-atlet-kost.png') })
  // 2739: planens dagsmaal er det eneste maal (kcal 2.600 fra coachens felt, protein regnet af planens foedevarer), ikke profilens 160 g.
  // 3943: kcal-maalet vises som 2.599,5 (planens foedevarer afrundet), ikke 2.600
  krav(/0 af 2\.(?:600|599,5) kcal · 0 af \d+ g protein/.test(tekst) && /Fra din kostplan/.test(tekst), `atleten ser ikke dagens plan: ${tekst.slice(0, 300)}`)
  krav(/Morgenmad som planlagt/.test(tekst) && /Frokost som planlagt/.test(tekst) && /Aftensmad som planlagt/.test(tekst), `måltider mangler: ${tekst.slice(0, 300)}`)
  krav(/protein/i.test(tekst), 'protein vises ikke i Kost i dag')
  krav(await a.evaluate(() => document.documentElement.scrollWidth) <= MOBILE.width + 1, 'vandret scroll på 390 px')
  await actx.close()
  if (fejl.length) throw new Error('browserfejl: ' + fejl.join('; '))
  console.log('PASS 2697')
} catch (e) { console.error('FAIL 2697', e); process.exitCode = 1 }
finally { await browser.close(); await vite.stop(); await mock.close?.() }
