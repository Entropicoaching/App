// Ordre 4404: coachens ugereview for én atlet og én uge. Syntetiske id'er og tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ugeReview, ugeMandag, klarTilReview, laesUgeReview, setRaekke, setUger, gemUgeReviewSet,
  MANGLER, FOR_FAA_VEJNINGER, UGEREVIEW_DETECTOR } from './ugeReview.mjs'

const A = 'a0000000-0000-4000-8000-000000000001'
const NU = new Date('2026-12-21T09:00:00Z') // mandag efter ugen 14.-20. dec.
const log = (name, day, weight, reps, extra = {}) => ({ athlete_id: A, exercise_id: 'e-' + name, set_number: 1, weight, reps_completed: reps,
  rpe_actual: 8, skipped: false, note: null, logged_at: `${day}T10:00:00Z`, exercises: { name, sessions: { id: extra.session ?? 's-' + day } }, ...extra })
const vej = (day, weight) => ({ athlete_id: A, weight, logged_at: day, created_at: `${day}T06:00:00Z` })
const maal = (date, kcal, protein) => ({ athlete_id: A, date, meal: 'frokost', kcal, protein })

function fuldUge() {
  return {
    athleteId: A,
    checkins: [{ athlete_id: A, week_start: '2026-12-14', sleep_hours: 7.5, energy: 4, stress: 2, pain: 1, comment: 'God uge', sent_at: '2026-12-20T18:00:00Z' }],
    weeks: [{ id: 'w1', athlete_id: A, start_date: '2026-12-14', sessions: [{ id: 's1' }, { id: 's2' }, { id: 's3' }, { id: 's4' }] }],
    logs: [
      log('Squat', '2026-12-08', 140, 3), log('Squat', '2026-12-15', 145, 3, { session: 's1' }), log('Squat', '2026-12-15', 120, 5, { session: 's1' }),
      log('Bænkpres', '2026-12-17', 100, 4, { session: 's2' }), log('Dødløft', '2026-12-19', 180, 2, { session: 's3' }),
    ],
    weights: [vej('2026-12-08', 82.4), vej('2026-12-10', 82.2), vej('2026-12-12', 82.0), vej('2026-12-15', 81.8), vej('2026-12-17', 81.6), vej('2026-12-19', 81.4)],
    meals: [maal('2026-12-15', 2800, 180), maal('2026-12-16', 3000, 200)],
    targets: { id: A, kcal_target: 2900, protein_target: 190 }, planDays: [],
    messages: [{ id: 'm1', athlete_id: A, sender_role: 'athlete', read_by_coach: false, category: 'besked', created_at: '2026-12-19T08:00:00Z' }],
    videos: [{ id: 'v1', athlete_id: A, status: 'draft', source_mode: 'athlete_submission', created_at: '2026-12-18T08:00:00Z' }],
  }
}

test('ugeReview4404: ugen er mandag til søndag i København', () => {
  assert.equal(ugeMandag('2026-12-20'), '2026-12-14')
  assert.equal(ugeMandag('2026-12-14'), '2026-12-14')
  // Søndag 23:30 dansk tid er stadig samme uge, selv om UTC-datoen er en anden.
  assert.equal(ugeMandag('2026-12-20T22:30:00Z'), '2026-12-14')
})

test('ugeReview4404: fuld uge giver check-in, pas, top sets mod sidste uge, vægt, kost og ulæste', () => {
  const r = ugeReview(fuldUge(), '2026-12-16', NU)
  assert.deepEqual(r.uge, { fra: '2026-12-14', til: '2026-12-20', noegle: '2026-W51' })
  assert.equal(r.afsluttet, true)
  assert.deepEqual(r.checkin, { status: 'indsendt', sendt: '2026-12-20T18:00:00Z', soevn: 7.5, energi: 4, stress: 2, smerte: 1, kommentar: 'God uge' })
  assert.deepEqual(r.pas, { planlagt: 4, gennemfoert: 3, tekst: '3 af 4 pas gennemført' })
  const squat = r.topSets.find(l => l.key === 'squat')
  assert.deepEqual(squat.denne, { kg: 145, reps: 3, rpe: 8, e1rm: 160 })
  assert.deepEqual(squat.sidste, { kg: 140, reps: 3, rpe: 8, e1rm: 154 })
  assert.equal(squat.aendringKg, 5)
  assert.equal(squat.aendringE1rm, 6)
  const baenk = r.topSets.find(l => l.key === 'baenk')
  assert.equal(baenk.sidste, MANGLER)
  assert.equal(baenk.aendringKg, null)
  assert.deepEqual(r.vaegt, { status: 'ok', vejninger: 3, snit: 81.6, aendring: -0.6, tekst: '0,6 kg lavere end ugen før' })
  assert.deepEqual(r.kost, { dageLogget: 2, kcalSnit: 2900, proteinSnit: 190, kcalMaal: 2900, proteinMaal: 190, maalKilde: 'profil' })
  assert.deepEqual(r.ulaeste, { beskeder: 1, videoer: 1 })
})

