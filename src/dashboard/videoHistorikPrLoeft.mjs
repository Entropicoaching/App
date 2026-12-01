// Ordre 2779: coachens videohistorik hentes pr. løft. Det fælles loft på 30 rækker
// skjulte et løfts historik, når et andet løft havde 30 nyere rækker.
export const VIDEO_HISTORIK_LOEFT = ['squat', 'bench', 'deadlift']
export const VIDEO_HISTORIK_LIMIT = 30

export async function hentVideoHistorikPrLoeft(foresporgsel) {
  const svar = await Promise.all([undefined, ...VIDEO_HISTORIK_LOEFT].map(lift => foresporgsel(lift, VIDEO_HISTORIK_LIMIT)))
  const fejl = svar.find(s => s.error)?.error
  const raekker = new Map()
  for (const s of svar) for (const rad of s.data || []) raekker.set(rad.id, rad)
  const data = [...raekker.values()].sort((a, b) => String(b.analyzed_at).localeCompare(String(a.analyzed_at)))
  return { data, error: fejl || null }
}
