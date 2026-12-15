// Ordre 4191: første uge ud fra kostønskerne. Ren input-omregning, og hele vejen mod en klient i hukommelsen:
// 7 planer som forslag med version 1, opskrift_ids i calculation_basis, og ugen læses tilbage som udkast.
// Kun syntetiske personer (uuid og tal), ingen navne.
import test from 'node:test'
import assert from 'node:assert/strict'
import { foersteUgeInput, naesteMandag, maalTilGoal, lavFoersteUge, FOERSTE_UGE_RAAD } from './foersteUgeModel.mjs'
import { readClaudeWeek } from './claudeWeekModel.mjs'

const ATLET = { id: '41910000-0000-4000-8000-00000000a001', kcal_target: 2400, protein_target: 150, bodyweight: 82, goal: 'maintain' }
const PRAEF = { athlete_id: ATLET.id, kan_lide: ['kylling'], ikke_lide: ['svampe'], allergier: ['fisk'], allergi_ord: [], budget_uge: 900, tid_pr_dag: 45, maaltider: 5, opdateret: '2026-12-14T10:00:00Z' }

test('naesteMandag og goal-kobling som skillen', () => {
  assert.equal(naesteMandag('2026-12-14'), '2026-12-21') // mandag giver næste mandag
  assert.equal(naesteMandag('2026-12-16'), '2026-12-21')
  assert.equal(naesteMandag('2026-12-20'), '2026-12-21')
  assert.equal(maalTilGoal('cut'), 'cut'); assert.equal(maalTilGoal('bulk'), 'bulk'); assert.equal(maalTilGoal('maintain'), 'vedligehold'); assert.equal(maalTilGoal('blive stærk'), 'vedligehold')
})

test('foersteUgeInput: fedt 27 % (mindst 0,5 g/kg), kulhydrat resten, mål fra athletes, start næste mandag', () => {
  const { ind, praef, noter, dates } = foersteUgeInput({ athlete: ATLET, praefRow: PRAEF, today: '2026-12-14' })
  assert.equal(ind.fat, 70) // 0,27*2400/9 = 72 -> 70; 0,5*82 = 41
  assert.equal(ind.carb, rund5((2400 - 4 * 150 - 9 * 70) / 4))
  assert.deepEqual(ind.targets, { kcal: 2400, protein: 150, as_of: '2026-12-14' })
  assert.equal(ind.start, '2026-12-21'); assert.equal(dates.length, 7); assert.equal(dates[6], '2026-12-27')
  assert.equal(ind.goal, 'vedligehold'); assert.equal(ind.kropsvaegt, 82)
  assert.deepEqual(praef, { kanLide: ['kylling'], kanIkkeLide: ['svampe'], allergier: ['fisk'], allergiOrd: [], budgetUge: 900, tidPrDag: 45, maaltider: 5 })
  assert.deepEqual(noter, [])
  assert.match(ind.rationale, /Første uge ud fra kostønskerne/)
  // Budget delt på husstanden; ubesvarede spørgsmål får standard og en note.
  const delt = foersteUgeInput({ athlete: ATLET, praefRow: { ...PRAEF, budget_uge: 1800, tid_pr_dag: null, maaltider: null }, personer: 3, today: '2026-12-14' })
  assert.equal(delt.praef.budgetUge, 600); assert.equal(delt.praef.tidPrDag, 45); assert.equal(delt.praef.maaltider, 5)
  assert.equal(delt.noter.length, 3)
  // Uden mål eller uden svar: klar besked.
  assert.throws(() => foersteUgeInput({ athlete: { ...ATLET, kcal_target: null }, praefRow: PRAEF, today: '2026-12-14' }), /mangler et kostmål/)
  assert.throws(() => foersteUgeInput({ athlete: ATLET, praefRow: null, today: '2026-12-14' }), /ikke svaret/)
  assert.throws(() => foersteUgeInput({ athlete: ATLET, praefRow: PRAEF, today: '2026-12-14', start: '2026-12-01' }), /i dag eller senere/)
})
const rund5 = v => Math.round(v / 5) * 5

// Klient i hukommelsen med from().select/eq/in/limit/insert, som claudeWeekModel og foersteUge bruger.
function klient({ fejl = {}, kast = {} } = {}) {
  const db = { kostplan_v1_plans: [], kostplan_v1_versions: [], kostplan_v1_approvals: [], kostplan_v1_seen: [] }
  const kald = []
  const q = (table, rows) => {
    const b = { rows, _sel: null }
    const next = r => q(table, r)
    b.select = () => b
    b.eq = (k, v) => next(b.rows.filter(r => r[k] === v))
    b.in = (k, vs) => next(b.rows.filter(r => vs.includes(r[k])))
    b.gte = (k, v) => next(b.rows.filter(r => r[k] >= v))
    b.order = () => b
    b.limit = () => b
    b.then = (res, rej) => Promise.resolve({ data: b.rows.map(r => ({ ...r })), error: null }).then(res, rej)
    return b
  }
  // Ordre 4232: en indsættelse med en liste er én sætning (alt eller intet); fejl[table] lader den fejle uden at skrive.
  const svar = v => ({ select: () => ({ then: (res, rej) => Promise.resolve(v).then(res, rej) }) })
  return { db, kald, from(table) {
    return { select: () => q(table, db[table]), insert(rows) {
      kald.push(['insert', table, Array.isArray(rows) ? rows.length : 1])
      if (kast[table]) return { select: () => Promise.reject(Error('netværket røg')) }
      if (fejl[table]) return svar({ data: null, error: { message: 'fejl i prøven' } })
      const nye = (Array.isArray(rows) ? rows : [rows]).map(row => ({ status: 'forslag', created_at: new Date().toISOString(), ...row }))
      db[table].push(...nye)
      return svar({ data: nye.map(r => ({ id: r.id })), error: null })
    }, update(patch) {
      return { in: (k, vs) => {
        kald.push(['update', table, patch, vs.length])
        const ramt = db[table].filter(r => vs.includes(r[k])); for (const r of ramt) Object.assign(r, patch)
        return svar({ data: ramt.map(r => ({ id: r.id })), error: null })
      } }
    } }
  } }
}

