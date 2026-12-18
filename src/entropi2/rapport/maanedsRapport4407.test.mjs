// Ordre 4407: fremgangsrapportens læser for én atlet og én måned. Kun opdigtede prøvedata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { maanedsRapport, rapportPeriode, MAX_HOEJDEPUNKTER } from './maanedsRapport.mjs'

const NOW = Date.parse('2026-12-18T12:00:00Z')
const log = (exercise_id, name, weight, reps, logged_at, extra = {}) =>
  ({ exercise_id, set_number: 1, weight, reps_completed: reps, rpe_actual: 8, note: null, logged_at, exercises: { name }, ...extra })
const uge = (start_date) => ({ start_date, sessions: [{ id: `s-${start_date}`, exercises: [
  { id: `sq-${start_date}`, name: 'Squat', sets: 1 }, { id: `bp-${start_date}`, name: 'Bænkpres', sets: 1 }] }] })
const pasLogs = (start, dag, sq, bp) => [
  log(`sq-${start}`, 'Squat', sq[0], sq[1], `${dag}T16:00:00Z`), log(`bp-${start}`, 'Bænkpres', bp[0], bp[1], `${dag}T16:30:00Z`)]

function fuldMaaned() {
  const logs = [
    log('sq-old', 'Squat', 140, 3, '2026-09-15T16:00:00Z'),
    ...pasLogs('2026-10-05', '2026-10-06', [140, 3], [100, 5]),
    ...pasLogs('2026-11-02', '2026-11-03', [145, 3], [102.5, 5]),
    ...pasLogs('2026-11-09', '2026-11-10', [130, 5], [100, 3]),
    ...pasLogs('2026-11-16', '2026-11-17', [150, 2], [105, 3]),
    ...pasLogs('2026-11-23', '2026-11-24', [135, 3], [95, 5]),
  ]
  const weeks = ['2026-10-05', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map(uge)
  const vejninger = [{ date: '2026-11-01', weight: 80 }, { date: '2026-11-04', weight: 80.2 },
    { date: '2026-11-25', weight: 79.9 }, { date: '2026-11-30', weight: 80.1 }]
  const kost = [{ date: '2026-11-01', meal: 'Havregrød' }, { date: '2026-11-01', meal: 'Kylling og ris' },
    { date: '2026-11-02', meal: 'Skyr' }, { date: '2026-11-03', meal: '[appData2-day-v1] lukket' }, { date: '2026-12-01', meal: 'Skyr' }]
  return { logs, weeks, vejninger, kost }
}

test('4407 fuld måned: top set og e1RM mod måneden før, vægt, pas, kost og højst 3 højdepunkter', () => {
  const r = maanedsRapport({ ...fuldMaaned(), kostBruges: true, fase: 'vedligehold', maaned: '2026-11', today: '2026-12-18', now: NOW })
  assert.deepEqual(r.periode, { fra: '2026-11-01', til: '2026-11-30', label: 'november 2026' })
  assert.deepEqual(r.forrige, { fra: '2026-10-01', til: '2026-10-31' })
  const [sq, bp] = r.loeft
  assert.equal(sq.key, 'squat')
  assert.deepEqual(sq.top, { weight: 150, reps: 2, dag: '2026-11-17' })
  assert.equal(sq.e1rm, 160)
  assert.deepEqual(sq.aendring, { kg: 10, e1rm: 6 })
  assert.equal(sq.tekst, 'Squat: top set 150 kg × 2, e1RM 160 kg (+10 kg og e1RM +6 kg mod måneden før)')
  assert.equal(sq.rekord, true)
  assert.equal(bp.key, 'baenk')
  assert.deepEqual(bp.top, { weight: 105, reps: 3, dag: '2026-11-17' })
  assert.equal(bp.e1rm, 120)
  assert.deepEqual(bp.aendring, { kg: 5, e1rm: 3 })
  assert.equal(bp.rekord, true)
  assert.equal(r.loeft.length, 2, 'dødløft uden data står ikke med')
  assert.deepEqual([r.vaegt.start, r.vaegt.slut, r.vaegt.aendring], [80.1, 80, -0.1])
  assert.equal(r.vaegt.tekst, 'Vægt: 80,1 kg ved start og 80 kg ved slut, 0,1 kg lavere end ved start')
  assert.equal(r.pas.tekst, 'Pas logget: 4 af 4 planlagte')
  assert.equal(r.pas.foer, 1)
  assert.equal(r.kost.tekst, 'Kost logget 2 af 30 dage', 'dagskvittering og dage uden for måneden tæller ikke')
  assert.equal(r.hoejdepunkter.length, MAX_HOEJDEPUNKTER)
  assert.deepEqual(r.hoejdepunkter.map(h => h.tekst), [
    'Ny rekord i squat: e1RM 160 kg', 'Ny rekord i bænkpres: e1RM 120 kg', 'Alle 4 planlagte pas logget'])
  assert.deepEqual(r.mangler, [])
})

test('4407 stabil vægt i vedligehold er et højdepunkt, men ikke uden fase eller i cut', () => {
  const data = fuldMaaned()
  data.logs = data.logs.filter(l => !l.logged_at.startsWith('2026-09') && !l.logged_at.startsWith('2026-10'))
  const med = maanedsRapport({ ...data, fase: 'vedligehold', maaned: '2026-11', today: '2026-12-18', now: NOW })
  assert.deepEqual(med.hoejdepunkter.map(h => h.type), ['pas', 'vaegt'])
  assert.equal(med.hoejdepunkter[1].tekst, 'Vægten holdt stabil i vedligehold: −0,1 kg på perioden')
  for (const fase of [null, 'cut', 'bulk'])
    assert.deepEqual(maanedsRapport({ ...data, fase, maaned: '2026-11', today: '2026-12-18', now: NOW }).hoejdepunkter.map(h => h.type), ['pas'])
})

test('4407 vægtændringen regnes af de viste tal, så start, slut og ændring altid passer sammen', () => {
  const vejninger = [{ date: '2026-11-01', weight: 82.26 }, { date: '2026-11-02', weight: 82.26 },
    { date: '2026-11-29', weight: 82.14 }, { date: '2026-11-30', weight: 82.14 }]
  const v = maanedsRapport({ vejninger, maaned: '2026-11', today: '2026-12-18', now: NOW }).vaegt
  assert.deepEqual([v.start, v.slut, v.aendring], [82.3, 82.1, -0.2])
  assert.match(v.tekst, /0,2 kg lavere end ved start$/)
})

test('4407 ny atlet med 2 uger: intet at sammenligne, vægtændring mangler, igangværende uge siges', () => {
  const logs = [...pasLogs('2026-12-07', '2026-12-08', [100, 5], [60, 5]), ...pasLogs('2026-12-14', '2026-12-15', [105, 5], [62.5, 5])]
  const weeks = ['2026-12-07', '2026-12-14'].map(uge)
  const vejninger = [{ date: '2026-12-08', weight: 70 }, { date: '2026-12-15', weight: 70.4 }, { date: '2026-12-17', weight: 70.2 }]
  const r = maanedsRapport({ logs, weeks, vejninger, today: '2026-12-18', now: NOW })
  assert.deepEqual(r.periode, { fra: '2026-11-21', til: '2026-12-18', label: 'de sidste 4 uger' })
  const sq = r.loeft[0]
  assert.deepEqual(sq.top, { weight: 105, reps: 5, dag: '2026-12-15' })
  assert.equal(sq.foer, null)
  assert.equal(sq.aendring, null)
  assert.equal(sq.rekord, false, 'ingen tidligere sæt, ingen rekord')
  assert.match(sq.tekst, /intet at sammenligne med fra de 4 uger før/)
  assert.equal(r.vaegt.aendring, null)
  assert.equal(r.vaegt.tekst, null)
  assert.ok(r.mangler.includes('Vægtændring kræver mindst 2 vejninger i periodens første og sidste 7 dage (der er 0 og 2)'))
  assert.equal(r.pas.tekst, 'Pas logget: 2 af 2 planlagte (ugen er ikke slut endnu)')
  assert.equal(r.kost, null)
  assert.deepEqual(r.hoejdepunkter, [], 'intet gættes som højdepunkt')
})

test('4407 ingen kost: kost står ikke med, når atleten ikke bruger kost; bruges den uden log, siges det', () => {
  const data = fuldMaaned()
  const uden = maanedsRapport({ ...data, kostBruges: false, maaned: '2026-11', today: '2026-12-18', now: NOW })
  assert.equal(uden.kost, null)
  assert.ok(!uden.mangler.some(m => /måltid/i.test(m)))
  const tom = maanedsRapport({ ...data, kost: [], kostBruges: true, maaned: '2026-11', today: '2026-12-18', now: NOW })
  assert.deepEqual(tom.kost, { dage: 0, iAlt: 30, tekst: null })
  assert.ok(tom.mangler.includes('Ingen måltider logget i perioden'))
})

test('4407 antagne sæt ("Pas lavet", regel 3285) tæller som pas, aldrig i top set, e1RM eller rekord', () => {
  const logs = [
    log('sq-old', 'Squat', 145, 3, '2026-10-06T16:00:00Z'),
    log('sq-2026-11-02', 'Squat', 200, 3, '2026-11-03T16:00:00Z', { note: 'Pas lavet' }),
    log('bp-2026-11-02', 'Bænkpres', 90, 3, '2026-11-03T16:30:00Z'),
    log('sq-2026-11-09', 'Squat', 140, 3, '2026-11-10T16:00:00Z'),
    log('bp-2026-11-09', 'Bænkpres', 150, 3, '2026-11-10T16:30:00Z', { antaget: true }),
  ]
  const r = maanedsRapport({ logs, weeks: ['2026-11-02', '2026-11-09'].map(uge), maaned: '2026-11', today: '2026-12-18', now: NOW })
  const [sq, bp] = r.loeft
  assert.deepEqual(sq.top, { weight: 140, reps: 3, dag: '2026-11-10' })
  assert.equal(sq.e1rm, 154)
  assert.equal(sq.antagne, 1)
  assert.equal(sq.rekord, false)
  assert.match(sq.tekst, /1 sæt kun afkrydset som "Pas lavet" tæller ikke med$/)
  assert.deepEqual(bp.top, { weight: 90, reps: 3, dag: '2026-11-03' })
  assert.equal(bp.antagne, 1)
  assert.equal(r.pas.tekst, 'Pas logget: 2 af 2 planlagte', 'afkrydsede sæt tæller som gjort')
  assert.ok(!r.hoejdepunkter.some(h => h.type === 'rekord'))
})

test('4407 kun antagne sæt i måneden: intet top set, og det siges', () => {
  const logs = [log('sq-2026-11-02', 'Squat', 200, 3, '2026-11-03T16:00:00Z', { note: 'Pas lavet' })]
  const r = maanedsRapport({ logs, maaned: '2026-11', today: '2026-12-18', now: NOW })
  assert.equal(r.loeft[0].top, null)
  assert.match(r.loeft[0].tekst, /^Squat: intet tungt sæt logget i perioden/)
  assert.ok(r.mangler.includes('Ingen tunge sæt i squat, bænkpres eller dødløft logget i perioden'))
  assert.ok(r.mangler.includes('Ingen programuger i perioden, så pas kan ikke tælles'))
})

test('4407 perioden: januar sammenlignes med december året før, igangværende måned slutter i dag, ugyldig giver null', () => {
  assert.deepEqual(rapportPeriode('2026-01', '2026-12-18').forrige, { fra: '2025-12-01', til: '2025-12-31' })
  assert.equal(rapportPeriode('2026-12', '2026-12-18').til, '2026-12-18')
  assert.equal(rapportPeriode('2027-01', '2026-12-18'), null)
  assert.equal(rapportPeriode('2026-13', '2026-12-18'), null)
  assert.equal(maanedsRapport({ maaned: 'nov', today: '2026-12-18', now: NOW }), null)
  const kort = maanedsRapport({ vejninger: [{ date: '2026-12-01', weight: 70 }, { date: '2026-12-02', weight: 70 }],
    maaned: '2026-12', today: '2026-12-10', now: NOW })
  assert.ok(kort.mangler.includes('Vægtændring kræver en periode på mindst 14 dage'))
  const fremtid = maanedsRapport({ logs: [log('x', 'Squat', 300, 1, '2026-12-19T10:00:00Z')], today: '2026-12-18', now: NOW })
  assert.equal(fremtid.loeft.length, 0, 'sæt efter nu tæller ikke')
})
