// Ordre 3459: syntetisk supabase til atletHandlinger-proever. Svar vaelges pr. tabel og handling
// ("athletes:update", "personal_records:select"); hvert kald logges i calls.
export const calls = []
let svar = {}
let forsinkelse = 0

export function resetFake3459(nyeSvar = {}, { delay = 0 } = {}) {
  calls.length = 0
  svar = nyeSvar
  forsinkelse = delay
}

function kaede(table) {
  const kald = { table, op: 'select', args: [] }
  const b = {
    then(resolve, reject) {
      calls.push(kald)
      const r = svar[`${table}:${kald.op}`] ?? { data: null, error: null }
      const kør = () => (r instanceof Error ? reject(r) : resolve(r))
      if (forsinkelse) setTimeout(kør, forsinkelse); else kør()
    },
  }
  for (const op of ['insert', 'update', 'upsert', 'delete']) b[op] = (...args) => { kald.op = op; kald.args = args; return b }
  for (const m of ['select', 'eq', 'in', 'is', 'single', 'order', 'limit', 'gte', 'maybeSingle']) b[m] = () => b
  return b
}

export const supabase = { from: kaede }
