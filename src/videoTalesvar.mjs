// Ordre 2764: coachens gennemgang med tale og tegning oven på atletens egen video.
// Marc 1. dec.: "tale udfra videoen atleten sendte ... med mulighed for at tegne spole osv".
// Tegning og tale er IKKE en ny video. Lyden er en lille fil (Opus ca. 32 kbps, AAC på iPhone, loft 5 min),
// alt andet er data med tidsstempler. Hos atleten spilles det oven på den originale video.

export const TALESVAR_MAX_MS = 5 * 60 * 1000
export const TALESVAR_MAX_EVENTS = 4000
export const TALESVAR_MAX_POINTS = 400
export const TALESVAR_MAX_BYTES = 10 * 1024 * 1024
export const TALESVAR_FOKUS_MAX = 140
export const TALESVAR_BITRATE = 32000
export const TALESVAR_BUCKET = 'video-talesvar'
export const TALESVAR_TABLE = 'video_talesvar'

// Rækkefølge: AAC i mp4 først (afspilles pålideligt på atletens iPhone), så Opus i webm (Chrome, Android), ogg (Firefox) sidst.
const MIME_KANDIDATER = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus']
export const TALESVAR_LYDTYPER = ['audio/webm', 'audio/ogg', 'audio/mp4']

export function vaelgLydtype(isTypeSupported) {
  if (typeof isTypeSupported !== 'function') return ''
  return MIME_KANDIDATER.find(type => { try { return isTypeSupported(type) } catch { return false } }) || ''
}

export function lydEndelse(mime) {
  const base = String(mime || '').split(';')[0].trim()
  if (base === 'audio/webm') return 'webm'
  if (base === 'audio/ogg') return 'ogg'
  if (base === 'audio/mp4') return 'm4a'
  return ''
}

export function grundLydtype(mime) {
  return String(mime || '').split(';')[0].trim()
}

// Lagerets sti: <athlete_id>/<analysis_id>/<id>.<endelse>. Samme mappeidé som atletens videoer, men egen bucket.
export function talesvarSti({ athleteId, analysisId, id, mime }) {
  const ext = lydEndelse(mime)
  if (!athleteId || !analysisId || !id || !ext) return ''
  return `${athleteId}/${analysisId}/${id}.${ext}`
}

export function anslaaBytes(durationMs, bitrate = TALESVAR_BITRATE) {
  return Math.round((Math.max(0, Number(durationMs) || 0) / 1000) * (bitrate / 8))
}

const runde = n => Math.round(Number(n) * 1000) / 1000
const klem01 = n => Math.min(1, Math.max(0, runde(n)))
const KINDS = new Set(['spil', 'pause', 'spol', 'frys', 'pen', 'pil', 'linje', 'ryd'])
const FORMER = new Set(['pen', 'pil', 'linje'])

// Gør en optagelse sikker og lille: kun kendte typer, stigende tid, punkter i 0..1 med 3 decimaler, lofter.
export function normaliserTalesvar(input = {}) {
  const durationMs = Math.round(Math.min(TALESVAR_MAX_MS, Math.max(0, Number(input.durationMs ?? input.duration_ms) || 0)))
  const events = []
  let sidste = 0
  for (const raw of Array.isArray(input.events) ? input.events : []) {
    if (events.length >= TALESVAR_MAX_EVENTS) break
    if (!raw || !KINDS.has(raw.k)) continue
    const t = Math.round(Math.max(sidste, Math.min(durationMs, Number(raw.t) || 0)))
    sidste = t
    const event = { t, k: raw.k }
    if (raw.v != null && Number.isFinite(Number(raw.v))) event.v = runde(Math.max(0, Number(raw.v)))
    if (FORMER.has(raw.k)) {
      const p = (Array.isArray(raw.p) ? raw.p : [])
        .filter(pt => Array.isArray(pt) && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1])))
        .slice(0, raw.k === 'pen' ? TALESVAR_MAX_POINTS : 2)
        .map(pt => [klem01(pt[0]), klem01(pt[1])])
      if (p.length < 2) continue
      event.p = p
    }
    events.push(event)
  }
  const fokus = String(input.fokus ?? input.focus ?? '').trim().slice(0, TALESVAR_FOKUS_MAX)
  return { durationMs, events, fokus }
}

