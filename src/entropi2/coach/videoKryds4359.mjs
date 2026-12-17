// Ordre 4359 (Marc 15. dec.: "kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"): coachens × på
// en atletvideo gemmes i video_analyses.coach_dismissed_at, så videoen og tallet er væk på alle coachens enheder.
// Videokøen hentes med feltet og uden de fjernede; indbakken, menuens tal og appikonet læser samme kø.
// Findes kolonnen ikke endnu (migrationen 20261217120000 venter), hentes køen som før, og localStorage er reserven.
import { grundeAf, medAndre } from './coachFjern.mjs'

export const KRYDS_FELT = 'coach_dismissed_at'
let mangler = false
export const nulstilKrydsFelt = () => { mangler = false }
export const krydsFeltMangler = () => mangler

export const manglerKrydsFelt = error => Boolean(error) && (['42703', 'PGRST204'].includes(error.code)
  || new RegExp(KRYDS_FELT).test(String(error.message ?? '')))

// byg(felter) giver forespørgslen. Fjernede videoer tages ud af svaret, så alle tællere følger.
export async function hentVideoKoe(byg, felter) {
  if (!mangler) {
    const svar = await byg(`${felter},${KRYDS_FELT}`)
    if (!manglerKrydsFelt(svar?.error)) {
      return svar?.error || !Array.isArray(svar?.data) ? svar : { ...svar, data: svar.data.filter(v => !v?.[KRYDS_FELT]) }
    }
    mangler = true
  }
  return byg(felter)
}

// Videoerne i de fjernede rækker (også samlede grunde og andre opgaver for atleten).
export function videoerI(rows) {
  const set = new Map()
  for (const g of medAndre(rows).flatMap(grundeAf)) {
    const video = g?.item?.kind === 'video' ? g.item.video : null
    if (video?.id && video.athlete_id && !set.has(video.id)) set.set(video.id, { id: video.id, athlete_id: video.athlete_id })
  }
  return [...set.values()]
}

// vaerdi: tidspunkt ved ×, null ved Fortryd. Sand, når alle skrivninger lykkedes.
export async function gemVideoKryds(client, videoer, vaerdi = new Date().toISOString()) {
  if (!client || typeof client.from !== 'function' || !Array.isArray(videoer) || !videoer.length || mangler) return false
  let ok = true
  for (const v of videoer) {
    try {
      const { error } = await client.from('video_analyses').update({ [KRYDS_FELT]: vaerdi }).eq('id', v.id).eq('athlete_id', v.athlete_id)
      if (manglerKrydsFelt(error)) { mangler = true; return false }
      if (error) ok = false
    } catch { ok = false }
  }
  return ok
}