test('ugeReview4404: uge uden check-in står som mangler, ikke som 0', () => {
  const d = { ...fuldUge(), checkins: [] }
  const r = ugeReview(d, '2026-12-14', NU)
  assert.deepEqual(r.checkin, { status: MANGLER })
  // Et check-in for en anden uge tæller ikke.
  const anden = ugeReview({ ...fuldUge(), checkins: [{ ...fuldUge().checkins[0], week_start: '2026-12-07' }] }, '2026-12-14', NU)
  assert.equal(anden.checkin.status, MANGLER)
  // Et tomt svar i et felt er mangler, ikke 0.
  const tomt = ugeReview({ ...fuldUge(), checkins: [{ ...fuldUge().checkins[0], pain: null, comment: '  ' }] }, '2026-12-14', NU)
  assert.equal(tomt.checkin.smerte, MANGLER)
  assert.equal(tomt.checkin.kommentar, null)
})

test('ugeReview4404: antagne sæt (Pas lavet) tæller som gennemført pas, men aldrig som top set', () => {
  const d = fuldUge()
  d.logs = [log('Squat', '2026-12-08', 140, 3), log('Squat', '2026-12-15', 200, 3, { session: 's1', note: 'Pas lavet' }),
    log('Squat', '2026-12-15', 142.5, 3, { session: 's1' }), log('Bænkpres', '2026-12-17', 110, 3, { session: 's2', antaget: true })]
  const r = ugeReview(d, '2026-12-14', NU)
  assert.deepEqual(r.topSets.find(l => l.key === 'squat').denne, { kg: 142.5, reps: 3, rpe: 8, e1rm: 157 })
  assert.equal(r.topSets.find(l => l.key === 'baenk'), undefined)
  assert.equal(r.pas.gennemfoert, 2)
})

test('ugeReview4404: for få vejninger giver ingen snit og ingen ændring', () => {
  const d = { ...fuldUge(), weights: [vej('2026-12-08', 82), vej('2026-12-10', 82), vej('2026-12-12', 82), vej('2026-12-15', 81), vej('2026-12-18', 81)] }
  assert.deepEqual(ugeReview(d, '2026-12-14', NU).vaegt, { status: FOR_FAA_VEJNINGER, vejninger: 2 })
  // Ugen har 3, ugen før kun 2: snit vises, ændringen er for få vejninger.
  const d2 = { ...fuldUge(), weights: [vej('2026-12-08', 82), vej('2026-12-10', 82), vej('2026-12-15', 81), vej('2026-12-17', 81), vej('2026-12-19', 81)] }
  assert.deepEqual(ugeReview(d2, '2026-12-14', NU).vaegt, { status: 'ok', vejninger: 3, snit: 81, aendring: FOR_FAA_VEJNINGER, tekst: 'ugen før har for få vejninger' })
})

test('ugeReview4404: ingen kostplan og ingen logning giver intet kostafsnit; plan uden log giver mangler', () => {
  assert.equal(ugeReview({ ...fuldUge(), meals: [] }, '2026-12-14', NU).kost, null)
  const plan = [{ date: '2026-12-15', state: 'approved', targets: { kcal: 3100, protein: 210 } }, { date: '2026-12-16', state: 'approved', targets: { kcal: 2900, protein: 200 } }]
  assert.deepEqual(ugeReview({ ...fuldUge(), meals: [], planDays: plan }, '2026-12-14', NU).kost,
    { dageLogget: 0, kcalSnit: MANGLER, proteinSnit: MANGLER, kcalMaal: 3000, proteinMaal: 205, maalKilde: 'kostplan' })
  // En læsning, der fejlede (null), er ikke det samme som ingen data.
  const fejl = ugeReview({ ...fuldUge(), meals: null, weights: null, logs: null, messages: null }, '2026-12-14', NU)
  assert.equal(fejl.kost, null); assert.equal(fejl.vaegt, null); assert.equal(fejl.pas, null); assert.equal(fejl.ulaeste, MANGLER)
})

