// Test-only: syntetisk React med useEffect, der kører synkront, når afhængighederne ændrer sig (ingen oprydning før næste kørsel).
import { createElement, useState, useId } from '../checkin/syntheticReact.mjs'
export { createElement, useState, useId }
export function useEffect(fn, deps) {
  const [box] = useState(() => ({ deps: undefined }))
  if (box.deps && deps && deps.length === box.deps.length && deps.every((d, i) => Object.is(d, box.deps[i]))) return
  box.deps = deps
  fn()
}
