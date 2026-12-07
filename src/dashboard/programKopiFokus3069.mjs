// Ordre 3069 (Marc 6. dec.: appens funktionalitet er prioritet): efter "Kopiér seneste uge" åbnes den nye uge og dens første træning.
const raekkefoelge = (a, b) => (a.session_order ?? a.weekday ?? 99) - (b.session_order ?? b.weekday ?? 99)

export function findKopieretUge({ foerIds, weeks }) {
  const ny = (weeks || []).filter(w => !foerIds.has(w.id)).sort((a, b) => b.week_number - a.week_number)[0]
  if (!ny) return null
  return { week: ny, session: [...(ny.sessions || [])].sort(raekkefoelge)[0] || null }
}
