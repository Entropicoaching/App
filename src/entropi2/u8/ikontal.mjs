// Ordre 4250 (Marc 15. dec.: "det irritere mig når jeg kan se tallet i appen"): det ene sted, der sætter tallet på
// appens ikon. Tallet er altid det samme som tallet i appen: over 0 sættes det, ellers ryddes det.
// Mangler Badging API (fx Safari uden installeret app), sker intet, og intet fejler.
const fallback = () => (typeof navigator === 'undefined' ? undefined : navigator)

export async function saetIkontal(tal, nav = fallback()) {
  try {
    if (Number.isInteger(tal) && tal > 0) {
      if (typeof nav?.setAppBadge !== 'function') return 'ingen'
      await nav.setAppBadge(tal)
      return 'sat'
    }
    if (typeof nav?.clearAppBadge !== 'function') return 'ingen'
    await nav.clearAppBadge()
    return 'ryddet'
  } catch { return 'ingen' }
}

export const rydIkontal = (nav = fallback()) => saetIkontal(0, nav)