test('lavFoersteUge skriver 7 forslag med version 1 og opskrift_ids, og ugen læses som udkast med Send-knappen fri', async () => {
  const c = klient()
  const { week, noter, kr, tekst } = await lavFoersteUge({ client: c, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF })
  assert.equal(c.db.kostplan_v1_plans.length, 7)
  assert.equal(c.db.kostplan_v1_versions.length, 7)
  assert.ok(c.db.kostplan_v1_plans.every(p => p.status === 'forslag' && p.athlete_id === ATLET.id))
  const v = c.db.kostplan_v1_versions[0]
  assert.equal(v.version_no, 1); assert.equal(v.basis_as_of, '2026-12-14'); assert.equal(v.goal, 'vedligehold')
  assert.equal(v.calculation_basis.opskrift_ids.length, 5); assert.equal(v.calculation_basis.fri_pct, 0)
  assert.deepEqual(v.calculation_basis.targets, { kcal: 2400, protein: 150, as_of: '2026-12-14' })
  assert.ok(v.meals.every(m => m.name && m.portions.every(p => p.food?.id && p.grams > 0)))
  // Ingen fisk nogen steder (allergi er et hårdt filter).
  for (const ver of c.db.kostplan_v1_versions) for (const m of ver.meals) for (const p of m.portions) assert.doesNotMatch(p.food.name.toLowerCase(), /laks|tun|makrel|torsk|fisk|sild/)
  assert.equal(week.state, 'ready'); assert.equal(week.status, 'udkast'); assert.equal(week.start, '2026-12-21'); assert.equal(week.lock, null)
  assert.ok(week.days.every(d => d.mealCount === 5 && d.ok))
  assert.deepEqual(noter, []); assert.ok(kr > 0 && kr <= 900); assert.match(tekst, /Præferencer: 5 måltider/)
  // Anden gang: dagene er optaget.
  await assert.rejects(lavFoersteUge({ client: c, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF }), /ligger allerede en plan 2026-12-21/)
})

test('4232: første uge gemmes helt eller slet ikke; fejler versionerne, arkiveres de nye planer, og coachen kan prøve igen', async () => {
  const c = klient({ fejl: { kostplan_v1_versions: true } })
  await assert.rejects(lavFoersteUge({ client: c, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF }), /^Error: Ugen blev ikke gemt\. Intet er gemt, så du kan trykke Lav første uge igen\.$/)
  // Én indsættelse med alle 7 planer og én med alle 7 versioner, ikke dag for dag.
  assert.deepEqual(c.kald.filter(k => k[0] === 'insert'), [['insert', 'kostplan_v1_plans', 7], ['insert', 'kostplan_v1_versions', 7]])
  assert.equal(c.db.kostplan_v1_versions.length, 0)
  assert.equal(c.db.kostplan_v1_plans.length, 7)
  assert.ok(c.db.kostplan_v1_plans.every(p => p.status === 'arkiveret'), 'ingen halve dage står tilbage som udkast')
  // Næste forsøg stoppes ikke af "Der ligger allerede en plan" og gemmer hele ugen.
  const igen = klient(); igen.db.kostplan_v1_plans.push(...c.db.kostplan_v1_plans)
  const { week } = await lavFoersteUge({ client: igen, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF })
  assert.equal(week.state, 'ready'); assert.equal(igen.db.kostplan_v1_versions.length, 7)
  assert.equal(igen.db.kostplan_v1_plans.filter(p => p.status === 'forslag').length, 7)
  // Fejler planerne, skrives intet.
  const ingen = klient({ fejl: { kostplan_v1_plans: true } })
  await assert.rejects(lavFoersteUge({ client: ingen, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF }), /Intet er gemt/)
  assert.equal(ingen.db.kostplan_v1_plans.length + ingen.db.kostplan_v1_versions.length, 0)
})

test('4243: kastet netværksfejl på versionerne arkiverer også de nye planer', async () => {
  const c = klient({ kast: { kostplan_v1_versions: true } })
  await assert.rejects(lavFoersteUge({ client: c, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF }), /^Error: Ugen blev ikke gemt. Intet er gemt/)
  assert.equal(c.db.kostplan_v1_plans.length, 7)
  assert.ok(c.db.kostplan_v1_plans.every(p => p.status === 'arkiveret'), 'ingen halve dage står tilbage som udkast')
})

test('4243: uger gemt før 4232 viser ikke coachens råd i ugens eller dagenes begrundelse', async () => {
  const c = klient()
  await lavFoersteUge({ client: c, athlete: ATLET, today: '2026-12-14', praefRow: PRAEF })
  for (const v of c.db.kostplan_v1_versions) v.rationale = `${v.rationale} ${FOERSTE_UGE_RAAD}`
  const week = await readClaudeWeek({ client: c, athlete: ATLET, today: '2026-12-14', start: '2026-12-21' })
  assert.doesNotMatch(week.rationale, /Ret dagene og send ugen/)
  assert.ok(week.days.every(d => !/Ret dagene og send ugen/.test(d.rationale ?? '')))
})