test('ugeReview4404: klar til review er indsendt check-in eller afsluttet uge, ikke set', () => {
  const igang = new Date('2026-12-17T09:00:00Z')
  const med = ugeReview(fuldUge(), '2026-12-14', igang)
  const uden = ugeReview({ ...fuldUge(), athleteId: 'a2', checkins: [] }, '2026-12-14', igang)
  assert.deepEqual(klarTilReview([med, uden]).map(r => r.athleteId), [A])
  const afsluttet = ugeReview({ ...fuldUge(), athleteId: 'a2', checkins: [] }, '2026-12-14', NU)
  assert.deepEqual(klarTilReview([afsluttet]).map(r => r.athleteId), ['a2'])
  assert.deepEqual(klarTilReview([med], { [A]: ['2026-12-14'] }), [])
  assert.deepEqual(klarTilReview([med], { [A]: ['2026-12-07'] }).length, 1)
})

test('ugeReview4404: set-rækken er gyldig JSON i coach_signal_actions under egen detector', () => {
  const row = setRaekke('c1', A, '2026-12-14', ['2026-12-07', 'x'], new Date('2026-12-21T09:00:00Z'))
  assert.equal(row.detector, UGEREVIEW_DETECTOR)
  assert.deepEqual(JSON.parse(row.signal_fingerprint), { uger: ['2026-12-14', '2026-12-07'] })
  assert.deepEqual(setUger(row), ['2026-12-14', '2026-12-07'])
  assert.deepEqual(setUger({ signal_fingerprint: 'ikke json' }), [])
})

// Falsk klient, der tæller forespørgsler og kun svarer på de filtre, læseren sender.
function falskKlient(tabeller, kald) {
  return {
    from(table) {
      kald.push(table)
      let data = tabeller[table] ?? []
      const q = {
        select: () => q, in: (k, ids) => { data = data.filter(r => ids.includes(r[k])); return q },
        eq: (k, v) => { data = data.filter(r => r[k] === v); return q }, is: () => q, limit: () => q,
        gte: (k, v) => { data = data.filter(r => String(r[k]) >= v); return q }, lte: (k, v) => { data = data.filter(r => String(r[k]) <= v); return q },
        upsert: row => { tabeller[table] = [row]; return Promise.resolve({ error: null }) },
        then: (ok, fejl) => Promise.resolve({ data, error: null }).then(ok, fejl),
      }
      return q
    },
  }
}

test('ugeReview4404: læseren henter alle atleter i 9 forespørgsler (ingen N+1), og set gemmes', async () => {
  const f = fuldUge(), ids = Array.from({ length: 12 }, (_, i) => i === 0 ? A : `a${i}`)
  const tabeller = { weekly_checkin_v1: f.checkins, weeks: f.weeks, exercise_logs: f.logs, weight_logs: f.weights, meal_logs: f.meals,
    athletes: [f.targets], messages: f.messages, video_analyses: f.videos, coach_signal_actions: [] }
  const kald = []
  const klient = falskKlient(tabeller, kald)
  const laest = await laesUgeReview(klient, { coachId: 'c1', athleteIds: ids, uge: '2026-12-16' })
  assert.equal(kald.length, 9)
  assert.equal(laest.data.length, 12)
  const reviews = laest.data.map(d => ugeReview(d, laest.mandag, NU))
  assert.deepEqual(reviews.find(r => r.athleteId === A).pas, { planlagt: 4, gennemfoert: 3, tekst: '3 af 4 pas gennemført' })
  assert.equal(klarTilReview(reviews, laest.set).length, 12)
  assert.equal(await gemUgeReviewSet(klient, 'c1', A, laest.mandag, [], NU), true)
  const igen = await laesUgeReview(klient, { coachId: 'c1', athleteIds: ids, uge: '2026-12-16' })
  assert.deepEqual(igen.set[A], ['2026-12-14'])
  assert.equal(klarTilReview(laest.data.map(d => ugeReview(d, laest.mandag, NU)), igen.set).length, 11)
})