// Hvad atleten skal se på tidspunktet ms: videoens tid, om den spiller, og hvilke streger der står.
// Tegninger står, indtil coachen spiller videoen videre, spoler eller rydder.
export function tilstandVed(talesvar, ms) {
  const events = Array.isArray(talesvar?.events) ? talesvar.events : []
  let spiller = false, ankerT = 0, ankerV = 0, former = []
  for (const e of events) {
    if (e.t > ms) break
    const vNu = spiller ? ankerV + (e.t - ankerT) / 1000 : ankerV
    if (e.k === 'spil') { spiller = true; ankerT = e.t; ankerV = e.v ?? vNu; former = [] }
    else if (e.k === 'pause' || e.k === 'frys') { spiller = false; ankerT = e.t; ankerV = e.v ?? vNu }
    else if (e.k === 'spol') { ankerT = e.t; ankerV = e.v ?? vNu; former = [] }
    else if (e.k === 'ryd') former = []
    else if (FORMER.has(e.k)) former = [...former, e]
  }
  const videoTid = spiller ? ankerV + (ms - ankerT) / 1000 : ankerV
  return { videoTid: runde(videoTid), spiller, former }
}

// Optageren i coachens gennemgang. Uden React og uden browser, så den kan prøves.
export function lavOptager(now = () => Date.now()) {
  let start = null
  const events = []
  const t = () => (start == null ? 0 : Math.min(TALESVAR_MAX_MS, now() - start))
  return {
    start() { start = now(); events.length = 0 },
    get optager() { return start != null },
    tid: t,
    log(k, data = {}) { if (start != null && events.length < TALESVAR_MAX_EVENTS) events.push({ t: t(), k, ...data }) },
    stop(fokus = '') { const out = normaliserTalesvar({ durationMs: t(), events, fokus }); start = null; return out },
  }
}

export function tegnForm(ctx, form, w, h) {
  const p = form.p.map(([x, y]) => [x * w, y * h])
  ctx.lineWidth = Math.max(3, Math.round(w / 120))
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // rgb() og ikke hex: appens Vite-tema bytter kendte hex-farver ud med var(--...), som canvas ikke kan læse.
  ctx.strokeStyle = form.k === 'pen' ? 'rgb(255, 216, 74)' : 'rgb(103, 223, 245)'
  ctx.beginPath()
  ctx.moveTo(p[0][0], p[0][1])
  for (const [x, y] of p.slice(1)) ctx.lineTo(x, y)
  ctx.stroke()
  if (form.k === 'pil') {
    const [[x1, y1], [x2, y2]] = [p[0], p[p.length - 1]]
    const vinkel = Math.atan2(y2 - y1, x2 - x1), l = ctx.lineWidth * 4
    ctx.beginPath()
    ctx.moveTo(x2, y2); ctx.lineTo(x2 - l * Math.cos(vinkel - 0.45), y2 - l * Math.sin(vinkel - 0.45))
    ctx.moveTo(x2, y2); ctx.lineTo(x2 - l * Math.cos(vinkel + 0.45), y2 - l * Math.sin(vinkel + 0.45))
    ctx.stroke()
  }
}

// Fokus til næste pas med samme løft: det nyeste talesvar med fokus for løftet.
export function fokusTilLoeft(talesvarListe, lift) {
  const key = String(lift || '').toLowerCase()
  if (!key) return null
  const hit = (Array.isArray(talesvarListe) ? talesvarListe : [])
    .filter(r => r?.focus && String(r.lift || '').toLowerCase() === key)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0]
  return hit ? hit.focus : null
}

// Ordre 2943 (Marc 4. dec.: "1"): når coachen svarer med tale eller kort video, deles videoen med atleten,
// så den vises i samtalen. Godkendt (coach_approved) og allerede delt deles. Kladde kun, når atleten selv
// har sendt videoen (den står allerede i atletens samtale). Udeladt (invalid) deles aldrig.
// Status låses i samme UPDATE, så en video udeladt i en anden fane ikke bliver delt.
export const SVAR_DELER_STATUS = ['draft', 'coach_approved', 'shared']
export function kanDeleVedSvar(analysis) {
  if (!analysis || typeof analysis !== 'object') return false
  if (analysis.status === 'coach_approved' || analysis.status === 'shared') return true
  return analysis.status === 'draft' && analysis.source_mode === 'athlete_submission'
}
export async function delVideoVedSvar({ supabase, analysis, athleteId, feedback }) {
  if (!kanDeleVedSvar(analysis)) throw new Error('Godkend målingen først, så kan svaret deles med atleten')
  const tilladt = analysis.status === 'draft' ? ['draft'] : SVAR_DELER_STATUS.filter(s => s !== 'draft')
  const upd = await supabase.from('video_analyses').update({ athlete_feedback: feedback, status: 'shared' })
    .eq('id', analysis.id).eq('athlete_id', athleteId).in('status', tilladt)
    .select('id,athlete_id,status,athlete_feedback').single()
  if (upd.error) throw upd.error
  const d = upd.data
  if (!d || d.id !== analysis.id || d.athlete_id !== athleteId || d.status !== 'shared')
    throw new Error('Databasen bekræftede ikke, at videoen er delt')
  return d
}
