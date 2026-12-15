// Ordre 4190: coachens push-notifikationer. Rene regler uden ur, net eller database; bruges både af appen
// (CoachPushKort) og af edge-funktionen u8-push (handler.mjs). Marc 12. dec.: "vent til den er blevet udbedret
// og færdig arbejdet". Alt ligger bag én kontakt (coach_push_v1.aktiv), som er slået FRA som standard.

export const COACH_PUSH_TABEL = 'coach_push_v1'
export const COACH_ENHEDER_TABEL = 'coach_push_enheder_v1'
export const COACH_LOG_TABEL = 'coach_push_log_v1'

// Standardvalg: kontakten fra, alle tre hændelser til, smerte fra 6, stille 22.00 til 07.00.
export const STANDARD_VALG = Object.freeze({ aktiv: false, video: true, besked: true, checkin_smerte: true, smerte_graense: 6,
  stille_fra: '22:00', stille_til: '07:00' })
export const SMERTE_GRAENSER = [5, 6, 7, 8]
// Hele timer; databasen kræver minut 0.
export const STILLE_TIDER = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`)
// Hændelser i push og i appen hedder det samme.
export const HAENDELSER = Object.freeze([
  { felt: 'video', tekst: 'Ny video fra en atlet' },
  { felt: 'besked', tekst: 'Ny besked fra en atlet' },
  { felt: 'checkin_smerte', tekst: 'Check-in med smerte' },
])

const minutOf = time => {
  const m = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(String(time ?? ''))
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}
export const kortTid = value => { const m = minutOf(value); return m == null ? null : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
export const danskTid = value => (kortTid(value) ?? '').replace(':', '.')
export const gyldigStilleTid = value => STILLE_TIDER.includes(kortTid(value))
export const gyldigGraense = value => SMERTE_GRAENSER.includes(Number(value))

// Databasens række (eller null) til appens valg. Ukendte eller manglende felter får standarden.
export function valgFraRaekke(row) {
  const out = { ...STANDARD_VALG }
  if (!row || typeof row !== 'object') return out
  for (const felt of ['aktiv', 'video', 'besked', 'checkin_smerte']) if (typeof row[felt] === 'boolean') out[felt] = row[felt]
  if (gyldigGraense(row.smerte_graense)) out.smerte_graense = Number(row.smerte_graense)
  if (gyldigStilleTid(row.stille_fra)) out.stille_fra = kortTid(row.stille_fra)
  if (gyldigStilleTid(row.stille_til)) out.stille_til = kortTid(row.stille_til)
  return out
}

// Stille timer: fra og med stille_fra til (ikke med) stille_til, også over midnat. Ens tider betyder ingen stille timer.
export function iStilleTimer(minut, fra, til) {
  const a = minutOf(fra), b = minutOf(til)
  if (a == null || b == null || a === b || !Number.isFinite(minut)) return false
  return a < b ? minut >= a && minut < b : minut >= a || minut < b
}

// Hvad er nyt for coachen: beskeder, videoer og check-ins med smerte på eller over grænsen, filtreret efter valgene.
// Alt er rene rækker: beskeder { id, athlete_id, created_at }, videoer { id, athlete_id, created_at },
// checkins { id, athlete_id, sent_at, pain }, markoerer { [athlete_id]: acknowledged_at } (coachens Set på check-in),
// fra: ISO-tidspunkt, før hvilket intet tæller (24 timer tilbage, og aldrig før enhedens tilmelding).
export function nytTilCoach({ valg, beskeder = [], videoer = [], checkins = [], markoerer = {}, fra, atletIds }) {
  const v = valgFraRaekke(valg)
  const ids = atletIds instanceof Set ? atletIds : new Set(Array.isArray(atletIds) ? atletIds : [])
  const egen = row => row && typeof row.athlete_id === 'string' && ids.has(row.athlete_id)
  // Ordre 4242: tider sammenlignes som tidspunkter, ikke tekst ("...+00:00" fra PostgREST mod "...Z").
  const fraMs = fra ? Date.parse(fra) : NaN
  const efter = (row, felt) => typeof row[felt] === 'string' && (!fra || (Number.isFinite(fraMs) && Number.isFinite(Date.parse(row[felt])) ? Date.parse(row[felt]) >= fraMs : row[felt] >= fra))
  const out = { beskeder: [], videoer: [], checkins: [] }
  if (v.besked) out.beskeder = beskeder.filter(r => egen(r) && r.id != null && efter(r, 'created_at'))
  if (v.video) out.videoer = videoer.filter(r => egen(r) && r.id != null && efter(r, 'created_at'))
  if (v.checkin_smerte) out.checkins = checkins.filter(r => egen(r) && r.id != null && efter(r, 'sent_at')
    && Number.isInteger(r.pain) && r.pain >= v.smerte_graense
    && !(typeof markoerer[r.athlete_id] === 'string' && r.sent_at <= markoerer[r.athlete_id]))
  return out
}

// Rækkerne til afsendelsesloggen: én pr. hændelse, så den samme besked, video eller check-in aldrig giver push to gange.
export function logRaekker(coachId, nyt) {
  return [...nyt.beskeder.map(r => ({ coach_id: coachId, kind: 'besked', ref: String(r.id) })),
    ...nyt.videoer.map(r => ({ coach_id: coachId, kind: 'video', ref: String(r.id) })),
    ...nyt.checkins.map(r => ({ coach_id: coachId, kind: 'checkin', ref: String(r.id) }))]
}

const antal = (n, en, flere) => `${n} ${n === 1 ? en : flere}`
// Ét samlet push pr. kørsel, uden atletnavne: "2 nye beskeder, 1 video venter og 1 check-in med smerte 7/10".
// tag er fast, så telefonen viser én coach-notifikation ad gangen; badge er tallet på appens ikon.
export function coachPushBesked({ beskeder = 0, videoer = 0, checkins = [], aabne } = {}) {
  const smerter = checkins.map(c => Number(c?.pain)).filter(Number.isInteger)
  const dele = [beskeder > 0 && antal(beskeder, 'ny besked', 'nye beskeder'),
    videoer > 0 && antal(videoer, 'video venter på feedback', 'videoer venter på feedback'),
    smerter.length > 0 && `${antal(smerter.length, 'check-in', 'check-ins')} med smerte ${Math.max(...smerter)}/10`].filter(Boolean)
  if (!dele.length) return null
  const i_alt = beskeder + videoer + smerter.length
  const body = dele.length === 1 ? dele[0] : `${dele.slice(0, -1).join(', ')} og ${dele[dele.length - 1]}`
  return { title: i_alt === 1 ? 'Entropi · 1 ny' : `Entropi · ${i_alt} nye`, body: body.charAt(0).toUpperCase() + body.slice(1) + '. Tryk for at åbne.',
    url: '/', tag: 'coach-nyt', badge: Number.isInteger(aabne) && aabne >= 0 ? aabne : i_alt }
}
