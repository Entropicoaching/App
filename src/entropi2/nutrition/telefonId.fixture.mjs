import assert from 'node:assert/strict'

// 3202: hver ny kostlinje bærer telefonens id (uuid), så et genforsøg aldrig bliver til to rækker.
// Prøverne tjekker id'et her og sammenligner resten af rækken præcis som før.
export function utenTelefonId(row) {
  if (!row || typeof row !== 'object' || !('id' in row)) return row
  assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  const { id: _id, ...rest } = row
  return rest
}
