// Ordre 3419: PostgREST giver højst SERVER_SIDE rækker pr. svar, også når der bedes om flere.
// Et svar med præcis SERVER_SIDE rækker kan derfor være afskåret; så hentes resten side for side
// med samme forespørgsel (build) og range. Fejler en side, er hele svaret en fejl (data null),
// så et halvt billede aldrig vises som helt. Svar med færre eller flere rækker returneres uændret.
export const SERVER_SIDE = 1000

export async function medResten(build, first, { side = SERVER_SIDE, loft = 20 * SERVER_SIDE } = {}) {
  if (first?.error || !Array.isArray(first?.data) || first.data.length !== side) return first
  const rows = first.data.slice()
  while (rows.length < loft) {
    let page
    try { page = await build().range(rows.length, rows.length + side - 1) } catch (error) { page = { data: null, error } }
    if (page?.error || !Array.isArray(page?.data)) return { data: null, error: page?.error || new Error('Side mangler') }
    rows.push(...page.data)
    if (page.data.length < side) break
  }
  return { ...first, data: rows }
}