test('ugeReview4404: linjerne siger mangler, aldrig 0, og viser top set mod sidste uge', async () => {
  const { ugeReviewLinjer } = await import('./UgeReview4404.mjs')
  const fuld = ugeReviewLinjer(ugeReview(fuldUge(), '2026-12-14', NU))
  assert.equal(fuld[0], 'Check-in: søvn 7,5 t, energi 4, stress 2, smerte 1 · "God uge"')
  assert.equal(fuld[1], 'Træning: 3 af 4 pas gennemført')
  assert.ok(fuld.includes('Squat: 145 kg × 3 @ RPE 8 · e1RM 160 kg (+5 kg, e1RM +6 kg mod sidste uge)'), fuld.join('\n'))
  assert.ok(fuld.includes('Vægt: snit 81,6 kg, 0,6 kg lavere end ugen før'))
  const tom = ugeReviewLinjer(ugeReview({ athleteId: A, checkins: [], weeks: [], logs: null, weights: [vej('2026-12-15', 80)], meals: [], messages: null, videos: [] }, '2026-12-14', NU))
  assert.deepEqual(tom, ['Check-in: mangler', 'Træning: mangler', 'Top sets: mangler', 'Vægt: for få vejninger (1 af 3)', 'Ulæste: mangler'])
})

test('REQUIRED PGlite ugeReview4404: set-rækken skrives kun af coachen for egne atleter i coach_signal_actions', { timeout: 60000 }, async () => {
  const { readFileSync } = await import('node:fs')
  const { PGlite } = await import('@electric-sql/pglite')
  const sql = readFileSync(new URL('../../../supabase/sql/coach-signal-actions-v1.sql', import.meta.url), 'utf8')
  const ids = Array.from({ length: 6 }, (_, i) => `40000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`)
  const [coach, other, athleteUser, a1, a2] = ids
  const db = new PGlite()
  const as = async uid => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub', $1, false)", [uid]); await db.exec('set role authenticated') }
  const upsert = r => db.query(`insert into public.coach_signal_actions(coach_id,athlete_id,detector,signal_fingerprint,acknowledged_at,snoozed_until,updated_at)
    values ($1,$2,$3,$4,$5,$6,$7) on conflict (coach_id,athlete_id,detector) do update set signal_fingerprint = excluded.signal_fingerprint`,
  [r.coach_id, r.athlete_id, r.detector, r.signal_fingerprint, r.acknowledged_at, r.snoozed_until, r.updated_at])
  try {
    await db.exec(`create role authenticated nologin; create role anon nologin; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema public, auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
      create table public.profiles(id uuid primary key);
      create table public.athletes(id uuid primary key, user_id uuid, coach_id uuid);
      alter table public.athletes enable row level security; grant select on public.athletes to authenticated;
      create policy f on public.athletes for select to authenticated using (user_id = auth.uid() or coach_id = auth.uid());`)
    await db.query('insert into public.profiles values ($1),($2),($3)', [coach, other, athleteUser])
    await db.query('insert into public.athletes values ($1,$2,$3),($4,null,$5)', [a1, athleteUser, coach, a2, other])
    await db.exec(sql)
    await as(coach)
    await upsert(setRaekke(coach, a1, '2026-12-07', [], NU))
    await upsert(setRaekke(coach, a1, '2026-12-14', ['2026-12-07'], NU))
    const egne = (await db.query('select athlete_id, signal_fingerprint from public.coach_signal_actions')).rows
    assert.equal(egne.length, 1)
    assert.deepEqual(setUger(egne[0]), ['2026-12-14', '2026-12-07'])
    await assert.rejects(upsert(setRaekke(coach, a2, '2026-12-14')), { code: '42501' })
    await as(athleteUser)
    assert.deepEqual((await db.query('select * from public.coach_signal_actions')).rows, [])
    await assert.rejects(upsert(setRaekke(athleteUser, a1, '2026-12-14')), { code: '42501' })
    await as(other)
    assert.deepEqual((await db.query('select * from public.coach_signal_actions')).rows, [])
    // Briefingens kast til jsonb tåler rækken.
    await db.exec('reset role')
    assert.deepEqual((await db.query('select signal_fingerprint::jsonb f from public.coach_signal_actions')).rows[0].f, { uger: ['2026-12-14', '2026-12-07'] })
  } finally {
    await db.close()
  }
})
