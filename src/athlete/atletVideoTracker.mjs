// ORDRE 2820 (Marc 1. dec.: "jeg ønsker at bar tacker og analysen kommer med så det ikke er en nøgen video"):
// atleten ser sin egen delte video med stangbanen tegnet ovenpå, reps og målte fund. Ren model; den eneste import er
// det fælles ordfilter (ordre 2970). AtletVideoTracker.jsx tegner den. Afbryderen (atletTrackerFlag i videoFeedbackPlayback.mjs) er slukket, indtil
// migrationen og workeren er live.
import { udkastOrd } from './atletDeltTekst.mjs'

const num = value => typeof value === 'number' && Number.isFinite(value)

// bar_path fra videosiden: delta_int i videopixels (x0, y0, dx, dy), tid t0_s + i * dt_s, lærred width_px x height_px.
// Ældre form (t0, dt, w, h) læses også. Ugyldig eller tidløs bane giver null; så vises kun reps og fund.
export function barPathTrack(barPath) {
  if (!barPath || typeof barPath !== 'object' || Array.isArray(barPath)) return null
  const { x0, y0, dx, dy } = barPath
  const t0 = num(barPath.t0_s) ? barPath.t0_s : barPath.t0
  const dt = num(barPath.dt_s) ? barPath.dt_s : barPath.dt
  const width = num(barPath.width_px) ? barPath.width_px : barPath.w
  const height = num(barPath.height_px) ? barPath.height_px : barPath.h
  if (![x0, y0, t0, dt, width, height].every(num) || dt <= 0 || width <= 0 || height <= 0) return null
  if (!Array.isArray(dx) || !Array.isArray(dy) || dx.length !== dy.length || dx.length < 1 || dx.length > 240) return null
  let x = x0, y = y0
  const points = [{ t: t0, x, y }]
  for (let i = 0; i < dx.length; i++) {
    if (!num(dx[i]) || !num(dy[i]) || Math.abs(dx[i]) > 2000 || Math.abs(dy[i]) > 2000) return null
    x += dx[i]; y += dy[i]
    points.push({ t: t0 + (i + 1) * dt, x, y })
  }
  return { points, width, height, start: points[0].t, end: points[points.length - 1].t }
}

// Antal punkter, der er nået ved tiden t (mindst 0, højst alle).
export function pointsReached(track, t) {
  if (!track || !num(t)) return 0
  let count = 0
  for (const point of track.points) { if (point.t <= t + 1e-6) count++; else break }
  return count
}

export const polyline = points => points.map(p => `${p.x},${p.y}`).join(' ')

const metricValue = metric => (metric && typeof metric === 'object' && num(metric.value) ? metric.value : num(metric) ? metric : null)

// rep_details fra videosiden: index, start_s, end_s, valid og metrics.mean_concentric_velocity_m_s.value.
export function repSummary(repDetails) {
  if (!Array.isArray(repDetails)) return []
  return repDetails.slice(0, 20).map((rep, i) => {
    if (!rep || typeof rep !== 'object') return null
    if (!num(rep.start_s) || !num(rep.end_s) || rep.end_s < rep.start_s) return null
    return { index: num(rep.index) ? rep.index : i + 1, start: rep.start_s, end: rep.end_s, valid: rep.valid !== false,
      speed: metricValue(rep.metrics?.mean_concentric_velocity_m_s) }
  }).filter(Boolean)
}

export function activeRep(reps, t) {
  if (!num(t)) return null
  return reps.find(rep => t >= rep.start && t <= rep.end)?.index ?? null
}

export const speedText = speed => (num(speed) && speed > 0 ? `${speed.toFixed(2).replace('.', ',')} m/s` : 'fart ikke målt')

// Målte fund fra trackeren (findings): kun det, der fungerer, og det, der er værd at se på. Præfikset fjernes.
export function measuredFindings(findings) {
  if (!Array.isArray(findings)) return []
  return findings
    .filter(item => item && (item.kind === 'works' || item.kind === 'focus') && typeof item.summary === 'string')
    .map(item => ({ kind: item.kind, text: item.summary.replace(/^(OK|FLAG|OBS|NOTE):\s*/i, '').trim().slice(0, 200) }))
    .filter(item => item.text && !udkastOrd(item.text))
    .slice(0, 4)
}

// ORDRE 2941 (Marc 4. dec.: "det var som i det skulle atleten ikke se"): atleten ser aldrig et udkast. Fund vises
// kun, når coachen har delt; ellers én kort linje.
// ORDRE 2970: delt afgøres af status, som kun coachen sætter, ikke af athlete_feedback (atletens kladde bærer også
// athlete_feedback). Rækken fra get_my_video_playback_v1 har status efter udkastet 20261206120000; indtil da kommer
// status fra kortets kilde, get_my_shared_video_analyses_v3 (WHERE status = 'shared'). Ukendt status er ikke delt.
export const COACH_KIGGER = 'Din coach kigger på videoen.'
export function atletFund(row, kildeStatus) {
  const status = row && typeof row.status === 'string' ? row.status : kildeStatus
  const delt = Boolean(row) && status === 'shared'
  return delt ? { findings: measuredFindings(row.findings), waiting: null } : { findings: [], waiting: COACH_KIGGER }
}

// Adressen til klippet: først videolageret (R2), ellers Supabase-lageret for ældre klip. null betyder, at klippet ikke
// kan hentes nu; så vises banen og analysen alligevel.
export async function resolvePlaybackUrl({ videoPath, lager, storage }) {
  if (typeof videoPath !== 'string' || !videoPath) return null
  try { const url = lager ? await lager(videoPath) : null; if (url) return url } catch { /* næste vej */ }
  try { const url = storage ? await storage(videoPath) : null; if (url) return url } catch { /* ingen video */ }
  return null
}
