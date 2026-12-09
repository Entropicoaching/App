// Test-only boundary: HomeCheckIn med den syntetiske React, der også kører effekter (ordre 3519).
export function resolve(specifier, context, nextResolve) {
  if (specifier === 'react' && context.parentURL === new URL('./HomeCheckIn.mjs', import.meta.url).href)
    return { shortCircuit: true, url: new URL('./checkinUgeskifteReact3519.mjs', import.meta.url).href }
  return nextResolve(specifier, context)
}
