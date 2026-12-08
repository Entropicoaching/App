// Ordre 3335 (Marc 7. dec.: atleter er stadig forvirrede over appen): Enkel visning viser samme linje som fuld Hjem,
// "Ugen: X af Y pas". Ingen egen tælleregel; tallet kommer fra homeWeekOverview/weekSummary. Ingen uge eller ingen pas: ingen linje.
import { homeWeekOverview } from '../home/homeWeekOverview.mjs'

export const ugeLinje = props => {
  const oversigt = homeWeekOverview({ ...props, enabled: true })
  return oversigt?.plan ? oversigt.line : null
}
