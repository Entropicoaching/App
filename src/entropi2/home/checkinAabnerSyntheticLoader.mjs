// Test-only boundary: HomeCheckinAabner og WeeklyCheckIn med samme syntetiske React-host.
const targets = [new URL('./HomeCheckinAabner.mjs', import.meta.url).href, new URL('../checkin/WeeklyCheckIn.mjs', import.meta.url).href]
export function resolve(specifier, context, nextResolve) {
  if (specifier === 'react' && targets.includes(context.parentURL))
    return { shortCircuit: true, url: new URL('./checkinAabnerSyntheticReact.mjs', import.meta.url).href }
  return nextResolve(specifier, context)
}
