// ORDRE 2970 (Marc 4. dec.: "det var som i det skulle atleten ikke se"; 16. nov.: "så skal videocoach dæleme også
// virke"): ét fælles ordfilter for al delt videotekst, før atleten ser den. Skrift, tale, kort video, tracker og
// samtale bruger samme regel. Delt afgøres af status, som kun coachen kan sætte (RLS entropi_vc3_coach_update og
// a_enforce_athlete_seen_only), aldrig af om athlete_feedback findes; atletens egen kladde bærer også athlete_feedback.
export const UDKAST_ORD = /\b(claude\w*|ai|udkast\w*|kladde\w*|forslag\w*)\b/i
export const udkastOrd = text => typeof text === 'string' && UDKAST_ORD.test(text)

// Nøgler, der er id'er, stier, tider eller filtyper, er ikke tekst til atleten og røres ikke.
const IKKE_TEKST = /(^id$|_id$|_path$|_mime$|_at$|^at$|^url$)/

function rens(value, key) {
  if (typeof value === 'string') return key && IKKE_TEKST.test(key) ? value : udkastOrd(value) ? undefined : value
  if (Array.isArray(value)) return value.map(item => rens(item)).filter(item => item !== undefined
    && !(item && typeof item === 'object' && !Array.isArray(item) && Object.keys(item).length === 0))
  if (!value || typeof value !== 'object') return value
  const ud = {}
  let fjernetTekst = false
  for (const [k, v] of Object.entries(value)) {
    const r = rens(v, k)
    if (r === undefined) { if (k === 'text' || k === 'summary') fjernetTekst = true; continue }
    ud[k] = r
  }
  // Et punkt, hvis tekst er fjernet, står ikke tilbage uden tekst.
  return fjernetTekst ? {} : ud
}

export function rensDeltTekst(feedback) {
  if (!feedback || typeof feedback !== 'object') return feedback ?? null
  return rens(feedback)
}

// Rækker fra get_my_shared_video_analyses_v3 (WHERE status = 'shared'): status sættes ud fra kilden, teksten renses.
export function rensDeltVideo(row) {
  if (!row || typeof row !== 'object') return row
  return { ...row, status: 'shared', athlete_feedback: rensDeltTekst(row.athlete_feedback) }
}

// Fokuslinjen på coachens tale- eller videosvar vises kun, hvis den er fri for udkastord.
export const deltFokus = focus => (typeof focus === 'string' && focus.trim() && !udkastOrd(focus) ? focus : null)
