// Test-only: den syntetiske React med useEffect og useRef, så Hjems genforsøg ved åbning kan prøves (ordre 3519).
import { useState } from '../checkin/syntheticReact.mjs'
export { createElement, useId, useState } from '../checkin/syntheticReact.mjs'

export function useEffect(effect, deps) {
  const [slot] = useState(() => ({ deps: null }))
  if (slot.deps && deps && deps.length === slot.deps.length && deps.every((dep, i) => Object.is(dep, slot.deps[i]))) return
  slot.deps = deps ?? []
  queueMicrotask(() => { effect() })
}

export function useRef(value) {
  return useState(() => ({ current: value }))[0]
}
