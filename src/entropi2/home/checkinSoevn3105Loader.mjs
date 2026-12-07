// Test-only boundary: HomeCheckIn og WeeklyCheckIn med den syntetiske React, der har useEffect (ordre 3105).
const targets = [new URL('./HomeCheckIn.mjs', import.meta.url).href, new URL('../checkin/WeeklyCheckIn.mjs', import.meta.url).href]
export function resolve(specifier, context, nextResolve) {
  if (specifier === 'react' && targets.includes(context.parentURL))
    return { shortCircuit: true, url: new URL('./checkinAabnerSyntheticReact.mjs', import.meta.url).href }
  return nextResolve(specifier, context)
}
